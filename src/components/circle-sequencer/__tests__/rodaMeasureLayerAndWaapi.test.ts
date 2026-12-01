// @ts-ignore
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { resetVisualAudioPll, sampleVisualAudioClock } from '../../../audio/clock/audioVsyncPll';
import { useSequencerStore } from '../../../stores/useSequencerStore';
import { getTrackRadius } from '../circleGeometry';
import { resolveRodaPedagogicalHit } from '../resolveRodaPedagogicalHit';
import { createRodaStepsCanvasState, syncRodaStepsCanvas } from '../rodaStepsCanvasPainter';
import { clearRodaTrackFrameCache } from '../rodaTrackFrameCache';
import { syncRodaTwinRotor } from '../syncRodaTwinRotor';
import { ATLAS_SIZE, getOrCreateXiloAtlasStamp, getXiloAtlasEntryCount, getXiloAtlasEpoch, resetXiloTextureAtlas } from '../xiloTextureAtlas';

function makeMockAnim(label: string) {
  return { label, currentTime: 0, playState: 'running', onfinish: null as (() => void) | null, cancel: vi.fn(), pause: vi.fn(), play: vi.fn() } as unknown as Animation;
}

function makeStepsCtx() {
  let draws = 0, clears = 0, clips = 0;
  const noop = () => {};
  const ctx: any = {
    save: noop, restore: noop, setTransform: noop, beginPath: noop, closePath: noop, moveTo: noop, lineTo: noop,
    arc: noop, stroke: noop, fill: noop, setLineDash: noop, fillText: noop,
    clearRect: () => { clears++; }, drawImage: () => { draws++; }, clip: () => { clips++; },
    globalAlpha: 1, globalCompositeOperation: 'source-over',
  };
  return { ctx: ctx as CanvasRenderingContext2D, getDraws: () => draws, getClears: () => clears, getClips: () => clips, reset: () => { draws = 0; clears = 0; clips = 0; } };
}

describe('Lot 2 — xiloTextureAtlas 2048×2048 (Epoch Reset) & stepsCanvas Zéro-Clip (0.00 ms/frame)', () => {
  beforeEach(() => { resetXiloTextureAtlas(); clearRodaTrackFrameCache(); });

  it('loge 144 grands tampons Focus dans 1 seule texture 2048×2048 et déclenche un Epoch Reset automatique sans perte', () => {
    const startEpoch = getXiloAtlasEpoch();
    const s0 = getOrCreateXiloAtlasStamp('#8b2a1a', '#f4ecd8', 'D', 35, 1.95, false);
    expect(s0.canvas.width).toBe(ATLAS_SIZE);
    for (let i = 1; i < 144; i++) {
      expect(getOrCreateXiloAtlasStamp('#8b2a1a', '#f4ecd8', `S${i}`, 35, 1.95, false).canvas).toBe(s0.canvas);
    }
    expect(getXiloAtlasEpoch()).toBe(startEpoch);
    expect(getXiloAtlasEntryCount()).toBe(144);

    // 145e grand tampon -> dépasse y + cellH > 2048 -> Epoch Reset automatique propre !
    const sOverflow = getOrCreateXiloAtlasStamp('#1a1a1a', '#f4ecd8', 'OVR', 35, 1.95, true);
    expect(getXiloAtlasEpoch()).toBe(startEpoch + 1);
    expect(sOverflow.epoch).toBe(startEpoch + 1);
    expect(sOverflow.sx).toBe(2);
    expect(sOverflow.sy).toBe(2);
    expect(getXiloAtlasEntryCount()).toBe(1);
  });

  it('exécute 0 appel Canvas (Draws/f = 0, 0 clip) sur 120 trames d’ostinato en sweep6h et redessine uniquement au pas modifié + clic pédagogique', () => {
    const ostinato = ['D', 0, 'e', 'D', 'E', 0, 'd', 'E', 'D', 0, 'e', 'D', 'E', 0, 'd', 'E'];
    const variedM1 = ['D', 0, 'A', 'D', 'E', 0, 'd', 'E', 'D', 0, 'e', 'D', 'E', 0, 'd', 'E'];
    const trkOstinato: any = {
      id: 1, instrumentIdx: 0, customName: 'Marcante', isMute: false, isSolo: false, isHidden: false,
      patterns: [{ id: 10, name: 'Baque', steps: 16, activeSteps: ostinato, measureAssignments: [true, true] }],
    };
    useSequencerStore.setState({ tracks: [trkOstinato], totalMeasures: 2, timeSig: '4/4', measureTimeSigs: { 0: '4/4', 1: '4/4' } as any, rodaSweepMode: 'sweep6h', tracksVersion: 1 });

    const mock = makeStepsCtx(), state = createRodaStepsCanvasState();
    const baseArgs = {
      ctx: mock.ctx, canvasPx: 600, scaleFactor: 0.5, state, visibleTracks: [trkOstinato], rawTracks: [trkOstinato], visSig: '1',
      isPlayheadActive: true, rodaSweepMode: 'sweep6h' as const, measureIdx: 0, nextMeasureIdx: 1, prevMeasureIdx: 1,
      hasPrevMeasure: true, hasNextMeasure: true, currTimeSig: '4/4', nextTimeSig: '4/4', prevTimeSig: '4/4',
      soloId: null, soloVarId: null, dynamicScale: 1.5, isEco: false, isDark: false, isLeftHanded: false,
      themeWood: '#8b2a1a', themeBorder: '#1a1a1a', themeText: '#1a1a1a',
    };

    expect(syncRodaStepsCanvas({ ...baseArgs, playheadRatio: 0 })).toBe(true);
    expect(mock.getDraws()).toBe(12);
    expect(mock.getClips()).toBe(0);
    mock.reset();

    for (let f = 1; f <= 120; f++) {
      const m = f >= 60 ? 1 : 0, r = (f % 60) / 60;
      expect(syncRodaStepsCanvas({ ...baseArgs, measureIdx: m, nextMeasureIdx: (m + 1) % 2, prevMeasureIdx: (m + 1) % 2, playheadRatio: r })).toBe(false);
    }
    expect(mock.getDraws()).toBe(0);
    expect(mock.getClears()).toBe(0);
    expect(mock.getClips()).toBe(0);

    const trkVaried: any = {
      ...trkOstinato,
      patterns: [
        { id: 10, name: 'M0', steps: 16, activeSteps: ostinato, measureAssignments: [true, false] },
        { id: 11, name: 'M1', steps: 16, activeSteps: variedM1, measureAssignments: [false, true] },
      ],
    };
    clearRodaTrackFrameCache();
    useSequencerStore.setState({ tracks: [trkVaried], tracksVersion: 2 });
    syncRodaStepsCanvas({ ...baseArgs, isCurrentlyPlaying: true, visibleTracks: [trkVaried], rawTracks: [trkVaried], playheadRatio: 0.55 });
    mock.reset();
    expect(syncRodaStepsCanvas({ ...baseArgs, isCurrentlyPlaying: true, visibleTracks: [trkVaried], rawTracks: [trkVaried], playheadRatio: 0.60 })).toBe(false);
    expect(mock.getDraws()).toBe(0);
    // Entrée sous le balai (masquage FADING_MASKED sur stepsCanvas) -> 1re mise à jour discrète
    expect(syncRodaStepsCanvas({ ...baseArgs, isCurrentlyPlaying: true, visibleTracks: [trkVaried], rawTracks: [trkVaried], playheadRatio: 0.64 })).toBe(true);
    expect(mock.getClips()).toBe(0);
    mock.reset();
    // Milieu du balai -> 0 redessin sur stepsCanvas (fondu pris en charge par hitCanvas)
    expect(syncRodaStepsCanvas({ ...baseArgs, isCurrentlyPlaying: true, visibleTracks: [trkVaried], rawTracks: [trkVaried], playheadRatio: 0.66 })).toBe(false);
    expect(mock.getDraws()).toBe(0);
    // Sortie du bord arrière du balai -> 2e mise à jour discrète (inscription finale), puis repos 0 draw
    expect(syncRodaStepsCanvas({ ...baseArgs, isCurrentlyPlaying: true, visibleTracks: [trkVaried], rawTracks: [trkVaried], playheadRatio: 0.70 })).toBe(true);
    mock.reset();
    expect(syncRodaStepsCanvas({ ...baseArgs, isCurrentlyPlaying: true, visibleTracks: [trkVaried], rawTracks: [trkVaried], playheadRatio: 0.76 })).toBe(false);
    expect(mock.getDraws()).toBe(0);

    const tRad = getTrackRadius(0, 1), ang2 = -Math.PI / 2 + 0.125 * Math.PI * 2;
    const hit = resolveRodaPedagogicalHit({
      clientX: 200, clientY: 200, mouseX: 600 + Math.cos(ang2) * tRad, mouseY: 600 + Math.sin(ang2) * tRad, distance: tRad,
      visibleTracks: [trkVaried], allTracks: [trkVaried],
      livePlaybackRef: { current: { step: 67, measure: 0, maxTicks: 96, ratio: 0.70, iteration: 1, time: 5 } } as any,
      stateRef: { current: { isPlaying: true, currentMeasure: 0, lang: 'fr' } } as any,
    });
    expect(hit?.measureIdx).toBe(1);
    expect(hit?.stepIdx).toBe(2);
  });

  it('pilote le Rotor Compositeur C++ WAAPI à startTime partagé (et fallback rotate3d) à Δθ = 0.000°', () => {
    resetVisualAudioPll();
    const needleEl: any = { style: { transform: '', display: 'block' } }, broomEl: any = { style: { transform: '', display: 'none' } };
    const cursor: any = { valid: true, isPreRoll: false, durationSec: 2.0, startAudioSec: 4.0, progressRatio: 0.625, measureIdx: 1, nextMeasureIdx: 2, hasNextMeasure: true, prevMeasureIdx: 0, hasPrevMeasure: true };
    const rotorCache: any = { lastTransform: '', lastBroomVisible: false };
    const base = { needleEl, broomEl, isCurrentlyPlaying: true, rodaSweepMode: 'sweep6h' as const, cursor, currTimeSig: '4/4', nextTimeSig: '4/4', prevTimeSig: '4/4', hasPrevMeasure: true, hasNextMeasure: true, frozenStickAngleRef: { current: 0 }, rotorCache };
    syncRodaTwinRotor({ ...base, isEco: false, live: { step: 60, measure: 1, maxTicks: 96, ratio: 0.625, iteration: 1, time: 5 }, visualCtxSec: 5 });
    expect(needleEl.style.transform).toBe('rotate3d(0, 0, 1, 135.000deg)');
    expect(broomEl.style.transform).toBe(needleEl.style.transform);

    sampleVisualAudioClock(1000, { currentTime: 4.5, getOutputTimestamp: () => ({ contextTime: 4.5, performanceTime: 1000 }) } as any);
    const nAnim = makeMockAnim('n'), bAnim = makeMockAnim('b');
    needleEl.animate = vi.fn(() => nAnim); broomEl.animate = vi.fn(() => bAnim);
    syncRodaTwinRotor({ ...base, isEco: true, live: null, visualCtxSec: 4.5 });
    expect(needleEl.animate).toHaveBeenCalledTimes(1);
    expect(nAnim.startTime).toBeCloseTo(500, 1);
    expect(bAnim.startTime).toBe(nAnim.startTime);
  });
});
