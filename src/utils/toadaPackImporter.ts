/**
 * toadaPackImporter.ts
 * Décodage et injection locale d'un pack Toada (`/toada_packs`) dans Sequenciador.
 * Un seul fichier `.wav` maître par pattern sous la clé canonique `${trackId}_${patternId}`
 * + ré-import non destructif d'un pack déjà placé et pré-chauffage proactif du Worker DSP.
 */
import { useSequencerStore } from '../stores/useSequencerStore';
import { useAudioStore } from '../stores/useAudioStore';
import { saveVocalRecording } from '../db';
import { buildToadaConductorSlots, deployToadaCycle } from './toadaArrangement';
import { convertToadaPattern, isStepActive } from './toadaPatternConverter';
import {
  ensureToadaBusAndVocalTracks,
  resolveImportedT1OffsetSec,
  resolveToadaPackHeaderMeta,
  buildImportedToadaMetadata,
} from './vocal/toadaImportHelpers';
import {
  matchIncomingToadaPatternsToExisting,
  mergeReimportedTrackPatterns,
  resizePreservedMeasureAssignments,
  shouldUseNonDestructiveToadaReimport,
} from './vocal/toadaReimportMatcher';
import { base64ToBlob, fetchAndDecodeAudioUrl, type DecodedUrlAudio } from './vocal/toadaVariantImporter';
import { resolveResilientDecodeContext } from '../audio/vocal/vocalRehydration';
import { evictVocalDspVariantsByPrefix } from '../audio/vocalDsp/vocalPatternBufferCache';
import { prewarmProjectVocalDspBuffers } from '../audio/vocalDsp/vocalDspPrewarmer';
import type { Pattern, VocalClipMeta } from '../types/store.types';

export { buildToadaConductorSlots, deployToadaCycle };

export interface ToadaImportOptions {
  deployStartMeasureIdx?: number | null;
  pack?: any;
  preserveMasterBpm?: boolean;
  suppressToast?: boolean;
}

export async function importToadaPackIntoSequencer(
  file: File | null,
  options: ToadaImportOptions = {}
): Promise<{ success: boolean; count: number }> {
  const pack = options.pack || (file ? JSON.parse(await file.text()) : null);
  if (!pack?.patterns || !Array.isArray(pack.patterns)) throw new Error('Fichier Toada invalide');

  const store = useSequencerStore.getState();
  const ensured = ensureToadaBusAndVocalTracks(store.tracks, { createMissing: true });
  const tracks = ensured.tracks;
  const puxTrack = ensured.puxTrack!;
  const coroTrack = ensured.coroTrack!;
  const rawCtx = resolveResilientDecodeContext();
  const patIdMap = new Map<string, number>();
  const convertedPats: Array<{ pat: Pattern; role: 'puxador' | 'coro'; origId: string }> = [];
  const urlCache = new Map<string, DecodedUrlAudio>();
  const baseId = Date.now() + 10000;

  const incomingPackId = pack.id || pack.project?.id;
  const isNonDestructiveReimport = shouldUseNonDestructiveToadaReimport({
    existingPackId: store.metadata?.toadaPackId,
    incomingPackId,
    deployStartMeasureIdx: options.deployStartMeasureIdx,
    puxTrack,
    coroTrack,
  });
  const reimportMatches = isNonDestructiveReimport
    ? matchIncomingToadaPatternsToExisting(pack.patterns, puxTrack.patterns || [], coroTrack.patterns || [])
    : new Map<number, Pattern>();
  const usedNumericIds = new Set<number>([
    ...(puxTrack.patterns || []).map((ep) => ep.id),
    ...(coroTrack.patterns || []).map((ep) => ep.id),
  ]);

  const header = resolveToadaPackHeaderMeta(pack, store.bpm);
  const { packBpm, packIgnoreMelodyPitch, packTranspositionSt, totalTranspositionSt, sungKey, troupeKey } = header;

  for (let i = 0; i < pack.patterns.length; i++) {
    const p = pack.patterns[i];
    const role: 'puxador' | 'coro' = p.role === 'coro' ? 'coro' : 'puxador';
    const matchedExisting = reimportMatches.get(i);
    let numId: number;
    if (matchedExisting) {
      numId = matchedExisting.id;
    } else {
      numId = baseId + i * 1000;
      while (usedNumericIds.has(numId)) numId++;
      usedNumericIds.add(numId);
    }
    patIdMap.set(p.id, numId);
    if (p.id !== undefined && p.id !== null) patIdMap.set(String(p.id), numId);

    const variant = p.variants?.[p.activeVariantKey] || (Object.values(p.variants || {})[0] as any);
    let clipMeta: VocalClipMeta | undefined;
    const effectiveBpm = Number(p.recordedBpm || variant?.recordedBpm || p.baseBpm || p.bpm || packBpm);
    const anacrusisDurationSec = (4 * 60) / effectiveBpm;
    const explicitAnac = p.hasAnacrusis !== undefined ? Boolean(p.hasAnacrusis) : null;
    const hasAnacrusis = explicitAnac !== null
      ? explicitAnac
      : ((p.anacrusisSteps || []).some(isStepActive) || (p.mainSteps && p.mainSteps.length > (p.measuresCount || 1) * 16 && p.mainSteps.slice(0, 16).some(isStepActive)));

    const targetTrack = role === 'coro' ? coroTrack : puxTrack;
    const fallbackExisting = targetTrack.patterns?.find(
      (ep) =>
        (p.id !== undefined && p.id !== null && ep.cantadorPatternId === String(p.id)) ||
        ep.name === p.name ||
        String(ep.id) === String(p.id)
    );
    const existingNudge =
      matchedExisting?.vocalClip?.nudgeMs ??
      matchedExisting?.vocalNudge ??
      fallbackExisting?.vocalClip?.nudgeMs ??
      0;

    let wavBlob: Blob | null = null;
    let audioBuffer: AudioBuffer | null = null;
    const rawBase64 = p.audioBase64 || variant?.audioBase64;
    const targetUrl = p.audioUrl || variant?.audioUrl;
    if (rawBase64 && rawCtx) {
      wavBlob = base64ToBlob(rawBase64);
      audioBuffer = await rawCtx.decodeAudioData(await wavBlob.arrayBuffer());
    } else if (targetUrl && rawCtx) {
      try {
        const decoded = await fetchAndDecodeAudioUrl(targetUrl, rawCtx, urlCache);
        if (decoded) { wavBlob = decoded.blob; audioBuffer = decoded.buffer; }
      } catch (err) { console.warn('[toadaPackImporter] Échec fetch audioUrl:', err); }
    }

    if (wavBlob && audioBuffer) {
      const canonicalKey = `${targetTrack.id}_${numId}`;
      if (matchedExisting) evictVocalDspVariantsByPrefix(canonicalKey);
      await saveVocalRecording(canonicalKey, wavBlob);
      const aStore = useAudioStore.getState();
      aStore.setVocalBuffer(canonicalKey, audioBuffer);
      aStore.addVocalBlob(canonicalKey, wavBlob);

      const trimStartSec = Number(p.trimStartSec ?? variant?.trimStartSec ?? 0);
      const trimEndSec = Number(p.trimEndSec ?? variant?.trimEndSec ?? (variant?.durationSec || audioBuffer.duration));
      const t1OffsetSec = resolveImportedT1OffsetSec(p, variant, trimStartSec, hasAnacrusis, anacrusisDurationSec, effectiveBpm, audioBuffer, isStepActive);
      const calculatedStartOffset = trimStartSec - t1OffsetSec;
      const anacSec = Math.max(0, -calculatedStartOffset);
      clipMeta = {
        id: numId, patternId: numId, baseBpm: effectiveBpm, sampleBpm: effectiveBpm, recordedBpm: effectiveBpm,
        trimStartSec, trimEndSec, t1OffsetSec, hasTailBeat: Boolean(p.hasTailBeat || p.exitBeat === 1),
        nudgeMs: existingNudge, anacrusisBeats: anacSec > 0 ? (anacSec / (60 / effectiveBpm)) : 0, anacrusisSec: anacSec,
        startOffsetSec: calculatedStartOffset, updatedAt: Date.now(),
        packTranspositionSemitones: Number(p.transpositionSemitones ?? packTranspositionSt),
      };
    } else if (matchedExisting?.vocalClip && (targetUrl || rawBase64)) {
      clipMeta = {
        ...matchedExisting.vocalClip,
        id: numId,
        patternId: numId,
        baseBpm: effectiveBpm,
        sampleBpm: effectiveBpm,
        recordedBpm: effectiveBpm,
        nudgeMs: existingNudge,
        packTranspositionSemitones: Number(p.transpositionSemitones ?? packTranspositionSt),
      };
    }

    const hasPatternAudio = Boolean(wavBlob || (matchedExisting?.hasVocalAudio && Boolean(targetUrl || rawBase64)));
    const patIgnorePitch = p.ignoreMelodyPitch !== undefined ? Boolean(p.ignoreMelodyPitch) : packIgnoreMelodyPitch;
    const newPat = convertToadaPattern(p, role, numId, effectiveBpm, store.totalMeasures, clipMeta, hasPatternAudio, hasAnacrusis, patIgnorePitch);
    newPat.sungKey = sungKey;
    newPat.troupeKey = troupeKey;
    if (matchedExisting) {
      newPat.measureAssignments = resizePreservedMeasureAssignments(matchedExisting.measureAssignments, store.totalMeasures);
      if (Array.isArray(matchedExisting.measureAllowVariations)) {
        newPat.measureAllowVariations = Array.from(
          { length: Math.max(1, store.totalMeasures) },
          (_, idx) => matchedExisting.measureAllowVariations?.[idx] ?? true
        );
      }
      if (matchedExisting.vocalNudge !== undefined) newPat.vocalNudge = matchedExisting.vocalNudge;
    }
    convertedPats.push({ pat: newPat, role, origId: p.id });
  }

  store.pushUndoState();
  store.setToadaConductorSlots(buildToadaConductorSlots(pack.slots || pack.arrangementSlots, pack.patterns, patIdMap));

  const nextTracks = tracks.map((t) => {
    if (t.id === puxTrack.id || t.id === coroTrack.id) {
      const isPux = t.id === puxTrack.id;
      const newPats = convertedPats.filter((c) => c.role === (isPux ? 'puxador' : 'coro')).map((c) => c.pat);
      const mergedPats = mergeReimportedTrackPatterns(t.patterns, newPats, isNonDestructiveReimport);
      const keepSelection = isNonDestructiveReimport && mergedPats.some((ep) => ep.id === t.selectedPatternId);
      return {
        ...t,
        patterns: mergedPats,
        selectedPatternId: keepSelection ? t.selectedPatternId : (newPats[0]?.id ?? mergedPats[0]?.id ?? t.selectedPatternId),
      };
    }
    return t;
  });

  store.setTracks(nextTracks);
  if (packBpm && !options.preserveMasterBpm) {
    store.setGlobalBpm(packBpm);
    store.setBpm(packBpm);
  }
  store.setMetadata(buildImportedToadaMetadata(store.metadata, pack, header));
  store.setVocalTransposeSteps(totalTranspositionSt, { silentRestore: true });
  const prewarmBpm = options.preserveMasterBpm ? (store.bpm || packBpm) : packBpm;
  prewarmProjectVocalDspBuffers(prewarmBpm, totalTranspositionSt, true);
  useAudioStore.getState().setVocalMode('voice');

  const deployed = options.deployStartMeasureIdx !== null && options.deployStartMeasureIdx !== undefined;
  const deployRes = deployed ? (store.deployToadaCycleAtMeasure(options.deployStartMeasureIdx!) as any) : null;
  if (!options.suppressToast && typeof window !== 'undefined' && typeof CustomEvent !== 'undefined') {
    const lang = store.lang || 'fr';
    const mNum = (options.deployStartMeasureIdx ?? 0) + 1;
    let toastMsg = isNonDestructiveReimport
      ? (lang === 'fr'
        ? `Toada mise à jour en conservant les placements (${pack.patterns.length} phrases)`
        : `Toada atualizada preservando os posicionamentos (${pack.patterns.length} frases)`)
      : (lang === 'fr'
        ? `Toada importée dans la banque Toada (${pack.patterns.length} phrases)`
        : `Toada importada no banco Toada (${pack.patterns.length} frases)`);
    if (deployed) {
      if (deployRes?.stoppedAtTempoBoundary && deployRes.stoppedMeasureIdx !== null) {
        toastMsg = lang === 'fr'
          ? `Toada déroulée dès M${mNum} — arrêt avant M${deployRes.stoppedMeasureIdx + 1} (tempo incompatible > 30 %)`
          : `Toada posicionada a partir de M${mNum} — parada antes de M${deployRes.stoppedMeasureIdx + 1} (andamento incompatível > 30 %)`;
      } else {
        toastMsg = lang === 'fr'
          ? `Toada déroulée dès M${mNum} (${pack.patterns.length} phrases)`
          : `Toada posicionada a partir de M${mNum} (${pack.patterns.length} frases)`;
      }
    }
    window.dispatchEvent(new CustomEvent('app-toast', { detail: { type: 'success', message: toastMsg } }));
  }

  return { success: true, count: pack.patterns.length };
}
