// @ts-ignore — vitest
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { evaluateAndApplyAoVivoPose } from '../../../audio/animations/aoVivoPoseEvaluator';
import { isVisualClockAnchored, resetVisualAudioPll, sampleVisualAudioClock } from '../../../audio/clock/audioVsyncPll';
import { clearMeasureTimeline, resolveVisualCursor } from '../../../audio/clock/measureTimeline';
import { createEngineClock } from '../../../audio/engine/engineClockWorklet';
import {
  getLockedOutputLatencySec, getLockedVisualDelaySec, isVisualLoopRunning, startVisualLoop,
  stopVisualLoop, subscribeToVisualFrame, unsubscribeFromVisualFrame,
} from '../../../audio/visualTickBuffer';
import { resolveCachedAoVivoTimeline } from '../../../components/AoVivo/aoVivoHitTable';
import { createAoVivoDomWriteCache } from '../../../components/AoVivo/aoVivoTimelineTypes';
import { RodaRotorCache, syncRodaTwinRotor } from '../../../components/circle-sequencer/syncRodaTwinRotor';
import { setInitialPresetLoadPromiseForTest } from '../../app-audio/initialPresetLoader';
import { useSequencerStore } from '../../../stores/useSequencerStore';
import { useTransportStore } from '../../../stores/useTransportStore';
import { beginAudioInitBarrier } from '../audioEngineNodes';
import { clearPendingEndStopTimer } from '../pendingEndStopTimer';
import { handleTogglePlay } from '../transportPlayToggle';

const ref = <T>(v: T) => ({ current: v });

describe('[LOT4-COLDFIX] Cold Reload (F5) -> 1st Play sans Pause->Play', () => {
  const origWin = (globalThis as any).window;
  let rafCbs = new Map<number, FrameRequestCallback>(), nextRafId = 1;

  beforeEach(() => {
    vi.useFakeTimers(); rafCbs = new Map(); nextRafId = 1;
    (globalThis as any).window = {
      ...(origWin || {}), isSecureContext: true,
      requestAnimationFrame: (cb: FrameRequestCallback) => { const id = nextRafId++; rafCbs.set(id, cb); return id; },
      cancelAnimationFrame: (id: number) => { rafCbs.delete(id); },
      dispatchEvent: vi.fn(), addEventListener: vi.fn(), removeEventListener: vi.fn(),
    };
    stopVisualLoop(); clearPendingEndStopTimer(); clearMeasureTimeline(); resetVisualAudioPll();
    setInitialPresetLoadPromiseForTest(null);
    useTransportStore.setState({ isPlaying: false, isPaused: false });
    useSequencerStore.setState({ isPlaying: false, isPreRolling: false, totalMeasures: 2, bpm: 100 });
  });

  afterEach(() => {
    stopVisualLoop(); setInitialPresetLoadPromiseForTest(null);
    (globalThis as any).window = origWin; vi.useRealTimers();
  });

  const stepNextRaf = (rafMs: number) => {
    const first = rafCbs.entries().next().value as [number, FrameRequestCallback] | undefined;
    if (!first) return false;
    rafCbs.delete(first[0]); first[1](rafMs); return true;
  };

  it('maintient visualLoopProcessor actif après 450ms à froid, ensemence MeasureSpan #0, recalibre outputLatency>50ms et anime Rotor + Ao Vivo dès le 1er Play', async () => {
    let ctxState = 'suspended', curSec = 0, hwLat = 0, tsReady = false, perfNow = 1000;
    vi.spyOn(performance, 'now').mockImplementation(() => perfNow);
    const nativeCtx: any = {
      get state() { return ctxState; }, get currentTime() { return curSec; }, get outputLatency() { return hwLat; },
      resume: vi.fn(async () => { ctxState = 'running'; }),
      getOutputTimestamp: () => (tsReady ? { contextTime: Math.max(0, curSec - hwLat), performanceTime: perfNow } : { contextTime: 0, performanceTime: 0 }),
    };

    expect(sampleVisualAudioClock(1000, nativeCtx, false).isAudioAdvancing).toBe(false);
    expect(isVisualClockAnchored()).toBe(false);
    startVisualLoop(nativeCtx); expect(stepNextRaf(1016)).toBe(true); expect(isVisualLoopRunning()).toBe(false);

    const pat: any = { id: 1, name: 'M', steps: 16, activeSteps: ['D', 0, 'e', 'D', ...Array(12).fill(0)], measureAssignments: [true, true] };
    const track: any = { id: 1, instrumentIdx: 0, customName: '1. Marcante', isMute: false, isSolo: false, patterns: [pat] };
    useSequencerStore.setState({ tracks: [track], totalMeasures: 2, bpm: 100 });

    const finishInit = beginAudioInitBarrier(); setTimeout(() => finishInit(null), 120);
    setInitialPresetLoadPromiseForTest(new Promise<void>((r) => setTimeout(r, 200)));
    let clockReadyAwaited = false, scheduledArg: number | undefined;
    const engine: any = {
      workletReady: true, getSampleRate: () => 48000, getCurrentTime: () => curSec, getIsPlaying: () => useTransportStore.getState().isPlaying,
      getAudioContext: () => nativeCtx, stopAllBarulho: vi.fn(), purgeScheduledHits: vi.fn(),
      syncActiveInstrumentsMemory: () => new Promise<void>((r) => setTimeout(r, 450)),
      waitForWorkletReady: async () => true, waitForClockReady: async () => { clockReadyAwaited = true; return true; },
      syncTracksToWorklet: vi.fn(), start: vi.fn((t?: number) => { ctxState = 'running'; scheduledArg = t; }),
      currentMeasure: 0, currentStep: 0, schedulingMeasure: 0, schedulingStep: 0,
    };
    const ctx: any = {
      isStartingRef: ref(false), isStartingPlayRef: ref(false), isPlayingRef: ref(false), soloPatternPlayIdRef: ref(null), soloPatternVariationIdRef: ref(null),
      autoStopTimeoutRef: ref(null), isPlaybackEndingRef: ref(false), lastPlayedSignalIdRef: ref(null), tracksRef: ref([track]),
      totalMeasuresRef: ref(2), measureCountRef: ref(0), currentStepIndexRef: ref(-1), maxTicksRef: ref(96),
      measureBpmsRef: ref([100, 100]), measureTimeSigsRef: ref({ 0: '4/4', 1: '4/4' }), targetPreRollMeasureRef: ref(0),
      isPreRollActiveRef: ref(false), preRollRemainingMeasuresRef: ref(0), anchoredMeasureStartSecRef: ref(0), anchoredMeasureIdxRef: ref(-1),
      engineTimeoutsRef: ref(new Set()), anticipatedMeasuresRef: ref(new Set()), activeSequencerVocalsRef: ref(new Map()), tickEventDetailRef: ref({}),
      trackInputs: {}, channels: { 1: {} }, busChannels: {}, audioEngine: engine,
      setSoloPatternPlayId: vi.fn(), setIsPlaying: vi.fn(), setCurrentMeasure: vi.fn(), setIsLoading: vi.fn(),
    };

    const needleEl: any = { style: { transform: '' }, animate: vi.fn(() => ({ playState: 'running', startTime: 0, cancel: vi.fn() })) };
    const broomEl: any = { style: { transform: '', display: 'none' }, animate: vi.fn(() => ({ playState: 'running', startTime: 0, cancel: vi.fn() })) };
    const rotorCache: RodaRotorCache = { lastTransform: '', lastBroomVisible: false };
    const stickSvg: any = { style: { transform: '' }, querySelector: () => null, querySelectorAll: () => [] };
    const aoVivoCache = ref(null), aoVivoDom = createAoVivoDomWriteCache();
    const onFrame = (visSec: number, cur: any) => {
      const audSec = Math.max(0, visSec - getLockedVisualDelaySec());
      syncRodaTwinRotor({
        needleEl, broomEl, isCurrentlyPlaying: useTransportStore.getState().isPlaying, isEco: false, rodaSweepMode: 'sweep6h',
        cursor: cur, live: null, visualCtxSec: visSec, audibleSec: audSec, currTimeSig: '4/4', nextTimeSig: '4/4',
        prevTimeSig: '4/4', hasPrevMeasure: false, hasNextMeasure: true, frozenStickAngleRef: ref(0), rotorCache,
      });
      const tl = cur?.valid && !cur.isPreRoll ? resolveCachedAoVivoTimeline({ cacheRef: aoVivoCache, cursor: cur, activeTrack: track, family: 'alfaia', isLeftHanded: false, state: useSequencerStore.getState() }) : null;
      if (tl) evaluateAndApplyAoVivoPose(audSec, tl, { leftStickEl: stickSvg, rightStickEl: stickSvg, mineiroStickEl: null, agbeWholeEl: null, gongueStickEl: null, haloEl: null, geometry: { targetX: 0, targetY: 0, width: 300, height: 300 } }, aoVivoDom);
    };
    subscribeToVisualFrame(onFrame);

    const playPromise = handleTogglePlay({ skipPreRoll: true }, ctx);
    perfNow = 1450; await vi.advanceTimersByTimeAsync(1000); await playPromise;
    expect(clockReadyAwaited).toBe(true); expect(scheduledArg).toBeCloseTo(0.045, 5);
    expect(resolveVisualCursor(scheduledArg!).valid).toBe(true); expect(isVisualLoopRunning()).toBe(true);

    perfNow = 1466; stepNextRaf(1466);
    expect(isVisualLoopRunning()).toBe(true); expect(needleEl.animate).not.toHaveBeenCalled();
    expect(needleEl.style.transform).toBe('rotate3d(0, 0, 1, -90.000deg)');

    curSec = 0.160; hwLat = 0.060; tsReady = true; perfNow = 1610; stepNextRaf(1610);
    expect(isVisualLoopRunning()).toBe(true); expect(getLockedOutputLatencySec()).toBeCloseTo(0.060, 5);
    expect(needleEl.animate).toHaveBeenCalledTimes(1); expect(broomEl.animate).toHaveBeenCalledTimes(1);
    expect(stickSvg.style.transform).not.toBe('');
    unsubscribeFromVisualFrame(onFrame);
  });

  it('connecte clock.worklet.js via ensureWorkletReady et réveille visualLoopProcessor dès useTransportStore.isPlaying=true', async () => {
    (globalThis as any).AudioWorkletNode = class { port = { onmessage: null }; connect = vi.fn(); disconnect = vi.fn(); };
    const addMod = vi.fn(async () => {});
    const clk = createEngineClock({ state: 'suspended', destination: {}, audioWorklet: { addModule: addMod }, addEventListener: vi.fn(), removeEventListener: vi.fn() } as any, 25, () => {});
    expect(await clk.ensureWorkletReady()).toBe(true); expect(addMod).toHaveBeenCalledTimes(1); expect(clk.clockNode).not.toBeNull();
    if (clk.fallbackTimerId !== null) clearInterval(clk.fallbackTimerId);
    expect(isVisualLoopRunning()).toBe(false);
    useTransportStore.getState().setIsPlaying(true);
    expect(isVisualLoopRunning()).toBe(true);
  });
});
