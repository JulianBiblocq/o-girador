/**
 * measureTimeline.ts — Carte temporelle déclarative `O(1)` unifiée (< 130 lignes).
 * Résout `(seqId, measureIdx, nextMeasureIdx, progressRatio, stepIdx, isPreRoll)` en `O(1)`.
 */
import { normalizeTimeSig } from '../../utils/rodaTimeSigGeometry';
import {
  computeMeasureGridSteps, fillMeasureSlotTiming, resolveEffectiveMeasureBpm, resolvePredictedNextMeasure,
} from './measureTimelineMath';
import {
  EffectiveBpmInput, MeasureSpanRecordInput, MeasureSpanSlot, VisualTimelineCursor,
} from './measureTimelineTypes';

export type { EffectiveBpmInput, MeasureSpanRecordInput, VisualTimelineCursor };
export { computeMeasureGridSteps, resolveEffectiveMeasureBpm, resolvePredictedNextMeasure };

const RING_SIZE = 12;
const MAX_TICKS_CAP = 145;

const spanRing: MeasureSpanSlot[] = Array.from({ length: RING_SIZE }, () => ({
  active: false, isProjected: false, isPreRoll: false, hasNextMeasure: true, seqId: 0, measureIdx: 0, nextMeasureIdx: 0,
  prevMeasureIdx: null, currTimeSig: '4/4', nextTimeSig: '4/4', prevTimeSig: '4/4', startAudioSec: 0, endAudioSec: 0,
  clampFloorAudioSec: 0, durationSec: 2.4, maxTicks: 96, beatsCount: 4, gridSteps: 16,
  iteration: 1, loopIteration: 1, hasRamp: false, tickOffsetsSec: new Float64Array(MAX_TICKS_CAP),
}));

let spanCount = 0;
let lastRecordedInput: MeasureSpanRecordInput | null = null;

function appendProjectedNextSlot(prevSlot: MeasureSpanSlot, effNext: number, p: MeasureSpanRecordInput): void {
  if (spanCount >= RING_SIZE) return;
  const totalM = Math.max(1, p.totalMeasures || 1);
  const nx = spanRing[spanCount++];
  const nxNext = p.soloPatternPlayId !== null && p.soloPatternPlayId !== undefined ? effNext : (effNext + 1) % totalM;
  nx.active = true; nx.isProjected = true; nx.isPreRoll = false; nx.hasNextMeasure = true;
  nx.seqId = prevSlot.seqId > 0 ? prevSlot.seqId + 1 : 0;
  nx.measureIdx = effNext; nx.nextMeasureIdx = nxNext;
  nx.prevMeasureIdx = prevSlot.isPreRoll ? null : prevSlot.measureIdx;
  nx.prevTimeSig = prevSlot.isPreRoll ? normalizeTimeSig(p.measureTimeSigs?.[effNext] || '4/4') : prevSlot.currTimeSig;
  nx.nextTimeSig = normalizeTimeSig(p.measureTimeSigs?.[nxNext] || '4/4');
  nx.clampFloorAudioSec = prevSlot.endAudioSec; nx.iteration = prevSlot.iteration; nx.loopIteration = prevSlot.loopIteration;
  fillMeasureSlotTiming(nx, effNext, nxNext, prevSlot.endAudioSec, { ...p, isPreRoll: false, preRollDurationSec: undefined });
}

export function clearMeasureTimeline(): void {
  spanCount = 0; lastRecordedInput = null;
  for (let i = 0; i < RING_SIZE; i++) spanRing[i].active = false;
}

export function recordMeasureSpan(p: MeasureSpanRecordInput): void {
  lastRecordedInput = p;
  while (spanCount > 0 && (spanRing[spanCount - 1].isProjected || spanRing[spanCount - 1].startAudioSec >= p.startAudioSec - 1e-3)) spanCount--;
  if (spanCount >= RING_SIZE - 1) { spanRing.push(spanRing.shift()!); spanCount--; }
  const prevSlot = spanCount > 0 && !spanRing[spanCount - 1].isPreRoll ? spanRing[spanCount - 1] : null;
  const totalM = Math.max(1, p.totalMeasures || 1);
  const effNext = p.nextMeasureIdx ?? ((p.measureIdx + 1) % totalM);
  const slot = spanRing[spanCount++];
  slot.active = true; slot.isProjected = false; slot.isPreRoll = Boolean(p.isPreRoll);
  slot.hasNextMeasure = p.nextMeasureIdx !== null; slot.seqId = p.seqId;
  slot.measureIdx = p.measureIdx; slot.nextMeasureIdx = effNext;
  slot.prevMeasureIdx = slot.isPreRoll ? null : (prevSlot ? prevSlot.measureIdx : null);
  slot.prevTimeSig = prevSlot ? prevSlot.currTimeSig : normalizeTimeSig(p.measureTimeSigs?.[p.measureIdx] || '4/4');
  slot.nextTimeSig = normalizeTimeSig(p.measureTimeSigs?.[effNext] || '4/4');
  slot.clampFloorAudioSec = p.clampFloorAudioSec ?? p.startAudioSec;
  slot.iteration = p.iteration ?? 1; slot.loopIteration = p.loopIteration ?? 1;
  fillMeasureSlotTiming(slot, p.measureIdx, p.nextMeasureIdx, p.startAudioSec, p);
  if (p.nextMeasureIdx !== null) appendProjectedNextSlot(slot, effNext, p);
}

export function reanchorTimelineOnLiveTempoChange(nowAudibleSec: number, overrides: Partial<MeasureSpanRecordInput>): void {
  if (!lastRecordedInput || spanCount === 0) return;
  const cur = resolveVisualCursor(nowAudibleSec);
  if (!cur.valid || cur.isPreRoll) return;
  const merged: MeasureSpanRecordInput = {
    ...lastRecordedInput, ...overrides, isPreRoll: false, preRollDurationSec: undefined,
    seqId: cur.seqId, measureIdx: cur.measureIdx, iteration: cur.iteration, loopIteration: cur.loopIteration,
  };
  const tmp = spanRing[RING_SIZE - 1];
  fillMeasureSlotTiming(tmp, merged.measureIdx, merged.nextMeasureIdx, 0, merged);
  merged.startAudioSec = nowAudibleSec - cur.progressRatio * tmp.durationSec;
  merged.clampFloorAudioSec = nowAudibleSec;
  recordMeasureSpan(merged);
}

/**
 * Synchronise `MeasureTimeline` directement depuis la mesure audible ré-ancrée par
 * `percussionHorizonPusher` en purgeant tout créneau futur `M+1` déjà enregistré dans les 350 ms.
 */
export function syncTimelineFromReanchoredHorizon(
  nowAudibleSec: number,
  params: {
    seqId: number;
    measureIdx: number;
    nextMeasureIdx: number | null;
    startAudioSec: number;
    overrides: Partial<MeasureSpanRecordInput>;
  }
): void {
  if (!lastRecordedInput || spanCount === 0) return;
  const prevCur = resolveVisualCursor(nowAudibleSec);
  if (prevCur.valid && prevCur.isPreRoll) return;
  while (
    spanCount > 0 &&
    (spanRing[spanCount - 1].isProjected ||
      spanRing[spanCount - 1].startAudioSec >= params.startAudioSec - 1e-3 ||
      (params.seqId > 0 && spanRing[spanCount - 1].seqId >= params.seqId))
  ) {
    spanCount--;
  }
  const merged: MeasureSpanRecordInput = {
    ...lastRecordedInput,
    ...params.overrides,
    isPreRoll: false,
    preRollDurationSec: undefined,
    seqId: params.seqId,
    measureIdx: params.measureIdx,
    nextMeasureIdx: params.nextMeasureIdx,
    startAudioSec: params.startAudioSec,
    iteration: prevCur.valid ? prevCur.iteration : lastRecordedInput.iteration,
    loopIteration: prevCur.valid ? prevCur.loopIteration : lastRecordedInput.loopIteration,
  };
  const tmp = spanRing[RING_SIZE - 1];
  fillMeasureSlotTiming(tmp, merged.measureIdx, merged.nextMeasureIdx, merged.startAudioSec, merged);
  let clampFloor = Math.max(merged.startAudioSec, nowAudibleSec);
  if (prevCur.valid && prevCur.seqId === params.seqId && prevCur.measureIdx === params.measureIdx) {
    const monotoneSec = merged.startAudioSec + Math.min(0.9999, prevCur.progressRatio) * tmp.durationSec;
    if (monotoneSec > clampFloor && monotoneSec - clampFloor < 0.08) {
      clampFloor = monotoneSec;
    }
  }
  merged.clampFloorAudioSec = clampFloor;
  recordMeasureSpan(merged);
}

export function updateTimelineNextMeasure(nowAudibleSec: number, nextMeasureIdx: number | null, overrides?: Partial<MeasureSpanRecordInput>): void {
  if (!lastRecordedInput || spanCount === 0) return;
  let activeIdx = 0;
  for (let i = spanCount - 1; i >= 0; i--) {
    if (nowAudibleSec >= spanRing[i].startAudioSec - 1e-5) { activeIdx = i; break; }
  }
  const s = spanRing[activeIdx];
  if (s.isPreRoll) return;
  const merged: MeasureSpanRecordInput = { ...lastRecordedInput, ...overrides, measureIdx: s.measureIdx, nextMeasureIdx };
  const trans = merged.measureBpmTransitions?.[s.measureIdx] || 'immediate';
  if (s.hasRamp || trans !== 'immediate') { reanchorTimelineOnLiveTempoChange(nowAudibleSec, { ...overrides, nextMeasureIdx }); return; }
  lastRecordedInput = merged;
  const totalM = Math.max(1, merged.totalMeasures || 1), effNext = nextMeasureIdx ?? ((s.measureIdx + 1) % totalM);
  s.isProjected = false; s.hasNextMeasure = nextMeasureIdx !== null; s.nextMeasureIdx = effNext;
  s.nextTimeSig = normalizeTimeSig(merged.measureTimeSigs?.[effNext] || '4/4');
  spanCount = activeIdx + 1;
  if (nextMeasureIdx !== null) appendProjectedNextSlot(s, effNext, merged);
}

export function resolveVisualCursor(audibleSec: number): VisualTimelineCursor {
  if (spanCount === 0) {
    return {
      valid: false, isPreRoll: false, seqId: 0, measureIdx: 0, nextMeasureIdx: 0, hasNextMeasure: false, prevMeasureIdx: null,
      hasPrevMeasure: false, currTimeSig: '4/4', nextTimeSig: '4/4', prevTimeSig: '4/4', startAudioSec: 0, endAudioSec: 0, durationSec: 0,
      progressRatio: 0, stepIdx: 0, gridSteps: 16, tickIdx: 0, maxTicks: 96, beatsCount: 4, beatIdx: 0, iteration: 1, loopIteration: 1,
    };
  }
  let s = spanRing[0];
  for (let i = spanCount - 1; i >= 0; i--) { if (audibleSec >= spanRing[i].startAudioSec - 1e-5) { s = spanRing[i]; break; } }
  const elapsed = Math.max(0, Math.max(s.clampFloorAudioSec, audibleSec) - s.startAudioSec);
  let ratio = 0;
  if (!s.isPreRoll && s.durationSec > 0) {
    if (!s.hasRamp) ratio = elapsed / s.durationSec;
    else if (elapsed >= s.durationSec) ratio = 0.999999;
    else {
      let lo = 0, hi = s.maxTicks;
      while (lo + 1 < hi) { const mid = (lo + hi) >> 1; if (s.tickOffsetsSec[mid] <= elapsed) lo = mid; else hi = mid; }
      ratio = (lo + Math.min(1, (elapsed - s.tickOffsetsSec[lo]) / Math.max(1e-6, s.tickOffsetsSec[lo + 1] - s.tickOffsetsSec[lo]))) / s.maxTicks;
    }
  }
  const p = Math.max(0, Math.min(0.999999, ratio));
  return {
    valid: true, isPreRoll: s.isPreRoll, hasRamp: s.hasRamp, seqId: s.seqId, measureIdx: s.measureIdx, nextMeasureIdx: s.nextMeasureIdx,
    hasNextMeasure: s.hasNextMeasure, prevMeasureIdx: s.prevMeasureIdx, hasPrevMeasure: s.prevMeasureIdx !== null,
    currTimeSig: s.currTimeSig, nextTimeSig: s.nextTimeSig, prevTimeSig: s.prevTimeSig, startAudioSec: s.startAudioSec, clampFloorAudioSec: s.clampFloorAudioSec, endAudioSec: s.endAudioSec,
    durationSec: s.durationSec, progressRatio: p, stepIdx: Math.min(s.gridSteps - 1, Math.floor(p * s.gridSteps)),
    gridSteps: s.gridSteps, tickIdx: Math.min(s.maxTicks - 1, Math.floor(p * s.maxTicks)), maxTicks: s.maxTicks,
    beatsCount: s.beatsCount, beatIdx: Math.min(s.beatsCount - 1, Math.floor(p * s.beatsCount)), iteration: s.iteration, loopIteration: s.loopIteration,
  };
}
