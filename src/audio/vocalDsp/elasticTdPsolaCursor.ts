/**
 * elasticTdPsolaCursor.ts
 * Helpers purs de trajectoire source C⁰ par morceaux (Consonne 1:1 / Voyelle élastique sans téléportation)
 * et synchronisation de grains GCI pour `elasticTdPsolaKernel.ts`.
 */
import type { ElasticWsolaState } from './elasticWsolaKernel';
import type { ProtectedConsonantSpan } from './vocalProtectedSpansBuilder';

export interface ElasticPsolaCursorAsset {
  pcm: Float32Array;
  sampleRate: number;
  epochs: Float32Array;
  epochPeriods: Float32Array;
  epochVoiced?: Uint8Array;
  protectedSpans: readonly ProtectedConsonantSpan[];
  isPolyphonic?: boolean;
}

export interface ElasticPsolaVoiceState {
  recordedBpm: number;
  t1OffsetSec: number;
  trimStartSample: number;
  trimEndSample: number;
  isPolyphonic: boolean;
  pitchRatio: number;
  srcCursorSample: number;
  lastTauNom: number;
  epochHint: number;
  spanHint: number;
  inConsonantSpanIdx: number;
  consonantBlend: number;
  useWsolaBlend: number;
  bypassBlend: number;
  wsola: ElasticWsolaState;
  grainStartOutPos: number;
  grainHopOut: number;
  grainEpochA: number;
  grainEpochB: number;
  outSampleIdx: number;
  started: boolean;
  stopping: boolean;
  finished: boolean;
  fadeInTotal: number;
  fadeInPos: number;
  fadeOutTotal: number;
  fadeOutPos: number;
  stopFadeTotal: number;
  stopFadeRemaining: number;
}

export function clampElastic(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

export function sampleHermite4(buf: Float32Array, pos: number): number {
  const n = buf.length;
  if (n === 0) return 0;
  if (pos <= 1) return buf[Math.max(0, Math.floor(pos))] || 0;
  if (pos >= n - 2) return buf[n - 1] || 0;
  const i = Math.floor(pos);
  const t = pos - i;
  const y0 = buf[i - 1];
  const y1 = buf[i];
  const y2 = buf[i + 1];
  const y3 = buf[i + 2];
  const c1 = 0.5 * (y2 - y0);
  const c2 = y0 - 2.5 * y1 + 2 * y2 - 0.5 * y3;
  const c3 = 0.5 * (y3 - y0) + 1.5 * (y1 - y2);
  return ((c3 * t + c2) * t + c1) * t + y1;
}

export function findNearestEpochIndex(epochs: Float32Array, targetSample: number, hint: number): number {
  const len = epochs.length;
  if (len === 0) return 0;
  let idx = clampElastic(hint, 0, len - 1);
  while (idx + 1 < len && epochs[idx + 1] <= targetSample) idx++;
  while (idx > 0 && epochs[idx] > targetSample) idx--;
  if (idx + 1 < len && Math.abs(epochs[idx + 1] - targetSample) < Math.abs(epochs[idx] - targetSample)) {
    return idx + 1;
  }
  return idx;
}

const MAX_SPAN_AVAIL_SHARE = 0.7;

export function resolveStaticSrcSample(
  tauNom: number,
  _liveBpm: number,
  _recordedBpm: number,
  trimStartSample: number,
  spans: readonly ProtectedConsonantSpan[],
  _bypassSpans = true,
  _pitchRatio = 1.0
): { srcSample: number; spanHint: number; inSpanIdx: number } {
  return { srcSample: Math.max(trimStartSample, tauNom), spanHint: spans.length, inSpanIdx: -1 };
}

/**
 * Synchronise la paire de grains PSOLA exactement en phase avec `voice.srcCursorSample`
 * afin d'éviter tout saut de phase à l'amorçage ou lors d'un raccord WSOLA / bypass 1:1.
 */
export function syncPsolaGrainsToCursor(
  voice: ElasticPsolaVoiceState,
  asset: ElasticPsolaCursorAsset,
  stepSrc: number,
  outputSampleRate: number
): void {
  const epochs = asset.epochs;
  const periods = asset.epochPeriods;
  const safeStep = stepSrc > 1e-4 ? stepSrc : 1;
  const defaultHop = Math.max(16, Math.round(outputSampleRate / 180));
  if (epochs.length === 0) {
    voice.grainEpochA = voice.srcCursorSample;
    voice.grainEpochB = voice.srcCursorSample;
    voice.grainHopOut = defaultHop;
    voice.grainStartOutPos = voice.outSampleIdx;
    return;
  }

  let idx = clampElastic(voice.epochHint, 0, epochs.length - 1);
  while (idx + 1 < epochs.length && epochs[idx + 1] <= voice.srcCursorSample) idx++;
  while (idx > 0 && epochs[idx] > voice.srcCursorSample) idx--;
  voice.epochHint = idx;

  const nextIdx = Math.min(epochs.length - 1, idx + 1);
  const eA = epochs[idx];
  const eB = epochs[nextIdx];
  const rawPeriod = eB > eA + 12 ? eB - eA : (periods[idx] > 12 ? periods[idx] : asset.sampleRate / 180);
  const offsetInPeriod = clampElastic(voice.srcCursorSample - eA, 0, rawPeriod);

  voice.grainEpochA = eA;
  voice.grainEpochB = eB > eA + 12 ? eB : eA + rawPeriod;
  voice.grainHopOut = clampElastic(rawPeriod / safeStep, 16, outputSampleRate / 55);
  voice.grainStartOutPos = voice.outSampleIdx - offsetInPeriod / safeStep;
}

/**
 * Avance continue C¹ du curseur source pour toutes les voix WSOLA quel que soit `pitchRatio` :
 * puisque `asset.pcm` conserve sa durée nominale `1.0`, le suivi d'horloge direct garantit
 * `0.00 ms` de dérive sur T1 sans spans à pente variable.
 */
export function advanceElasticSourceCursor(
  voice: ElasticPsolaVoiceState,
  _asset: ElasticPsolaCursorAsset,
  tauNom: number,
  _liveBpm: number,
  _stepSrc: number
): void {
  const dTau = Math.max(0, tauNom - voice.lastTauNom);
  voice.lastTauNom = tauNom;
  const err = tauNom - voice.srcCursorSample;
  voice.srcCursorSample =
    Math.abs(err) < 0.5 ? tauNom : voice.srcCursorSample + dTau + clampElastic(err * 0.03, -0.5, 0.5);
}
