/**
 * O Girador - Core Vocal Phrase Block Definitions & Calculations
 * Aligné sur `getRodaMeasureGeometry` (`4/4`, `3/4`, `6/8`, `12/8`) et `track.patternOverrides`.
 */
import { getRodaMeasureGeometry } from '../rodaTimeSigCore';

export interface PhraseBlockPatternLike {
  id?: number | string;
  steps?: number;
  timeSignature?: string;
  measureAssignments?: { [idx: number]: boolean | undefined } | null;
  beatResolutions?: number[];
}

export interface PhraseBlockInfo {
  span: number;
  blockStartMeasure: number;
  relIdx: number;
  isBlockStart: boolean;
  stepsPerMeasure: number;
  cellsPerMeasure: number;
  stepOffset: number;
}

export function getPatternStepsPerMeasure(
  pattern: PhraseBlockPatternLike,
  beatsPerMeasure: number,
  timeSig?: string
): number {
  const sig = timeSig || pattern.timeSignature;
  const geom = sig ? getRodaMeasureGeometry(sig) : null;
  const beats = geom ? geom.beatsCount : Math.max(1, Math.round(beatsPerMeasure) || 4);
  const defaultSub = geom ? geom.defaultSubdivisions : 4;
  const res = pattern.beatResolutions;
  if (Array.isArray(res) && res.length >= beats) {
    let sum = 0;
    for (let b = 0; b < beats; b++) sum += res[b] > 0 ? res[b] : defaultSub;
    return sum;
  }
  return geom ? geom.defaultSteps : beats * defaultSub;
}

export function buildInfo(
  pattern: PhraseBlockPatternLike,
  spm: number,
  span: number,
  relIdx: number,
  blockStartMeasure: number
): PhraseBlockInfo {
  return {
    span,
    blockStartMeasure,
    relIdx,
    isBlockStart: relIdx === 0,
    stepsPerMeasure: spm,
    cellsPerMeasure: span > 1 ? spm : (pattern.steps || spm),
    stepOffset: relIdx * spm,
  };
}

export function getSpan(pattern: PhraseBlockPatternLike, spm: number): number {
  return Math.max(1, Math.round((pattern.steps || spm) / spm));
}

function isSamePatternAtMeasure(
  pattern: PhraseBlockPatternLike,
  measureIdx: number,
  patternOverrides?: Record<number, number | null> | null
): boolean {
  if (patternOverrides && patternOverrides[measureIdx] !== undefined) {
    const overrideId = patternOverrides[measureIdx];
    return overrideId !== null && String(overrideId) === String(pattern.id);
  }
  return Boolean(pattern.measureAssignments?.[measureIdx]);
}

export function getPhraseBlockInfo(
  pattern: PhraseBlockPatternLike,
  measureIdx: number,
  beatsPerMeasure: number,
  timeSig?: string,
  patternOverrides?: Record<number, number | null> | null
): PhraseBlockInfo {
  const spm = getPatternStepsPerMeasure(pattern, beatsPerMeasure, timeSig);
  const span = getSpan(pattern, spm);
  if (span === 1) return buildInfo(pattern, spm, 1, 0, measureIdx);

  let startM = measureIdx;
  while (startM > 0 && isSamePatternAtMeasure(pattern, startM - 1, patternOverrides)) startM--;
  const relIdx = (measureIdx - startM) % span;
  return buildInfo(pattern, spm, span, relIdx, measureIdx - relIdx);
}
