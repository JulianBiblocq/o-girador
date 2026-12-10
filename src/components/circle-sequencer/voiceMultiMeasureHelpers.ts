/**
 * voiceMultiMeasureHelpers.ts — Calcul indépendant par voix de l'offset multi-mesures (`0..15` / `16..31`)
 * et des frontières de bloc (`nextIsBlockStart`, `prevIsBlockEnd`) pour la couronne `Bus Toada`.
 */
import type { Pattern, TrackGroup } from '../../types';
import {
  computeMeasurePatternStepOffset,
  getNominalPatternBarSteps,
} from '../../utils/multiMeasureStepOffsetHelper';
import { resolvePatternForMeasure } from './measurePatternHelpers';

export interface VoiceMeasureWindowMeta {
  stepOffset: number;
  nextIsBlockStart: boolean;
  prevIsBlockEnd: boolean;
}

export function computeVoicePatternStepOffset(
  track: TrackGroup | undefined,
  pattern: Pattern | null,
  measureIdx: number,
  effectiveStepCount: number,
  soloPlayId: number | null | undefined
): number {
  if (!track || !pattern || measureIdx < 0) return 0;
  if (soloPlayId !== undefined && soloPlayId !== null) return 0;
  const samePatternPred = (m: number) => resolvePatternForMeasure(track, m, null)?.id === pattern.id;
  return computeMeasurePatternStepOffset(pattern, effectiveStepCount, measureIdx, samePatternPred);
}

export function resolveVoiceMeasureWindowMeta(params: {
  track: TrackGroup | undefined;
  currPattern: Pattern | null;
  nextPattern: Pattern | null;
  prevPattern: Pattern | null;
  measureIdx: number;
  nextMeasureIdx: number | null;
  prevMeasureIdx: number | null;
  effectiveStepCount: number;
  soloPlayId: number | null | undefined;
}): VoiceMeasureWindowMeta {
  const {
    track,
    currPattern,
    nextPattern,
    prevPattern,
    measureIdx,
    nextMeasureIdx,
    prevMeasureIdx,
    effectiveStepCount,
    soloPlayId,
  } = params;

  const isSolo = soloPlayId !== undefined && soloPlayId !== null;
  const stepOffset = computeVoicePatternStepOffset(track, currPattern, measureIdx, effectiveStepCount, soloPlayId);

  let nextIsBlockStart = false;
  if (nextPattern && nextMeasureIdx !== null && nextMeasureIdx >= 0) {
    if (isSolo) {
      nextIsBlockStart = true;
    } else {
      const nextOffset = computeVoicePatternStepOffset(track, nextPattern, nextMeasureIdx, effectiveStepCount, soloPlayId);
      nextIsBlockStart = nextOffset === 0;
    }
  }

  let prevIsBlockEnd = false;
  if (prevPattern && prevMeasureIdx !== null && prevMeasureIdx >= 0) {
    if (isSolo) {
      prevIsBlockEnd = true;
    } else {
      const prevOffset = computeVoicePatternStepOffset(track, prevPattern, prevMeasureIdx, effectiveStepCount, soloPlayId);
      const { nominalBarSteps, spanMeasures } = getNominalPatternBarSteps(prevPattern, effectiveStepCount);
      prevIsBlockEnd = spanMeasures <= 1 || prevOffset >= (spanMeasures - 1) * nominalBarSteps;
    }
  }

  return { stepOffset, nextIsBlockStart, prevIsBlockEnd };
}
