// @ts-ignore — vitest
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { evaluateAndApplyAoVivoPose } from '../../../audio/animations/aoVivoPoseEvaluator';
import { clearSacStuckSuspendedFlag, safeResumeAudioContext, scheduleAudioContextAutoSuspend } from '../../../audio/audioContextSuspendManager';
import { resetVisualAudioPll, sampleVisualAudioClock } from '../../../audio/clock/audioVsyncPll';
import { clearMeasureTimeline, recordMeasureSpan, resolvePredictedNextMeasure, resolveVisualCursor } from '../../../audio/clock/measureTimeline';
import { projectHorizonMeasures } from '../../../audio/worklet/horizon/percussionHorizonProjection';
import { resetWorkletHorizonState } from '../../../audio/worklet/horizon/percussionHorizonPusher';
import { resolveCachedAoVivoTimeline } from '../../../components/AoVivo/aoVivoHitTable';
import { createAoVivoDomWriteCache } from '../../../components/AoVivo/aoVivoTimelineTypes';
import { shouldShowRodaSweepBroom, syncRodaTwinRotor } from '../../../components/circle-sequencer/syncRodaTwinRotor';
import { useSequencerStore } from '../../../stores/useSequencerStore';
import { setPerfHudEnabledForTest } from '../../../utils/perfTelemetryHud';
import { attachCompiledTrackIds } from '../../../workers/compiler/compiledTrackIdResolver';
import { packNoteData } from '../../../workers/compiler/stepNotePacker';
import { executeTickStep } from '../audioSyncTickStep';
import { advanceMeasureOnTickBoundary } from '../measureAdvanceHelper';
import { clearPendingEndStopTimer, hasPendingEndStopTimer } from '../pendingEndStopTimer';
import { handleTogglePlay } from '../transportPlayToggle';
import { executeTransportStop } from '../transportStop';

const ref = <T>(v: T) => ({ current: v });

describe('[PERF] Autopsie Cycles de Vie : Play #1 -> Stop / ×1 -> Play #2, PLL 180ms, Section & HUD', () => {
  beforeEach(() => {
    clearPendingEndStopTimer(); clearMeasureTimeline(); resetVisualAudioPll(); resetWorkletHorizonState(); setPerfHudEnabledForTest(false);
    useSequencerStore.setState({ isPlaying: false, isPreRolling: false, isLoopBypassed: false, isLoopExitRequested: false, currentLoopIteration: 1 });
  });

  it('garantit Play #1 -> Stop -> Play #2 avec son Worklet + MeasureTimeline, bloque auto-suspend au 1er plan et débloque SAC Bug #34', async () => {
    const origDoc = (globalThis as any).document;
    (globalThis as any).document = { hidden: false, visibilityState: 'visible', body: origDoc?.body };
    scheduleAudioContextAutoSuspend(1);
    const stuckSac: any = { _state: 'suspended', _nativeAudioContext: { state: 'running' }, get state() { return this._state ?? 'running'; }, resume: () => new Promise(() => {}) };
    clearSacStuckSuspendedFlag(stuckSac);
    expect(stuckSac.state).toBe('running');
    await expect(safeResumeAudioContext()).resolves.toBeUndefined();

    const pat: any = { id: 1, name: 'M', steps: 16, activeSteps: ['D', 0, 'e', 'D', ...Array(12).fill(0)], measureAssignments: [true, true] };
    const track: any = { id: 1, instrumentIdx: 0, customName: '1. Marcante', isMute: false, isSolo: false, patterns: [pat] };
    const sched = new Float64Array([0, packNoteData(0, 0, 'D'.charCodeAt(0), 100, false, false), 0.9, 0]);
    attachCompiledTrackIds(sched as any, [1]);
    useSequencerStore.setState({ tracks: [track], totalMeasures: 2, bpm: 100 });

    let pushedEvents = 0;
    const engine: any = {
      workletReady: true, configMap: new Map(), getSampleRate: () => 48000, getCurrentTime: () => 1.0, getIsPlaying: () => true,
      getAudioContext: () => ({ state: 'running', currentTime: 1.0 }), stopAllBarulho: vi.fn(), releaseVoicePitch: vi.fn(), releaseAllVoices: vi.fn(),
      stop: vi.fn(), start: vi.fn(), purgeScheduledHits: vi.fn(() => resetWorkletHorizonState()), syncActiveInstrumentsMemory: vi.fn(async () => {}),
      waitForWorkletReady: vi.fn(async () => true), syncTracksToWorklet: vi.fn(), isTrackRoutedToWorklet: () => true, getTrackSlot: () => 1,
      getTrackUnisonDelaySec: () => 0, getTrackBalancoAdherence: () => 1, getTrackPitchRatio: () => 1, selectRoundRobinFile: () => 'm_d1.ogg', getSampleId: () => 1,
      strokesMaps: new Map([['marcante', new Map([['D', { symbol: 'D', keys: ['D'], caseSensitive: true, files: ['m_d1.ogg'], baseGain: 1.0 }]])]]),
      pushWorkletEvents: (_d: Float64Array, c: number) => { pushedEvents += c; }, purgeWorkletFromFrame: vi.fn(), purgeRoundRobinFromTime: vi.fn(),
      currentMeasure: 0, currentStep: 0, schedulingMeasure: 0, schedulingStep: 0,
    };
    const ctx: any = {
      isStartingRef: ref(false), isStartingPlayRef: ref(false), isPlayingRef: ref(false), soloPatternPlayIdRef: ref(null), soloPatternVariationIdRef: ref(null), soloLoopCycleRef: ref(0), soloPhraseMeasureRef: ref(0),
      autoStopTimeoutRef: ref(null), speedTrainerTimeoutsRef: ref([]), engineTimeoutsRef: ref(new Set()), pendingMeasureRef: ref(null), pendingIterationRef: ref(null),
      mutedVoiceTracksRef: ref(new Set()), hitTriggersRef: ref(new Map()), lastPlayedPatternRef: ref({}), isPreRollActiveRef: ref(false), preRollRemainingMeasuresRef: ref(0),
      targetPreRollMeasureRef: ref(0), totalMeasuresRef: ref(2), measureTimeSigsRef: ref({ 0: '4/4', 1: '4/4' }), measureBpmsRef: ref([100, 100]), tracksRef: ref([track]),
      activeSequencerVocalsRef: ref(new Map()), anticipatedMeasuresRef: ref(new Set()), lastElapsedSecRef: ref(0), anchoredMeasureStartSecRef: ref(0), anchoredMeasureIdxRef: ref(-1),
      currentStepIndexRef: ref(-1), maxTicksRef: ref(96), absoluteTickCountRef: ref(0), currentMeasureStartTickRef: ref(0), flatArrayPointerRef: ref(0),
      lastCompiledScheduleRef: ref(null), lastAbsoluteTickRef: ref(-1), lastScheduledMeasureRef: ref(-1), sectionIterationRef: ref(1), currentLoopIterationRef: ref(1),
      isLoopRegionActiveRef: ref(false), loopStartRef: ref(null), loopEndRef: ref(null), isLoopingRef: ref(true), loopModeRef: ref('infinite'), isLoopExitRequestedRef: ref(false),
      globalSwingRef: ref({ mode: 'off', customOffsets: [0, 0, 0, 0] }), familyMuteSetRef: ref(new Set()), isMetroOnRef: ref(false), metroVolumeRef: ref(80), metroSoundRef: ref('synth'),
      hasFinishedRef: ref(false), isPlaybackEndingRef: ref(false), measureCountRef: ref(0), lastPlayedSignalIdRef: ref(null), tickEventDetailRef: ref({}),
      flatCompiledScheduleRef: ref(sched), trackInputs: {}, channels: { 1: {} }, busChannels: {}, masterVolumeNode: {}, audioEngine: engine,
      setSoloPatternPlayId: vi.fn(), setIsPlaying: vi.fn(), setCurrentMeasure: vi.fn(), setIsLoading: vi.fn(), handleStop: vi.fn(),
    };

    await handleTogglePlay({ skipPreRoll: true }, ctx); executeTickStep(1.05, ctx);
    expect(pushedEvents).toBeGreaterThan(0); expect(resolveVisualCursor(1.05).valid).toBe(true);
    executeTransportStop(ctx); pushedEvents = 0;
    await handleTogglePlay({ skipPreRoll: true }, ctx); executeTickStep(2.05, ctx);
    expect(pushedEvents).toBeGreaterThan(0); expect(resolveVisualCursor(2.05).valid).toBe(true);
    (globalThis as any).document = origDoc;
  });

  it('gère ×1 sur section M6-9 (0 note hors-borne, timer audible annulable, retour M6) et préserve SAIR NO PRÓXIMO GIRO', () => {
    vi.useFakeTimers();
    const baseProj: any = {
      baseSeqId: 1, startMeasureIdx: 8, startFrame: 0, sampleRate: 48000, totalMeasures: 12, measureTimeSigs: {}, measureBpms: [], fallbackBpm: 92,
      soloPatternPlayId: null, queuedMeasure: null, isLooping: true, loopMode: 1, currentLoopIteration: 1, isLoopRegionActive: true, loopStartMeasure: 5, loopEndMeasure: 8, isLoopExitRequested: false, isLoopBypassed: false,
    };
    expect(projectHorizonMeasures(baseProj)).toHaveLength(1);
    expect(projectHorizonMeasures({ ...baseProj, loopMode: 'infinite', isLoopExitRequested: true })[1]?.measureIdx).toBe(9);
    expect(resolvePredictedNextMeasure(11, 12, null, { isLoopRegionActive: true, loopStartMeasure: 5, loopEndMeasure: 8, loopMode: 'infinite' })).toBe(5);

    let stoppedWith: any = null;
    const advCtx: any = {
      totalMeasuresRef: ref(12), measureCountRef: ref(8), maxTicksRef: ref(96), measureTimeSigsRef: ref({}), currentMeasureStartTickRef: ref(0), absoluteTickCountRef: ref(0),
      isLoopRegionActiveRef: ref(true), loopStartRef: ref(5), loopEndRef: ref(8), loopModeRef: ref(1), isLoopingRef: ref(true), currentLoopIterationRef: ref(1),
      isLoopExitRequestedRef: ref(false), isPlaybackEndingRef: ref(false), isPlayingRef: ref(true), autoStopTimeoutRef: ref(null), audioEngine: { getCurrentTime: () => 5.0 },
      handleStop: (opts?: any) => { stoppedWith = opts; },
    };
    advanceMeasureOnTickBoundary(8, advCtx, 5.30);
    expect(stoppedWith).toBeNull(); expect(hasPendingEndStopTimer()).toBe(true); expect(advCtx.isPlaybackEndingRef.current).toBe(true);
    vi.advanceTimersByTime(400);
    expect(stoppedWith).toEqual({ restingMeasureOverride: 5 });
    vi.useRealTimers();
  });

  it('valide Bluetooth 180ms/220ms vs gel PLL + arrêt WAAPI, HitTable AoVivo, balai Eco et bandeau [PERF] à 0 FPS', () => {
    const curT = 10.0, ctx: any = { state: 'running', get currentTime() { return curT; }, getOutputTimestamp: () => ({ contextTime: curT - 0.04, performanceTime: 1000 }) };
    expect(sampleVisualAudioClock(1000, ctx, true).isAudioAdvancing).toBe(true);
    expect(sampleVisualAudioClock(1090, ctx, true).isAudioAdvancing).toBe(true);
    const stalled = sampleVisualAudioClock(1300, ctx, true);
    expect(stalled.isAudioAdvancing).toBe(false); expect(stalled.pllErrMs).toBe(0);
    expect(sampleVisualAudioClock(1450, ctx, true).audibleSec).toBe(stalled.audibleSec);

    const cancelSpy = vi.fn();
    recordMeasureSpan({ seqId: 1, measureIdx: 5, nextMeasureIdx: 6, startAudioSec: 9.9, totalMeasures: 12, fallbackBpm: 92 });
    syncRodaTwinRotor({
      needleEl: { style: { transform: '' }, animate: vi.fn() } as any, broomEl: null, isCurrentlyPlaying: true, isEco: true, rodaSweepMode: 'sweep6h',
      cursor: resolveVisualCursor(10.0), live: null, visualCtxSec: 10.04, audibleSec: 10.0, isAudioAdvancing: false,
      currTimeSig: '4/4', nextTimeSig: '4/4', prevTimeSig: '4/4', hasPrevMeasure: false, hasNextMeasure: false,
      frozenStickAngleRef: ref(0), rotorCache: { lastTransform: '', lastBroomVisible: false, needleAnim: { cancel: cancelSpy } as any },
    });
    expect(cancelSpy).toHaveBeenCalled();
    expect(shouldShowRodaSweepBroom(true, true, 'sweep6h', 0.1, '4/4', '4/4', '4/4', false, true)).toBe(false);
    expect(shouldShowRodaSweepBroom(true, true, 'sweep6h', 0.5, '4/4', '4/4', '4/4', false, true)).toBe(true);

    const trk: any = { id: 1, instrumentIdx: 0, customName: '1. Marcante', patterns: [{ id: 10, steps: 16, activeSteps: ['D', 0, 'e', 'D', ...Array(12).fill(0)], measureAssignments: Array(12).fill(true) }] };
    const tl = resolveCachedAoVivoTimeline({ cacheRef: ref(null), cursor: resolveVisualCursor(10.0), activeTrack: trk, family: 'alfaia', isLeftHanded: false, state: { tracks: [trk], totalMeasures: 12, bpm: 92 } });
    expect((tl?.leftStick?.events.length ?? 0) + (tl?.rightStick?.events.length ?? 0)).toBeGreaterThan(0);
    const svg1: any = { style: { transform: '' }, querySelector: () => null, querySelectorAll: () => [] }, svg2: any = { style: { transform: '' }, querySelector: () => null, querySelectorAll: () => [] };
    const domCache = createAoVivoDomWriteCache();
    evaluateAndApplyAoVivoPose(9.9, tl!, { leftStickEl: svg1, rightStickEl: svg1, mineiroStickEl: null, agbeWholeEl: null, gongueStickEl: null, haloEl: null, geometry: { targetX: 0, targetY: 0, width: 300, height: 300 } }, domCache);
    evaluateAndApplyAoVivoPose(9.9, tl!, { leftStickEl: svg2, rightStickEl: svg2, mineiroStickEl: null, agbeWholeEl: null, gongueStickEl: null, haloEl: null, geometry: { targetX: 0, targetY: 0, width: 300, height: 300 } }, domCache);
    expect(svg2.style.transform).not.toBe('');

    if (typeof document !== 'undefined' && document.body) {
      setPerfHudEnabledForTest(true);
      const hud = document.querySelector('[data-testid="perf-telemetry-hud"]') as HTMLElement | null;
      expect(hud?.style.pointerEvents).toBe('none'); expect(hud?.textContent).toContain('[PERF]');
      setPerfHudEnabledForTest(false);
    }
  });
});
