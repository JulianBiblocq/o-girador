/**
 * O Girador - Planificateur d'Horizon AudioWorklet (Bascule `O(1)` à `step === 0`, Extension `37.5 %`
 * & Ré-ancrage continu `C⁰` atomique des horloges sur changement live de BPM).
 */
import { getOrRollMeasureVariationForHorizon, invalidateFutureVariationSnapshots, syncCurrentVariationOverrideFromSeq } from '../../../hooks/audio-sync/liveVariationLookaheadEngine';
import { useSequencerStore } from '../../../stores/useSequencerStore';
import { recordPerfWorkletHits } from '../../../utils/perfTelemetryHud';
import { registerLiveBalancoHorizonRebuilder } from '../../groove/liveBalancoMorph';
import { reanchorVocalHorizonFromProjected, syncVocalHorizonFromProjected } from '../../vocal/vocalWorkletHorizonSync';
import { buildHorizonBarulhoLookaheadPoints, clearBarulhoLookaheadCache } from './percussionHorizonBarulhoLookahead';
import { packMeasureHorizonEvents } from './percussionMeasureEventPacker';
import { HorizonProjectionInput, ProjectedHorizonMeasure, projectHorizonMeasures } from './percussionHorizonProjection';
import { computeReanchoredMeasureStartFrame, evaluateTimingTickAtFrame, MeasureTimingTable } from './percussionHorizonTiming';
import { HorizonEngineLike, HorizonPusherContext } from './percussionHorizonTypes';

export type { HorizonEngineLike, HorizonPusherContext };

export interface RebuiltBpmHorizonSnapshot {
  projected: ProjectedHorizonMeasure[];
  audibleMeasure: ProjectedHorizonMeasure;
  nextMeasure: ProjectedHorizonMeasure | null;
  schedMeasure: ProjectedHorizonMeasure | null;
  anchorFrame: number;
  anchorAudioSec: number;
}

interface PushedMeasureEntry {
  seqId: number; measureIdx: number; startTimeSec: number; endTimeSec: number;
  startFrame: number; endFrame: number; timing: MeasureTimingTable;
  coveredTrackIds: Set<number>; emittedNoteFrames: Map<number, number>;
}

let currentMeasureSeqId = 0, activeMeasureIdx = -1, activeMeasureStartFrame = 0;
let lastHorizonCtx: HorizonPusherContext | null = null;
const pushedBySeqId = new Map<number, PushedMeasureEntry>();

export const computeHorizonMidPushTick = (maxTicks: number): number => Math.max(1, Math.floor(Math.max(8, maxTicks || 96) * 0.375));
export const getCurrentWorkletMeasureSeqId = (): number => currentMeasureSeqId;
export function resetWorkletHorizonState(): void {
  currentMeasureSeqId = 0; activeMeasureIdx = -1; activeMeasureStartFrame = 0;
  lastHorizonCtx = null; pushedBySeqId.clear(); clearBarulhoLookaheadCache(); recordPerfWorkletHits(0);
}
export function isTrackCoveredInWorkletHorizon(measureIdx: number, trackId: number): boolean {
  const entry = pushedBySeqId.get(currentMeasureSeqId);
  return Boolean(entry && entry.measureIdx === measureIdx && entry.coveredTrackIds.has(trackId));
}

function resolveActiveBpm(ctx: HorizonPusherContext, seqState: any): number {
  return ctx.speedTrainerCurrentBpmRef?.current || ctx.measureBpmsRef.current?.[activeMeasureIdx] || ctx.defaultBpm || seqState.bpm || 100;
}

function buildProjectionInput(
  ctx: HorizonPusherContext,
  seqState: any,
  baseSeqId: number,
  startMeasureIdx: number,
  startFrame: number,
  sampleRate: number,
  horizonCount?: number
): HorizonProjectionInput {
  return {
    baseSeqId, startMeasureIdx, startFrame, sampleRate, horizonCount,
    totalMeasures: ctx.totalMeasuresRef.current || 1, measureTimeSigs: ctx.measureTimeSigsRef.current, measureBpms: ctx.measureBpmsRef.current,
    measureBpmTransitions: ctx.measureBpmTransitions ?? seqState.measureBpmTransitions ?? {}, fallbackBpm: ctx.defaultBpm ?? seqState.bpm ?? 100,
    soloPatternPlayId: ctx.soloPatternPlayIdRef.current, queuedMeasure: ctx.pendingMeasureRef?.current ?? seqState.queuedMeasure ?? null,
    isLooping: ctx.isLoopingRef.current, loopMode: ctx.loopModeRef?.current ?? seqState.loopMode ?? 'infinite',
    currentLoopIteration: ctx.currentLoopIterationRef?.current ?? seqState.currentLoopIteration ?? 1,
    isLoopRegionActive: ctx.isLoopRegionActiveRef.current, loopStartMeasure: ctx.loopStartRef.current, loopEndMeasure: ctx.loopEndRef.current,
    isLoopExitRequested: Boolean(ctx.isLoopExitRequestedRef?.current || seqState.isLoopExitRequested), isLoopBypassed: Boolean(seqState.isLoopBypassed),
    isSpeedTrainerActive: Boolean(seqState.isSpeedTrainerActive), speedTrainerBpm: ctx.speedTrainerCurrentBpmRef?.current || seqState.speedTrainerCurrentBpm,
    speedTrainerTourCount: seqState.speedTrainerTourCount || 0, speedTrainerConfig: seqState.speedTrainerConfig,
  };
}

function findAudiblePushedEntry(anchorFrame: number): PushedMeasureEntry | undefined {
  let containing: PushedMeasureEntry | undefined;
  let earliestFuture: PushedMeasureEntry | undefined;
  for (const entry of pushedBySeqId.values()) {
    if (entry.startFrame <= anchorFrame && anchorFrame < entry.endFrame) {
      if (!containing || entry.seqId > containing.seqId) containing = entry;
    } else if (entry.startFrame > anchorFrame) {
      if (!earliestFuture || entry.seqId < earliestFuture.seqId) earliestFuture = entry;
    }
  }
  return containing ?? earliestFuture ?? pushedBySeqId.get(currentMeasureSeqId);
}

function projectAndPushHorizon(
  ctx: HorizonPusherContext,
  minRebuildFrame: number,
  syncVocalHorizon = true,
  precomputedProjected?: ProjectedHorizonMeasure[]
): void {
  const engine = ctx.engine;
  if (!engine || !engine.workletReady) return;
  const tracks = ctx.tracksRef.current, seqState = useSequencerStore.getState(), sampleRate = engine.getSampleRate();
  engine.syncTracksToWorklet(tracks, resolveActiveBpm(ctx, seqState));
  const currentFrame = Math.floor(engine.getCurrentTime() * sampleRate);

  const projected = precomputedProjected ?? projectHorizonMeasures(
    buildProjectionInput(ctx, seqState, currentMeasureSeqId, activeMeasureIdx, activeMeasureStartFrame, sampleRate)
  );

  if (syncVocalHorizon) {
    syncVocalHorizonFromProjected(projected, sampleRate);
  }

  const needsPack = projected.some((pm) => {
    const ex = pushedBySeqId.get(pm.seqId);
    return minRebuildFrame <= 0
      ? (!ex || ex.measureIdx !== pm.measureIdx)
      : (!ex || pm.timing.endFrame > minRebuildFrame || ex.endFrame > minRebuildFrame);
  });
  if (!needsPack) return;

  const snaps = projected.map((pm) => getOrRollMeasureVariationForHorizon({
    seqId: pm.seqId, measureIdx: pm.measureIdx, measureStartTick: pm.measureStartTick,
    timeSig: ctx.measureTimeSigsRef.current?.[pm.measureIdx] || '4/4',
    tracks, soloPatternPlayId: ctx.soloPatternPlayIdRef.current, soloPatternVariationId: ctx.soloPatternVariationIdRef.current,
  }));
  const lookaheadPoints = buildHorizonBarulhoLookaheadPoints(projected, snaps, tracks, ctx.flatCompiledScheduleRef.current, engine, ctx.soloPatternPlayIdRef.current, ctx.globalSwingRef.current);

  for (let i = 0; i < projected.length; i++) {
    const pm = projected[i], snap = snaps[i], existing = pushedBySeqId.get(pm.seqId);
    if (minRebuildFrame <= 0 && existing && existing.measureIdx === pm.measureIdx) continue;
    if (minRebuildFrame > 0 && existing && pm.timing.endFrame <= minRebuildFrame && existing.endFrame <= minRebuildFrame) continue;

    const packed = packMeasureHorizonEvents({
      seqId: pm.seqId, timing: pm.timing, measureStartTick: pm.measureStartTick, tracks,
      soloPatternPlayId: ctx.soloPatternPlayIdRef.current, globalSwing: ctx.globalSwingRef.current,
      flatCompiledSchedule: ctx.flatCompiledScheduleRef.current, variedTrackIds: snap.variedTrackIds,
      variationNotes: snap.variationNotes, variedPatternsByTrackId: snap.variedPatternsByTrackId,
      engineDeps: engine, sampleRate, currentFrame, minRebuildFrame, previousEmittedNoteFrames: existing?.emittedNoteFrames, lookaheadPoints,
    });
    if (packed.eventCount > 0) { engine.pushWorkletEvents(packed.eventsData, packed.eventCount); recordPerfWorkletHits(packed.eventCount); }
    pushedBySeqId.set(pm.seqId, {
      seqId: pm.seqId, measureIdx: pm.measureIdx, startTimeSec: pm.timing.startTimeSec, endTimeSec: pm.timing.startTimeSec + pm.timing.durationSec,
      startFrame: pm.timing.startFrame, endFrame: pm.timing.endFrame, timing: pm.timing,
      coveredTrackIds: packed.coveredTrackIds, emittedNoteFrames: packed.emittedNoteFrames,
    });
  }
}

export function pushWorkletHorizonAtMeasureBoundary(
  measureStartTimeSec: number, currentMeasureIdx: number, ctx: HorizonPusherContext,
  minStartFrame = 0, predictedNextMeasureIdx?: number | null
): number {
  lastHorizonCtx = ctx;
  const engine = ctx.engine, sampleRate = engine?.getSampleRate() ?? 48000, nextSeqId = currentMeasureSeqId + 1;
  const preCurr = minStartFrame <= 0 ? pushedBySeqId.get(nextSeqId) : undefined;
  const preNext = minStartFrame <= 0 ? pushedBySeqId.get(nextSeqId + 1) : undefined;
  currentMeasureSeqId = nextSeqId; activeMeasureIdx = currentMeasureIdx;
  if (preCurr && preCurr.measureIdx === currentMeasureIdx) activeMeasureStartFrame = preCurr.startFrame;
  else { activeMeasureStartFrame = Math.round(measureStartTimeSec * sampleRate); pushedBySeqId.clear(); }
  for (const seq of pushedBySeqId.keys()) if (seq < currentMeasureSeqId - 2) pushedBySeqId.delete(seq);

  const isPairCovered = Boolean(
    minStartFrame <= 0 && preCurr?.measureIdx === currentMeasureIdx &&
    predictedNextMeasureIdx !== undefined && (predictedNextMeasureIdx === null || preNext?.measureIdx === predictedNextMeasureIdx)
  );
  if (isPairCovered) {
    if (engine?.workletReady) engine.syncTracksToWorklet(ctx.tracksRef.current, resolveActiveBpm(ctx, useSequencerStore.getState()));
    return currentMeasureSeqId;
  }
  projectAndPushHorizon(ctx, minStartFrame);
  return currentMeasureSeqId;
}

export function extendWorkletHorizonMidMeasure(ctx?: HorizonPusherContext): void {
  const activeCtx = ctx ?? lastHorizonCtx;
  if (!activeCtx || currentMeasureSeqId <= 0) return;
  lastHorizonCtx = activeCtx;
  projectAndPushHorizon(activeCtx, 0);
}

export function rebuildWorkletHorizonFromNow(
  reason: 'edit' | 'bpm' | 'groove' | 'queued' | 'sample' | 'solo' = 'edit'
): RebuiltBpmHorizonSnapshot | null {
  if (!lastHorizonCtx || currentMeasureSeqId <= 0) return null;
  const engine = lastHorizonCtx.engine;
  if (!engine || !engine.workletReady || !engine.getIsPlaying()) return null;
  const sampleRate = engine.getSampleRate();
  const nowAudioSec = engine.getCurrentTime();
  const minSafeFrame = Math.ceil((nowAudioSec + 0.015) * sampleRate);

  if (reason === 'bpm') {
    const seqState = useSequencerStore.getState();
    const anchorFrame = Math.round(nowAudioSec * sampleRate);
    const audibleEntry = findAudiblePushedEntry(anchorFrame);
    const baseSeqId = audibleEntry ? audibleEntry.seqId : currentMeasureSeqId;
    const baseMeasureIdx = audibleEntry ? audibleEntry.measureIdx : activeMeasureIdx;
    let baseStartFrame = audibleEntry ? audibleEntry.startFrame : activeMeasureStartFrame;

    if (audibleEntry && anchorFrame > audibleEntry.startFrame) {
      const anchorTick = evaluateTimingTickAtFrame(audibleEntry.timing, anchorFrame, sampleRate);
      const probe = projectHorizonMeasures(
        buildProjectionInput(lastHorizonCtx, seqState, baseSeqId, baseMeasureIdx, baseStartFrame, sampleRate, 2)
      );
      if (probe.length > 0) {
        baseStartFrame = computeReanchoredMeasureStartFrame(probe[0].timing, anchorFrame, anchorTick, sampleRate);
      }
    }

    const projected = projectHorizonMeasures(
      buildProjectionInput(lastHorizonCtx, seqState, baseSeqId, baseMeasureIdx, baseStartFrame, sampleRate)
    );
    if (projected.length === 0) return null;

    const schedPm = projected.find((pm) => pm.seqId === currentMeasureSeqId) ?? projected[0];
    activeMeasureStartFrame = schedPm.timing.startFrame;

    engine.purgeWorkletFromFrame(minSafeFrame);
    engine.purgeRoundRobinFromTime(minSafeFrame / sampleRate);
    projectAndPushHorizon(lastHorizonCtx, minSafeFrame, false, projected);
    reanchorVocalHorizonFromProjected(projected, anchorFrame, sampleRate);

    if (typeof engine.resyncClockToNextTickTime === 'function' && typeof engine.schedulingStep === 'number') {
      const nextStep = Math.min(schedPm.timing.maxTicks, Math.max(0, engine.schedulingStep + 1));
      const exactNextTickSec = schedPm.timing.startTimeSec + schedPm.timing.tickOffsetsSec[nextStep];
      engine.resyncClockToNextTickTime(exactNextTickSec);
    }

    return {
      projected,
      audibleMeasure: projected[0],
      nextMeasure: projected[1] ?? null,
      schedMeasure: schedPm,
      anchorFrame,
      anchorAudioSec: nowAudioSec,
    };
  }

  const curEntry = pushedBySeqId.get(currentMeasureSeqId);
  const safeRebuildFrame = reason === 'queued' && curEntry ? Math.max(minSafeFrame, curEntry.endFrame) : minSafeFrame;
  if (reason === 'solo') {
    invalidateFutureVariationSnapshots(currentMeasureSeqId, true);
    for (const seq of pushedBySeqId.keys()) if (seq >= currentMeasureSeqId) pushedBySeqId.delete(seq);
  } else if (reason === 'queued' || reason === 'edit') invalidateFutureVariationSnapshots(currentMeasureSeqId);
  engine.purgeWorkletFromFrame(safeRebuildFrame);
  engine.purgeRoundRobinFromTime(safeRebuildFrame / sampleRate);
  projectAndPushHorizon(lastHorizonCtx, safeRebuildFrame, reason !== 'groove');
  if (reason === 'solo') syncCurrentVariationOverrideFromSeq(currentMeasureSeqId, lastHorizonCtx.activeVariationsRef);
  return null;
}

registerLiveBalancoHorizonRebuilder(() => { rebuildWorkletHorizonFromNow('groove'); });
