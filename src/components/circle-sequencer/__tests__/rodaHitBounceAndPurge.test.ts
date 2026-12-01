// @ts-ignore
import { beforeEach, describe, expect, it } from 'vitest';
import { instrumentsConfig } from '../../../data';
import { useSequencerStore } from '../../../stores/useSequencerStore';
import { getContrastColor, getInstrumentPrimaryStrongColor } from '../../../utils/colorHelpers';
import { drawSplitStepPastille } from '../drawSplitStepPastille';
import { paintRodaHitBounceCanvas } from '../paintRodaHitBounceCanvas';
import { createRodaHitBounceState, MAX_RODA_HIT_DIRTY_RECTS, purgeRodaHitBounceCanvas } from '../rodaHitBounceDirtyBuffer';
import { clearRodaTrackFrameCache } from '../rodaTrackFrameCache';
import { resetXiloTextureAtlas } from '../xiloTextureAtlas';

function makeHitCanvasMock(px = 1200) {
  const draws: Array<{ dw: number; dh: number }> = [];
  const clears: Array<{ x: number; y: number; w: number; h: number }> = [];
  const noop = () => {};
  const ctx: any = {
    save: noop, restore: noop, setTransform: noop, translate: noop, scale: noop,
    beginPath: noop, closePath: noop, moveTo: noop, lineTo: noop, arc: noop, rect: noop, clip: noop,
    stroke: noop, fill: noop, setLineDash: noop, fillText: noop,
    clearRect: (x: number, y: number, w: number, h: number) => { clears.push({ x, y, w, h }); },
    drawImage: (...args: any[]) => {
      const dw = args.length === 9 ? args[7] : args[3];
      const dh = args.length === 9 ? args[8] : args[4];
      draws.push({ dw, dh });
    },
    globalAlpha: 1, globalCompositeOperation: 'source-over',
  };
  const canvas: any = { width: px, height: px, getContext: () => ctx };
  return { canvas: canvas as HTMLCanvasElement, ctx: ctx as CanvasRenderingContext2D, draws, clears };
}

describe('Roda 60 FPS Hit Bounce (Float32Array(256)), Purge & Agbê Contrast', () => {
  beforeEach(() => {
    resetXiloTextureAtlas();
    clearRodaTrackFrameCache();
  });

  it('alloue 256 floats (64 dirty-rects), fait rebondir pilote + piste liée + variation + râ et purge dès !isPlaying ou disableAnimations', () => {
    const state = createRodaHitBounceState();
    expect(state.dirtyRects.length).toBe(256);
    expect(MAX_RODA_HIT_DIRTY_RECTS).toBe(64);

    const pilot: any = {
      id: 1, instrumentIdx: 0, customName: 'Marcante', isLinkMaster: true, isMute: false, isSolo: false, isHidden: false,
      patterns: [{ id: 10, name: 'Base', steps: 16, activeSteps: ['D', ['e', 'd'], 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 'E'], variations: [{ id: 'v1', name: 'Var', steps: ['D', ['e', 'd'], 'A', 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 'E'] }], measureAssignments: [true] }],
    };
    const partner: any = {
      id: 2, instrumentIdx: 2, customName: 'Repique', linkedToTrackId: 1, isMute: false, isSolo: false, isHidden: false,
      patterns: [{ id: 20, name: 'Link', steps: 16, activeSteps: ['D', 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], measureAssignments: [true] }],
    };
    useSequencerStore.setState({ tracks: [pilot, partner], totalMeasures: 1, timeSig: '4/4', rodaSweepMode: 'sweep6h', tracksVersion: 1 });

    const mock = makeHitCanvasMock(1200);
    const varRef = { current: { 1: ['D', ['e', 'd'], 'A', 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 'E'] } };
    const common = {
      hitCanvas: mock.canvas, targetPx: 1200, scaleFactor: 1, state, visibleTracks: [pilot, partner], rawTracks: [pilot, partner],
      isPlayheadActive: true, isPreRollNow: false, rodaSweepMode: 'sweep6h' as const,
      measureIdx: 0, nextMeasureIdx: 0, prevMeasureIdx: null, hasPrevMeasure: false, hasNextMeasure: true,
      currTimeSig: '4/4', nextTimeSig: '4/4', prevTimeSig: '4/4', soloId: null, dynamicScale: 1.5,
      isLeftHanded: false, themeWood: '#8b2a1a', themeBorder: '#1a1a1a', activeVariationsRef: varRef as any,
    };

    // Départ à froid à 12h (playheadRatio = 0.01) : pilote + piste liée rebondissent sur le pas 0 (pas 15 à 11h15 ignoré !)
    paintRodaHitBounceCanvas({ ...common, isCurrentlyPlaying: true, disableAnimations: false, playheadRatio: 0.01 });
    expect(state.dirtyCount).toBe(2);
    expect(mock.draws.length).toBeGreaterThanOrEqual(4);

    // Purge immédiate dès Pause / Stop (!isCurrentlyPlaying)
    mock.draws.length = 0; mock.clears.length = 0;
    paintRodaHitBounceCanvas({ ...common, isCurrentlyPlaying: false, disableAnimations: false, playheadRatio: 0.01 });
    expect(mock.clears.length).toBe(2);
    expect(state.dirtyCount).toBe(0);
    expect(mock.draws.length).toBe(0);

    // Coupure stricte sous ecoConfig.disableAnimations === true
    paintRodaHitBounceCanvas({ ...common, isCurrentlyPlaying: true, disableAnimations: false, playheadRatio: 0.13 });
    expect(state.dirtyCount).toBeGreaterThan(0);
    mock.clears.length = 0; mock.draws.length = 0;
    paintRodaHitBounceCanvas({ ...common, isCurrentlyPlaying: true, disableAnimations: true, playheadRatio: 0.13 });
    expect(mock.clears.length).toBeGreaterThan(0);
    expect(state.dirtyCount).toBe(0);
    expect(mock.draws.length).toBe(0);

    // Pastille coupée bicolore préservée pendant le rebond
    drawSplitStepPastille(mock.ctx, 600, 300, 18, true, false, '#8b2a1a', '#c9a724', 'D', 'E', '#f4ecd8', '#1a1a1a', true, false, '#8b2a1a', '#1a1a1a', 1.2, 0.9, false);
    expect(mock.draws.length).toBe(4);
    purgeRodaHitBounceCanvas(mock.canvas, state);
  });

  it('bascule automatiquement en encre sombre sur Repique et Agbê, et en crème clair sur Marcante, Caixa et Gonguê', () => {
    const check = (id: string) => {
      const inst = instrumentsConfig.find((i) => i.id === id)!;
      return getContrastColor(getInstrumentPrimaryStrongColor(inst));
    };
    expect(check('repique')).toBe('#1a1a1a');
    expect(check('agbe')).toBe('#1a1a1a');
    expect(check('marcante')).toBe('#f4ecd8');
    expect(check('caixa')).toBe('#f4ecd8');
    expect(check('gongue')).toBe('#f4ecd8');
  });
});
