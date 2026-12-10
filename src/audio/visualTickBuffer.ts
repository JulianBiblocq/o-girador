/**
 * Visual Tick, PLL Clock & MeasureTimeline Barrel for Unified VSync Dispatch (< 50 lignes).
 */

export * from './visual-buffer/visualTickTypes';
export * from './visual-buffer/visualTickSubscribers';
export * from './visual-buffer/visualLatencyLock';
export * from './visual-buffer/apitoVisualShakeBus';
export {
  audioSecToPerfMs,
  getVisualContextTimeSec,
  isVisualClockAdvancing,
  isVisualClockAnchored,
  resetVisualAudioPll,
  sampleVisualAudioClock,
  setVisualPllAudioContext,
} from './clock/audioVsyncPll';
export type { VisualAudioClockSample } from './clock/audioVsyncPll';
export {
  clearMeasureTimeline,
  computeMeasureGridSteps,
  reanchorTimelineOnLiveTempoChange,
  recordMeasureSpan,
  resolveEffectiveMeasureBpm,
  resolvePredictedNextMeasure,
  resolveVisualCursor,
  syncTimelineFromReanchoredHorizon,
  updateTimelineNextMeasure,
} from './clock/measureTimeline';
export type { EffectiveBpmInput, MeasureSpanRecordInput, VisualTimelineCursor } from './clock/measureTimeline';
export {
  TICK_QUEUE_SIZE, HIT_QUEUE_SIZE, VISUAL_LOOKAHEAD_SEC,
  setLastAudibleTick, getLastAudibleTick, getLiveMeasureSeqId,
  getLiveOrStoreMeasure, getLiveOrStoreLoopIteration,
  pushVisualTick, purgeVisualTickBuffer, resetVisualTickBuffer,
  pushVisualHitTrigger, flushVisualBuffers,
} from './visual-buffer/visualTickRingBuffer';
export {
  startVisualLoop, stopVisualLoop, wakeVisualLoop, isVisualLoopRunning,
  drainVisualLoopAtTime, resetDiscreteVisualStepKey,
} from './visual-buffer/visualLoopProcessor';
export { areAllStudioWindowsHidden } from '../utils/detachedWindowManager';
