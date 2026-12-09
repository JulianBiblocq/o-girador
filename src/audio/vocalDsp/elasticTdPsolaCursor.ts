/**
 * elasticTdPsolaCursor.ts
 * Helpers purs de trajectoire source par morceaux (Consonne 1:1 / Voyelle élastique)
 * et synchronisation de grains GCI pour `elasticTdPsolaKernel.ts` (< 140 lignes utiles).
 */
import type { ProtectedConsonantSpan } from './vocalProtectedSpansBuilder';

export interface ElasticPsolaCursorAsset {
  pcm: Float32Array;
  sampleRate: number;
  epochs: Float32Array;
  epochPeriods: Float32Array;
  protectedSpans: readonly ProtectedConsonantSpan[];
}

export interface ElasticPsolaVoiceState {
  recordedBpm: number;
  t1OffsetSec: number;
  trimStartSample: number;
  trimEndSample: number;
  srcCursorSample: number;
  lastTauNom: number;
  epochHint: number;
  spanHint: number;
  inConsonantSpanIdx: number;
  consonantBlend: number;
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

export function resolveStaticSrcSample(
  tauNom: number,
  liveBpm: number,
  recordedBpm: number,
  trimStartSample: number,
  spans: readonly ProtectedConsonantSpan[]
): { srcSample: number; spanHint: number; inSpanIdx: number } {
  const v = clampElastic(liveBpm / Math.max(1, recordedBpm), 0.25, 4.0);
  let prevEnd = trimStartSample;
  for (let k = 0; k < spans.length; k++) {
    const sp = spans[k];
    if (sp.endSample <= trimStartSample) continue;
    const len = sp.endSample - sp.startSample;
    const avail = Math.max(1, sp.endSample - prevEnd);
    const nomLen = Math.min(v * len, 0.75 * avail);
    const nomStart = sp.endSample - nomLen;
    if (tauNom < nomStart) {
      const nomSpan = Math.max(1, nomStart - prevEnd);
      const frac = clampElastic((tauNom - prevEnd) / nomSpan, 0, 1);
      return { srcSample: prevEnd + frac * Math.max(0, sp.startSample - prevEnd), spanHint: k, inSpanIdx: -1 };
    }
    if (tauNom < sp.endSample) {
      const frac = clampElastic((tauNom - nomStart) / Math.max(1e-6, nomLen), 0, 1);
      return { srcSample: sp.startSample + frac * len, spanHint: k, inSpanIdx: k };
    }
    prevEnd = sp.endSample;
  }
  return { srcSample: Math.max(trimStartSample, tauNom), spanHint: spans.length, inSpanIdx: -1 };
}

/**
 * Synchronise la paire de grains PSOLA exactement en phase avec `voice.srcCursorSample`
 * afin d'éviter tout saut de phase à l'amorçage ou à la sortie d'une consonne 1:1.
 */
export function syncPsolaGrainsToCursor(
  voice: ElasticPsolaVoiceState,
  asset: ElasticPsolaCursorAsset,
  srRatio: number,
  outputSampleRate: number
): void {
  const epochs = asset.epochs;
  const periods = asset.epochPeriods;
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
  voice.grainHopOut = clampElastic(rawPeriod / srRatio, 16, outputSampleRate / 60);
  voice.grainStartOutPos = voice.outSampleIdx - offsetInPeriod / srRatio;
}

export function advanceElasticSourceCursor(
  voice: ElasticPsolaVoiceState,
  asset: ElasticPsolaCursorAsset,
  tauNom: number,
  liveBpm: number,
  srRatio: number,
  outputSampleRate: number
): void {
  const spans = asset.protectedSpans;
  const dTau = Math.max(0, tauNom - voice.lastTauNom);
  voice.lastTauNom = tauNom;
  while (voice.spanHint < spans.length && spans[voice.spanHint].endSample <= voice.trimStartSample) {
    voice.spanHint++;
  }
  const k = voice.spanHint;
  if (k >= spans.length) {
    const err = tauNom - voice.srcCursorSample;
    voice.srcCursorSample = Math.abs(err) < 0.5 ? tauNom : voice.srcCursorSample + dTau + clampElastic(err * 0.03, -0.5, 0.5);
    return;
  }

  const sp = spans[k];
  const prevEnd = k > 0 ? Math.max(voice.trimStartSample, spans[k - 1].endSample) : voice.trimStartSample;
  const spanLen = Math.max(1, sp.endSample - sp.startSample);
  const avail = Math.max(1, sp.endSample - prevEnd);
  const v = clampElastic(liveBpm / voice.recordedBpm, 0.25, 4.0);
  const nomLen = Math.min(v * spanLen, 0.75 * avail);
  const nomStart = sp.endSample - nomLen;

  if (voice.inConsonantSpanIdx === k) {
    const speedFactor = nomLen < v * spanLen ? (v * spanLen) / Math.max(1e-6, nomLen) : 1.0;
    voice.srcCursorSample += srRatio * speedFactor;
    if (voice.srcCursorSample >= sp.endSample || tauNom >= sp.endSample) {
      voice.srcCursorSample = sp.endSample;
      voice.inConsonantSpanIdx = -1;
      voice.spanHint = k + 1;
      syncPsolaGrainsToCursor(voice, asset, srRatio, outputSampleRate);
    }
    return;
  }

  if (tauNom >= nomStart) {
    voice.inConsonantSpanIdx = k;
    const progress = clampElastic((tauNom - nomStart) / Math.max(1e-6, nomLen), 0, 1);
    voice.srcCursorSample = sp.startSample + progress * spanLen;
    if (voice.srcCursorSample >= sp.endSample) {
      voice.srcCursorSample = sp.endSample;
      voice.inConsonantSpanIdx = -1;
      voice.spanHint = k + 1;
      syncPsolaGrainsToCursor(voice, asset, srRatio, outputSampleRate);
    }
    return;
  }

  const remSrc = Math.max(0, sp.startSample - voice.srcCursorSample);
  const remNom = Math.max(1, nomStart - tauNom);
  const slope = clampElastic(remSrc / remNom, 0.1, 4.0);
  voice.srcCursorSample = Math.min(sp.startSample, voice.srcCursorSample + dTau * slope);
}
