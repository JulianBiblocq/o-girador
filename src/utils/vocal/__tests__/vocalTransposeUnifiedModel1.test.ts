/**
 * vocalTransposeUnifiedModel1.test.ts
 * Validation complète de la Passe T-B (Modèle-1 unifié non-destructif, plage ±2 st,
 * parité Audio/MIDI/Grille/Roda/Letra/Partition, édition inverse, Undo/Redo, 1re note et sync Cloud Mestre).
 */
// @ts-ignore
import { beforeEach, describe, expect, it } from 'vitest';
import { extractSeparateVoiceStep } from '../../../components/circle-sequencer/extractSeparateVoiceStep';
import { resolveVocalMidiStepAction } from '../../../hooks/audio-sync/vocalMidiChainResolver';
import { createPatternVoiceStepHandlers } from '../../../hooks/sequencer-state/patternVoiceStepHandlers';
import { buildVocalIntervalsFromSlice, computeVocalTranspositionDelta } from '../../../music/score/scoreVocalStepsHelper';
import { validateGroupVocalTonalityToCloud } from '../../../services/cloud-presets/vocalTonalityMasterSync';
import { useSequencerStore } from '../../../stores/useSequencerStore';
import { buildUnifiedPatternLetraWords } from '../../vocalLetraWordBuilder';
import {
  projectVocalNote,
  resolveAllowedVocalTransposeBounds,
  resolveEffectiveVocalTransposeDelta,
  resolveFirstSungVocalNote,
} from '../vocalTransposeModel';
import { makeVocalTestPattern, makeVoiceTestTracks } from './vocalTransposeTestFixtures';

describe('Passe T-B — Modèle-1 Unifié, Plage ±2 st & Sync Mestre Cloud', () => {
  beforeEach(() => {
    useSequencerStore.getState().clearHistory();
  });

  it('borne la plage à ±2 st sur prise unique, élargit à [-6, +6] en multi-prises et conserve [-12, +12] en MIDI pur', () => {
    const midiTracks = makeVoiceTestTracks(makeVocalTestPattern({ hasVocalAudio: false }));
    expect(resolveAllowedVocalTransposeBounds(midiTracks)).toMatchObject({ min: -12, max: 12, hasVocalAudio: false });

    const singleTakeTracks = makeVoiceTestTracks(
      makeVocalTestPattern({ hasVocalAudio: true, packTranspositionSemitones: 0 })
    );
    expect(resolveAllowedVocalTransposeBounds(singleTakeTracks)).toMatchObject({
      min: -2,
      max: 2,
      hasVocalAudio: true,
      hasMultiTake: false,
    });

    const bakedPlusOne = makeVoiceTestTracks(
      makeVocalTestPattern({ hasVocalAudio: true, packTranspositionSemitones: 1 })
    );
    expect(resolveAllowedVocalTransposeBounds(bakedPlusOne)).toMatchObject({ min: -1, max: 3, hasVocalAudio: true });

    const multiTakePat = makeVocalTestPattern({ hasVocalAudio: true, packTranspositionSemitones: 0 }) as any;
    multiTakePat.vocalVariants = [{ pitchOffsetSemitones: -4 }, { pitchOffsetSemitones: 0 }, { pitchOffsetSemitones: 4 }];
    expect(resolveAllowedVocalTransposeBounds(makeVoiceTestTracks(multiTakePat))).toMatchObject({
      min: -6,
      max: 6,
      hasVocalAudio: true,
      hasMultiTake: true,
    });
  });

  it('garantit parité stricte (0, -2, +1, +2 st) sur Audio, MIDI, Grille, Roda, Letra et Partition A4 (0 double transposition)', () => {
    const puxPat = makeVocalTestPattern({ hasVocalAudio: true, packTranspositionSemitones: 0 });
    const coroPat = makeVocalTestPattern({ id: 201, hasVocalAudio: true, packTranspositionSemitones: 0 });
    const [puxTrack, coroTrack] = makeVoiceTestTracks(puxPat, coroPat);
    const keyBySt: Record<number, { key: string; fifths: number }> = {
      0: { key: 'Ré mineur', fifths: -1 },
      [-2]: { key: 'Do mineur', fifths: -3 },
      1: { key: 'Mib mineur', fifths: -6 },
      2: { key: 'Mi mineur', fifths: 1 },
    };

    for (const st of [0, -2, 1, 2]) {
      const { key, fifths } = keyBySt[st];
      const deltaPux = resolveEffectiveVocalTransposeDelta(puxPat, puxTrack, st, { packTranspositionSemitones: 0 });
      const deltaCoro = resolveEffectiveVocalTransposeDelta(coroPat, coroTrack, st, { packTranspositionSemitones: 0 });
      expect(deltaPux).toBe(st);
      expect(deltaCoro).toBe(st);
      expect(computeVocalTranspositionDelta(puxPat, puxTrack, st, { packTranspositionSemitones: 0 })).toBe(st);

      const expPre = projectVocalNote('Bb3', st, key);
      const expMain = projectVocalNote('C4', st, key);
      const expTail = projectVocalNote('G4', st, key);

      expect(resolveVocalMidiStepAction({ pattern: puxPat, zone: 'preRoll', index: 14, singleStepSec: 0.15, transposeDelta: deltaPux, targetKeyHint: key }).attackNote).toBe(expPre);
      expect(resolveVocalMidiStepAction({ pattern: puxPat, zone: 'main', index: 0, singleStepSec: 0.15, transposeDelta: deltaPux, targetKeyHint: key }).attackNote).toBe(expMain);
      expect(resolveVocalMidiStepAction({ pattern: coroPat, zone: 'tail', index: 0, singleStepSec: 0.15, transposeDelta: deltaCoro, targetKeyHint: key }).attackNote).toBe(expTail);

      const rodaMain = extractSeparateVoiceStep(0, 16, puxPat, coroPat, null, null, puxPat.activeSteps, coroPat.activeSteps, null, null, null, -1, 4, 4, { vocalTransposeSteps: st, troupeKey: key });
      expect(rodaMain.pNote).toBe(expMain);
      expect(rodaMain.cNote).toBe(expMain);
      const rodaPre = extractSeparateVoiceStep(14, 16, null, null, puxPat, coroPat, null, null, null, null, null, -1, 4, 4, { vocalTransposeSteps: st, troupeKey: key, nextPuxIsBlockStart: true, nextCoroIsBlockStart: true });
      expect(rodaPre.pNote).toBe(expPre);
      expect(rodaPre.cNote).toBe(expPre);
      const rodaTail = extractSeparateVoiceStep(0, 16, null, null, null, null, null, null, null, puxPat, coroPat, -1, 4, 4, { vocalTransposeSteps: st, troupeKey: key, prevPuxIsBlockEnd: true, prevCoroIsBlockEnd: true });
      expect(rodaTail.pNote).toBe(expTail);
      expect(rodaTail.cNote).toBe(expTail);

      const words = buildUnifiedPatternLetraWords(puxPat, 16, { deltaSemitones: st, troupeKey: key });
      expect(words[0].syllables[0].note).toBe(expPre);
      expect(words[0].syllables[1].note).toBe(expMain);
      expect(words[words.length - 1].syllables[0].note).toBe(expTail);

      const scoreRes = buildVocalIntervalsFromSlice({
        activeSteps: puxPat.activeSteps,
        notes: puxPat.notes || [],
        lyrics: puxPat.lyrics || [],
        stepTickMap: Array.from({ length: 16 }, (_, idx) => idx * 6),
        maxTicks: 96,
        measureIdx: 0,
        transposeDelta: computeVocalTranspositionDelta(puxPat, puxTrack, st, { packTranspositionSemitones: 0 }),
        keyFifths: fifths,
        isRhythmOnly: false,
        inWordStart: false,
      });
      const p0 = scoreRes.intervals[0].pitch!;
      const accStr = p0.alter === 1 ? '#' : p0.alter === -1 ? 'b' : '';
      expect(`${p0.step}${accStr}${p0.octave}`).toBe(expMain);
    }
  });

  it('préserve l’écriture inverse sur la Grille à +2 st, l’aller-retour +2 -> -2 -> 0 et Undo / Redo complet', async () => {
    const puxPat = makeVocalTestPattern({ hasVocalAudio: true, packTranspositionSemitones: 0 });
    const tracks = makeVoiceTestTracks(puxPat);
    const store = useSequencerStore.getState();
    store.setTracks(tracks);
    store.setMetadata({ toada: 'Toada Test', nacao: '', compositor: '', ritmo: '', rhythmSignals: [], sungKey: 'Ré mineur', troupeKey: 'Ré mineur', packTranspositionSemitones: 0 });
    store.setVocalTransposeSteps(0, { silentRestore: true });
    store.clearHistory();

    store.setVocalTransposeSteps(2);
    expect(useSequencerStore.getState().vocalTransposeSteps).toBe(2);
    expect(useSequencerStore.getState().metadata.troupeKey).toBe('Mi mineur');
    expect(useSequencerStore.getState().tracks[0].patterns[0].notes?.[0]).toBe('C4');
    expect(useSequencerStore.getState().tracks[0].patterns[0].preRollNotes?.[14]).toBe('Bb3');
    await new Promise((r) => setTimeout(r, 15));

    const handlers = createPatternVoiceStepHandlers({
      pushUndoState: () => useSequencerStore.getState().pushUndoState(),
      setTracks: (updater) => useSequencerStore.setState((s) => ({ tracks: updater(s.tracks) })),
      setLetras: () => {},
    });
    handlers.handleVoiceNoteChange(10, 101, 0, 'E4');
    expect(useSequencerStore.getState().tracks[0].patterns[0].notes?.[0]).toBe('D4');
    expect(projectVocalNote(useSequencerStore.getState().tracks[0].patterns[0].notes?.[0], 2, 'Mi mineur')).toBe('E4');
    await new Promise((r) => setTimeout(r, 15));

    useSequencerStore.getState().setVocalTransposeSteps(5);
    expect(useSequencerStore.getState().vocalTransposeSteps).toBe(2);
    useSequencerStore.getState().setVocalTransposeSteps(-2);
    expect(useSequencerStore.getState().vocalTransposeSteps).toBe(-2);
    expect(useSequencerStore.getState().metadata.troupeKey).toBe('Do mineur');

    useSequencerStore.getState().handleUndo();
    expect(useSequencerStore.getState().vocalTransposeSteps).toBe(2);
    expect(useSequencerStore.getState().metadata.troupeKey).toBe('Mi mineur');
    useSequencerStore.getState().handleRedo();
    expect(useSequencerStore.getState().vocalTransposeSteps).toBe(-2);
    expect(useSequencerStore.getState().metadata.troupeKey).toBe('Do mineur');
  });

  it('extrait la 1re note chantée en anacrouse et construit le payload Cloud Mestre Sequenciador -> Cantador -> Organizador', async () => {
    const puxPat = makeVocalTestPattern({ hasVocalAudio: true, packTranspositionSemitones: 0 });
    const tracks = makeVoiceTestTracks(puxPat);
    const first = resolveFirstSungVocalNote(tracks, 2, { sungKey: 'Ré mineur', troupeKey: 'Mi mineur', packTranspositionSemitones: 0 });
    expect(first).toMatchObject({ rawNote: 'Bb3', projectedNote: 'C4', role: 'puxador', isAnacrusis: true });

    const calls: Record<string, any> = {};
    const syncRes = await validateGroupVocalTonalityToCloud({
      presetId: 'preset_42',
      metadata: { morceauId: 'preset_42', toadaPackId: 'pack_99', toadaDocId: 'doc_77', sungKey: 'Ré mineur', packTranspositionSemitones: 0 },
      vocalTransposeSteps: 2,
      firstVocalNote: first?.projectedNote,
      canPropagateMaster: true,
      adapter: {
        async updatePreset(id, payload) { calls.preset = { id, payload }; },
        async readPack() { return { id: 'pack_99', sungKey: 'Ré mineur', project: {}, toadaMeta: {} }; },
        async updatePack(id, payload) { calls.pack = { id, payload }; },
        async updateDocument(id, payload) { calls.doc = { id, payload }; },
      },
    });

    expect(syncRes).toMatchObject({ presetSynced: true, packSynced: true, documentSynced: true, troupeKey: 'Mi mineur', transpositionSemitones: 2 });
    expect(calls.preset.payload).toMatchObject({
      troupeKey: 'Mi mineur',
      transpositionSemitones: 2,
      'metadata.vocalTransposeSteps': 2,
      'metadata.troupeKey': 'Mi mineur',
      'metadata.firstVocalNote': 'C4',
    });
    expect(calls.pack.payload).toMatchObject({
      troupeKey: 'Mi mineur',
      transpositionSemitones: 2,
      'toadaMeta.tonaliteDefaut': 'Mi mineur',
      'toadaMeta.transpositionSemitones': 2,
    });
    expect(calls.pack.payload).not.toHaveProperty('sungKey');
    expect(calls.pack.payload).not.toHaveProperty('patterns');
    expect(calls.doc.payload).toMatchObject({ tonaliteDefaut: 'Mi mineur', transpositionSemitones: 2 });
  });
});
