/**
 * measureTimelineTypes.ts — Interfaces typées de `MeasureTimeline` (< 90 lignes).
 */

export interface EffectiveBpmInput {
  measureIdx: number;
  totalMeasures: number;
  fallbackBpm: number;
  measureBpms?: number[] | Record<number, number>;
  isSpeedTrainerActive?: boolean;
  speedTrainerBpm?: number;
}

export interface MeasureSpanRecordInput {
  seqId: number;
  measureIdx: number;
  nextMeasureIdx: number | null;
  startAudioSec: number;
  clampFloorAudioSec?: number;
  isPreRoll?: boolean;
  preRollDurationSec?: number;
  totalMeasures: number;
  fallbackBpm: number;
  measureTimeSigs?: Record<number, string> | string[];
  measureBpms?: number[] | Record<number, number>;
  measureBpmTransitions?: Record<number, string> | string[];
  isSpeedTrainerActive?: boolean;
  speedTrainerBpm?: number;
  tracks?: any[];
  soloPatternPlayId?: number | null;
  iteration?: number;
  loopIteration?: number;
}

export interface MeasureSpanSlot {
  active: boolean;
  isProjected: boolean;
  isPreRoll: boolean;
  hasNextMeasure: boolean;
  seqId: number;
  measureIdx: number;
  nextMeasureIdx: number;
  prevMeasureIdx: number | null;
  currTimeSig: string;
  nextTimeSig: string;
  prevTimeSig: string;
  startAudioSec: number;
  endAudioSec: number;
  clampFloorAudioSec: number;
  durationSec: number;
  maxTicks: number;
  beatsCount: number;
  gridSteps: number;
  iteration: number;
  loopIteration: number;
  hasRamp: boolean;
  tickOffsetsSec: Float64Array;
}

export interface VisualTimelineCursor {
  valid: boolean;
  isPreRoll: boolean;
  hasRamp?: boolean;
  seqId: number;
  measureIdx: number;
  nextMeasureIdx: number;
  hasNextMeasure: boolean;
  prevMeasureIdx: number | null;
  hasPrevMeasure: boolean;
  currTimeSig: string;
  nextTimeSig: string;
  prevTimeSig: string;
  startAudioSec: number;
  clampFloorAudioSec?: number;
  endAudioSec?: number;
  durationSec: number;
  progressRatio: number;
  stepIdx: number;
  gridSteps: number;
  tickIdx: number;
  maxTicks: number;
  beatsCount: number;
  beatIdx: number;
  currBeatAudioSec: number;
  nextBeatAudioSec: number;
  beatDurationSec: number;
  iteration: number;
  loopIteration: number;
}
