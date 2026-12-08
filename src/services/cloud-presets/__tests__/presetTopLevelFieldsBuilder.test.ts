/**
 * Tests unitaires de normalisation avant sauvegarde et construction des champs racine `/presets/{presetId}`.
 */
import assert from 'node:assert/strict';
import {
  buildPresetTopLevelFields,
  preparePresetForCloudSave,
  resolvePresetTonalitySnapshot,
} from '../presetTopLevelFieldsBuilder';

// 1. Distinction packTranspositionSemitones (+2) vs transpositionSemitones (+3) et troupeKey
const vocalPreset: any = {
  bpm: 88,
  totalMeasures: 8,
  measureBpms: Array(8).fill(92),
  vocalTransposeSteps: 3,
  tracks: [{ id: 10, instrumentIdx: 10, patterns: [{ id: 1, hasVocalAudio: true, measureAssignments: Array(8).fill(true) }] }],
  metadata: {
    toada: 'Estrela Dalva',
    toadaPackId: 'pack_01',
    toadaDocId: 'doc_01',
    sungKey: 'Do Majeur',
    packTranspositionSemitones: 2,
    transpositionSemitones: 3,
  },
};
const snap = resolvePresetTonalitySnapshot(vocalPreset);
assert.equal(snap.packTransposition, 2);
assert.equal(snap.totalTransposition, 3);
assert.equal(snap.troupeKey, 'Mib Majeur');

// Chant rythme seul sans tonalité : aucune chaîne vide ni undefined écrite
const rhythmOnlySnap = resolvePresetTonalitySnapshot({ vocalTransposeSteps: 0, metadata: { toadaPackId: 'pack_r' } as any });
assert.equal(rhythmOnlySnap.troupeKey, undefined);

// 2. preparePresetForCloudSave : réaligne bpm si uniforme, préserve multi-tempo
const { presetToSave: uniformSaved, officialBpm: uniformBpm } = preparePresetForCloudSave(vocalPreset, false);
assert.equal(uniformBpm, 92);
assert.equal(uniformSaved.bpm, 92);
assert.equal(uniformSaved.metadata?.officialBpm, 92);
assert.equal(uniformSaved.metadata?.packTranspositionSemitones, 2);
assert.equal(uniformSaved.metadata?.transpositionSemitones, 3);
assert.equal(uniformSaved.metadata?.troupeKey, 'Mib Majeur');

const multiTempoPreset: any = {
  ...vocalPreset,
  bpm: 72,
  measureBpms: [72, 72, 104, 104, 104, 104, 104, 104],
};
const { presetToSave: multiSaved, officialBpm: multiBpm } = preparePresetForCloudSave(multiTempoPreset, false);
assert.equal(multiBpm, 104);
assert.equal(multiSaved.bpm, 72, 'En multi-tempo, preset.bpm reste intact pour audioPresetApplier');
assert.deepEqual(multiSaved.measureBpms, multiTempoPreset.measureBpms);
assert.equal(multiSaved.metadata?.officialBpm, 104);

// 3. Champs top-level sur /presets/{presetId} + nettoyage sans Toada
const topWithToada = buildPresetTopLevelFields(uniformSaved, { isMergeUpdate: true });
assert.deepEqual(topWithToada, {
  bpm: 92,
  toadaPackId: 'pack_01',
  toadaDocId: 'doc_01',
  sungKey: 'Do Majeur',
  troupeKey: 'Mib Majeur',
  transpositionSemitones: 3,
});

const sentinel = { __delete: true };
const topWithoutToadaMerge = buildPresetTopLevelFields(
  { bpm: 90, metadata: { toada: 'Instrumentale' } as any },
  { isMergeUpdate: true, deleteSentinel: sentinel }
);
assert.deepEqual(topWithoutToadaMerge, {
  bpm: 90,
  toadaPackId: sentinel,
  toadaDocId: sentinel,
  sungKey: sentinel,
  troupeKey: sentinel,
  transpositionSemitones: sentinel,
});
assert.deepEqual(buildPresetTopLevelFields({ bpm: 90 }, { isMergeUpdate: false }), { bpm: 90 });

console.log('presetTopLevelFieldsBuilder.test.ts: ALL ASSERTIONS PASSED');
