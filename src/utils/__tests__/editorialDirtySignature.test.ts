// @ts-ignore — vitest est exécuté via npx vitest hors devDependencies locales
import { describe, expect, it } from 'vitest';
import {
  canUserEditSequenciador,
  computeEditorialDirtySignatureFromSnapshot,
  type EditorialDirtySnapshot,
} from '../editorialDirtySignature';
import { OFFICIAL_MESTRE_UID } from '../presetPermissions';

function buildBaseSnapshot(): EditorialDirtySnapshot {
  return {
    sequencer: {
      bpm: 96,
      timeSig: '4/4',
      totalMeasures: 8,
      measureBpms: Array(8).fill(96),
      measureTimeSigs: Array(8).fill('4/4'),
      measureVols: Array(8).fill(100),
      measureBpmTransitions: Array(8).fill('immediate'),
      measureVolTransitions: Array(8).fill('immediate'),
      songSections: [],
      songMarkers: [],
      measureSignals: Array(8).fill(null),
      mestreSignals: [],
      toadaConductorSlots: [],
      rodaTrackOrder: [1],
      letras: 'Toada teste',
      metadata: {
        toada: 'Opanijé',
        nacao: 'Estrela Brilhante',
        compositor: 'Mestre',
        ritmo: 'Baque Virado',
        savedCloudTranspositionSemitones: 0,
      },
      vocalTransposeSteps: 0,
      isMasterVolumeBypassed: false,
      globalAutomationBypass: { all: false, volume: false, pan: false, reverb: false },
      skinChorusAmount: 0.75,
      rodaBreathingAmount: 0.75,
      masterFX: { reverb: { returnVolume: 0, time: 30 }, distortion: { returnVolume: 0, drive: 0 } },
      masterEffectsActive: { compressor: true, reverb: true, disto: true },
      isPlaying: false,
      currentMeasure: 0,
      currentStep: 0,
      loopMode: 'infinite',
      isLooping: true,
      isLoopRegionActive: false,
      loopStartMeasure: null,
      loopEndMeasure: null,
      tracks: [
        {
          id: 1,
          instrumentIdx: 0,
          customName: 'Marcante',
          volumeVal: 80,
          panVal: 0,
          isMute: false,
          muted: false,
          isSolo: false,
          solo: false,
          isSequencerFolded: false,
          isFolded: false,
          selectedPatternId: 101,
          patterns: [
            {
              id: 101,
              name: 'Motif 1',
              steps: 16,
              activeSteps: [1, 0, 0, 0, 1, 0, 0, 0],
              volumes: Array(8).fill(80),
              decays: Array(8).fill(100),
              microtimings: Array(8).fill(0),
              notes: Array(8).fill(''),
              lyrics: Array(8).fill(''),
              measureAssignments: Array(8).fill(true),
            },
          ],
        },
      ],
    },
    audio: { vocalPreset: 'guide' },
    transport: {
      globalSwing: { mode: 'maracatu', customOffsets: [0, 8, -29, -58], swingIntensity: 100 },
      preRollSettings: { enabled: false, measuresCount: 1 },
    },
  };
}

describe('editorialDirtySignature — détection pure sans faux positifs', () => {
  it('ignore muted/isMute, solo/isSolo, isSequencerFolded et les bornes de boucle ou lecture', () => {
    const base = buildBaseSnapshot();
    const mutated = buildBaseSnapshot();

    mutated.sequencer.isPlaying = true;
    mutated.sequencer.currentMeasure = 4;
    mutated.sequencer.currentStep = 12;
    mutated.sequencer.loopMode = 4;
    mutated.sequencer.isLooping = false;
    mutated.sequencer.isLoopRegionActive = true;
    mutated.sequencer.loopStartMeasure = 2;
    mutated.sequencer.loopEndMeasure = 5;
    mutated.sequencer.tracks[0].isMute = true;
    mutated.sequencer.tracks[0].muted = true;
    mutated.sequencer.tracks[0].isSolo = true;
    mutated.sequencer.tracks[0].solo = true;
    mutated.sequencer.tracks[0].isSequencerFolded = true;
    mutated.sequencer.tracks[0].isFolded = true;
    mutated.sequencer.tracks[0].selectedPatternId = 999;
    mutated.transport!.preRollSettings = { enabled: true, measuresCount: 2 };

    expect(computeEditorialDirtySignatureFromSnapshot(mutated)).toBe(
      computeEditorialDirtySignatureFromSnapshot(base)
    );
  });

  it('détecte toute modification réelle de note, volume ou BPM', () => {
    const baseSig = computeEditorialDirtySignatureFromSnapshot(buildBaseSnapshot());

    const withNote = buildBaseSnapshot();
    withNote.sequencer.tracks[0].patterns[0].activeSteps[2] = 1;
    expect(computeEditorialDirtySignatureFromSnapshot(withNote)).not.toBe(baseSig);

    const withVolume = buildBaseSnapshot();
    withVolume.sequencer.tracks[0].volumeVal = 65;
    expect(computeEditorialDirtySignatureFromSnapshot(withVolume)).not.toBe(baseSig);

    const withBpm = buildBaseSnapshot();
    withBpm.sequencer.bpm = 104;
    expect(computeEditorialDirtySignatureFromSnapshot(withBpm)).not.toBe(baseSig);
  });

  it('restreint canUserEditSequenciador aux Mestre, Admin et membres canWriteSequenciador', () => {
    expect(canUserEditSequenciador({ uid: OFFICIAL_MESTRE_UID, role: 'mestre' })).toBe(true);
    expect(canUserEditSequenciador({ uid: 'adm1', role: 'admin' })).toBe(true);
    expect(canUserEditSequenciador({ uid: 'co1', role: 'membre', canWriteSequenciador: true })).toBe(true);

    expect(canUserEditSequenciador({ uid: 'el1', role: 'eleve', canWriteSequenciador: false })).toBe(false);
    expect(canUserEditSequenciador({ uid: 'mb1', role: 'membre' })).toBe(false);
    expect(canUserEditSequenciador({ uid: 'v1', role: 'visiteur' })).toBe(false);
    expect(canUserEditSequenciador(null)).toBe(false);
  });
});
