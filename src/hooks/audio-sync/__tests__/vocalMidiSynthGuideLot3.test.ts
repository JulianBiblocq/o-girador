// @ts-ignore
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { instrumentsConfig } from '../../../data';
import { useAudioStore } from '../../../stores/useAudioStore';
import { useSequencerStore } from '../../../stores/useSequencerStore';
import { convertToadaPattern } from '../../../utils/toadaPatternConverter';
import { getPatternStepsPerMeasure, getPhraseBlockInfo } from '../../../utils/vocal/vocalPhraseCore';
import { setAudioEngine } from '../audioEngineNodes';
import { evaluateFreeStepAnacrusis } from '../audioSyncFreeStepAnacrusis';
import { schedulePreRollVocals } from '../audioSyncPreRollVocals';
import { evaluateSilentMeasurePreRollSyllables } from '../audioSyncSilentMeasureVocal';
import { playActiveVoiceStep } from '../audioSyncActiveVoiceStep';
import {
  resolveVocalMidiStepAction,
  shouldTriggerVocalMidiSynth,
} from '../vocalMidiChainResolver';

function makeVoiceTrack(patterns: any[]) {
  const puxIdx = instrumentsConfig.findIndex((i) => i.id === 'puxador');
  return {
    id: 77,
    instrumentIdx: puxIdx,
    customName: 'Puxador',
    volumeVal: 80,
    isMute: false,
    isSolo: false,
    isHidden: false,
    patterns,
  } as any;
}

describe('Lot 3B — Guide Synthé MIDI Vocal (Notes Répétées, Anacrouse M-1, Chute +1T, 12h & Longues Tenues)', () => {
  const triggerSpy = vi.fn();

  beforeEach(() => {
    triggerSpy.mockReset();
    setAudioEngine({
      triggerVoiceAttackRelease: triggerSpy,
      releaseVoicesForTrack: vi.fn(),
    } as any);
    useAudioStore.setState({ vocalMode: 'synth', vocalBuffers: {} });
    useSequencerStore.setState({
      bpm: 100,
      measureBpms: [100, 100, 100],
      isPreRolling: false,
      metadata: { title: 'Test', ignoreMelodyPitch: false } as any,
    });
  });

  it('déclenche 6 attaques distinctes (5x A#3 articulées + 1x C4) sur "cai-xa\'a trou-xe\'o gon-guê" sans jamais étouffer les notes répétées', () => {
    const active = Array(32).fill(0);
    const notes = Array(32).fill('');
    const lyrics = Array(32).fill('');

    // pas 8-9: "cai" (A#3), 10-11: "xa'a" (A#3), 12-13: "trou" (A#3), 14: "xe'o" (A#3), 15: "gon" (A#3), 16: "guê" (C4)
    active[8] = 'P'; notes[8] = 'A#3'; lyrics[8] = 'cai-';
    active[9] = 'P'; notes[9] = '───'; lyrics[9] = '───';
    active[10] = 'P'; notes[10] = 'A#3'; lyrics[10] = "xa'a ";
    active[11] = 'P'; notes[11] = '───'; lyrics[11] = '───';
    active[12] = 'P'; notes[12] = '───'; lyrics[12] = 'trou-';
    active[13] = 'P'; notes[13] = '───'; lyrics[13] = '───';
    active[14] = 'P'; notes[14] = 'A#3'; lyrics[14] = "xe'o ";
    active[15] = 'P'; notes[15] = 'A#3'; lyrics[15] = 'gon-';
    active[16] = 'P'; notes[16] = 'C4'; lyrics[16] = 'guê';

    const pattern: any = {
      id: 501, steps: 32, activeSteps: active, notes, lyrics, decays: Array(32).fill(10),
      measureAssignments: [true, true],
    };
    const track = makeVoiceTrack([pattern]);
    const singleStepSec = 0.15;

    for (let idx = 8; idx <= 16; idx++) {
      playActiveVoiceStep({
        track, effectivePattern: pattern, cellIdx: idx, localCell: idx % 16,
        singleStepSec, phrase: { cellsPerMeasure: 16 }, time: 1.0 + (idx - 8) * singleStepSec,
        tracks: [track], soloPatternPlayId: null, globalSwing: { mode: 'off', swingIntensity: 0 } as any,
        currentMeasureBpm: 100, currentVocalMode: 'synth', hasVocalSample: false,
        isDocHidden: true, busChannels: {}, channels: {},
      });
    }

    expect(triggerSpy).toHaveBeenCalledTimes(6);
    const pitchedCalls = triggerSpy.mock.calls.map((c) => ({ note: c[0], dur: c[1], time: c[2] }));
    expect(pitchedCalls.map((c) => c.note)).toEqual(['A#3', 'A#3', 'A#3', 'A#3', 'A#3', 'C4']);
    // Vérifie la respiration syllabique anti-collision PolySynth entre chaque note répétée
    for (let i = 0; i < 5; i++) {
      expect(pitchedCalls[i].time + pitchedCalls[i].dur).toBeLessThanOrEqual(pitchedCalls[i + 1].time - 0.015);
    }
  });

  it('joue l’anacrouse M-1 en mode "synth" et "both" (précompte, mesure Baque et pas libre 32 pas indexé sur localCell)', () => {
    expect(shouldTriggerVocalMidiSynth('synth', true, false)).toBe(true);
    expect(shouldTriggerVocalMidiSynth('both', true, false)).toBe(true);
    expect(shouldTriggerVocalMidiSynth('voice', true, false)).toBe(false);
    expect(shouldTriggerVocalMidiSynth('both', true, true)).toBe(false);

    const pre = Array(16).fill(0);
    const preNotes = Array(16).fill('');
    const preLyrics = Array(16).fill('');
    pre[12] = 'P'; preNotes[12] = 'G3'; preLyrics[12] = 'Vem';
    pre[14] = 'P'; preNotes[14] = 'A3'; preLyrics[14] = 'cá';

    const nextPat: any = {
      id: 601, steps: 32,
      preRollActiveSteps: pre, preRollNotes: preNotes, preRollLyrics: preLyrics, preRollDecays: Array(16).fill(10),
      activeSteps: Array(32).fill(0), notes: Array(32).fill(''), lyrics: Array(32).fill(''),
      measureAssignments: [false, true, true],
      hasVocalAudio: true, vocalClip: { id: 'clip-601', anacrusisSec: 0.5 },
    };
    const track = makeVoiceTrack([nextPat]);
    useAudioStore.setState({ vocalMode: 'both', vocalBuffers: { '77_601': {} as AudioBuffer } });

    // 1. Précompte initial 1-2-3-4 en mode 'both'
    schedulePreRollVocals({
      startTracks: [track], targetM: 1, scheduledMusicStartTime: 4.0, measureCycleDurationSec: 2.4,
      targetBpm: 100, soloPatternPlayId: null, measureTimeSigs: { 1: '4/4' },
      anticipatedMeasures: new Set(), activeSequencerVocals: new Map(),
      trackInputs: {}, channels: {}, busChannels: {},
    });
    expect(triggerSpy.mock.calls.map((c) => c[0])).toEqual(['G3', 'A3']);

    // 2. Mesure Baque silencieuse M0 en mode 'both'
    triggerSpy.mockReset();
    evaluateSilentMeasurePreRollSyllables({
      track, nextPattern: nextPat, nextPhrase: { isBlockStart: true, cellsPerMeasure: 16 },
      currentMeasureLocal: 0, stepIdx: 72, currentTicks: 96, time: 2.0,
      tracks: [track], measureTimeSigs: { 0: '4/4' }, globalSwing: { mode: 'off', swingIntensity: 0 } as any,
      isDocHidden: true, currentMeasureIdx: 0, busChannels: {}, channels: {},
    });
    expect(triggerSpy).toHaveBeenCalledTimes(1);
    expect(triggerSpy.mock.calls[0][0]).toBe('G3');

    // 3. Pas libre sur sous-mesure M2 (cellIdx=28 -> localCell=12) d'un motif 32 pas
    triggerSpy.mockReset();
    evaluateFreeStepAnacrusis({
      track, targetAnacrusisPat: nextPat, nextIsBlockStart: true,
      localCell: 12, cellIdx: 28, stepCount: 16, singleStepSec: 0.15, time: 5.0,
      tracks: [track], globalSwing: { mode: 'off', swingIntensity: 0 } as any,
      currentMeasureBpm: 100, currentVocalMode: 'both', isDocHidden: true,
      isPreRolling: false, busChannels: {}, channels: {},
    });
    expect(triggerSpy).toHaveBeenCalledTimes(1);
    expect(triggerSpy.mock.calls[0][0]).toBe('G3');
  });

  it('déclenche la chute +1T audible, empêche tout faux C4 / ré-attaque à 12h, soutient 18 pas et aligne 6/8 & patternOverrides', () => {
    // 1. Propagation lastActivePitch anacrouse -> main sans faux C4
    const converted = convertToadaPattern({
      id: 'pat-tie12h', measuresCount: 1, grammarVersion: 2,
      anacrusisSteps: [...Array(15).fill({ active: false, note: '', syllable: '' }), { active: true, note: 'A3', syllable: 'Lu-' }],
      mainSteps: [
        { active: true, note: '───', syllable: '───', isTie: true },
        { active: true, note: 'A3', syllable: 'an-' },
      ],
    }, 'puxador', 701, 100, 2, undefined, false, true, false);
    expect(converted.notes?.[0]).toBe('A3');

    // 2. Brouillon mémoire avec 'C4' parasite sur notes[0] mais lyrics[0] = '───' -> zéro ré-attaque à 12h
    const draftPat: any = {
      id: 702, steps: 32,
      preRollActiveSteps: [...Array(15).fill(0), 'P'],
      preRollNotes: [...Array(15).fill(''), 'A3'],
      preRollLyrics: [...Array(15).fill(''), 'Lu-'],
      activeSteps: ['P', 'P', ...Array(30).fill(0)],
      notes: ['C4', 'C4', ...Array(30).fill('')],
      lyrics: ['───', '_', ...Array(30).fill('')],
    };
    const preAct = resolveVocalMidiStepAction({ pattern: draftPat, zone: 'preRoll', index: 15, singleStepSec: 0.15 });
    expect(preAct.shouldAttack).toBe(true);
    expect(preAct.spanSteps).toBe(3); // preRoll[15] + main[0] tenue + main[1] mélisme C4
    expect(preAct.melismaGlides.length).toBe(1);
    expect(preAct.melismaGlides[0].note).toBe('C4');
    expect(resolveVocalMidiStepAction({ pattern: draftPat, zone: 'main', index: 0, singleStepSec: 0.15 }).shouldAttack).toBe(false);
    expect(resolveVocalMidiStepAction({ pattern: draftPat, zone: 'main', index: 1, singleStepSec: 0.15 }).shouldAttack).toBe(false);

    // 3. Longue tenue de 18 pas non coupée à 10 pas + chute +1T ("-tu") audible
    const hold18Active = Array(32).fill(0);
    const hold18Notes = Array(32).fill('');
    const hold18Lyrics = Array(32).fill('');
    for (let i = 10; i < 28; i++) {
      hold18Active[i] = 'P';
      hold18Notes[i] = 'D4';
      hold18Lyrics[i] = i === 10 ? 'bor' : '───';
    }
    const longPat: any = {
      id: 703, steps: 32,
      activeSteps: hold18Active, notes: hold18Notes, lyrics: hold18Lyrics, decays: Array(32).fill(100),
      tailActiveSteps: ['P', 0, 0, 0], tailNotes: ['C4', '', '', ''], tailLyrics: ['tu', '', '', ''],
    };
    const longAct = resolveVocalMidiStepAction({ pattern: longPat, zone: 'main', index: 10, singleStepSec: 0.15 });
    expect(longAct.spanSteps).toBe(18);
    expect(longAct.effectiveSteps).toBeGreaterThanOrEqual(18);

    const track = makeVoiceTrack([longPat]);
    triggerSpy.mockReset();
    evaluateSilentMeasurePreRollSyllables({
      track, nextPattern: null, nextPhrase: null, prevPattern: longPat,
      currentMeasureLocal: 2, stepIdx: 0, currentTicks: 96, time: 6.0,
      tracks: [track], measureTimeSigs: { 2: '4/4' }, globalSwing: { mode: 'off', swingIntensity: 0 } as any,
      isDocHidden: true, currentMeasureIdx: 2, busChannels: {}, channels: {},
    });
    expect(triggerSpy).toHaveBeenCalledTimes(1);
    expect(triggerSpy.mock.calls[0][0]).toBe('C4');

    // 4. Géométrie 6/8 & 12/8 + patternOverrides dans vocalPhraseCore
    expect(getPatternStepsPerMeasure({ steps: 12 }, 2, '6/8')).toBe(6);
    expect(getPatternStepsPerMeasure({ steps: 24 }, 4, '12/8')).toBe(12);
    const infoOverride = getPhraseBlockInfo(
      { id: 9, steps: 32, measureAssignments: [false, false] },
      1, 4, '4/4', { 0: 9, 1: 9 }
    );
    expect(infoOverride.relIdx).toBe(1);
    expect(infoOverride.stepOffset).toBe(16);
  });
});
