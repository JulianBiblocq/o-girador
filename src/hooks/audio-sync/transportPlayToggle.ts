import * as Tone from 'tone';
import { Track } from '../../types';
import { unlockAudioOnUserGestureSync } from '../../audio/audioContextSuspendManager';
import { useSequencerStore } from '../../stores/useSequencerStore';
import { useTransportStore } from '../../stores/useTransportStore';
import { requestWakeLock } from './wakeLockHelper';
import { executePreRollCountdown } from './audioSyncPreRollPlanner';
import { executeTransportPause, TransportPauseContext } from './transportPause';
import { getAudioEngine } from './audioEngineNodes';
import { prepareTransportResume, ResumePreparationContext } from './transportResumeAnchor';
import { seedFirstPlayMeasureSpan, syncTransportStoresPlayingState } from './transportColdStartAnchor';
import { clearFreeze, frozenPlaybackState } from './frozenPlaybackState';
import { resolveTargetMeasureAndPreRoll } from './transportTargetMeasureResolver';
import { bumpVariationSessionSeed } from '../../utils/deterministicVariationRng';
import { resetPerfJankCounter } from '../../utils/perfTelemetryHud';
import { resetAutomationRampMemory } from './audioSyncAutomationRamp';
import { ensureTransportPlayReady } from './transportPlayReadiness';
import { bumpPlayLaunchSeq, clearPendingEndStopTimer, getPlayLaunchSeq } from './pendingEndStopTimer';
import { resetVisualTickDispatcherAnchor } from './audioSyncVisualTickDispatcher';
import { clearMeasureTimeline, lockVisualOutputLatency, resetDiscreteVisualStepKey, resetVisualAudioPll, setVisualPllAudioContext } from '../../audio/visualTickBuffer';

export interface PlayToggleContext extends TransportPauseContext, ResumePreparationContext {
  isStartingRef: { current: boolean }; isStartingPlayRef?: { current: boolean }; isPlayingRef: { current: boolean };
  soloPatternPlayIdRef: { current: number | null }; soloPatternVariationIdRef?: { current: string | null };
  autoStopTimeoutRef: { current: number | null }; pendingMeasureRef?: { current: number | null };
  isPlaybackEndingRef: { current: boolean }; lastPlayedSignalIdRef: { current: string | null };
  tracksRef: { current: Track[] }; measureBpmsRef: { current: number[] };
  measureTimeSigsRef: { current: Record<number, string> }; targetPreRollMeasureRef: { current: number };
  engineTimeoutsRef: { current: Set<number> }; trackInputs: Record<string | number, Tone.Gain>;
  channels: Record<string | number, Tone.Channel>; busChannels: Record<string | number, Tone.Channel>;
  flatCompiledScheduleRef?: { current: Float64Array | null };
  lastAppliedTracksParamsRef?: { current: Record<string | number, string> };
  lastAppliedBussesRef?: { current: Record<string | number, string | number | null> };
  setSoloPatternPlayId: (id: number | null) => void; setIsLoading?: (loading: boolean) => void;
}

export async function handleTogglePlay(
  playOptions: { skipPreRoll?: boolean; forcePreRoll?: boolean; targetMeasure?: number; scheduledStartTime?: number } | undefined,
  ctx: PlayToggleContext
): Promise<void> {
  if (!ctx.isPlayingRef.current) unlockAudioOnUserGestureSync((ctx.audioEngine || getAudioEngine())?.getAudioContext?.());
  if (ctx.isStartingPlayRef?.current || ctx.isStartingRef.current) return;

  if (ctx.isPlayingRef.current) {
    if (ctx.soloPatternPlayIdRef.current !== null || useTransportStore.getState().soloPatternVariationId !== null) {
      ctx.soloPatternPlayIdRef.current = null;
      useTransportStore.getState().setSoloPatternPlayback(null, null);
    }
    executeTransportPause(ctx);
    return;
  }

  const launchSeq = bumpPlayLaunchSeq();
  ctx.isStartingRef.current = true;
  if (ctx.isStartingPlayRef) ctx.isStartingPlayRef.current = true;
  try {
    const initialEngine = ctx.audioEngine || getAudioEngine();
    if (ctx.soloPatternPlayIdRef.current !== null || useTransportStore.getState().soloPatternVariationId !== null) {
      ctx.soloPatternPlayIdRef.current = null;
      useTransportStore.getState().setSoloPatternPlayback(null, null);
    }
    clearPendingEndStopTimer(ctx.autoStopTimeoutRef);
    ctx.isPlaybackEndingRef.current = false; ctx.lastPlayedSignalIdRef.current = null;
    initialEngine?.stopAllBarulho();

    const startTracks = await ensureTransportPlayReady(initialEngine, ctx, playOptions?.targetMeasure);
    if (launchSeq !== getPlayLaunchSeq()) return;
    const activeEngine = ctx.audioEngine || getAudioEngine();
    const rawCtx = (activeEngine?.getAudioContext?.() || Tone.getContext?.()?.rawContext || Tone.context) as AudioContext | undefined;
    lockVisualOutputLatency(rawCtx);
    if (rawCtx && typeof rawCtx.currentTime === 'number') setVisualPllAudioContext(rawCtx);
    resetVisualAudioPll(); resetDiscreteVisualStepKey(); resetVisualTickDispatcherAnchor();
    resetPerfJankCounter(); resetAutomationRampMemory();

    const isResume = Boolean(useTransportStore.getState().isPaused && frozenPlaybackState.active && !playOptions?.forcePreRoll && playOptions?.targetMeasure === undefined);
    if (isResume) {
      ctx.isPreRollActiveRef.current = false; ctx.preRollRemainingMeasuresRef.current = 0;
      useSequencerStore.getState().setIsPreRolling(false);
      activeEngine?.start(prepareTransportResume(ctx, activeEngine));
      ctx.setIsPlaying(true); ctx.isPlayingRef.current = true;
      syncTransportStoresPlayingState(true, rawCtx); requestWakeLock();
      return;
    }

    activeEngine?.purgeScheduledHits?.();
    clearFreeze(); clearMeasureTimeline(); bumpVariationSessionSeed();
    const seqStore = useSequencerStore.getState();
    seqStore.setIsLoopBypassed(false); seqStore.setCurrentLoopIteration(1);
    if (ctx.currentLoopIterationRef) ctx.currentLoopIterationRef.current = 1;
    useTransportStore.getState().setIsPaused(false);
    const preRoll = useTransportStore.getState().preRollSettings;
    const { targetM, shouldExecutePreRoll } = resolveTargetMeasureAndPreRoll(
      playOptions, ctx.measureCountRef.current, ctx.totalMeasuresRef.current, startTracks, ctx.measureTimeSigsRef.current, ctx.soloPatternPlayIdRef.current
    );
    ctx.targetPreRollMeasureRef.current = targetM;

    let scheduledMusicStartTime: number;
    if (shouldExecutePreRoll) {
      const targetSig = ctx.measureTimeSigsRef.current[targetM] || '4/4';
      const targetBpm = isNaN(ctx.measureBpmsRef.current[targetM]) || ctx.measureBpmsRef.current[targetM] <= 0 ? (seqStore.bpm || 100) : ctx.measureBpmsRef.current[targetM];
      scheduledMusicStartTime = executePreRollCountdown({
        targetM, measuresCount: (preRoll && preRoll.enabled) ? (preRoll.measuresCount || 1) : 1, targetSig, targetBpm, startTracks,
        soloPatternPlayId: ctx.soloPatternPlayIdRef.current, measureTimeSigs: ctx.measureTimeSigsRef.current,
        isPreRollActiveRef: ctx.isPreRollActiveRef, engineTimeoutsRef: ctx.engineTimeoutsRef, tickEventDetailRef: ctx.tickEventDetailRef,
        anticipatedMeasures: ctx.anticipatedMeasuresRef.current, activeSequencerVocals: ctx.activeSequencerVocalsRef.current,
        trackInputs: ctx.trackInputs, channels: ctx.channels, busChannels: ctx.busChannels,
      });
    } else {
      ctx.isPreRollActiveRef.current = false; ctx.preRollRemainingMeasuresRef.current = 0; seqStore.setIsPreRolling(false);
      scheduledMusicStartTime = playOptions?.scheduledStartTime ?? ((activeEngine?.getCurrentTime?.() ?? rawCtx?.currentTime ?? 0) + 0.045);
      seedFirstPlayMeasureSpan({
        targetM, scheduledStartSec: scheduledMusicStartTime, totalMeasures: ctx.totalMeasuresRef.current, startTracks,
        measureTimeSigs: ctx.measureTimeSigsRef.current, measureBpms: ctx.measureBpmsRef.current,
        soloPatternPlayId: ctx.soloPatternPlayIdRef.current, pendingMeasure: ctx.pendingMeasureRef?.current,
        anchoredMeasureStartSecRef: ctx.anchoredMeasureStartSecRef, anchoredMeasureIdxRef: ctx.anchoredMeasureIdxRef,
      });
    }

    if (activeEngine) {
      activeEngine.currentMeasure = targetM; activeEngine.currentStep = 0;
      activeEngine.schedulingMeasure = targetM; activeEngine.schedulingStep = 0;
    }
    ctx.currentStepIndexRef.current = -1; ctx.measureCountRef.current = targetM; ctx.setCurrentMeasure?.(targetM);
    try {
      if (Tone.Transport && Tone.Transport.state !== 'started' && typeof Tone.Transport.start === 'function') {
        Tone.Transport.position = `${targetM}:0:0`; Tone.Transport.start(scheduledMusicStartTime);
      }
    } catch (_) {}
    activeEngine?.start(scheduledMusicStartTime);
    ctx.setIsPlaying(true); ctx.isPlayingRef.current = true;
    syncTransportStoresPlayingState(true, rawCtx); requestWakeLock();
  } finally {
    ctx.isStartingRef.current = false;
    if (ctx.isStartingPlayRef) ctx.isStartingPlayRef.current = false;
  }
}
