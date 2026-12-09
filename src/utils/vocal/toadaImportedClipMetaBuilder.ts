/**
 * toadaImportedClipMetaBuilder.ts
 * Construction des métadonnées `VocalClipMeta`, sauvegarde audio et préservation
 * des champs non destructifs (placements, nudge, ancres syllabiques) lors de l'import Toada.
 */
import { saveVocalRecording } from '../../db';
import { useAudioStore } from '../../stores/useAudioStore';
import { evictVocalDspVariantsByPrefix } from '../../audio/vocalDsp/vocalPatternBufferCache';
import type { Pattern, TrackGroup, VocalClipMeta, VocalSyllableAnchor } from '../../types/store.types';
import { resolveImportedT1OffsetSec } from './toadaImportHelpers';
import {
  resolveReimportedVocalSyllableAnchors,
  resizePreservedMeasureAssignments,
} from './toadaReimportMatcher';
import { syncPatternVocalSyllableAnchors } from './vocalSyllableAnchorSanitizer';

export interface BuildImportedClipMetaParams {
  rawPattern: any;
  variant: any;
  targetTrack: TrackGroup;
  numId: number;
  effectiveBpm: number;
  anacrusisDurationSec: number;
  hasAnacrusis: boolean;
  packTranspositionSt: number;
  existingNudge: number;
  matchedExisting?: Pattern;
  wavBlob: Blob | null;
  audioBuffer: AudioBuffer | null;
  targetUrl?: string;
  rawBase64?: string;
  isStepActiveFn: (s: any) => boolean;
}

/**
 * Construit le `VocalClipMeta` (et sauvegarde le buffer si décodé),
 * ou préserve le clip existant en cas d'échec réseau lors d'un ré-import non destructif.
 */
export async function buildImportedClipMeta(
  params: BuildImportedClipMetaParams
): Promise<{
  clipMeta?: VocalClipMeta;
  resolvedAnchors?: VocalSyllableAnchor[];
  hasPatternAudio: boolean;
}> {
  const {
    rawPattern: p,
    variant,
    targetTrack,
    numId,
    effectiveBpm,
    anacrusisDurationSec,
    hasAnacrusis,
    packTranspositionSt,
    existingNudge,
    matchedExisting,
    wavBlob,
    audioBuffer,
    targetUrl,
    rawBase64,
    isStepActiveFn,
  } = params;

  const incomingRawAnchors = p.vocalSyllableAnchors ?? variant?.vocalSyllableAnchors;

  if (wavBlob && audioBuffer) {
    const canonicalKey = `${targetTrack.id}_${numId}`;
    if (matchedExisting) evictVocalDspVariantsByPrefix(canonicalKey);
    await saveVocalRecording(canonicalKey, wavBlob);
    const aStore = useAudioStore.getState();
    aStore.setVocalBuffer(canonicalKey, audioBuffer);
    aStore.addVocalBlob(canonicalKey, wavBlob);

    const trimStartSec = Number(p.trimStartSec ?? variant?.trimStartSec ?? 0);
    const trimEndSec = Number(p.trimEndSec ?? variant?.trimEndSec ?? (variant?.durationSec || audioBuffer.duration));
    const t1OffsetSec = resolveImportedT1OffsetSec(
      p,
      variant,
      trimStartSec,
      hasAnacrusis,
      anacrusisDurationSec,
      effectiveBpm,
      audioBuffer,
      isStepActiveFn
    );
    const calculatedStartOffset = trimStartSec - t1OffsetSec;
    const anacSec = Math.max(0, -calculatedStartOffset);
    const resolvedAnchors = resolveReimportedVocalSyllableAnchors({
      incomingAnchors: incomingRawAnchors,
      matchedExisting,
      sameAudioPreserved: false,
    });

    const clipMeta: VocalClipMeta = {
      id: numId,
      patternId: numId,
      baseBpm: effectiveBpm,
      sampleBpm: effectiveBpm,
      recordedBpm: effectiveBpm,
      trimStartSec,
      trimEndSec,
      t1OffsetSec,
      hasTailBeat: Boolean(p.hasTailBeat || p.exitBeat === 1),
      nudgeMs: existingNudge,
      anacrusisBeats: anacSec > 0 ? anacSec / (60 / effectiveBpm) : 0,
      anacrusisSec: anacSec,
      startOffsetSec: calculatedStartOffset,
      updatedAt: Date.now(),
      packTranspositionSemitones: Number(p.transpositionSemitones ?? packTranspositionSt),
      ...(resolvedAnchors ? { vocalSyllableAnchors: resolvedAnchors } : {}),
    };

    return { clipMeta, resolvedAnchors, hasPatternAudio: true };
  }

  if (matchedExisting?.vocalClip && (targetUrl || rawBase64)) {
    const resolvedAnchors = resolveReimportedVocalSyllableAnchors({
      incomingAnchors: incomingRawAnchors,
      matchedExisting,
      sameAudioPreserved: true,
    });
    const clipMeta: VocalClipMeta = {
      ...matchedExisting.vocalClip,
      id: numId,
      patternId: numId,
      baseBpm: effectiveBpm,
      sampleBpm: effectiveBpm,
      recordedBpm: effectiveBpm,
      nudgeMs: existingNudge,
      packTranspositionSemitones: Number(p.transpositionSemitones ?? packTranspositionSt),
      ...(resolvedAnchors ? { vocalSyllableAnchors: resolvedAnchors } : {}),
    };
    return {
      clipMeta,
      resolvedAnchors,
      hasPatternAudio: Boolean(matchedExisting.hasVocalAudio),
    };
  }

  const resolvedAnchors = resolveReimportedVocalSyllableAnchors({
    incomingAnchors: incomingRawAnchors,
    matchedExisting,
    sameAudioPreserved: false,
  });
  return {
    clipMeta: undefined,
    resolvedAnchors,
    hasPatternAudio: false,
  };
}

/**
 * Applique sur le pattern converti les affectations, variations, nudge et ancres
 * préservés lors d'un ré-import non destructif.
 */
export function applyNonDestructiveReimportFields(
  newPat: Pattern,
  matchedExisting: Pattern | undefined,
  totalMeasures: number,
  resolvedAnchors?: VocalSyllableAnchor[]
): void {
  if (matchedExisting) {
    newPat.measureAssignments = resizePreservedMeasureAssignments(matchedExisting.measureAssignments, totalMeasures);
    if (Array.isArray(matchedExisting.measureAllowVariations)) {
      newPat.measureAllowVariations = Array.from(
        { length: Math.max(1, totalMeasures) },
        (_, idx) => matchedExisting.measureAllowVariations?.[idx] ?? true
      );
    }
    if (matchedExisting.vocalNudge !== undefined) {
      newPat.vocalNudge = matchedExisting.vocalNudge;
    }
  }
  syncPatternVocalSyllableAnchors(newPat, resolvedAnchors);
}
