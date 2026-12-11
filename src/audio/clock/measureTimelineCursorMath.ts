/**
 * measureTimelineCursorMath.ts — Construction O(1) du curseur visuel et des bornes audio
 * du temps courant (tempo constant et rampe BPM) sans allocation auxiliaire.
 */
import { MeasureSpanSlot, VisualTimelineCursor } from './measureTimelineTypes';

/** Retourne un curseur visuel invalide par défaut (zéro allocation auxiliaire). */
export function createEmptyVisualCursor(): VisualTimelineCursor {
  return {
    valid: false,
    isPreRoll: false,
    seqId: 0,
    measureIdx: 0,
    nextMeasureIdx: 0,
    hasNextMeasure: false,
    prevMeasureIdx: null,
    hasPrevMeasure: false,
    currTimeSig: '4/4',
    nextTimeSig: '4/4',
    prevTimeSig: '4/4',
    startAudioSec: 0,
    endAudioSec: 0,
    durationSec: 0,
    progressRatio: 0,
    stepIdx: 0,
    gridSteps: 16,
    tickIdx: 0,
    maxTicks: 96,
    beatsCount: 4,
    beatIdx: 0,
    currBeatAudioSec: 0,
    nextBeatAudioSec: 0,
    beatDurationSec: 0,
    iteration: 1,
    loopIteration: 1,
  };
}

/** Construit le curseur visuel et les bornes audio exactes du temps courant en O(1). */
export function buildVisualCursorFromSlot(s: MeasureSpanSlot, audibleSec: number): VisualTimelineCursor {
  const elapsed = Math.max(0, Math.max(s.clampFloorAudioSec, audibleSec) - s.startAudioSec);
  let ratio = 0;
  if (!s.isPreRoll && s.durationSec > 0) {
    if (!s.hasRamp) {
      ratio = elapsed / s.durationSec;
    } else if (elapsed >= s.durationSec) {
      ratio = 0.999999;
    } else {
      let lo = 0;
      let hi = s.maxTicks;
      while (lo + 1 < hi) {
        const mid = (lo + hi) >> 1;
        if (s.tickOffsetsSec[mid] <= elapsed) lo = mid;
        else hi = mid;
      }
      const tickSpan = Math.max(1e-6, s.tickOffsetsSec[lo + 1] - s.tickOffsetsSec[lo]);
      ratio = (lo + Math.min(1, (elapsed - s.tickOffsetsSec[lo]) / tickSpan)) / s.maxTicks;
    }
  }
  const p = Math.max(0, Math.min(0.999999, ratio));
  const safeBeats = Math.max(1, s.beatsCount);
  const beatIdx = Math.min(safeBeats - 1, Math.floor(p * safeBeats));

  let currBeatAudioSec = s.startAudioSec;
  let nextBeatAudioSec = s.endAudioSec;
  let beatDurationSec = s.durationSec > 0 ? Math.max(0.05, s.durationSec / safeBeats) : 0;

  if (!s.isPreRoll && s.durationSec > 0) {
    if (!s.hasRamp) {
      const uniformBeatSec = s.durationSec / safeBeats;
      currBeatAudioSec = s.startAudioSec + beatIdx * uniformBeatSec;
      nextBeatAudioSec = beatIdx === safeBeats - 1 ? s.endAudioSec : s.startAudioSec + (beatIdx + 1) * uniformBeatSec;
    } else {
      const ticksPerBeat = Math.round(s.maxTicks / safeBeats);
      const currBeatTick = Math.min(s.maxTicks, beatIdx * ticksPerBeat);
      const nextBeatTick = Math.min(s.maxTicks, (beatIdx + 1) * ticksPerBeat);
      currBeatAudioSec = s.startAudioSec + s.tickOffsetsSec[currBeatTick];
      nextBeatAudioSec = s.startAudioSec + s.tickOffsetsSec[nextBeatTick];
    }
    beatDurationSec = Math.max(0.05, nextBeatAudioSec - currBeatAudioSec);
  }

  return {
    valid: true,
    isPreRoll: s.isPreRoll,
    hasRamp: s.hasRamp,
    seqId: s.seqId,
    measureIdx: s.measureIdx,
    nextMeasureIdx: s.nextMeasureIdx,
    hasNextMeasure: s.hasNextMeasure,
    prevMeasureIdx: s.prevMeasureIdx,
    hasPrevMeasure: s.prevMeasureIdx !== null,
    currTimeSig: s.currTimeSig,
    nextTimeSig: s.nextTimeSig,
    prevTimeSig: s.prevTimeSig,
    startAudioSec: s.startAudioSec,
    clampFloorAudioSec: s.clampFloorAudioSec,
    endAudioSec: s.endAudioSec,
    durationSec: s.durationSec,
    progressRatio: p,
    stepIdx: Math.min(s.gridSteps - 1, Math.floor(p * s.gridSteps)),
    gridSteps: s.gridSteps,
    tickIdx: Math.min(s.maxTicks - 1, Math.floor(p * s.maxTicks)),
    maxTicks: s.maxTicks,
    beatsCount: s.beatsCount,
    beatIdx,
    currBeatAudioSec,
    nextBeatAudioSec,
    beatDurationSec,
    iteration: s.iteration,
    loopIteration: s.loopIteration,
  };
}
