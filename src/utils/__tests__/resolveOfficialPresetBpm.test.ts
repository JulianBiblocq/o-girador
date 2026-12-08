/**
 * Tests unitaires du résolveur pur `resolveOfficialPresetBpm` (Option A1).
 */
import assert from 'node:assert/strict';
import { isMeasureBpmsUniform, resolveOfficialPresetBpm } from '../resolveOfficialPresetBpm';

const makeAssign = (total: number, activeFrom: number, activeToInclusive: number): boolean[] =>
  Array.from({ length: total }, (_, idx) => idx >= activeFrom && idx <= activeToInclusive);

// Cas a) Intro percussive lente M1-M4 à 72 BPM + chant Puxador/Coro M5-M20 à 104 BPM => 104
const bpmsCaseA = [...Array(4).fill(72), ...Array(16).fill(104)];
const bpmsCaseASnapshot = [...bpmsCaseA];
const presetCaseA: any = {
  bpm: 72,
  totalMeasures: 20,
  measureBpms: bpmsCaseA,
  tracks: [
    { id: 1, instrumentIdx: 0, patterns: [{ id: 11, activeSteps: ['X'], measureAssignments: makeAssign(20, 0, 19) }] },
    { id: 10, instrumentIdx: 10, patterns: [{ id: 21, hasVocalAudio: true, measureAssignments: makeAssign(20, 4, 15) }] },
    { id: 11, instrumentIdx: 11, patterns: [{ id: 22, activeSteps: ['C'], measureAssignments: makeAssign(20, 12, 19) }] },
  ],
};
assert.equal(resolveOfficialPresetBpm(presetCaseA), 104);
assert.deepEqual(presetCaseA.measureBpms, bpmsCaseASnapshot, 'measureBpms ne doit jamais être muté');
assert.equal(isMeasureBpmsUniform(presetCaseA), false);

// Cas b) Intro vocale courte M1-M2 à 45 BPM + corps vocal M3-M16 à 62 BPM => 62
const presetCaseB: any = {
  bpm: 45,
  totalMeasures: 16,
  measureBpms: [...Array(2).fill(45), ...Array(14).fill(62)],
  tracks: [
    {
      id: 10,
      instrumentIdx: 10,
      patterns: [
        { id: 31, vocalMode: 'micro', measureAssignments: makeAssign(16, 0, 1) },
        { id: 32, vocalMode: 'micro', measureAssignments: makeAssign(16, 2, 15) },
      ],
    },
  ],
};
assert.equal(resolveOfficialPresetBpm(presetCaseB), 62);

// Cas c) Morceau instrumental sans voix M1-M2 à 60 BPM + M3-M12 à 92 BPM => 92
const presetCaseC: any = {
  bpm: 60,
  totalMeasures: 12,
  measureBpms: [...Array(2).fill(60), ...Array(10).fill(92)],
  tracks: [
    { id: 1, instrumentIdx: 0, patterns: [{ id: 41, activeSteps: ['X'], measureAssignments: makeAssign(12, 0, 11) }] },
    { id: 10, instrumentIdx: 10, patterns: [{ id: 42, activeSteps: [0, '0', '𝄽'], measureAssignments: makeAssign(12, 0, 1) }] },
  ],
};
assert.equal(resolveOfficialPresetBpm(presetCaseC), 92);

// Cas d) Dérive preset.bpm = 88 avec measureBpms uniformément à 92 => 92
const presetCaseD: any = {
  bpm: 88,
  totalMeasures: 8,
  measureBpms: Array(8).fill(92),
  tracks: [],
};
assert.equal(resolveOfficialPresetBpm(presetCaseD), 92);
assert.equal(isMeasureBpmsUniform(presetCaseD), true);

// Égalité stricte entre 2 tempos vocaux : priorité à preset.bpm, sinon section la plus tardive
const tiePreferPresetBpm: any = {
  bpm: 80,
  totalMeasures: 4,
  measureBpms: [80, 80, 96, 96],
  tracks: [
    { id: 10, instrumentIdx: 10, patterns: [{ id: 51, activeSteps: ['P'], measureAssignments: { '0': true, '1': true, '2': true, '3': true } }] },
  ],
};
assert.equal(resolveOfficialPresetBpm(tiePreferPresetBpm), 80);

const tiePreferLaterSection: any = {
  bpm: 75,
  totalMeasures: 4,
  measureBpms: [80, 80, 96, 96],
  tracks: [
    { id: 10, instrumentIdx: 10, patterns: [{ id: 52, activeSteps: ['P'], measureAssignments: makeAssign(4, 0, 3) }] },
  ],
};
assert.equal(resolveOfficialPresetBpm(tiePreferLaterSection), 96);

console.log('resolveOfficialPresetBpm.test.ts: ALL ASSERTIONS PASSED');
