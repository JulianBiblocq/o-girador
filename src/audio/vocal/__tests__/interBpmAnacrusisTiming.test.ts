/**
 * interBpmAnacrusisTiming.test.ts
 * Tests unitaires Lot 9c (Chantier 3.4) :
 * - Anticipation exacte d'anacrouse sur transitions inter-BPM (60 -> 110 BPM et 120 -> 60 BPM, multi-mesures M-2 -> M).
 * - Intégration exacte avec rampe BPM sur M1.
 * - Compensation d'offset en départ tardif : T1 vocal verrouillé à 0,0 ms sur targetMeasureT1Time.
 */
import assert from 'node:assert/strict';
import {
  computeExactTargetMeasureT1Time,
  computeLateStartCompensatedSchedule,
  planInterBpmAnacrusisSchedule,
} from '../vocalAnacrusisPlanner';

// Cas 1 : M1 à 60 BPM (4/4 = 4.0 s), M2 à 110 BPM.
// À mi-mesure de M1 (tick 48 sur 96, t = 10.0 s), il reste exactement 2.0 s dans M1 à 60 BPM => M2 T1 = 12.0 s.
// Clip enregistré à 55 BPM avec anacrouse de 1.1 s (t1OffsetSec = 1.5, trimStartSec = 0.4, startOffsetSec = -1.1).
// Sur M2 (110 BPM), playbackRate = 110 / 55 = 2.0 => triggerOffsetSec = -1.1 / 2.0 = -0.55 s => expectedWhen = 11.45 s.
const t1Case1 = computeExactTargetMeasureT1Time({
  currentMeasureIdx: 0,
  stepIdx: 48,
  stepTimeSec: 10.0,
  targetStepsAhead: 1,
  resolveNextMeasure: (m) => m + 1,
  totalMeasures: 4,
  measureBpms: [60, 110, 110, 110],
  measureTimeSigs: ['4/4', '4/4', '4/4', '4/4'],
  measureBpmTransitions: ['immediate', 'immediate', 'immediate', 'immediate'],
  fallbackBpm: 60,
});
assert.ok(t1Case1);
assert.equal(t1Case1.targetMeasureIdx, 1);
assert.ok(Math.abs(t1Case1.targetMeasureT1Time - 12.0) < 1e-9);

const planCase1 = planInterBpmAnacrusisSchedule({
  targetMeasureIdx: 1,
  targetMeasureT1Time: t1Case1.targetMeasureT1Time,
  targetMeasureBpm: 110,
  clip: { recordedBpm: 55, trimStartSec: 0.4, t1OffsetSec: 1.5, trimEndSec: 4.5, nudgeMs: 0 },
  pattern: { vocalBaseBpm: 55 },
  stepTimeSec: 10.0,
  lookaheadWindowSec: 0.35,
});
assert.equal(planCase1.playbackRate, 2.0);
assert.ok(Math.abs(planCase1.triggerOffsetSec - (-0.55)) < 1e-9);
assert.ok(Math.abs(planCase1.expectedWhen - 11.45) < 1e-9);
assert.equal(planCase1.shouldSchedule, false, 'À t=10.0 s, expectedWhen=11.45 s est hors fenêtre 0.35 s');

const planCase1Ready = planInterBpmAnacrusisSchedule({
  targetMeasureIdx: 1,
  targetMeasureT1Time: t1Case1.targetMeasureT1Time,
  targetMeasureBpm: 110,
  clip: { recordedBpm: 55, trimStartSec: 0.4, t1OffsetSec: 1.5, trimEndSec: 4.5, nudgeMs: 0 },
  pattern: { vocalBaseBpm: 55 },
  stepTimeSec: 11.2,
  lookaheadWindowSec: 0.35,
});
assert.equal(planCase1Ready.shouldSchedule, true, 'À t=11.2 s, expectedWhen=11.45 s entre dans la fenêtre 0.35 s');

// Cas 2 : M1 à 120 BPM (2.0 s), M2 à 120 BPM (2.0 s), M3 à 60 BPM avec anacrouse longue de 2.6 s (recordedBpm = 60).
// Au tout début de M1 (tick 0, t = 5.0 s), M3 T1 = 5.0 + 2.0 + 2.0 = 9.0 s, expectedWhen = 9.0 - 2.6 = 6.4 s (tombe pendant M1 !).
const t1Case2 = computeExactTargetMeasureT1Time({
  currentMeasureIdx: 0,
  stepIdx: 0,
  stepTimeSec: 5.0,
  targetStepsAhead: 2,
  resolveNextMeasure: (m) => m + 1,
  totalMeasures: 4,
  measureBpms: [120, 120, 60, 60],
  measureTimeSigs: ['4/4', '4/4', '4/4', '4/4'],
  measureBpmTransitions: ['immediate', 'immediate', 'immediate', 'immediate'],
  fallbackBpm: 120,
});
assert.ok(t1Case2);
assert.equal(t1Case2.targetMeasureIdx, 2);
assert.ok(Math.abs(t1Case2.targetMeasureT1Time - 9.0) < 1e-9);

const planCase2AtTick72 = planInterBpmAnacrusisSchedule({
  targetMeasureIdx: 2,
  targetMeasureT1Time: t1Case2.targetMeasureT1Time,
  targetMeasureBpm: 60,
  clip: { recordedBpm: 60, trimStartSec: 0.2, t1OffsetSec: 2.8, trimEndSec: 6.0, nudgeMs: 0 },
  pattern: { vocalBaseBpm: 60 },
  stepTimeSec: 6.1,
  lookaheadWindowSec: 0.35,
});
assert.equal(planCase2AtTick72.playbackRate, 1.0);
assert.ok(Math.abs(planCase2AtTick72.expectedWhen - 6.4) < 1e-9);
assert.equal(planCase2AtTick72.shouldSchedule, true, 'Anacrouse de M3 déclenchée dès M1 sans blocage isSecondHalf');

// Cas 3 : Rampe BPM sur M1 (60 -> 120 BPM) avec durée exacte tick-par-tick
const t1Ramp = computeExactTargetMeasureT1Time({
  currentMeasureIdx: 0,
  stepIdx: 0,
  stepTimeSec: 0,
  targetStepsAhead: 1,
  resolveNextMeasure: (m) => m + 1,
  totalMeasures: 2,
  measureBpms: [60, 120],
  measureTimeSigs: ['4/4', '4/4'],
  measureBpmTransitions: ['ramp', 'immediate'],
  fallbackBpm: 60,
});
assert.ok(t1Ramp);
let expectedRampDur = 0;
for (let k = 0; k < 96; k++) expectedRampDur += 2.5 / (60 + 60 * (k / 96));
assert.ok(Math.abs(t1Ramp.targetMeasureT1Time - expectedRampDur) < 1e-9);

// Cas 4 : Compensation d'offset en départ tardif => T1 verrouillé à 0,0 ms sur targetMeasureT1Time
const targetT1 = 12.0;
const trimStartSec = 0.2;
const t1OffsetSec = 1.4;
const trimEndSec = 4.2;
const playbackRate = 1.25;
const minScheduleTime = 11.40; // expectedWhen = 12.0 + (0.2 - 1.4) / 1.25 = 11.04 < 11.40
const comp = computeLateStartCompensatedSchedule({
  targetMeasureT1Time: targetT1,
  trimStartSec,
  trimEndSec,
  t1OffsetSec,
  playbackRate,
  nudgeMs: 0,
  balancoOffsetSec: 0,
  minScheduleTime,
});
assert.equal(comp.playable, true);
assert.equal(comp.wasLateCompensated, true);
assert.equal(comp.when, minScheduleTime);
const reconstructedT1 = comp.when + (t1OffsetSec - comp.internalTrimStart) / playbackRate;
assert.ok(Math.abs(reconstructedT1 - targetT1) < 1e-9, `T1 doit rester verrouillé à 0,0 ms (obtenu ${reconstructedT1})`);
assert.ok(Math.abs(comp.playDuration - (trimEndSec - comp.internalTrimStart)) < 1e-9);

console.log('interBpmAnacrusisTiming.test.ts: ALL ASSERTIONS PASSED');
