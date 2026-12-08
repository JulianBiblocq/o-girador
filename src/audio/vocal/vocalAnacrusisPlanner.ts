/**
 * vocalAnacrusisPlanner.ts
 * Planification exacte de l'anticipation d'anacrouse sur transitions inter-BPM
 * et compensation d'offset buffer en départ tardif (< 200 L utiles).
 */
import { getRodaMeasureGeometry } from '../../utils/rodaTimeSigGeometry';
import { resolveEffectiveMeasureBpm } from '../../utils/vocal/vocalTempoCompatibility';

export interface MeasureSegmentDurationParams {
  measureIdx: number;
  fromTick: number;
  totalMeasures: number;
  measureBpms?: readonly number[] | null;
  measureTimeSigs?: Record<number, string> | readonly string[] | null;
  measureBpmTransitions?: Record<number, 'immediate' | 'ramp' | 'bezier'> | readonly ('immediate' | 'ramp' | 'bezier')[] | null;
  fallbackBpm: number;
  nextMeasureIdx: number | null;
  isSpeedTrainerActive?: boolean;
  speedTrainerBpm?: number;
}

export interface ExactTargetMeasureT1Params {
  currentMeasureIdx: number;
  stepIdx: number;
  stepTimeSec: number;
  targetStepsAhead: number;
  resolveNextMeasure: (measureIdx: number) => number | null;
  totalMeasures: number;
  measureBpms?: readonly number[] | null;
  measureTimeSigs?: Record<number, string> | readonly string[] | null;
  measureBpmTransitions?: Record<number, 'immediate' | 'ramp' | 'bezier'> | readonly ('immediate' | 'ramp' | 'bezier')[] | null;
  fallbackBpm: number;
  isSpeedTrainerActive?: boolean;
  speedTrainerBpm?: number;
}

export interface LateStartScheduleParams {
  targetMeasureT1Time: number;
  trimStartSec: number;
  trimEndSec: number;
  t1OffsetSec: number;
  playbackRate?: number;
  nudgeMs?: number;
  balancoOffsetSec?: number;
  minScheduleTime?: number;
}

export interface LateStartScheduleResult {
  playable: boolean;
  when: number;
  internalTrimStart: number;
  playDuration: number;
  expectedWhen: number;
  triggerOffsetSec: number;
  wasLateCompensated: boolean;
}

export interface InterBpmAnacrusisPlanParams {
  targetMeasureIdx: number;
  targetMeasureT1Time: number;
  targetMeasureBpm: number;
  clip: any;
  pattern: any;
  stepTimeSec: number;
  lookaheadWindowSec?: number;
  minScheduleTime?: number;
}

export interface InterBpmAnacrusisPlanResult {
  isClipAnacrusis: boolean;
  shouldSchedule: boolean;
  targetMeasureIdx: number;
  targetMeasureBpm: number;
  recordedBpm: number;
  playbackRate: number;
  triggerOffsetSec: number;
  expectedWhen: number;
  schedule: LateStartScheduleResult;
}

function readMeasureTimeSig(
  measureTimeSigs: Record<number, string> | readonly string[] | null | undefined,
  measureIdx: number
): string {
  if (!measureTimeSigs) return '4/4';
  if (Array.isArray(measureTimeSigs)) return measureTimeSigs[measureIdx] || '4/4';
  return (measureTimeSigs as Record<number, string>)[measureIdx] || '4/4';
}

function readTransition(
  transitions: Record<number, 'immediate' | 'ramp' | 'bezier'> | readonly ('immediate' | 'ramp' | 'bezier')[] | null | undefined,
  measureIdx: number
): 'immediate' | 'ramp' | 'bezier' {
  if (!transitions) return 'immediate';
  if (Array.isArray(transitions)) return transitions[measureIdx] || 'immediate';
  return (transitions as Record<number, 'immediate' | 'ramp' | 'bezier'>)[measureIdx] || 'immediate';
}

/**
 * Calcule la durée exacte des ticks restants `[fromTick .. totalTicks)` d'une mesure
 * en utilisant exclusivement le tempo (et la rampe éventuelle) de cette mesure.
 */
export function computeMeasureSegmentDurationSec(p: MeasureSegmentDurationParams): number {
  const totalM = Math.max(1, p.totalMeasures || 1);
  const sig = readMeasureTimeSig(p.measureTimeSigs, p.measureIdx);
  const totalTicks = Math.max(1, getRodaMeasureGeometry(sig).maxTicks);
  const safeFrom = Math.max(0, Math.min(totalTicks, p.fromTick));
  if (safeFrom >= totalTicks) return 0;

  const b0 = p.isSpeedTrainerActive && p.speedTrainerBpm && p.speedTrainerBpm > 0
    ? p.speedTrainerBpm
    : resolveEffectiveMeasureBpm(p.measureIdx, p.measureBpms, p.fallbackBpm);

  const trans = readTransition(p.measureBpmTransitions, p.measureIdx);
  const canRamp =
    !p.isSpeedTrainerActive &&
    trans !== 'immediate' &&
    p.nextMeasureIdx !== null &&
    p.measureIdx < totalM - 1;
  const b1 = canRamp
    ? resolveEffectiveMeasureBpm(p.nextMeasureIdx!, p.measureBpms, p.fallbackBpm)
    : b0;

  if (!canRamp || Math.abs(b1 - b0) < 0.05) {
    return ((totalTicks - safeFrom) * 2.5) / Math.max(1, b0);
  }

  let acc = 0;
  for (let k = safeFrom; k < totalTicks; k++) {
    const r = k / totalTicks;
    const sr = trans === 'bezier' ? r * r * (3 - 2 * r) : r;
    acc += 2.5 / Math.max(1, b0 + (b1 - b0) * sr);
  }
  return acc;
}

/**
 * Calcule l'instant AudioContext exact du Temps 1 d'une mesure cible située à
 * `targetStepsAhead` mesures de la mesure en cours, en intégrant chaque mesure avec son propre BPM.
 */
export function computeExactTargetMeasureT1Time(
  p: ExactTargetMeasureT1Params
): { targetMeasureIdx: number; targetMeasureT1Time: number } | null {
  if (p.targetStepsAhead <= 0) {
    return { targetMeasureIdx: p.currentMeasureIdx, targetMeasureT1Time: p.stepTimeSec };
  }

  let cursorM: number | null = p.currentMeasureIdx;
  let nextM = p.resolveNextMeasure(cursorM);
  if (nextM === null) return null;

  let accSec = p.stepTimeSec + computeMeasureSegmentDurationSec({
    measureIdx: cursorM,
    fromTick: p.stepIdx,
    totalMeasures: p.totalMeasures,
    measureBpms: p.measureBpms,
    measureTimeSigs: p.measureTimeSigs,
    measureBpmTransitions: p.measureBpmTransitions,
    fallbackBpm: p.fallbackBpm,
    nextMeasureIdx: nextM,
    isSpeedTrainerActive: p.isSpeedTrainerActive,
    speedTrainerBpm: p.speedTrainerBpm,
  });

  cursorM = nextM;
  for (let step = 1; step < p.targetStepsAhead; step++) {
    nextM = p.resolveNextMeasure(cursorM);
    if (nextM === null) return null;
    accSec += computeMeasureSegmentDurationSec({
      measureIdx: cursorM,
      fromTick: 0,
      totalMeasures: p.totalMeasures,
      measureBpms: p.measureBpms,
      measureTimeSigs: p.measureTimeSigs,
      measureBpmTransitions: p.measureBpmTransitions,
      fallbackBpm: p.fallbackBpm,
      nextMeasureIdx: nextM,
      isSpeedTrainerActive: p.isSpeedTrainerActive,
      speedTrainerBpm: p.speedTrainerBpm,
    });
    cursorM = nextM;
  }

  return { targetMeasureIdx: cursorM, targetMeasureT1Time: accSec };
}

/**
 * Compense un départ tardif (`expectedWhen < minScheduleTime`) en avançant l'offset
 * de lecture du buffer afin que le Temps 1 vocal reste verrouillé à 0,0 ms sur `targetMeasureT1Time`.
 */
export function computeLateStartCompensatedSchedule(p: LateStartScheduleParams): LateStartScheduleResult {
  const safeRate = p.playbackRate && p.playbackRate > 0 ? p.playbackRate : 1;
  const triggerOffsetSec = (p.trimStartSec - p.t1OffsetSec) / safeRate;
  const expectedWhen =
    p.targetMeasureT1Time +
    triggerOffsetSec +
    (p.nudgeMs ?? 0) / 1000 +
    (p.balancoOffsetSec ?? 0);
  const minTime = p.minScheduleTime ?? 0;

  if (expectedWhen >= minTime) {
    return {
      playable: true,
      when: expectedWhen,
      internalTrimStart: p.trimStartSec,
      playDuration: Math.max(0.05, p.trimEndSec - p.trimStartSec),
      expectedWhen,
      triggerOffsetSec,
      wasLateCompensated: false,
    };
  }

  const lateSec = minTime - expectedWhen;
  const internalTrimStart = p.trimStartSec + lateSec * safeRate;
  const remainingDuration = p.trimEndSec - internalTrimStart;
  if (remainingDuration <= 0.01) {
    return {
      playable: false,
      when: minTime,
      internalTrimStart,
      playDuration: 0,
      expectedWhen,
      triggerOffsetSec,
      wasLateCompensated: true,
    };
  }

  return {
    playable: true,
    when: minTime,
    internalTrimStart,
    playDuration: remainingDuration,
    expectedWhen,
    triggerOffsetSec,
    wasLateCompensated: true,
  };
}

/**
 * Planifie l'anticipation d'anacrouse exclusivement à partir du BPM cible `targetMeasureBpm`
 * et de l'horizon temporel réel `expectedWhen <= stepTimeSec + lookaheadWindowSec`.
 */
export function planInterBpmAnacrusisSchedule(p: InterBpmAnacrusisPlanParams): InterBpmAnacrusisPlanResult {
  const clip = p.clip;
  const safeTargetBpm = p.targetMeasureBpm > 0 ? p.targetMeasureBpm : 88;
  const recordedBpm = Number(
    clip?.recordedBpm || clip?.sampleBpm || clip?.baseBpm || p.pattern?.vocalBaseBpm || safeTargetBpm
  );
  const safeRecordedBpm = recordedBpm > 0 ? recordedBpm : safeTargetBpm;
  const playbackRate = safeTargetBpm / safeRecordedBpm;

  const trimStartSec = Math.max(0, Number(clip?.trimStartSec ?? 0));
  const rawT1 = clip?.t1OffsetSec !== undefined ? Number(clip.t1OffsetSec) : undefined;
  const rawStartOffset = clip?.startOffsetSec !== undefined ? Number(clip.startOffsetSec) : undefined;

  let startOffsetInRecordedSec = 0;
  if (rawT1 !== undefined && (Math.abs(trimStartSec - rawT1) > 1e-4 || rawStartOffset === undefined)) {
    startOffsetInRecordedSec = trimStartSec - rawT1;
  } else if (rawStartOffset !== undefined) {
    startOffsetInRecordedSec = rawStartOffset;
  } else if (clip?.anacrusisSec !== undefined) {
    startOffsetInRecordedSec = -Number(clip.anacrusisSec);
  } else if (clip?.anacrusisBeats !== undefined) {
    startOffsetInRecordedSec = -(Number(clip.anacrusisBeats) * (60 / safeRecordedBpm));
  }

  const t1OffsetSec = trimStartSec - startOffsetInRecordedSec;
  const triggerOffsetSec = startOffsetInRecordedSec / playbackRate;
  const isClipAnacrusis = triggerOffsetSec < -0.02 || Boolean((clip?.anacrusisBeats || 0) > 0.02);
  const trimEndSec = Number(clip?.trimEndSec) > trimStartSec ? Number(clip.trimEndSec) : trimStartSec + 8;
  const nudgeMs = Number(clip?.nudgeMs ?? p.pattern?.vocalNudge ?? 0);

  const schedule = computeLateStartCompensatedSchedule({
    targetMeasureT1Time: p.targetMeasureT1Time,
    trimStartSec,
    trimEndSec,
    t1OffsetSec,
    playbackRate,
    nudgeMs,
    balancoOffsetSec: 0,
    minScheduleTime: p.minScheduleTime ?? 0,
  });

  const lookahead = p.lookaheadWindowSec ?? 0.35;
  const shouldSchedule = isClipAnacrusis && schedule.playable && schedule.expectedWhen <= p.stepTimeSec + lookahead;

  return {
    isClipAnacrusis,
    shouldSchedule,
    targetMeasureIdx: p.targetMeasureIdx,
    targetMeasureBpm: safeTargetBpm,
    recordedBpm: safeRecordedBpm,
    playbackRate,
    triggerOffsetSec,
    expectedWhen: schedule.expectedWhen,
    schedule,
  };
}
