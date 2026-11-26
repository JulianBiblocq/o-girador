import { syncAudibleTickVariationRef } from '../../hooks/audio-sync/liveVariationSnapshotStore';
import { useSequencerStore } from '../../stores/useSequencerStore';
import { detachedWindowManager } from '../../utils/detachedWindowManager';
import { beginPerfFrame, endPerfFrame, notifyPerfLoopIdle, resetPerfJankCounter } from '../../utils/perfTelemetryHud';
import { sampleVisualAudioClock, setVisualPllAudioContext } from '../clock/audioVsyncPll';
import { resolveVisualCursor, VisualTimelineCursor } from '../clock/measureTimeline';
import { getLockedVisualDelaySec } from './visualLatencyLock';
import {
  flushVisualBuffers, lookaheadTickReadIdx, setLastAudibleTick, setLookaheadTickReadIdx,
  setOnTickPushedWakeHook, setTickReadIdx, TICK_QUEUE_SIZE, tickQueue, tickReadIdx,
  tickWriteIdx, VISUAL_LOOKAHEAD_SEC,
} from './visualTickRingBuffer';
import { lookaheadTickSubscribers, syncAudioEngine, tickSubscribers, visualFrameSubscribers } from './visualTickSubscribers';
import { VisualTickEvent } from './visualTickTypes';

let rafId: number | null = null;
let rafHostWin: Window | null = null;
let audioContextRef: AudioContext | null = null;
let lastEmittedStepKey = '';

const discreteEvt: VisualTickEvent = {
  drawTime: 0, step: 0, measure: 0, maxTicks: 96, ratio: 0, visualStep16: 0, visualStep12: 0,
  time: 0, audioTime: 0, iteration: 1, loopIteration: 1, measureStartTime: 0, measureDuration: 0,
  targetStartTime: 0, isPreRoll: false, preRollMeasureIndex: 0, preRollTotalMeasures: 1, preRollBeat: 0, measureSeqId: 0,
};

function scheduleNextVisualFrame(): void {
  if (typeof window === 'undefined' || rafId !== null) return;
  const satWin = typeof document !== 'undefined' && document.hidden ? detachedWindowManager.getWindow('satellite') : null;
  const hostWin = (satWin && !satWin.closed && !satWin.document?.hidden ? satWin : null) || window;
  rafHostWin = hostWin;
  rafId = hostWin.requestAnimationFrame(processVisualLoop);
}

export function wakeVisualLoop(): void {
  if (audioContextRef && rafId === null) scheduleNextVisualFrame();
}
setOnTickPushedWakeHook(wakeVisualLoop);

function emitAudibleTickEvent(evt: VisualTickEvent): void {
  if (syncAudioEngine) { syncAudioEngine.currentStep = evt.step; syncAudioEngine.currentMeasure = evt.measure; }
  const st = useSequencerStore.getState();
  if (!evt.isPreRoll && st.isPreRolling) st.setIsPreRolling(false);
  if (st.queuedMeasure !== null && evt.step === 0 && evt.measure === st.queuedMeasure) st.clearQueuedMeasure(st.queuedMeasureSeq);
  setLastAudibleTick(evt);
  if (!evt.isPreRoll) syncAudibleTickVariationRef(evt.measureSeqId, evt.measure);
  tickSubscribers.forEach((cb) => { try { cb(evt); } catch (err) { console.error('Error in tick subscriber:', err); } });
}

export function drainVisualLoopAtTime(currentTime: number, cursor?: VisualTimelineCursor | null, audibleSec?: number): void {
  const lookaheadHorizon = currentTime + VISUAL_LOOKAHEAD_SEC;
  let curLookahead = lookaheadTickReadIdx;
  while (curLookahead !== tickWriteIdx) {
    const evt = tickQueue[curLookahead];
    if (evt.drawTime > lookaheadHorizon) break;
    if (!evt.isPreRoll && lookaheadTickSubscribers.size > 0) {
      lookaheadTickSubscribers.forEach((cb) => { try { cb(evt); } catch (err) { console.error(err); } });
    }
    curLookahead = (curLookahead + 1) % TICK_QUEUE_SIZE;
  }
  setLookaheadTickReadIdx(curLookahead);

  const st = useSequencerStore.getState();
  const useTimelineDiscrete = Boolean(cursor?.valid && !cursor.isPreRoll && st.isPlaying && !st.isPreRolling);

  let currentTickRead = tickReadIdx;
  while (currentTickRead !== tickWriteIdx) {
    const evt = tickQueue[currentTickRead];
    if (evt.drawTime > currentTime) break;
    if (!useTimelineDiscrete || evt.isPreRoll) emitAudibleTickEvent(evt);
    currentTickRead = (currentTickRead + 1) % TICK_QUEUE_SIZE;
  }
  setTickReadIdx(currentTickRead);

  if (useTimelineDiscrete && cursor) {
    const stepKey = `${cursor.seqId}:${cursor.measureIdx}:${cursor.stepIdx}`;
    if (stepKey !== lastEmittedStepKey) {
      lastEmittedStepKey = stepKey;
      const visDelay = getLockedVisualDelaySec(), stepRatio = cursor.gridSteps > 0 ? cursor.stepIdx / cursor.gridSteps : cursor.progressRatio;
      Object.assign(discreteEvt, {
        drawTime: currentTime, time: currentTime, audioTime: audibleSec ?? Math.max(0, currentTime - visDelay),
        step: cursor.stepIdx === 0 ? 0 : cursor.tickIdx, measure: cursor.measureIdx, maxTicks: cursor.maxTicks,
        ratio: stepRatio, visualStep16: Math.floor(stepRatio * 16) % 16, visualStep12: Math.floor(stepRatio * 12) % 12,
        iteration: cursor.iteration, loopIteration: cursor.loopIteration,
        measureStartTime: cursor.startAudioSec + visDelay, measureDuration: cursor.durationSec,
        measureSeqId: cursor.seqId, isPreRoll: false,
      });
      emitAudibleTickEvent(discreteEvt);
    }
  }

  visualFrameSubscribers.forEach((cb) => {
    try { cb(currentTime, cursor ?? null); } catch (err) { console.error('Error in visual frame subscriber:', err); }
  });
}

function processVisualLoop(rafNowMs: number): void {
  rafId = null;
  if (!audioContextRef) return;
  beginPerfFrame(rafNowMs);
  const execNowMs = typeof performance !== 'undefined' ? performance.now() : rafNowMs;
  const clock = sampleVisualAudioClock(rafNowMs, audioContextRef, true, execNowMs);
  const cursor = resolveVisualCursor(clock.audibleSec);
  drainVisualLoopAtTime(clock.visualCtxSec, cursor, clock.audibleSec);
  endPerfFrame();
  const st = useSequencerStore.getState();
  if (st.isPlaying || st.isPreRolling || tickReadIdx !== tickWriteIdx || lookaheadTickReadIdx !== tickWriteIdx) {
    scheduleNextVisualFrame();
  } else {
    notifyPerfLoopIdle();
  }
}

export function resetDiscreteVisualStepKey(): void { lastEmittedStepKey = ''; }

export function startVisualLoop(ctx: AudioContext, _hitTriggersRef?: unknown): void {
  audioContextRef = ctx; setVisualPllAudioContext(ctx);
  lastEmittedStepKey = ''; resetPerfJankCounter();
  scheduleNextVisualFrame();
}

export function stopVisualLoop(): void {
  if (rafId !== null) { try { (rafHostWin || window).cancelAnimationFrame(rafId); } catch {} rafId = null; rafHostWin = null; }
  lastEmittedStepKey = '';
  notifyPerfLoopIdle();
  flushVisualBuffers();
}
