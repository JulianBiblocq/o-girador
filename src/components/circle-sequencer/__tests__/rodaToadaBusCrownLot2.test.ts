// @ts-ignore
import { beforeEach, describe, expect, it } from 'vitest';
import { useSequencerStore } from '../../../stores/useSequencerStore';
import { computeRodaStepAngles } from '../../../utils/rodaTimeSigGeometry';
import { drawGouacheRibbon } from '../drawGouacheRibbon';
import { drawSingleVoicePastille } from '../drawSingleVoicePastille';
import { paintRodaHitBounceCanvas } from '../paintRodaHitBounceCanvas';
import { createRodaHitBounceState } from '../rodaHitBounceDirtyBuffer';
import { createRodaStepsCanvasState, syncRodaStepsCanvas } from '../rodaStepsCanvasPainter';
import {
  buildToadaRibbonSegments,
  SHARED_RIBBON_RADIAL_OFFSET,
  SHARED_RIBBON_WIDTH_FACTOR,
  SOLO_RIBBON_WIDTH_FACTOR,
} from '../rodaToadaRibbonLayout';
import { resolveToadaSweepBundle } from '../rodaToadaSweepMath';
import { clearRodaToadaTrackCache } from '../rodaToadaTrackCache';
import { clearRodaTrackFrameCache } from '../rodaTrackFrameCache';
import { ATLAS_SIZE, resetXiloTextureAtlas } from '../xiloTextureAtlas';
import { getOrCreateXiloVoiceAtlasStamp, resolveVoicePastilleLabels } from '../xiloVoiceAtlasStamp';
import { makeToadaCanvasSpy, makeToadaTracksFixture } from './rodaToadaTestHelpers';

const TEST_VOICE_COLORS = {
  voicePuxador: 'rgb(194, 94, 56)',
  voiceCoro: 'rgb(42, 157, 143)',
  voicePuxadorRim: 'rgb(233, 204, 168)',
  voiceCoroRim: 'rgb(179, 220, 216)',
  voiceAnacrusisRim: 'rgb(244, 236, 216)',
  voiceInkOnFill: 'rgb(255, 255, 255)',
};

describe('Lot 2 — Couronne Bus Toada : Pastilles Bicolores P+C, Double Arc & Balai 32 Pas / Anacrouse', () => {
  beforeEach(() => {
    resetXiloTextureAtlas();
    clearRodaTrackFrameCache();
    clearRodaToadaTrackCache();
  });

  it('cuit les pastilles bicolores P+C sans ctx.clip(), applique unisson vs divergent, respecte globalAlpha et sépare le double arc concentrique', () => {
    const pUnison = { active: true, note: 'C4', syl: 'An-', isProlongation: false, isAnacrusis: false };
    const cUnison = { active: true, note: 'C4', syl: 'an', isProlongation: false, isAnacrusis: false };
    expect(resolveVoicePastilleLabels(pUnison, cUnison)).toEqual({
      mode: 'split', pText: 'An', cText: 'an', isUnison: true, centerText: 'An',
    });

    const pDiv = { active: true, note: 'D4', syl: 'Ma-', isProlongation: false, isAnacrusis: false };
    const cDiv = { active: true, note: 'G3', syl: 'Ô', isProlongation: false, isAnacrusis: true };
    expect(resolveVoicePastilleLabels(pDiv, cDiv)).toEqual({
      mode: 'split', pText: 'Ma', cText: 'Ô', isUnison: false, centerText: '',
    });

    const spy = makeToadaCanvasSpy();
    spy.ctx.globalAlpha = 0.26;
    drawSingleVoicePastille(spy.ctx, 600, 300, 22, pUnison, cUnison, 1.4, 'rgb(26, 26, 26)', TEST_VOICE_COLORS);
    expect(spy.getClips()).toBe(0);
    expect(spy.getArcs()).toBe(0);
    expect(spy.drawAlphas).toEqual([0.26]);

    spy.reset();
    spy.ctx.globalAlpha = 0.55;
    drawSingleVoicePastille(spy.ctx, 600, 300, 22, pDiv, cDiv, 1.4, 'rgb(26, 26, 26)', TEST_VOICE_COLORS);
    expect(spy.getClips()).toBe(0);
    expect(spy.drawAlphas).toEqual([0.55]);

    const stamp = getOrCreateXiloVoiceAtlasStamp({
      pStep: pUnison, cStep: cUnison, radiusSize: 22, dynamicScale: 1.4,
      themeBorder: 'rgb(26, 26, 26)', voiceColors: TEST_VOICE_COLORS,
    });
    expect(stamp?.canvas.width).toBe(ATLAS_SIZE);

    const angles = computeRodaStepAngles('4/4', [4, 4, 4, 4]);
    const tRad = 320;
    const dScale = 1.5;
    const segs = buildToadaRibbonSegments(
      [{ startIndex: 0, endIndex: 5, isAnacrusis: false }],
      [{ startIndex: 2, endIndex: 5, isAnacrusis: false }],
      angles, 16, tRad, dScale
    );
    const puxSolo = segs.find((s) => s.voice === 'puxador' && !s.isShared)!;
    const puxShared = segs.find((s) => s.voice === 'puxador' && s.isShared)!;
    const coroShared = segs.find((s) => s.voice === 'coro' && s.isShared)!;
    expect(puxSolo.radius).toBeCloseTo(tRad, 4);
    expect(puxSolo.lineWidth).toBeCloseTo(SOLO_RIBBON_WIDTH_FACTOR * dScale, 4);
    expect(puxShared.radius).toBeCloseTo(tRad + SHARED_RIBBON_RADIAL_OFFSET * dScale, 4);
    expect(coroShared.radius).toBeCloseTo(tRad - SHARED_RIBBON_RADIAL_OFFSET * dScale, 4);
    expect(puxShared.lineWidth).toBeCloseTo(SHARED_RIBBON_WIDTH_FACTOR * dScale, 4);
    expect(coroShared.lineWidth).toBeCloseTo(SHARED_RIBBON_WIDTH_FACTOR * dScale, 4);
    expect(puxShared.radius - puxShared.lineWidth / 2).toBeGreaterThan(coroShared.radius + coroShared.lineWidth / 2);

    spy.reset();
    spy.ctx.globalAlpha = 0.26;
    drawGouacheRibbon(
      spy.ctx, 600, 600, puxShared.radius, puxShared.thetaStart, puxShared.thetaEnd,
      puxShared.thetaFilEnd, TEST_VOICE_COLORS.voicePuxador, dScale, { mainWidth: puxShared.lineWidth }
    );
    expect(spy.strokeAlphas.length).toBeGreaterThan(0);
    expect(spy.strokeAlphas.every((a) => a <= 0.2601)).toBe(true);
  });

  it('balaye un motif 32 pas M1 (0..15) -> M2 (16..31) sans faux ostinato, sans faux cache-hit à 12h ni fausse anacrouse en fin de M1', () => {
    const active32 = Array(32).fill(0);
    const lyrics32 = Array(32).fill('');
    const notes32 = Array(32).fill('');
    active32[0] = 1; lyrics32[0] = 'Ma'; notes32[0] = 'C4';
    active32[16] = 1; lyrics32[16] = 'Ca'; notes32[16] = 'E4';
    const pre32 = Array(16).fill(0);
    const preLyr32 = Array(16).fill('');
    pre32[12] = 1; preLyr32[12] = 'Pre';

    const p32 = {
      id: 201, name: 'Toada32', steps: 32, timeSignature: '4/4',
      activeSteps: active32, lyrics: lyrics32, notes: notes32,
      preRollActiveSteps: pre32, preRollLyrics: preLyr32, preRollNotes: Array(16).fill('G4'),
      tailActiveSteps: [1, 0, 0, 0], tailLyrics: ['Fim', '', '', ''], tailNotes: ['C4', '', '', ''],
      measureAssignments: [true, true, false],
    };
    const pM3 = {
      id: 202, name: 'M3', steps: 16, timeSignature: '4/4',
      activeSteps: [1, ...Array(15).fill(0)], lyrics: ['Sol', ...Array(15).fill('')], notes: ['D4', ...Array(15).fill('')],
      measureAssignments: [false, false, true],
    };
    const { pux, coro, bus, puxInst } = makeToadaTracksFixture([p32, pM3], []);
    useSequencerStore.setState({ tracks: [pux, coro, bus], totalMeasures: 3, timeSig: '4/4', rodaSweepMode: 'sweep6h', tracksVersion: 10 });

    const bM0 = resolveToadaSweepBundle({
      track: bus, inst: puxInst, rawTracks: [pux, coro, bus],
      measureIdx: 0, nextMeasureIdx: 1, prevMeasureIdx: null,
      hasPrevMeasure: false, hasNextMeasure: true, canSweepN: true, canSweepP: false,
      currTimeSig: '4/4', soloId: null, currMap: null, nextMap: null, prevMap: null,
    });
    expect(bM0.curr.geom.puxSteps[0].syl).toBe('Ma');
    expect(bM0.curr.geom.puxSteps[12].active).toBe(false);
    expect(bM0.next.geom.puxSteps[0].syl).toBe('Ca');

    const hitSpy = makeToadaCanvasSpy();
    const hState = createRodaHitBounceState();
    paintRodaHitBounceCanvas({
      hitCanvas: hitSpy.canvas, targetPx: 1200, scaleFactor: 1, state: hState,
      visibleTracks: [bus], rawTracks: [pux, coro, bus],
      isCurrentlyPlaying: true, isPlayheadActive: true, isPreRollNow: false,
      disableAnimations: false, disableSmoothBroomFade: false,
      playheadRatio: 0.52, rodaSweepMode: 'sweep6h',
      measureIdx: 0, nextMeasureIdx: 1, prevMeasureIdx: null,
      hasPrevMeasure: false, hasNextMeasure: true,
      currTimeSig: '4/4', nextTimeSig: '4/4', prevTimeSig: '4/4',
      soloId: null, dynamicScale: 1.5, isLeftHanded: false,
      themeWood: 'rgb(139, 42, 26)', themeBorder: 'rgb(26, 26, 26)', voiceColors: TEST_VOICE_COLORS,
    });
    expect(hitSpy.getClips()).toBe(0);
    expect(hitSpy.drawAlphas.length).toBe(2);
    expect(hitSpy.drawAlphas.every((a) => a > 0.05 && a < 0.95)).toBe(true);

    const bM1 = resolveToadaSweepBundle({
      track: bus, inst: puxInst, rawTracks: [pux, coro, bus],
      measureIdx: 1, nextMeasureIdx: 2, prevMeasureIdx: 0,
      hasPrevMeasure: true, hasNextMeasure: true, canSweepN: true, canSweepP: true,
      currTimeSig: '4/4', soloId: null, currMap: null, nextMap: null, prevMap: null,
    });
    expect(bM1.curr.geom.puxSteps[0].syl).toBe('Ca');
    expect(bM1.prev.geom.puxSteps[0].syl).toBe('Ma');
  });

  it('révèle progressivement l’anacrouse 6h -> 12h (pas 8..15) indépendamment pour Puxador et Coro et après un Baque instrumental', () => {
    const pM1Steps = Array(16).fill(0);
    const pM1Lyr = Array(16).fill('');
    const pM1Notes = Array(16).fill('');
    for (let i = 8; i <= 11; i++) { pM1Steps[i] = 1; pM1Lyr[i] = i === 8 ? 'Ô' : '───'; pM1Notes[i] = 'C4'; }
    const pM2Pre = Array(16).fill(0);
    const pM2PreLyr = Array(16).fill('');
    pM2Pre[12] = 1; pM2PreLyr[12] = 'Ê';
    const cM2Pre = Array(16).fill(0);
    const cM2PreLyr = Array(16).fill('');
    cM2Pre[8] = 1; cM2PreLyr[8] = 'Á';

    const p1 = { id: 301, name: 'PM1', steps: 16, activeSteps: pM1Steps, lyrics: pM1Lyr, notes: pM1Notes, measureAssignments: [false, true, false] };
    const p2 = { id: 302, name: 'PM2', steps: 16, activeSteps: [1, ...Array(15).fill(0)], lyrics: ['La'], notes: ['D4'], preRollActiveSteps: pM2Pre, preRollLyrics: pM2PreLyr, preRollNotes: Array(16).fill('D4'), measureAssignments: [false, false, true] };
    const c2 = { id: 303, name: 'CM2', steps: 16, activeSteps: [1, ...Array(15).fill(0)], lyrics: ['Lo'], notes: ['G3'], preRollActiveSteps: cM2Pre, preRollLyrics: cM2PreLyr, preRollNotes: Array(16).fill('G3'), measureAssignments: [false, false, true] };

    const { pux, coro, bus, puxInst, coroInst } = makeToadaTracksFixture([p1, p2], [c2]);
    useSequencerStore.setState({ tracks: [pux, coro, bus], totalMeasures: 3, timeSig: '4/4', rodaSweepMode: 'sweep6h', tracksVersion: 20 });

    const bM1 = resolveToadaSweepBundle({
      track: bus, inst: puxInst, rawTracks: [pux, coro, bus],
      measureIdx: 1, nextMeasureIdx: 2, prevMeasureIdx: 0,
      hasPrevMeasure: true, hasNextMeasure: true, canSweepN: true, canSweepP: true,
      currTimeSig: '4/4', soloId: null, currMap: null, nextMap: null, prevMap: null,
    });
    expect(bM1.curr.geom.puxSteps[8].active).toBe(true);
    expect(bM1.curr.geom.puxSteps[8].isAnacrusis).toBe(false);
    expect(bM1.curr.geom.coroSteps[8].active).toBe(true);
    expect(bM1.curr.geom.coroSteps[8].isAnacrusis).toBe(true);
    expect(bM1.curr.geom.puxSteps[12].active).toBe(true);
    expect(bM1.curr.geom.puxSteps[12].isAnacrusis).toBe(true);

    const bCoroOnly = resolveToadaSweepBundle({
      track: coro, inst: coroInst, rawTracks: [pux, coro],
      measureIdx: 1, nextMeasureIdx: 2, prevMeasureIdx: 0,
      hasPrevMeasure: true, hasNextMeasure: true, canSweepN: true, canSweepP: true,
      currTimeSig: '4/4', soloId: null, currMap: null, nextMap: null, prevMap: null,
    });
    expect(bCoroOnly.curr.geom.coroSteps[8].active).toBe(true);
    expect(bCoroOnly.curr.geom.puxSteps.every((s) => !s.active)).toBe(true);

    clearRodaToadaTrackCache();
    const baqueSet = makeToadaTracksFixture([p2], [c2]);
    useSequencerStore.setState({ tracks: [baqueSet.pux, baqueSet.coro, baqueSet.bus], totalMeasures: 3, timeSig: '4/4', rodaSweepMode: 'sweep6h', tracksVersion: 21 });

    const stepsSpy = makeToadaCanvasSpy();
    const hitSpy = makeToadaCanvasSpy();
    const sState = createRodaStepsCanvasState();
    const hState = createRodaHitBounceState();
    const common = {
      visibleTracks: [baqueSet.bus], rawTracks: [baqueSet.pux, baqueSet.coro, baqueSet.bus],
      isCurrentlyPlaying: true, isPlayheadActive: true, rodaSweepMode: 'sweep6h' as const,
      measureIdx: 1, nextMeasureIdx: 2, prevMeasureIdx: 0,
      hasPrevMeasure: true, hasNextMeasure: true,
      currTimeSig: '4/4', nextTimeSig: '4/4', prevTimeSig: '4/4',
      soloId: null, dynamicScale: 1.5, isLeftHanded: false,
      themeWood: 'rgb(139, 42, 26)', themeBorder: 'rgb(26, 26, 26)', voiceColors: TEST_VOICE_COLORS,
    };

    syncRodaStepsCanvas({ ...common, ctx: stepsSpy.ctx, canvasPx: 1200, scaleFactor: 1, state: sState, visSig: '99', disableSmoothBroomFade: false, soloVarId: null, isEco: false, isDark: false, themeText: 'rgb(26, 26, 26)', playheadRatio: 0.025 });
    paintRodaHitBounceCanvas({ ...common, hitCanvas: hitSpy.canvas, targetPx: 1200, scaleFactor: 1, state: hState, isPreRollNow: false, disableAnimations: false, disableSmoothBroomFade: false, playheadRatio: 0.025 });
    expect(hitSpy.getClips()).toBe(0);
    expect(hitSpy.drawAlphas.some((a) => a > 0.05 && a < 0.95)).toBe(true);

    hitSpy.reset();
    paintRodaHitBounceCanvas({ ...common, hitCanvas: hitSpy.canvas, targetPx: 1200, scaleFactor: 1, state: hState, isPreRollNow: false, disableAnimations: false, disableSmoothBroomFade: false, playheadRatio: 0.51 });
    expect(hitSpy.getClips()).toBe(0);
    expect(hitSpy.drawAlphas.length).toBeGreaterThan(0);
  });
});
