/**
 * O Girador - SSOT Temporel & Soudure Sample-Accurate pour l'Horizon AudioWorklet (< 95 lignes)
 * - Gère `measureBpms`, `measureBpmTransitions` (`immediate`, `ramp`, `bezier`), `SpeedTrainer`
 *   et signatures binaires / ternaires (`2/4`, `3/4`, `4/4`, `6/8`, `9/8`, `12/8`).
 * - Garantit `startFrame(seq + 1) === endFrame(seq)` (zéro dérive, zéro trou, zéro chevauchement).
 */

import { getMaxTicks } from '../../../data';

export interface MeasureTimingTable {
  measureIdx: number;
  timeSig?: string;
  maxTicks: number;
  startFrame: number;
  endFrame: number;
  startTimeSec: number;
  durationSec: number;
  tickOffsetsSec: Float64Array;
  instantTickDurSec: Float64Array;
}

export function resolveMeasureStepTickDurSec(
  measureIdx: number,
  stepIdx: number,
  maxTicks: number,
  totalMeasures: number,
  measureBpms: number[] | Record<number, number> | undefined,
  measureBpmTransitions: Record<number, string> | undefined,
  fallbackBpm: number,
  speedTrainerBpm?: number,
  targetNextMeasureIdx?: number | null
): number {
  if (speedTrainerBpm !== undefined && speedTrainerBpm > 0) {
    return 2.5 / Math.max(1, speedTrainerBpm);
  }
  const totalM = Math.max(1, totalMeasures || 1);
  const mIdx = ((measureIdx % totalM) + totalM) % totalM;
  const rawCurr = measureBpms?.[mIdx];
  const currentBpm = rawCurr && !isNaN(rawCurr) && rawCurr > 0 ? rawCurr : (fallbackBpm || 100);
  const transition = measureBpmTransitions?.[mIdx] || 'immediate';

  if (
    transition === 'immediate' ||
    targetNextMeasureIdx === null ||
    (targetNextMeasureIdx === undefined && mIdx >= totalM - 1)
  ) {
    return 2.5 / Math.max(1, currentBpm);
  }

  const nextMIdx =
    targetNextMeasureIdx !== undefined
      ? ((targetNextMeasureIdx % totalM) + totalM) % totalM
      : (mIdx + 1) % totalM;
  const rawNext = measureBpms?.[nextMIdx];
  const nextBpm = rawNext && !isNaN(rawNext) && rawNext > 0 ? rawNext : currentBpm;
  if (Math.abs(nextBpm - currentBpm) < 1e-4) {
    return 2.5 / Math.max(1, currentBpm);
  }

  const safeMaxTicks = Math.max(1, maxTicks || 96);
  const ratio = Math.min(1, Math.max(0, stepIdx / safeMaxTicks));
  const shapedRatio =
    transition === 'bezier' ? ratio * ratio * (3 - 2 * ratio) : ratio;
  const interpolatedBpm = currentBpm + (nextBpm - currentBpm) * shapedRatio;
  return 2.5 / Math.max(1, interpolatedBpm);
}

export function resolveClampedHorizonTriggerFrame(
  rawFrame: number,
  baseStepFrame: number,
  currentFrame: number,
  minRebuildFrame: number,
  sampleRate: number,
  oldFrame?: number
): number | null {
  const expiryFrames = Math.round(0.015 * sampleRate);
  if (minRebuildFrame > 0) {
    if (oldFrame !== undefined && oldFrame < minRebuildFrame) return null;
    if (oldFrame !== undefined && oldFrame >= minRebuildFrame) return Math.max(rawFrame, minRebuildFrame);
    if (rawFrame >= currentFrame && rawFrame < minRebuildFrame) return minRebuildFrame;
    if (rawFrame < minRebuildFrame && baseStepFrame >= minRebuildFrame) return minRebuildFrame;
    if (rawFrame < minRebuildFrame) return null;
    return rawFrame;
  }
  if (rawFrame < currentFrame - expiryFrames) {
    return baseStepFrame >= currentFrame - expiryFrames ? currentFrame : null;
  }
  return rawFrame < currentFrame ? currentFrame : rawFrame;
}

export function buildMeasureTimingTable(params: {
  measureIdx: number; startFrame: number; sampleRate: number; totalMeasures: number;
  measureTimeSigs: Record<number, string> | string[];
  measureBpms: number[] | Record<number, number> | undefined;
  measureBpmTransitions?: Record<number, string>;
  fallbackBpm: number; speedTrainerBpm?: number;
  targetNextMeasureIdx?: number | null;
}): MeasureTimingTable {
  const { measureIdx, startFrame, sampleRate, totalMeasures, measureTimeSigs, measureBpms, measureBpmTransitions, fallbackBpm, speedTrainerBpm, targetNextMeasureIdx } = params;
  const sr = sampleRate > 0 ? sampleRate : 48000;
  const timeSig = measureTimeSigs?.[measureIdx] || '4/4';
  const maxTicks = Math.max(1, getMaxTicks(timeSig as any));
  const tickOffsetsSec = new Float64Array(maxTicks + 1);
  const instantTickDurSec = new Float64Array(maxTicks);

  let accumSec = 0;
  tickOffsetsSec[0] = 0;
  for (let s = 0; s < maxTicks; s++) {
    const d = resolveMeasureStepTickDurSec(
      measureIdx, s, maxTicks, totalMeasures, measureBpms, measureBpmTransitions, fallbackBpm, speedTrainerBpm, targetNextMeasureIdx
    );
    instantTickDurSec[s] = d;
    accumSec += d;
    tickOffsetsSec[s + 1] = accumSec;
  }

  const startTimeSec = startFrame / sr;
  const endFrame = startFrame + Math.round(accumSec * sr);
  return { measureIdx, timeSig, maxTicks, startFrame, endFrame, startTimeSec, durationSec: accumSec, tickOffsetsSec, instantTickDurSec };
}

/**
 * Évalue la position musicale continue en ticks `[0, maxTicks]` à l'échantillon `frame`
 * dans une table de timing de mesure (compatible tempo plat, `ramp` et `bezier`).
 */
export function evaluateTimingTickAtFrame(
  timing: MeasureTimingTable,
  frame: number,
  sampleRate: number
): number {
  const sr = sampleRate > 0 ? sampleRate : 48000;
  const elapsedSec = (frame - timing.startFrame) / sr;
  if (elapsedSec <= 0) return 0;
  if (elapsedSec >= timing.durationSec) return timing.maxTicks;

  let lo = 0;
  let hi = timing.maxTicks;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1;
    if (timing.tickOffsetsSec[mid] <= elapsedSec) lo = mid;
    else hi = mid;
  }
  const t0 = timing.tickOffsetsSec[lo];
  const t1 = timing.tickOffsetsSec[lo + 1];
  const frac = Math.max(0, Math.min(1, (elapsedSec - t0) / Math.max(1e-9, t1 - t0)));
  return lo + frac;
}

/**
 * Calcule le `startFrame` virtuel d'une mesure sous un nouveau BPM tel que le tick musical
 * `anchorTick` reste verrouillé de façon continue `C⁰` sur `anchorFrame` avec `endFrame > anchorFrame`.
 */
export function computeReanchoredMeasureStartFrame(
  newTiming: MeasureTimingTable,
  anchorFrame: number,
  anchorTick: number,
  sampleRate: number
): number {
  const sr = sampleRate > 0 ? sampleRate : 48000;
  const clampedTick = Math.max(0, Math.min(newTiming.maxTicks, anchorTick));
  const lo = Math.min(Math.max(0, newTiming.maxTicks - 1), Math.floor(clampedTick));
  const frac = clampedTick - lo;
  const t0 = newTiming.tickOffsetsSec[lo];
  const t1 = newTiming.tickOffsetsSec[lo + 1];
  const elapsedSecAtAnchor = t0 + frac * (t1 - t0);
  const durFrames = Math.max(1, Math.round(newTiming.durationSec * sr));
  const rawStart = anchorFrame - Math.round(elapsedSecAtAnchor * sr);
  return rawStart + durFrames <= anchorFrame ? anchorFrame + 1 - durFrames : rawStart;
}
