// @ts-ignore — vitest est exécuté via npx vitest hors devDependencies locales
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { setLastAudibleTick } from '../../../audio/visualTickBuffer';
import { getVocalPsolaWorkletManager } from '../../../audio/worklet/VocalPsolaWorkletManager';
import { useSequencerStore } from '../../../stores/useSequencerStore';
import { useTransportStore } from '../../../stores/useTransportStore';
import { subscribeToTick, unsubscribeFromTick } from '../audioSyncTypes';
import { clearFreeze, freezeAt, frozenPlaybackState } from '../frozenPlaybackState';
import { executeTransportRewind, resetRewindDoubleClickHistory } from '../transportRewind';

function buildRewindCtx(overrides: Record<string, any> = {}) {
  const store = useSequencerStore.getState();
  return {
    totalMeasuresRef: { current: 54 },
    measureTimeSigsRef: { current: {} as Record<number, string> },
    measureCountRef: { current: 0 },
    sectionIterationRef: { current: 1 },
    soloLoopCycleRef: { current: 0 },
    hasFinishedRef: { current: false },
    isPlaybackEndingRef: { current: false },
    maxTicksRef: { current: 96 },
    currentStepIndexRef: { current: -1 },
    isPlayingRef: { current: false },
    pendingMeasureRef: { current: null as number | null },
    pendingIterationRef: { current: null as number | null },
    isLoopRegionActiveRef: { current: true },
    loopStartRef: { current: 40 as number | null },
    isPreRollActiveRef: { current: false },
    preRollRemainingMeasuresRef: { current: 0 },
    engineTimeoutsRef: { current: new Set<number>() },
    hitTriggersRef: { current: { clear: () => {} } },
    anchoredMeasureStartSecRef: { current: 0 },
    anchoredMeasureIdxRef: { current: -1 },
    lastScheduledMeasureRef: { current: -1 },
    tracksRef: { current: [] as any[] },
    activeVariationsRef: { current: {} as Record<number, any> },
    soloPatternPlayIdRef: { current: null as number | null },
    soloPatternVariationIdRef: { current: null as string | null },
    activeSequencerVocalsRef: { current: new Map<string, any>() },
    anticipatedMeasuresRef: { current: new Set<string>() },
    tickEventDetailRef: { current: {} as any },
    audioEngine: null,
    setCurrentMeasure: (m: number) => store.setCurrentMeasure(m),
    ...overrides,
  };
}

describe('LOT 4 — Rewind ⏮ / Home Monotone (Option A), Purge Variations, Horizon Vocal & Compteur', () => {
  beforeEach(() => {
    clearFreeze();
    resetRewindDoubleClickHistory();
    setLastAudibleTick(null);
    getVocalPsolaWorkletManager().setTempoHorizon([]);
    useTransportStore.getState().setIsPaused(false);
    useSequencerStore.setState({
      isPlaying: false,
      totalMeasures: 54,
      songSections: [],
      currentMeasure: 0,
      currentExpandedMeasureIdx: 0,
      queuedMeasure: null,
      queuedExpandedMeasureIdx: null,
      isLoopRegionActive: true,
      loopStartMeasure: 40,
      loopEndMeasure: 47,
    });
  });

  it('à l arrêt : 45 -> 40 -> 0 -> 0 -> 0 (zéro ping-pong 1 <-> 41) et 12 (< 40) -> 0 direct', () => {
    useSequencerStore.setState({ currentMeasure: 45, currentExpandedMeasureIdx: 45 });
    const ctx = buildRewindCtx({ measureCountRef: { current: 45 } });

    executeTransportRewind(ctx);
    expect(useSequencerStore.getState().currentMeasure).toBe(40);
    expect(useSequencerStore.getState().currentExpandedMeasureIdx).toBe(40);

    executeTransportRewind(ctx);
    expect(useSequencerStore.getState().currentMeasure).toBe(0);
    expect(useSequencerStore.getState().currentExpandedMeasureIdx).toBe(0);

    // 3e et 4e clics depuis 0 : reste strictement à 0 (zéro saut en avant vers 40)
    executeTransportRewind(ctx);
    expect(useSequencerStore.getState().currentMeasure).toBe(0);
    expect(useSequencerStore.getState().currentExpandedMeasureIdx).toBe(0);

    executeTransportRewind(ctx);
    expect(useSequencerStore.getState().currentMeasure).toBe(0);

    // Depuis 12 (< loopStart = 40) : va directement à 0
    useSequencerStore.setState({ currentMeasure: 12, currentExpandedMeasureIdx: 12 });
    ctx.measureCountRef.current = 12;
    executeTransportRewind(ctx);
    expect(useSequencerStore.getState().currentMeasure).toBe(0);
    expect(useSequencerStore.getState().currentExpandedMeasureIdx).toBe(0);
  });

  it('en Pause : ramène 40@50% -> 40@12h -> 0 -> 0, et 12@50% -> 0 directement', () => {
    freezeAt({ measure: 40, step: 8, totalSteps: 16, progress: 0.5, tick: 48, maxTicks: 96 });
    useTransportStore.getState().setIsPaused(true);
    useSequencerStore.setState({ currentMeasure: 40, currentExpandedMeasureIdx: 40 });
    const ctx = buildRewindCtx({ measureCountRef: { current: 40 } });

    executeTransportRewind(ctx);
    expect(frozenPlaybackState.active).toBe(false);
    expect(useTransportStore.getState().isPaused).toBe(false);
    expect(useSequencerStore.getState().currentMeasure).toBe(40);

    executeTransportRewind(ctx);
    expect(useSequencerStore.getState().currentMeasure).toBe(0);

    executeTransportRewind(ctx);
    expect(useSequencerStore.getState().currentMeasure).toBe(0);

    // Pause avant loopStart (M.12) -> direct M.1 (0)
    freezeAt({ measure: 12, step: 8, totalSteps: 16, progress: 0.5, tick: 48, maxTicks: 96 });
    useTransportStore.getState().setIsPaused(true);
    useSequencerStore.setState({ currentMeasure: 12, currentExpandedMeasureIdx: 12 });
    ctx.measureCountRef.current = 12;
    executeTransportRewind(ctx);
    expect(useSequencerStore.getState().currentMeasure).toBe(0);
  });

  it('en Lecture : monotone sans saut en avant, purge activeVariationsRef et vide compiledHorizon avant forceReanchor', () => {
    const vocalMgr = getVocalPsolaWorkletManager();
    vocalMgr.setTempoHorizon([
      {
        startFrame: 0,
        endFrame: 96000,
        startAbsBeats: 0,
        beatsSpan: 4,
        startBpm: 100,
        endBpm: 100,
        curve: 'immediate',
        measureIdx: 40,
        seqId: 1,
      },
    ]);
    expect(vocalMgr.getCompiledHorizon().length).toBe(1);

    let horizonLenAtReanchor = -1;
    const mockEngine: any = {
      stopAllBarulho: vi.fn(),
      releaseVoicePitch: vi.fn(),
      releaseAllVoices: vi.fn(),
      purgeScheduledHits: vi.fn(),
      forceReanchor: vi.fn(() => {
        horizonLenAtReanchor = vocalMgr.getCompiledHorizon().length;
      }),
      getCurrentTime: () => 2.5,
      currentMeasure: 45,
      currentStep: 24,
      schedulingMeasure: 45,
      schedulingStep: 24,
    };

    const activeVariationsRef = { current: { 1: ['X', 'O'] } as Record<number, any> };
    useSequencerStore.setState({ isPlaying: true, currentMeasure: 45, currentExpandedMeasureIdx: 45 });
    useSequencerStore.getState().armQueuedMeasure(46, 46);
    setLastAudibleTick({
      drawTime: 2.5,
      step: 24,
      measure: 45,
      maxTicks: 96,
      ratio: 0.25,
      visualStep16: 4,
      visualStep12: 3,
      time: 2.5,
      iteration: 1,
      measureStartTime: 2.0,
      measureDuration: 2.0,
    });

    const ctx = buildRewindCtx({
      isPlayingRef: { current: true },
      measureCountRef: { current: 45 },
      activeVariationsRef,
      audioEngine: mockEngine,
    });

    // 1er clic en lecture à 45 -> 40 (loopStart), variations purgées et horizon vocal vidé avant forceReanchor
    executeTransportRewind(ctx);
    expect(useSequencerStore.getState().currentMeasure).toBe(40);
    expect(useSequencerStore.getState().currentExpandedMeasureIdx).toBe(40);
    expect(useSequencerStore.getState().queuedMeasure).toBeNull();
    expect(activeVariationsRef.current).toEqual({});
    expect(horizonLenAtReanchor).toBe(0);
    expect(mockEngine.forceReanchor).toHaveBeenCalledTimes(1);

    // 2e clic rapide (< 350 ms) -> 0
    setLastAudibleTick({
      drawTime: 2.6,
      step: 12,
      measure: 40,
      maxTicks: 96,
      ratio: 0.125,
      visualStep16: 2,
      visualStep12: 1,
      time: 2.6,
      iteration: 1,
      measureStartTime: 2.5,
      measureDuration: 2.0,
    });
    executeTransportRewind(ctx);
    expect(useSequencerStore.getState().currentMeasure).toBe(0);
    expect(useSequencerStore.getState().currentExpandedMeasureIdx).toBe(0);

    // Clic suivant en lecture sur la mesure 0 (ratio = 0.25, < loopStart = 40) -> reste à 0 (zéro saut en avant)
    setLastAudibleTick({
      drawTime: 3.1,
      step: 24,
      measure: 0,
      maxTicks: 96,
      ratio: 0.25,
      visualStep16: 4,
      visualStep12: 3,
      time: 3.1,
      iteration: 1,
      measureStartTime: 2.6,
      measureDuration: 2.0,
    });
    executeTransportRewind(ctx);
    expect(useSequencerStore.getState().currentMeasure).toBe(0);
    expect(useSequencerStore.getState().currentExpandedMeasureIdx).toBe(0);
  });

  it('CompassoSelector utilise un unique nœud texte et reçoit le tick synchrone de rewind (1 / 54)', () => {
    const src = readFileSync(resolve(process.cwd(), 'src/components/CompassoSelector.tsx'), 'utf8');
    expect(src).toContain('{`${displayMeasure} / ${displayTotal}`}');

    const fakeSpan = { textContent: '41 / 54' };
    const onTick = (evt: any) => {
      if (!evt || evt.isPreRoll) return;
      if (evt.isNavigation || evt.step <= 0) {
        fakeSpan.textContent = `${(evt.measure ?? 0) + 1} / 54`;
      }
    };
    subscribeToTick(onTick);
    try {
      useSequencerStore.setState({ currentMeasure: 40, currentExpandedMeasureIdx: 40 });
      const ctx = buildRewindCtx({ measureCountRef: { current: 40 } });
      executeTransportRewind(ctx);
      expect(fakeSpan.textContent).toBe('1 / 54');
    } finally {
      unsubscribeFromTick(onTick);
    }
  });
});
