/**
 * offlineVocalSliceWindow.ts — Calcul de la fenêtre `Trim + Garde 250 ms`,
 * rebasage des ancres syllabiques et signature de trajectoire BPM locale (< 110 lignes utiles).
 */
import type { CompiledVocalHorizonSegment } from '../../audio/worklet/vocalTempoHorizonMath';
import { isVocalSamplePattern } from '../../hooks/audio-sync/vocalSampleHelpers';
import type { VocalSyllableAnchor } from '../../types/pattern.types';
import { getBeatsPerMeasure } from '../measureHelpers';
import { resolveVocalPhraseInfo } from '../vocalPhraseBlock';

export const OFFLINE_VOCAL_GUARD_PAD_SEC = 0.25;

export interface VocalSliceWindow {
  sampleRate: number;
  fullLength: number;
  effectiveTrimStartSec: number;
  effectiveTrimEndSec: number;
  sliceStartSample: number;
  sliceEndSample: number;
  sliceOriginSec: number;
  localTrimStartSec: number;
  localTrimEndSec: number;
  isFullBuffer: boolean;
}

/** Calcule la fenêtre de découpe source `[trimStart - 0.25 s, trimEnd + 0.25 s]` bornée au buffer maître. */
export function computeVocalSliceWindow(
  rawBuffer: AudioBuffer,
  trimStartSec: number,
  trimEndSec: number,
  disableTrimSlice = false
): VocalSliceWindow {
  const sr = rawBuffer.sampleRate > 0 ? rawBuffer.sampleRate : 44100;
  const fullLength = rawBuffer.length;
  const fullDurationSec = fullLength / sr;
  const effectiveTrimStartSec = Math.max(
    0,
    Math.min(fullDurationSec, Number.isFinite(trimStartSec) ? trimStartSec : 0)
  );
  const effectiveTrimEndSec =
    Number.isFinite(trimEndSec) && trimEndSec > effectiveTrimStartSec
      ? Math.min(fullDurationSec, trimEndSec)
      : fullDurationSec;

  const sliceStartSample = disableTrimSlice
    ? 0
    : Math.max(0, Math.floor((effectiveTrimStartSec - OFFLINE_VOCAL_GUARD_PAD_SEC) * sr));
  let sliceEndSample = disableTrimSlice
    ? fullLength
    : Math.min(fullLength, Math.ceil((effectiveTrimEndSec + OFFLINE_VOCAL_GUARD_PAD_SEC) * sr));
  if (!disableTrimSlice && fullLength > 0 && sliceEndSample < Math.min(fullLength, sliceStartSample + 1)) {
    sliceEndSample = Math.min(fullLength, sliceStartSample + 1);
  }

  const sliceOriginSec = sliceStartSample / sr;
  return {
    sampleRate: sr,
    fullLength,
    effectiveTrimStartSec,
    effectiveTrimEndSec,
    sliceStartSample,
    sliceEndSample,
    sliceOriginSec,
    localTrimStartSec: effectiveTrimStartSec - sliceOriginSec,
    localTrimEndSec: effectiveTrimEndSec - sliceOriginSec,
    isFullBuffer: sliceStartSample === 0 && sliceEndSample === fullLength,
  };
}

/** Rebase les ancres syllabiques du repère buffer maître vers le repère de la tranche découpée. */
export function rebaseVocalSyllableAnchors(
  anchors: readonly VocalSyllableAnchor[] | undefined,
  sliceOriginSec: number
): VocalSyllableAnchor[] | undefined {
  if (!anchors || anchors.length === 0) return undefined;
  if (sliceOriginSec <= 0) return [...anchors];
  return anchors.map((anchor) => ({
    ...anchor,
    audioStartSec: Math.max(0, anchor.audioStartSec - sliceOriginSec),
    pCenterSec: Math.max(0, anchor.pCenterSec - sliceOriginSec),
  }));
}

/**
 * Construit une signature déterministe de la trajectoire locale de tempo sur `[windowStartFrame, windowEndFrame]`.
 * Retourne `null` dès qu'une rampe ou courbe BPM (`ramp` / `bezier`) traverse la phrase.
 */
export function buildLocalTempoTrajectorySignature(
  compiledHorizon: readonly CompiledVocalHorizonSegment[],
  measureIdx: number,
  windowStartFrame: number,
  windowEndFrame: number,
  startBpmAtMeasure: number
): string | null {
  if (compiledHorizon.length === 0) return 'empty';
  const parts: string[] = [];
  let allSameFlatBpm = true;

  for (let i = 0; i < compiledHorizon.length; i++) {
    const seg = compiledHorizon[i];
    const overlaps =
      (seg.endFrame >= windowStartFrame && seg.startFrame <= windowEndFrame) ||
      (i === 0 && windowStartFrame <= seg.startFrame) ||
      (i === compiledHorizon.length - 1 && windowEndFrame >= seg.endFrame);
    if (!overlaps) continue;
    const hasRamp =
      seg.timeFracs !== null ||
      (seg.curve !== 'immediate' && Math.abs(seg.endBpm - seg.startBpm) >= 0.05);
    if (hasRamp) return null;
    if (Math.abs(seg.startBpm - startBpmAtMeasure) >= 0.001) {
      allSameFlatBpm = false;
    }
    parts.push(
      `${(seg.measureIdx ?? measureIdx) - measureIdx}:${seg.beatsSpan}:${Math.round(seg.startBpm * 1000)}:${seg.endFrame - seg.startFrame}`
    );
  }

  if (parts.length === 0 || allSameFlatBpm) {
    return `flat:${Math.round(startBpmAtMeasure * 1000)}`;
  }
  return parts.join('|');
}

/** Extrait les bornes `trimStartSec`, `trimEndSec`, `t1OffsetSec` et `recordedBpm` d'un pattern vocal. */
export function resolveOfflineClipTrimTiming(
  pattern: any,
  rawBuffer: AudioBuffer,
  fallbackBpm: number
): {
  recBpm: number;
  trimStartSec: number;
  trimEndSec: number;
  t1OffsetSec: number;
} {
  const clip = pattern.vocalClip;
  const recBpm = Math.max(
    20,
    Number(clip?.recordedBpm || clip?.sampleBpm || clip?.baseBpm || pattern.vocalBaseBpm || fallbackBpm || 88)
  );
  const rawDurationSec = rawBuffer.length / Math.max(1, rawBuffer.sampleRate);
  const trimStartSec = Math.max(0, Number(clip?.trimStartSec ?? 0));
  const rawEndSec = Number(clip?.trimEndSec ?? 0);
  const trimEndSec = rawEndSec > trimStartSec ? rawEndSec : rawDurationSec;
  const t1OffsetSec = clip?.t1OffsetSec !== undefined ? Number(clip.t1OffsetSec) : trimStartSec;
  return { recBpm, trimStartSec, trimEndSec, t1OffsetSec };
}

/** Compte les débuts de phrases vocales échantillonnées à synthétiser pour la jauge de progression. */
export function countOfflineVocalSamplePhrases(
  voiceTracks: readonly any[],
  unrolledTimeSigs: readonly string[],
  totalMeasures: number,
  allowSamples: boolean
): number {
  if (!allowSamples) return 0;
  let total = 0;
  for (const track of voiceTracks) {
    for (let m = 0; m < totalMeasures; m++) {
      const ptn = track.patterns?.find((p: any) => p.measureAssignments?.[m]);
      if (!ptn || !isVocalSamplePattern(ptn)) continue;
      const sig = unrolledTimeSigs[m] || '4/4';
      const phrase = resolveVocalPhraseInfo({
        pattern: ptn,
        measureIdx: m,
        beatsPerMeasure: getBeatsPerMeasure(sig),
        isSolo: false,
        soloMeasureCounter: 0,
      });
      if (phrase.isBlockStart) total++;
    }
  }
  return total;
}
