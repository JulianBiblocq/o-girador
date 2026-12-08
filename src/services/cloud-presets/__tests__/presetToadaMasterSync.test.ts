/**
 * Tests unitaires Lot 1 : propagation Toada Master (Option B1) vers `/toada_packs` et `/documents`,
 * gardes strictes et absence d'écriture Cloud en direct au clic de transposition.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { preparePresetForCloudSave } from '../presetTopLevelFieldsBuilder';
import { syncPresetMasterToToadaCloud } from '../presetToadaMasterSync';
import { applyVocalTransposeStepsState } from '../../../stores/helpers/projectVocalTransposeHelper';

(async () => {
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
  const { presetToSave: uniformSaved } = preparePresetForCloudSave(vocalPreset, false);

  const calls: Array<{ op: string; id: string; payload?: any }> = [];
  const makeAdapter = (failDoc = false) => ({
    async readPack(id: string) {
      calls.push({ op: 'readPack', id });
      return {
        documentId: 'doc_from_pack',
        packTranspositionSemitones: 2,
        patterns: [{ id: 'p1' }],
        project: { bpm: 88 },
        metadata: { bpm: 88 },
        toadaMeta: { id: 'doc_from_pack', bpmDefaut: 88 },
      };
    },
    async updatePack(id: string, payload: any) {
      calls.push({ op: 'updatePack', id, payload });
    },
    async updateDocument(id: string, payload: any) {
      if (failDoc) throw new Error('Permission denied on /documents');
      calls.push({ op: 'updateDocument', id, payload });
    },
    async updatePresetDocId(id: string, toadaDocId: string) {
      calls.push({ op: 'updatePresetDocId', id, payload: { toadaDocId } });
    },
  });

  // 1. Gardes strictes (isDraft & droits Mestre)
  const draftRes = await syncPresetMasterToToadaCloud({
    presetId: 'preset_1', presetData: uniformSaved, isDraft: true, canPropagateMaster: true, firestoreAdapter: makeAdapter(),
  });
  assert.equal(draftRes.synced, false);
  assert.equal(calls.length, 0, 'isDraft: true => 0 écriture');

  const noRightRes = await syncPresetMasterToToadaCloud({
    presetId: 'preset_1', presetData: uniformSaved, isDraft: false, canPropagateMaster: false, firestoreAdapter: makeAdapter(),
  });
  assert.equal(noRightRes.synced, false);
  assert.equal(calls.length, 0, 'Sans droit Mestre/Admin => 0 écriture');

  // 2. Synchronisation complète vers /toada_packs + /documents (Organizador)
  const fullRes = await syncPresetMasterToToadaCloud({
    presetId: 'preset_1', presetData: uniformSaved, isDraft: false, canPropagateMaster: true, firestoreAdapter: makeAdapter(false),
  });
  assert.equal(fullRes.synced, true);
  assert.equal(fullRes.documentSynced, true);
  assert.equal(fullRes.resolvedDocId, 'doc_01');
  const docUpdate = calls.find((c) => c.op === 'updateDocument')?.payload;
  assert.equal(docUpdate.bpmDefaut, 92);
  assert.equal(docUpdate.bpm, 92);
  assert.equal(docUpdate.lienSequenceurId, 'preset_1');
  assert.equal(docUpdate.tonaliteDefaut, 'Mib Majeur');
  assert.equal(docUpdate.transpositionSemitones, 3);

  // 3. Backfill toadaDocId + tolérance non-bloquante si /documents échoue
  calls.length = 0;
  const presetMissingDocId: any = { ...uniformSaved, metadata: { ...uniformSaved.metadata, toadaDocId: undefined } };
  const syncRes = await syncPresetMasterToToadaCloud({
    presetId: 'preset_1', presetData: presetMissingDocId, isDraft: false, canPropagateMaster: true, firestoreAdapter: makeAdapter(true),
  });
  assert.equal(syncRes.synced, true);
  assert.equal(syncRes.resolvedDocId, 'doc_from_pack');
  assert.equal(syncRes.documentSynced, false, 'Erreur /documents ne doit pas faire échouer la sync');
  const packUpdate = calls.find((c) => c.op === 'updatePack')?.payload;
  assert.equal(packUpdate.bpm, 92);
  assert.equal(packUpdate.transpositionSemitones, 3);
  assert.equal(packUpdate.troupeKey, 'Mib Majeur');
  assert.equal(packUpdate['toadaMeta.bpmDefaut'], 92);
  assert.equal(packUpdate['toadaMeta.tonaliteDefaut'], 'Mib Majeur');
  assert.equal('patterns' in packUpdate, false, 'Ne jamais réécrire patterns');
  assert.equal('packTranspositionSemitones' in packUpdate, false, 'Ne jamais écraser packTranspositionSemitones');
  assert.equal(calls.some((c) => c.op === 'updatePresetDocId' && c.payload.toadaDocId === 'doc_from_pack'), true);

  // 4. Aucune écriture Cloud au clic de transposition dans projectVocalTransposeHelper.ts
  const helperSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/stores/helpers/projectVocalTransposeHelper.ts'), 'utf8');
  assert.equal(helperSrc.includes('syncCloudToadaTransposition'), false, 'Zéro appel Cloud live dans projectVocalTransposeHelper');
  let localState: any = { vocalTransposeSteps: 2, metadata: { toadaPackId: 'pack_01', sungKey: 'Do Majeur', packTranspositionSemitones: 2 } };
  applyVocalTransposeStepsState(
    3,
    (partial) => { localState = { ...localState, ...(typeof partial === 'function' ? partial(localState) : partial) }; },
    () => localState
  );
  assert.equal(localState.vocalTransposeSteps, 3);
  assert.equal(localState.metadata.packTranspositionSemitones, 2);
  assert.equal(localState.metadata.transpositionSemitones, 3);
  assert.equal(localState.metadata.troupeKey, 'Mib Majeur');

  console.log('presetToadaMasterSync.test.ts: ALL ASSERTIONS PASSED');
})();
