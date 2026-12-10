// @ts-ignore
import { beforeEach, describe, expect, it } from 'vitest';
import { instrumentsConfig } from '../../../data';
import { useSequencerStore } from '../../../stores/useSequencerStore';
import { buildToadaConductorSlots } from '../../../utils/toadaArrangement';
import { convertToadaPattern } from '../../../utils/toadaPatternConverter';
import { paintRodaHitBounceCanvas } from '../paintRodaHitBounceCanvas';
import { createRodaHitBounceState } from '../rodaHitBounceDirtyBuffer';
import { createRodaStepsCanvasState, syncRodaStepsCanvas } from '../rodaStepsCanvasPainter';
import { hasTargetMeasureVocalAnacrusis } from '../rodaToadaPreRollHelpers';
import { resolveToadaSweepBundle } from '../rodaToadaSweepMath';
import { clearRodaToadaTrackCache } from '../rodaToadaTrackCache';
import { clearRodaTrackFrameCache } from '../rodaTrackFrameCache';
import { buildVoiceBlocks } from '../voiceBlockHelpers';
import { extractVoiceSteps } from '../voiceStepExtraction';
import { resetXiloTextureAtlas } from '../xiloTextureAtlas';
import { resolveVoicePastilleLabels } from '../xiloVoiceAtlasStamp';
import { makeToadaCanvasSpy, makeToadaTracksFixture } from './rodaToadaTestHelpers';

const TEST_VOICE_COLORS = {
  voicePuxador: 'rgb(194, 94, 56)',
  voiceCoro: 'rgb(42, 157, 143)',
  voicePuxadorRim: 'rgb(233, 204, 168)',
  voiceCoroRim: 'rgb(179, 220, 216)',
  voiceAnacrusisRim: 'rgb(244, 236, 216)',
  voiceInkOnFill: 'rgb(255, 255, 255)',
};

describe('Lot 2-bis — Précompte Anacrouse, Tenues 12h sans pastille, Chute +1T à l’arrêt & Syllabes liées', () => {
  beforeEach(() => {
    resetXiloTextureAtlas();
    clearRodaTrackFrameCache();
    clearRodaToadaTrackCache();
  });

  it('affiche uniquement l’anacrouse pendant le précompte, la fait rebondir sans toucher les percussions, puis la balaie sur 6h -> 12h à l’entrée de M1', () => {
    const pre = Array(16).fill(0);
    const preLyr = Array(16).fill('');
    pre[10] = 'P'; preLyr[10] = 'Ne-';
    pre[12] = 'P'; preLyr[12] = 'gro';
    pre[14] = 'P'; preLyr[14] = 'vem';

    const main = Array(16).fill(0);
    const mainLyr = Array(16).fill('');
    main[0] = 'P'; mainLyr[0] = 'An-';
    main[10] = 'P'; mainLyr[10] = 'ba-';

    const pM1 = {
      id: 401, name: 'DeNorteM1', steps: 16, timeSignature: '4/4',
      activeSteps: main, lyrics: mainLyr, notes: Array(16).fill('C4'),
      preRollActiveSteps: pre, preRollLyrics: preLyr, preRollNotes: Array(16).fill('G3'),
      measureAssignments: [true, false],
    };
    const { pux, coro, bus, puxInst } = makeToadaTracksFixture([pM1], []);
    const alfaiaIdx = instrumentsConfig.findIndex((i) => i.type !== 'voice');
    const percTrack: any = {
      id: 50, instrumentIdx: alfaiaIdx, customName: 'Alfaia',
      isMute: false, isSolo: false, isHidden: false,
      patterns: [{ id: 501, name: 'Baque', steps: 16, activeSteps: Array(16).fill(1), measureAssignments: [true, false] }],
    };
    const allTracks = [pux, coro, bus, percTrack];
    useSequencerStore.setState({ tracks: allTracks, totalMeasures: 2, timeSig: '4/4', rodaSweepMode: 'sweep6h', tracksVersion: 30 });

    expect(hasTargetMeasureVocalAnacrusis({
      track: bus, inst: puxInst, rawTracks: allTracks, targetMeasureIdx: 0, timeSig: '4/4', soloId: null,
    })).toBe(true);

    const bPre = resolveToadaSweepBundle({
      track: bus, inst: puxInst, rawTracks: allTracks,
      measureIdx: 0, nextMeasureIdx: 1, prevMeasureIdx: null,
      hasPrevMeasure: false, hasNextMeasure: true, canSweepN: false, canSweepP: false,
      isPlayheadActive: true, isPreRollNow: true,
      currTimeSig: '4/4', soloId: null, currMap: null, nextMap: null, prevMap: null,
    });
    expect(bPre.curr.geom.puxSteps[0].active).toBe(false);
    expect(bPre.curr.geom.puxSteps[10].active).toBe(true);
    expect(bPre.curr.geom.puxSteps[10].isAnacrusis).toBe(true);
    expect(bPre.curr.geom.puxSteps[10].syl).toBe('Ne-');

    const stepsSpy = makeToadaCanvasSpy();
    const sState = createRodaStepsCanvasState();
    syncRodaStepsCanvas({
      ctx: stepsSpy.ctx, canvasPx: 1200, scaleFactor: 1, state: sState, visSig: 'p1',
      visibleTracks: [bus], rawTracks: allTracks,
      isCurrentlyPlaying: true, isPlayheadActive: true, isPreRollNow: true,
      disableSmoothBroomFade: false, playheadRatio: 0, rodaSweepMode: 'sweep6h',
      measureIdx: 0, nextMeasureIdx: 1, prevMeasureIdx: null,
      hasPrevMeasure: false, hasNextMeasure: true,
      currTimeSig: '4/4', nextTimeSig: '4/4', prevTimeSig: '4/4',
      soloId: null, soloVarId: null, dynamicScale: 1.5, isLeftHanded: false, isEco: false, isDark: false,
      themeWood: 'rgb(139, 42, 26)', themeBorder: 'rgb(26, 26, 26)', themeText: 'rgb(26, 26, 26)',
      voiceColors: TEST_VOICE_COLORS,
    });
    expect(stepsSpy.drawAlphas.length).toBe(3);

    const hitPercSpy = makeToadaCanvasSpy();
    paintRodaHitBounceCanvas({
      hitCanvas: hitPercSpy.canvas, targetPx: 1200, scaleFactor: 1, state: createRodaHitBounceState(),
      visibleTracks: [percTrack], rawTracks: allTracks,
      isCurrentlyPlaying: true, isPlayheadActive: true, isPreRollNow: true, preRollVoiceRatio: 10 / 16 + 0.01,
      disableAnimations: false, disableSmoothBroomFade: false, playheadRatio: 0, rodaSweepMode: 'sweep6h',
      measureIdx: 0, nextMeasureIdx: 1, prevMeasureIdx: null,
      hasPrevMeasure: false, hasNextMeasure: true,
      currTimeSig: '4/4', nextTimeSig: '4/4', prevTimeSig: '4/4',
      soloId: null, dynamicScale: 1.5, isLeftHanded: false,
      themeWood: 'rgb(139, 42, 26)', themeBorder: 'rgb(26, 26, 26)', voiceColors: TEST_VOICE_COLORS,
    });
    expect(hitPercSpy.drawAlphas.length).toBe(0);

    const hitVoicePreSpy = makeToadaCanvasSpy();
    paintRodaHitBounceCanvas({
      hitCanvas: hitVoicePreSpy.canvas, targetPx: 1200, scaleFactor: 1, state: createRodaHitBounceState(),
      visibleTracks: [bus], rawTracks: allTracks,
      isCurrentlyPlaying: true, isPlayheadActive: true, isPreRollNow: true, preRollVoiceRatio: 10 / 16 + 0.01,
      disableAnimations: false, disableSmoothBroomFade: false, playheadRatio: 0, rodaSweepMode: 'sweep6h',
      measureIdx: 0, nextMeasureIdx: 1, prevMeasureIdx: null,
      hasPrevMeasure: false, hasNextMeasure: true,
      currTimeSig: '4/4', nextTimeSig: '4/4', prevTimeSig: '4/4',
      soloId: null, dynamicScale: 1.5, isLeftHanded: false,
      themeWood: 'rgb(139, 42, 26)', themeBorder: 'rgb(26, 26, 26)', voiceColors: TEST_VOICE_COLORS,
    });
    expect(hitVoicePreSpy.getClips()).toBe(0);
    expect(hitVoicePreSpy.drawAlphas.length).toBeGreaterThan(0);

    const hitEnterM1Spy = makeToadaCanvasSpy();
    paintRodaHitBounceCanvas({
      hitCanvas: hitEnterM1Spy.canvas, targetPx: 1200, scaleFactor: 1, state: createRodaHitBounceState(),
      visibleTracks: [bus], rawTracks: allTracks,
      isCurrentlyPlaying: true, isPlayheadActive: true, isPreRollNow: false, usePreRollVirtualPrev: true,
      disableAnimations: false, disableSmoothBroomFade: false, playheadRatio: 0.14, rodaSweepMode: 'sweep6h',
      measureIdx: 0, nextMeasureIdx: 1, prevMeasureIdx: null,
      hasPrevMeasure: false, hasNextMeasure: true,
      currTimeSig: '4/4', nextTimeSig: '4/4', prevTimeSig: '4/4',
      soloId: null, dynamicScale: 1.5, isLeftHanded: false,
      themeWood: 'rgb(139, 42, 26)', themeBorder: 'rgb(26, 26, 26)', voiceColors: TEST_VOICE_COLORS,
    });
    expect(hitEnterM1Spy.getClips()).toBe(0);
    expect(hitEnterM1Spy.drawAlphas.some((a) => a > 0.05 && a < 0.95)).toBe(true);

    clearRodaToadaTrackCache();
    const pNoAnac = { ...pM1, id: 402, preRollActiveSteps: Array(16).fill(0), preRollLyrics: Array(16).fill('') };
    const noAnacSet = makeToadaTracksFixture([pNoAnac], []);
    const bDirect = resolveToadaSweepBundle({
      track: noAnacSet.bus, inst: noAnacSet.puxInst, rawTracks: [noAnacSet.pux, noAnacSet.coro, noAnacSet.bus],
      measureIdx: 0, nextMeasureIdx: 1, prevMeasureIdx: null,
      hasPrevMeasure: false, hasNextMeasure: true, canSweepN: false, canSweepP: false,
      isPlayheadActive: true, isPreRollNow: true,
      currTimeSig: '4/4', soloId: null, currMap: null, nextMap: null, prevMap: null,
    });
    expect(bDirect.curr.geom.puxSteps[0].active).toBe(true);
    expect(bDirect.curr.geom.puxSteps[0].syl).toBe('An-');
  });

  it('élimine toute pastille "───"/"-"/"—" sur une longue tenue franchissant 12h (M11), affiche la chute +1T à l’arrêt et protège les syllabes liées + P+C', () => {
    const active32 = Array(32).fill(0);
    const lyrics32 = Array(32).fill('');
    const notes32 = Array(32).fill('');
    for (let i = 12; i <= 30; i++) {
      active32[i] = 'P';
      notes32[i] = 'D4';
      lyrics32[i] = i === 12 ? 'bor' : i === 30 ? '—' : '───';
    }
    const holdPat: any = {
      id: 410, name: 'Tambor', steps: 32, timeSignature: '4/4',
      activeSteps: active32, lyrics: lyrics32, notes: notes32,
      tailActiveSteps: ['P', 0, 0, 0], tailLyrics: ['tu', '', '', ''], tailNotes: ['C4', '', '', ''],
      measureAssignments: [true, true, false],
    };
    const { pux, coro, bus, puxInst } = makeToadaTracksFixture([holdPat], []);
    const { puxSteps } = extractVoiceSteps(
      16, true, holdPat, null, null, null, null, puxInst,
      holdPat.activeSteps, null, null, null, null, null, -1, 4, 4,
      { puxStepOffset: 16, coroStepOffset: 0, nextPuxIsBlockStart: false, nextCoroIsBlockStart: false, prevPuxIsBlockEnd: false, prevCoroIsBlockEnd: false }
    );
    expect(puxSteps[0].active).toBe(true);
    expect(puxSteps[0].isProlongation).toBe(true);
    expect(puxSteps[14].isProlongation).toBe(true);
    const blocks = buildVoiceBlocks(puxSteps, 16);
    expect(blocks).toEqual([{ startIndex: 0, endIndex: 14, isAnacrusis: false }]);
    expect(resolveVoicePastilleLabels(
      { active: true, note: 'D4', syl: '—', isProlongation: false, isAnacrusis: false },
      { active: false, note: '', syl: '', isProlongation: false, isAnacrusis: false }
    )).toBeNull();

    useSequencerStore.setState({ tracks: [pux, coro, bus], totalMeasures: 3, timeSig: '4/4', rodaSweepMode: 'sweep6h', tracksVersion: 31 });
    const bRestTail = resolveToadaSweepBundle({
      track: bus, inst: puxInst, rawTracks: [pux, coro, bus],
      measureIdx: 2, nextMeasureIdx: 0, prevMeasureIdx: null,
      hasPrevMeasure: false, hasNextMeasure: false, canSweepN: false, canSweepP: false,
      isPlayheadActive: false, isPreRollNow: false,
      currTimeSig: '4/4', soloId: null, currMap: null, nextMap: null, prevMap: null,
    });
    expect(bRestTail.curr.geom.puxSteps[0].active).toBe(true);
    expect(bRestTail.curr.geom.puxSteps[0].syl).toBe('tu');
    expect(bRestTail.curr.geom.puxSteps[0].isProlongation).toBe(false);

    const converted = convertToadaPattern({
      id: 'pat-linked', name: 'BaqueVirado', measuresCount: 1, grammarVersion: 2,
      mainSteps: [
        { active: true, note: 'C4', midiNumber: 60, syllable: 'ba-' },
        { active: true, note: '───', midiNumber: 60, syllable: 'que', isTie: true },
        { active: true, note: '───', midiNumber: 60, syllable: 'trou', isTie: true },
      ],
    }, 'puxador', 900, 100, 2);
    expect(converted.lyrics?.[1]).toBe('que');
    expect(converted.lyrics?.[2]).toBe('trou');

    const slots = buildToadaConductorSlots(
      [{ puxadorPatternId: 10, coroPatternId: '20', measuresCount: 2 }],
      [{ id: '10', measuresCount: 2 }, { id: 20, measuresCount: 2 }],
      new Map([['10', 1001], ['20', 2002]])
    );
    expect(slots[0].puxadorPatternId).toBe(1001);
    expect(slots[0].coroPatternId).toBe(2002);
  });
});
