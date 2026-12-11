// @ts-ignore
import { beforeEach, describe, expect, it } from 'vitest';
import { useSequencerStore } from '../../../stores/useSequencerStore';
import { useTransportStore } from '../../../stores/useTransportStore';
import { convertToadaPattern } from '../../../utils/toadaPatternConverter';
import {
  buildChronologicalFolheto,
  buildContinuousPatternPhrase,
} from '../../../utils/vocalFolhetoBuilder';
import {
  buildSubMeasureLetraLine,
  buildUnifiedPatternLetraWords,
  findActiveLetraWordAtStep,
} from '../../../utils/vocalLetraWordBuilder';
import { drawCenterKaraoke } from '../drawCenterKaraoke';
import { resolveLetraVoiceStateAtVisualFrame } from '../letraVisualFrameResolver';
import { resolveActiveVoiceState } from '../resolveActiveVoiceState';
import {
  makeBareSyllablePattern,
  makeCantadorAssignedMaracaRawPattern,
  makeCanvasTextSpy,
  makeToadaTracksFixture,
} from './rodaToadaTestHelpers';

describe('Lot 3A — Letra Synchronisée, Reconstruction Mots v2 & Multi-Mesures 32 pas', () => {
  beforeEach(() => {
    useTransportStore.setState({ isPlaying: false, soloPatternPlayId: null });
  });

  it('sépare les mots v2 sans collage ("Trouxe\'a caixa trouxe\'o"), préserve l’espace final et soude à travers 12h (Luanda, maracatu)', () => {
    const v2Pat: any = {
      id: 101,
      steps: 16,
      cantadorPatternId: 'cant-1',
      activeSteps: ['P', 'P', 'P', 'P', 'P', 'P', 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
      lyrics: ['Trou-', "xe'a", 'cai-', 'xa', 'trou-', "xe'o", '', '', '', '', '', '', '', '', '', ''],
      notes: Array(16).fill('A#3'),
    };
    const words = buildUnifiedPatternLetraWords(v2Pat, 16);
    expect(words.map((w) => w.fullWord)).toEqual(["Trouxe'a", 'caixa', "trouxe'o"]);

    const v1Pat: any = {
      id: 102,
      steps: 16,
      activeSteps: ['P', 'P', 'P', 'P', 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
      lyrics: ['ba', 'que ', 'vi', 'ra', '', '', '', '', '', '', '', '', '', '', '', ''],
      notes: Array(16).fill('G3'),
    };
    expect(buildUnifiedPatternLetraWords(v1Pat, 16).map((w) => w.fullWord)).toEqual(['baque', 'vira']);

    const crossPat: any = {
      id: 103,
      steps: 16,
      preRollActiveSteps: [...Array(14).fill(0), 'P', 'P'],
      preRollLyrics: [...Array(14).fill(''), 'Lu-', '───'],
      preRollNotes: [...Array(14).fill(''), 'A3', 'A3'],
      activeSteps: ['P', 'P', 'P', 0, 0, 0, 0, 0, 0, 0, 0, 0, 'P', 'P', 'P', 'P'],
      lyrics: ['an-', '───', 'da', '', '', '', '', '', '', '', '', '', 'ma-', 'ra-', 'ca-', '───'],
      notes: Array(16).fill('A3'),
      tailActiveSteps: ['P', 0, 0, 0],
      tailLyrics: ['tu', '', '', ''],
      tailNotes: ['G3', '', '', ''],
    };
    const crossWords = buildUnifiedPatternLetraWords(crossPat, 16);
    expect(crossWords.map((w) => w.fullWord)).toEqual(['Luanda', 'maracatu']);
    expect(crossWords[0].startStep).toBe(-2);
    expect(crossWords[0].endStep).toBe(2);
    expect(crossWords[1].startStep).toBe(12);
    expect(crossWords[1].endStep).toBe(16);

    const hitPre = findActiveLetraWordAtStep(crossWords, -2);
    expect(hitPre.activeWord?.fullWord).toBe('Luanda');
    expect(hitPre.activeSyllableIndex).toBe(0);

    const hitTail = findActiveLetraWordAtStep(crossWords, 16);
    expect(hitTail.activeWord?.fullWord).toBe('maracatu');
    expect(hitTail.activeSyllableIndex).toBe(3);

    const converted = convertToadaPattern({
      id: 'pat-gap',
      measuresCount: 1,
      grammarVersion: 2,
      assignedLyricsText: 'baque virado',
      mainSteps: [
        { active: true, note: 'G3', syllable: '' },
        { active: true, note: 'A3', syllable: 'virado' },
      ],
    }, 'puxador', 104, 100, 1);
    expect(converted.lyrics?.[0]).toBe('baque ');
  });

  it('maintient "tambor" sur M2 (16..31) d’un motif 32 pas sans réafficher "A maracá" et évite toute duplication mobile', () => {
    const active32 = Array(32).fill(0);
    const lyrics32 = Array(32).fill('');
    const notes32 = Array(32).fill('');
    active32[0] = 'P'; lyrics32[0] = 'A'; notes32[0] = 'A3';
    active32[2] = 'P'; lyrics32[2] = 'ma-'; notes32[2] = 'A3';
    active32[4] = 'P'; lyrics32[4] = 'ra-'; notes32[4] = 'A3';
    active32[6] = 'P'; lyrics32[6] = 'cá'; notes32[6] = 'A3';
    active32[10] = 'P'; lyrics32[10] = 'tam-'; notes32[10] = 'A3';
    active32[12] = 'P'; lyrics32[12] = 'bor'; notes32[12] = 'D4';
    for (let s = 13; s <= 28; s++) {
      active32[s] = 'P'; lyrics32[s] = '───'; notes32[s] = 'D4';
    }
    const pat32: any = {
      id: 201, name: 'Tambor32', steps: 32, timeSignature: '4/4',
      activeSteps: active32, lyrics: lyrics32, notes: notes32,
      tailActiveSteps: ['P', 0, 0, 0], tailLyrics: ['tu', '', '', ''], tailNotes: ['C4', '', '', ''],
      measureAssignments: [true, true, false],
    };
    const { pux, coro } = makeToadaTracksFixture([pat32], []);

    const stM2 = resolveActiveVoiceState(
      { measureIdx: 1, playheadRatio: 4 / 16 + 0.01, isPreRollNow: false, isPlayheadActive: true },
      [pux, coro], 3, false, null, null, null, '4/4'
    );
    expect(stM2.activeRole).toBe('puxador');
    expect(stM2.puxador?.stepOffset).toBe(16);
    expect(stM2.puxador?.globalStep).toBe(20);

    const words = buildUnifiedPatternLetraWords(pat32, 16);
    const activeAt20 = findActiveLetraWordAtStep(words, stM2.puxador!.globalStep);
    expect(activeAt20.activeWord?.fullWord).toBe('tambor');
    expect(activeAt20.activeSyllableIndex).toBe(1);
    expect(activeAt20.activeWord?.syllables[1].note).toBe('D4');

    expect(buildSubMeasureLetraLine(pat32, 0, 16)).toBe('A maracá tambor');
    expect(buildSubMeasureLetraLine(pat32, 16, 16)).toBe('tambor');

    const stTail = resolveActiveVoiceState(
      { measureIdx: 2, playheadRatio: 0.01, isPreRollNow: false, isPlayheadActive: true },
      [pux, coro], 3, false, null, null, null, '4/4'
    );
    expect(stTail.activeRole).toBe('puxador');
    expect(stTail.puxador?.source).toBe('tail');
    expect(stTail.puxador?.globalStep).toBe(32);
  });

  it('gère le précompte (isPreRollNow), l’anacrouse M-1 (6h -> 12h) et le mode "both" (unisson + tuilage) via VisualTimelineCursor', () => {
    const pre = Array(16).fill(0);
    const preLyr = Array(16).fill('');
    pre[10] = 'P'; preLyr[10] = 'Lu-';
    pre[12] = 'P'; preLyr[12] = 'an-';

    const puxPat: any = {
      id: 301, steps: 16, timeSignature: '4/4',
      preRollActiveSteps: pre, preRollLyrics: preLyr, preRollNotes: Array(16).fill('A3'),
      activeSteps: ['P', 'P', 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
      lyrics: ['da', '───', '', '', '', '', '', '', '', '', '', '', '', '', '', ''],
      notes: Array(16).fill('A3'),
      measureAssignments: [false, true],
    };
    const coroPat: any = {
      id: 302, steps: 16, timeSignature: '4/4',
      activeSteps: ['C', 'C', 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
      lyrics: ['Salve', '───', '', '', '', '', '', '', '', '', '', '', '', '', '', ''],
      notes: Array(16).fill('E4'),
      measureAssignments: [false, true],
    };
    const { pux, coro } = makeToadaTracksFixture([puxPat], [coroPat]);

    const stPre = resolveActiveVoiceState(
      { measureIdx: 1, playheadRatio: 0, preRollVoiceRatio: 10 / 16 + 0.01, isPreRollNow: true, isPlayheadActive: true },
      [pux, coro], 2, false, null, null, null, '4/4'
    );
    expect(stPre.activeRole).toBe('puxador');
    expect(stPre.isAnacrusis).toBe(true);
    expect(stPre.puxador?.source).toBe('preRoll');
    expect(stPre.puxador?.globalStep).toBe(-6);

    const stAnacM0 = resolveActiveVoiceState(
      { measureIdx: 0, playheadRatio: 10 / 16 + 0.01, isPreRollNow: false, isPlayheadActive: true },
      [pux, coro], 2, false, null, null, null, '4/4'
    );
    expect(stAnacM0.activeRole).toBe('puxador');
    expect(stAnacM0.puxador?.source).toBe('anacrusis');
    expect(stAnacM0.puxador?.globalStep).toBe(-6);

    const stBoth = resolveActiveVoiceState(
      { measureIdx: 1, playheadRatio: 0.01, isPreRollNow: false, isPlayheadActive: true },
      [pux, coro], 2, false, null, null, null, '4/4'
    );
    expect(stBoth.activeRole).toBe('both');
    expect(stBoth.puxador?.isActiveNow).toBe(true);
    expect(stBoth.coro?.isActiveNow).toBe(true);

    const spy = makeCanvasTextSpy();
    drawCenterKaraoke(
      spy.ctx, 600, 600, { measureIdx: 1, playheadRatio: 0.01, isPlayheadActive: true },
      [pux, coro], [pux, coro], 2, false, null, null, null, 1, '4/4', undefined, false, stBoth
    );
    expect(spy.texts.some((t) => t.text === 'PUXADOR + CORO')).toBe(true);
    expect(spy.texts.some((t) => t.text === 'da')).toBe(true);
    expect(spy.texts.some((t) => t.text === 'Salve')).toBe(true);

    useSequencerStore.setState({ tracks: [pux, coro], totalMeasures: 2, isPlaying: true, isPreRolling: false, timeSig: '4/4' });
    useTransportStore.setState({ isPlaying: true });
    const snap = resolveLetraVoiceStateAtVisualFrame(1.0, {
      valid: true, isPreRoll: false, seqId: 1, measureIdx: 1, nextMeasureIdx: 0, hasNextMeasure: true,
      prevMeasureIdx: 0, hasPrevMeasure: true, currTimeSig: '4/4', nextTimeSig: '4/4', prevTimeSig: '4/4',
      startAudioSec: 0, endAudioSec: 2, durationSec: 2, progressRatio: 0.01, stepIdx: 0, gridSteps: 16,
      tickIdx: 0, maxTicks: 96, beatsCount: 4, beatIdx: 0, currBeatAudioSec: 0, nextBeatAudioSec: 0.5,
      beatDurationSec: 0.5, iteration: 1, loopIteration: 1,
    });
    expect(snap.voiceState.activeRole).toBe('both');
  });

  it('soude les syllabes sans tiret ni espace via réconciliation lexicale et assignedLyricsText (Roda + Folheto)', () => {
    const bareLuanda: any = makeBareSyllablePattern(401, ['Ne', 'gro', 'vem', 'de', 'Lu', 'an', 'da']);
    const rodaWords = buildUnifiedPatternLetraWords(bareLuanda, 16, {
      referenceText: 'Negro vem de Luanda, trazendo baque do maracatu',
    });
    expect(rodaWords.map((w) => w.fullWord)).toEqual(['Negro', 'vem', 'de', 'Luanda']);
    expect(rodaWords[3].syllables.map((s) => s.cleanText)).toEqual(['Lu', 'an', 'da']);
    expect(rodaWords[3].startStep).toBe(4);
    expect(rodaWords[3].endStep).toBe(6);

    const { pux, coro } = makeToadaTracksFixture([bareLuanda], []);
    const folheto = buildChronologicalFolheto({
      tracks: [pux, coro],
      totalMeasures: 1,
      timeSig: '4/4',
      referenceText: 'Negro vem de Luanda',
    });
    expect(folheto[0]?.lines[0]?.text).toBe('Negro vem de Luanda');

    const spacedCantador: any = makeBareSyllablePattern(402, [
      'Mais ', 'é ', 'no ', 'baque ', 'do ', 'ma', 'ra', 'ca', 'tu ',
    ]);
    expect(buildContinuousPatternPhrase(spacedCantador, 16)).toBe('Mais é no baque do maracatu');

    const imported = convertToadaPattern(makeCantadorAssignedMaracaRawPattern(), 'puxador', 403, 88, 1);
    expect(imported.assignedLyricsText).toBe("A maracá e'o tambor");
    expect(buildContinuousPatternPhrase(imported, 16)).toBe("A maracá e'o tambor");
    expect(buildUnifiedPatternLetraWords(imported, 16).map((w) => w.fullWord)).toEqual([
      'A', 'maracá', "e'o", 'tambor',
    ]);
  });
});
