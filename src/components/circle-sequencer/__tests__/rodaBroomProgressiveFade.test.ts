// @ts-ignore
import { beforeEach, describe, expect, it } from 'vitest';
import { instrumentsConfig } from '../../../data';
import { recalculateLookaheadForQueuedMeasure, resetLiveVariationLookahead } from '../../../hooks/audio-sync/liveVariationLookaheadEngine';
import { useSequencerStore } from '../../../stores/useSequencerStore';
import { paintRodaHitBounceCanvas } from '../paintRodaHitBounceCanvas';
import { BROOM_FADE_SPAN_P, evaluateBroomWindowAtP } from '../rodaBroomFadeMath';
import { createRodaHitBounceState } from '../rodaHitBounceDirtyBuffer';
import { createRodaStepsCanvasState, syncRodaStepsCanvas } from '../rodaStepsCanvasPainter';
import { clearRodaToadaTrackCache } from '../rodaToadaTrackCache';
import { clearRodaTrackFrameCache } from '../rodaTrackFrameCache';
import { shouldShowRodaSweepBroom } from '../rodaTwinRotorMath';
import { resetXiloTextureAtlas } from '../xiloTextureAtlas';

function makeCanvasRecorder(px = 1200) {
  const alphas: number[] = [];
  let clears = 0, clips = 0, arcs = 0;
  const noop = () => {};
  const ctx: any = {
    globalAlpha: 1, globalCompositeOperation: 'source-over', lineWidth: 1, strokeStyle: '', fillStyle: '', font: '',
    save() { this._a = this.globalAlpha; }, restore() { if (this._a !== undefined) this.globalAlpha = this._a; },
    setTransform: noop, translate: noop, scale: noop, beginPath: noop, closePath: noop, moveTo: noop, lineTo: noop,
    quadraticCurveTo: noop, rect: noop, fill: noop, setLineDash: noop, fillText: noop, strokeText: noop,
    arc: () => { arcs++; }, stroke: () => {}, clip: () => { clips++; },
    clearRect: () => { clears++; },
    drawImage: function () { alphas.push(Number(this.globalAlpha.toFixed(4))); },
  };
  return {
    canvas: { width: px, height: px, getContext: () => ctx } as unknown as HTMLCanvasElement,
    ctx: ctx as CanvasRenderingContext2D,
    alphas, getClears: () => clears, getClips: () => clips, getArcs: () => arcs,
    reset: () => { alphas.length = 0; clears = 0; clips = 0; arcs = 0; },
  };
}

describe('Balai 6h Roda — Fondu smoothstep PC, Repli binaire Mobile, Garde à froid, Râ, Piste liée & Toada', () => {
  beforeEach(() => {
    resetXiloTextureAtlas(); clearRodaTrackFrameCache(); clearRodaToadaTrackCache(); resetLiveVariationLookahead();
  });

  it('garantit 0.00 ms/frame sur ostinato, fondu croisé sur PC, interpolation simple d’opacité (piste liée) et sous-pas râ indépendant', () => {
    expect(BROOM_FADE_SPAN_P).toBeCloseTo(0.06, 5);
    const pilot: any = {
      id: 1, instrumentIdx: 0, customName: 'Marcante', isLinkMaster: true, isMute: false, isSolo: false, isHidden: false,
      patterns: [
        { id: 10, name: 'M0', steps: 16, activeSteps: ['D', 0, ['D', 'e'], ...Array(13).fill(0)], measureAssignments: [true, false] },
        { id: 11, name: 'M1', steps: 16, activeSteps: ['E', 0, ['A', 'e'], ...Array(13).fill(0)], measureAssignments: [false, true] },
      ],
    };
    const linked: any = {
      id: 2, instrumentIdx: 2, customName: 'Repique', linkedToTrackId: 1, isMute: false, isSolo: false, isHidden: false,
      patterns: [{ id: 20, name: 'Ostinato', steps: 16, activeSteps: ['D', ...Array(15).fill(0)], measureAssignments: [true, true] }],
    };
    useSequencerStore.setState({ tracks: [pilot, linked], totalMeasures: 2, timeSig: '4/4', measureTimeSigs: { 0: '4/4', 1: '4/4' } as any, rodaSweepMode: 'sweep6h', tracksVersion: 1 });

    const stepsRec = makeCanvasRecorder(), hitRec = makeCanvasRecorder(), sState = createRodaStepsCanvasState(), hState = createRodaHitBounceState();
    const common = {
      visibleTracks: [pilot, linked], rawTracks: [pilot, linked], isPlayheadActive: true, rodaSweepMode: 'sweep6h' as const,
      measureIdx: 0, nextMeasureIdx: 1, prevMeasureIdx: null as number | null, hasPrevMeasure: false, hasNextMeasure: true,
      currTimeSig: '4/4', nextTimeSig: '4/4', prevTimeSig: '4/4', soloId: null, dynamicScale: 1.4,
      isLeftHanded: false, themeWood: '#8b2a1a', themeBorder: '#1a1a1a',
    };

    // Garde départ à froid à r = 0.10 (!hasPrevMeasure) : balai masqué avant 0.494, puis aligné dès r = 0.495 sur Temps 1 (p = 0)
    expect(shouldShowRodaSweepBroom(true, false, 'sweep6h', 0.10, '4/4', '4/4', '4/4', false, true)).toBe(false);
    expect(shouldShowRodaSweepBroom(true, false, 'sweep6h', 0.495, '4/4', '4/4', '4/4', false, true)).toBe(true);
    expect(shouldShowRodaSweepBroom(true, false, 'sweep6h', 0.60, '4/4', '6/8', '4/4', true, true)).toBe(false);

    // À r = 0.52 (milieu du balai sur p = 0) : piste pilote fait fondu croisé D->E (2 draws) mais piste liée D->D (0.45->1.0) ne dessine qu'UN tampon interpolé !
    paintRodaHitBounceCanvas({ ...common, hitCanvas: hitRec.canvas, targetPx: 1200, scaleFactor: 1, state: hState, isCurrentlyPlaying: true, isPreRollNow: false, disableAnimations: false, disableSmoothBroomFade: false, playheadRatio: 0.52 });
    expect(hitRec.alphas.length).toBe(3);
    expect(hitRec.alphas[2]).toBeGreaterThan(0.45);
    expect(hitRec.alphas[2]).toBeLessThan(1.0);

    // Sous-pas râ ['D','e'] -> ['A','e'] au pas 2 (p = 0.125, pSub = 0.15625) : à r = 0.64, 'D'->'A' fond mais 'e' identique reste fixe (0 draw râ sur hitCanvas)
    hitRec.reset();
    paintRodaHitBounceCanvas({ ...common, hitCanvas: hitRec.canvas, targetPx: 1200, scaleFactor: 1, state: hState, isCurrentlyPlaying: true, isPreRollNow: false, disableAnimations: false, disableSmoothBroomFade: false, playheadRatio: 0.64 });
    expect(hitRec.alphas.length).toBe(2);

    // Sur Mobile (disableSmoothBroomFade = true) : 0 draw du balai sur hitCanvas (0.00 ms/frame)
    hitRec.reset();
    paintRodaHitBounceCanvas({ ...common, hitCanvas: hitRec.canvas, targetPx: 600, scaleFactor: 0.5, state: hState, isCurrentlyPlaying: true, isPreRollNow: false, disableAnimations: false, disableSmoothBroomFade: true, playheadRatio: 0.64 });
    expect(hitRec.alphas.length).toBe(0);

    // En Pause au milieu du balai (isCurrentlyPlaying = false, isPlayheadActive = true) : hitCanvas purgé (0 draw) et stepsCanvas fige le fondu intermédiaire
    hitRec.reset();
    paintRodaHitBounceCanvas({ ...common, hitCanvas: hitRec.canvas, targetPx: 1200, scaleFactor: 1, state: hState, isCurrentlyPlaying: false, isPlayheadActive: true, isPreRollNow: false, disableAnimations: false, disableSmoothBroomFade: false, playheadRatio: 0.64 });
    expect(hState.dirtyCount).toBe(0);
    expect(hitRec.alphas.length).toBe(0);
    stepsRec.reset();
    expect(syncRodaStepsCanvas({ ...common, ctx: stepsRec.ctx, canvasPx: 1200, scaleFactor: 1, state: sState, visSig: '1,2', isCurrentlyPlaying: false, disableSmoothBroomFade: false, soloVarId: null, isEco: false, isDark: false, themeText: '#1a1a1a', playheadRatio: 0.64 })).toBe(true);
    expect(stepsRec.alphas.some((a) => a > 0.05 && a < 0.95)).toBe(true);
  });

  it('assure la continuité C1 à 12h (p = 0.49), révèle queuedMeasure et balaye Toada + rubans gouache sans ctx.clip()', () => {
    const wBefore12h = evaluateBroomWindowAtP(0.49, 0.999, true, 'sweep6h', true, true, false).smoothAlpha;
    const wAfter12h = evaluateBroomWindowAtP(0.49, 0.001, true, 'sweep6h', true, true, false).smoothAlpha;
    expect(wAfter12h).toBeGreaterThan(wBefore12h);
    expect(wAfter12h - wBefore12h).toBeLessThan(0.08);

    const puxIdx = instrumentsConfig.findIndex((i) => i.id === 'puxador');
    const pux: any = {
      id: 10, instrumentIdx: puxIdx, customName: 'Puxador', isMute: false, isSolo: false, isHidden: false,
      patterns: [
        { id: 100, name: 'V0', steps: 16, activeSteps: [1, 1, 1, ...Array(13).fill(0)], lyrics: ['Ma', '───', '───'], notes: ['C4', 'C4', 'C4'], measureAssignments: [true, false, false] },
        { id: 102, name: 'V2', steps: 16, activeSteps: [0, 0, 1, ...Array(13).fill(0)], lyrics: ['', '', 'Ba'], notes: ['', '', 'D4'], measureAssignments: [false, false, true] },
      ],
    };
    useSequencerStore.setState({ tracks: [pux], totalMeasures: 3, queuedMeasure: 2, timeSig: '4/4', rodaSweepMode: 'sweep6h', tracksVersion: 5 });
    recalculateLookaheadForQueuedMeasure(2, [pux]);
    const hitRec = makeCanvasRecorder(), hState = createRodaHitBounceState();
    paintRodaHitBounceCanvas({
      hitCanvas: hitRec.canvas, targetPx: 1200, scaleFactor: 1, state: hState, visibleTracks: [pux], rawTracks: [pux],
      isCurrentlyPlaying: true, isPlayheadActive: true, isPreRollNow: false, disableAnimations: false, disableSmoothBroomFade: false,
      playheadRatio: 0.54, rodaSweepMode: 'sweep6h', measureIdx: 0, nextMeasureIdx: 2, prevMeasureIdx: null,
      hasPrevMeasure: false, hasNextMeasure: true, currTimeSig: '4/4', nextTimeSig: '4/4', prevTimeSig: '4/4',
      soloId: null, dynamicScale: 1.5, isLeftHanded: false, themeWood: '#8b2a1a', themeBorder: '#1a1a1a',
    });
    expect(hitRec.getClips()).toBe(0);
    expect(hitRec.getArcs()).toBeGreaterThan(0);
  });
});
