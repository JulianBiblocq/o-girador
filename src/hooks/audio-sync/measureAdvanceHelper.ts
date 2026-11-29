import { getMaxTicks } from '../../data';
import { getLockedOutputLatencySec } from '../../audio/visualTickBuffer';
import { getMeasureStartTick } from './audioParamsCache';
import { getAudioEngine } from './audioEngineNodes';
import { handleSpeedTrainerLap } from './speedTrainerProgress';
import { schedulePendingEndStopTimer } from './pendingEndStopTimer';
import { useSequencerStore } from '../../stores/useSequencerStore';
import { AdvanceMeasureContext } from './measureAdvanceTypes';

export type { AdvanceMeasureContext };

function applyPendingLoopRange(pending: { startMeasure: number; endMeasure: number }, store: any, ctx: AdvanceMeasureContext): void {
  store.setPendingLoopRange(null); store.setLoopStartMeasure(pending.startMeasure);
  store.setLoopEndMeasure(pending.endMeasure); store.setIsLoopRegionActive(true);
  ctx.loopStartRef.current = pending.startMeasure; ctx.loopEndRef.current = pending.endMeasure;
  ctx.isLoopRegionActiveRef.current = true;
  if (ctx.currentLoopIterationRef) ctx.currentLoopIterationRef.current = 1;
  ctx.measureCountRef.current = pending.startMeasure;
}

function triggerAudibleLoopEndStop(restingM: number, ctx: AdvanceMeasureContext, boundarySec?: number): void {
  const c = ctx as any;
  if (c.isPlaybackEndingRef) c.isPlaybackEndingRef.current = true;
  const eng = c.audioEngine || getAudioEngine(), nowSec = eng?.getCurrentTime ? eng.getCurrentTime() : boundarySec;
  const delayMs = boundarySec !== undefined && typeof nowSec === 'number' && boundarySec > nowSec
    ? Math.max(0, (boundarySec - nowSec + getLockedOutputLatencySec()) * 1000) : 0;
  schedulePendingEndStopTimer(delayMs, () => {
    if (!c.isPlayingRef || c.isPlayingRef.current) (ctx.handleStop as any)({ restingMeasureOverride: restingM });
  }, c.autoStopTimeoutRef);
}

export function advanceMeasureOnTickBoundary(currentMeasureIdx: number, ctx: AdvanceMeasureContext, boundarySec?: number): void {
  const totalMeasures = Math.max(1, ctx.totalMeasuresRef.current || 1), lastM = totalMeasures - 1;
  const safeCurr = ((currentMeasureIdx % totalMeasures) + totalMeasures) % totalMeasures;
  if (ctx.soloPatternPlayIdRef?.current !== null && ctx.soloPatternPlayIdRef?.current !== undefined) {
    ctx.measureCountRef.current = safeCurr;
    ctx.currentMeasureStartTickRef.current = getMeasureStartTick(safeCurr, ctx.measureTimeSigsRef.current);
    ctx.absoluteTickCountRef.current = ctx.currentMeasureStartTickRef.current;
    return;
  }

  const store = useSequencerStore.getState();
  const queuedTarget = ctx.pendingMeasureRef?.current ?? store.queuedMeasure;
  if (queuedTarget !== null && queuedTarget !== undefined) {
    const consumedSeq = store.queuedMeasureSeq, clamped = Math.max(0, Math.min(lastM, queuedTarget));
    if (ctx.pendingMeasureRef) ctx.pendingMeasureRef.current = null;
    if (ctx.pendingIterationRef && ctx.pendingIterationRef.current !== null) {
      if (ctx.sectionIterationRef) ctx.sectionIterationRef.current = ctx.pendingIterationRef.current;
      ctx.pendingIterationRef.current = null;
    }
    ctx.measureCountRef.current = clamped;
    if (typeof document !== 'undefined' && document.hidden) store.clearQueuedMeasure(consumedSeq);
    ctx.maxTicksRef.current = getMaxTicks((ctx.measureTimeSigsRef.current[clamped] || '4/4') as any);
    ctx.currentMeasureStartTickRef.current = getMeasureStartTick(clamped, ctx.measureTimeSigsRef.current);
    ctx.absoluteTickCountRef.current = ctx.currentMeasureStartTickRef.current;
    return;
  }

  const regionActive = Boolean(ctx.isLoopRegionActiveRef.current && ctx.loopStartRef.current !== null && ctx.loopEndRef.current !== null);
  const lStart = regionActive ? Math.max(0, Math.min(lastM, ctx.loopStartRef.current!)) : 0;
  const lEnd = regionActive ? Math.max(lStart, Math.min(lastM, ctx.loopEndRef.current!)) : lastM;
  const loopMode = ctx.loopModeRef?.current ?? store.loopMode ?? 'infinite';
  const exitReq = Boolean(ctx.isLoopExitRequestedRef?.current || store.isLoopExitRequested);
  const isLooping = ctx.isLoopingRef ? ctx.isLoopingRef.current : store.isLooping;
  const curIter = ctx.currentLoopIterationRef?.current ?? store.currentLoopIteration ?? 1;
  const fixedReached = typeof loopMode === 'number' && loopMode > 0 && curIter >= loopMode;

  if (store.isLoopBypassed) {
    if (safeCurr >= lastM) { triggerAudibleLoopEndStop(regionActive ? lStart : 0, ctx, boundarySec); return; }
    ctx.measureCountRef.current = safeCurr + 1;
  } else if (regionActive) {
    if (safeCurr === lEnd) {
      if (exitReq) {
        if (ctx.isLoopExitRequestedRef) ctx.isLoopExitRequestedRef.current = false;
        store.clearLoopExitRequest(); store.setCurrentLoopIteration(1);
        if (ctx.currentLoopIterationRef) ctx.currentLoopIterationRef.current = 1;
        store.setIsLoopBypassed(true);
        if (lEnd >= lastM) { triggerAudibleLoopEndStop(lStart, ctx, boundarySec); return; }
        ctx.measureCountRef.current = lEnd + 1;
      } else if (fixedReached || !isLooping) {
        if (ctx.currentLoopIterationRef) ctx.currentLoopIterationRef.current = 1;
        store.setCurrentLoopIteration(1);
        triggerAudibleLoopEndStop(lStart, ctx, boundarySec);
        return;
      } else if (store.pendingLoopRange) {
        applyPendingLoopRange(store.pendingLoopRange, store, ctx);
      } else {
        const nextIter = curIter + 1;
        if (ctx.currentLoopIterationRef) ctx.currentLoopIterationRef.current = nextIter;
        store.setCurrentLoopIteration(nextIter); ctx.measureCountRef.current = lStart;
        handleSpeedTrainerLap({ speedTrainerCurrentBpmRef: ctx.speedTrainerCurrentBpmRef as any, speedTrainerConsolidationLapsDoneRef: ctx.speedTrainerConsolidationLapsDoneRef as any, handleStop: ctx.handleStop });
      }
    } else {
      ctx.measureCountRef.current = safeCurr >= lastM ? lStart : safeCurr + 1;
    }
  } else if (store.pendingLoopRange) {
    const activeSec = (store.songSections || []).find((s) => s.startMeasure <= safeCurr && safeCurr <= s.endMeasure);
    if (activeSec && safeCurr === activeSec.endMeasure) applyPendingLoopRange(store.pendingLoopRange, store, ctx);
    else if (safeCurr + 1 >= totalMeasures) { triggerAudibleLoopEndStop(0, ctx, boundarySec); return; }
    else ctx.measureCountRef.current = safeCurr + 1;
  } else if (safeCurr >= lastM) {
    if (exitReq || loopMode === 1 || !isLooping || fixedReached) {
      if (ctx.isLoopExitRequestedRef) ctx.isLoopExitRequestedRef.current = false;
      store.clearLoopExitRequest(); store.setCurrentLoopIteration(1);
      if (ctx.currentLoopIterationRef) ctx.currentLoopIterationRef.current = 1;
      triggerAudibleLoopEndStop(0, ctx, boundarySec);
      return;
    }
    const nextIter = curIter + 1;
    if (ctx.currentLoopIterationRef) ctx.currentLoopIterationRef.current = nextIter;
    store.setCurrentLoopIteration(nextIter); ctx.measureCountRef.current = 0;
    handleSpeedTrainerLap({ speedTrainerCurrentBpmRef: ctx.speedTrainerCurrentBpmRef as any, speedTrainerConsolidationLapsDoneRef: ctx.speedTrainerConsolidationLapsDoneRef as any, handleStop: ctx.handleStop });
  } else {
    ctx.measureCountRef.current = safeCurr + 1;
  }

  const nextMIdx = ctx.measureCountRef.current;
  ctx.maxTicksRef.current = getMaxTicks((ctx.measureTimeSigsRef.current[nextMIdx] || '4/4') as any);
  ctx.currentMeasureStartTickRef.current = getMeasureStartTick(nextMIdx, ctx.measureTimeSigsRef.current);
  ctx.absoluteTickCountRef.current = ctx.currentMeasureStartTickRef.current;
}
