/**
 * vocalWorkletHorizonSync.ts
 * Synchronisation de l'horizon temporel entre `percussionHorizonPusher` / `useAudioSyncSubscriptions`
 * et `VocalPsolaWorkletManager` avec préservation stricte de continuité `C⁰` sur `absBeats`.
 */
import { getMaxTicks } from '../../data';
import { useSequencerStore } from '../../stores/useSequencerStore';
import { resolveEffectiveMeasureBpm } from '../../utils/vocal/vocalTempoCompatibility';
import { resolvePredictedNextMeasure, resolveVisualCursor, sampleVisualAudioClock } from '../visualTickBuffer';
import type { ProjectedHorizonMeasure } from '../worklet/horizon/percussionHorizonProjection';
import { getVocalPsolaWorkletManager } from '../worklet/VocalPsolaWorkletManager';
import type { VocalTempoCurveType, VocalTempoHorizonSegment } from '../worklet/vocalPsolaWorkletTypes';
import {
  buildWeldedHorizonSegmentsFromMeasures,
  type CompiledVocalHorizonSegment,
  evaluateTempoHorizonAtFrame,
  type HorizonMeasureInput,
  reanchorHorizonSegmentsAtFrame,
} from '../worklet/vocalTempoHorizonMath';

function cloneRawHorizonSegment(s: CompiledVocalHorizonSegment): VocalTempoHorizonSegment {
  return {
    startFrame: s.startFrame,
    endFrame: s.endFrame,
    startAbsBeats: s.startAbsBeats,
    beatsSpan: s.beatsSpan,
    startBpm: s.startBpm,
    endBpm: s.endBpm,
    curve: s.curve,
    curveStartRatio: s.curveStartRatio,
    isMidMeasureSplit: s.isMidMeasureSplit,
    measureIdx: s.measureIdx,
    seqId: s.seqId,
  };
}

function toCurveType(raw: unknown): VocalTempoCurveType {
  if (raw === 'ramp' || raw === 'bezier') return raw;
  return 'immediate';
}

function resolveBeatsSpan(timeSig: string | undefined): number {
  return Math.max(1, getMaxTicks((timeSig || '4/4') as any) / 24);
}

function findLastMatchingSeqIndex(
  segments: readonly CompiledVocalHorizonSegment[],
  seqId: number | undefined,
  measureIdx: number
): number {
  if (seqId === undefined) return -1;
  for (let i = segments.length - 1; i >= 0; i--) {
    if (segments[i].seqId === seqId && segments[i].measureIdx === measureIdx) return i;
  }
  return -1;
}

function collectKeptPastSegments(
  prev: readonly CompiledVocalHorizonSegment[],
  boundaryFrame: number,
  boundaryAbsBeats: number
): VocalTempoHorizonSegment[] {
  const keptPast: VocalTempoHorizonSegment[] = [];
  for (let i = 0; i < prev.length; i++) {
    const s = prev[i];
    if (s.startFrame >= boundaryFrame) break;
    if (s.endFrame <= boundaryFrame) {
      keptPast.push(cloneRawHorizonSegment(s));
    } else {
      const spanAtBoundary = Math.max(0, boundaryAbsBeats - s.startAbsBeats);
      keptPast.push({ ...cloneRawHorizonSegment(s), endFrame: boundaryFrame, beatsSpan: spanAtBoundary });
      break;
    }
  }
  return keptPast;
}

function resolveMeasureTempoSpec(
  seqState: any,
  measureIdx: number,
  nextMeasureIdx: number | null,
  explicitSpeedBpm?: number
): { startBpm: number; endBpm: number; curve: VocalTempoCurveType } {
  const totalM = Math.max(1, seqState.totalMeasures || 1);
  const fallbackBpm = Number(seqState.bpm) || 100;
  const isSpeedTrainer = Boolean(seqState.isSpeedTrainerActive);
  const speedBpm = explicitSpeedBpm && explicitSpeedBpm > 0
    ? explicitSpeedBpm
    : Number(seqState.speedTrainerCurrentBpm || 0);
  const startBpm = (explicitSpeedBpm && explicitSpeedBpm > 0) || (isSpeedTrainer && speedBpm > 0)
    ? speedBpm
    : resolveEffectiveMeasureBpm(measureIdx, seqState.measureBpms, fallbackBpm);
  const rawTrans = seqState.measureBpmTransitions?.[measureIdx];
  const canRamp = !isSpeedTrainer && (rawTrans === 'ramp' || rawTrans === 'bezier') && nextMeasureIdx !== null && measureIdx < totalM - 1;
  const endBpm = canRamp
    ? resolveEffectiveMeasureBpm(nextMeasureIdx!, seqState.measureBpms, fallbackBpm)
    : startBpm;
  return { startBpm, endBpm, curve: canRamp ? toCurveType(rawTrans) : 'immediate' };
}

function buildHorizonInputsFromProjected(
  projected: readonly ProjectedHorizonMeasure[],
  seqState: any
): HorizonMeasureInput[] {
  return projected.map((pm, idx) => {
    const sig = pm.timing.timeSig || seqState.measureTimeSigs?.[pm.measureIdx] || '4/4';
    const nextPm = idx + 1 < projected.length ? projected[idx + 1] : null;
    const tempo = resolveMeasureTempoSpec(seqState, pm.measureIdx, nextPm ? nextPm.measureIdx : null, pm.speedTrainerBpm);
    return {
      seqId: pm.seqId,
      measureIdx: pm.measureIdx,
      startFrame: pm.timing.startFrame,
      endFrame: pm.timing.endFrame,
      beatsSpan: resolveBeatsSpan(sig),
      ...tempo,
    };
  });
}

/**
 * Ensemence l'horizon vocal au démarrage ou au précompte avec `absBeats = 0` sur `scheduledStartSec`.
 */
export function seedVocalHorizonAtPlayStart(params: {
  measureIdx: number;
  scheduledStartSec: number;
  sampleRate: number;
  bpm: number;
  timeSig?: string;
}): void {
  const mgr = getVocalPsolaWorkletManager();
  if (!mgr.isReady) return;
  const sr = params.sampleRate > 0 ? params.sampleRate : mgr.getSampleRate();
  const startFrame = Math.round(params.scheduledStartSec * sr);
  const beatsSpan = resolveBeatsSpan(params.timeSig);
  const safeBpm = Math.max(20, params.bpm || 100);
  const segs = buildWeldedHorizonSegmentsFromMeasures(
    [{ measureIdx: params.measureIdx, seqId: 0, startFrame, beatsSpan, startBpm: safeBpm, endBpm: safeBpm, curve: 'immediate' }],
    0,
    sr
  );
  mgr.setTempoHorizon(segs);
}

/**
 * Synchronise l'horizon vocal depuis la projection de mesures de `percussionHorizonPusher`.
 */
export function syncVocalHorizonFromProjected(
  projected: readonly ProjectedHorizonMeasure[],
  sampleRate: number
): void {
  const mgr = getVocalPsolaWorkletManager();
  if (!mgr.isReady || projected.length === 0) return;

  const seqState = useSequencerStore.getState();
  const inputs = buildHorizonInputsFromProjected(projected, seqState);
  const prev = mgr.getCompiledHorizon();
  const firstStartFrame = inputs[0].startFrame;

  // Préserve intégralement les sous-segments déjà ré-ancrés d'une mesure en cours (ex. midPushTick)
  if (prev.length > 0) {
    let coveredCount = 0;
    let lastCoveredIdx = -1;
    let anchorEndAbsBeats = 0;
    for (let k = 0; k < inputs.length; k++) {
      const inp = inputs[k];
      if (inp.endFrame === undefined) break;
      const matchIdx = findLastMatchingSeqIndex(prev, inp.seqId, inp.measureIdx);
      if (matchIdx < 0 || Math.abs(prev[matchIdx].endFrame - inp.endFrame) > 2) break;
      coveredCount = k + 1;
      lastCoveredIdx = matchIdx;
      anchorEndAbsBeats = prev[matchIdx].startAbsBeats + prev[matchIdx].beatsSpan;
    }

    if (coveredCount === inputs.length) return;
    if (coveredCount > 0 && lastCoveredIdx >= 0) {
      const firstActiveIdx = Math.max(0, prev.findIndex((s) => s.seqId === inputs[0].seqId));
      const pastStartIdx = Math.max(0, firstActiveIdx - 4);
      const keptPrefix = prev.slice(pastStartIdx, lastCoveredIdx + 1).map(cloneRawHorizonSegment);
      const tail = buildWeldedHorizonSegmentsFromMeasures(inputs.slice(coveredCount), anchorEndAbsBeats, sampleRate);
      mgr.setTempoHorizon([...keptPrefix, ...tail]);
      return;
    }
  }

  let keptPast: VocalTempoHorizonSegment[] = [];
  let initialAbsBeats = 0;

  if (prev.length > 0) {
    const tolFrames = Math.max(2, Math.round(0.05 * sampleRate));
    const matched = prev.find(
      (s) =>
        !s.isMidMeasureSplit &&
        s.seqId !== undefined &&
        s.seqId === inputs[0].seqId &&
        s.measureIdx === inputs[0].measureIdx &&
        Math.abs(s.startFrame - firstStartFrame) <= tolFrames
    );
    initialAbsBeats = matched
      ? matched.startAbsBeats
      : evaluateTempoHorizonAtFrame(prev, firstStartFrame, sampleRate).absBeats;
    keptPast = collectKeptPastSegments(prev, firstStartFrame, initialAbsBeats);
  }

  const welded = buildWeldedHorizonSegmentsFromMeasures(inputs, initialAbsBeats, sampleRate);
  mgr.setTempoHorizon([...keptPast.slice(-4), ...welded]);
}

/**
 * Ré-ancre l'horizon vocal directement depuis la projection ré-ancrée de `percussionHorizonPusher`
 * à `anchorFrame` : garantit la continuité `C⁰` exacte sur `absBeats(anchorFrame)`, préserve
 * bit-à-bit `startAbsBeats` de `M+1, M+2, M+3` et conserve leurs `seqId` / `startFrame` / `endFrame`.
 */
export function reanchorVocalHorizonFromProjected(
  projected: readonly ProjectedHorizonMeasure[],
  anchorFrame: number,
  sampleRate: number
): void {
  const mgr = getVocalPsolaWorkletManager();
  if (!mgr.isReady || projected.length === 0) return;
  const prev = mgr.getCompiledHorizon();
  if (prev.length === 0) {
    syncVocalHorizonFromProjected(projected, sampleRate);
    return;
  }

  const seqState = useSequencerStore.getState();
  const inputs = buildHorizonInputsFromProjected(projected, seqState);
  const first = inputs[0];
  if (anchorFrame <= first.startFrame) {
    syncVocalHorizonFromProjected(projected, sampleRate);
    return;
  }

  const anchorBeats = evaluateTempoHorizonAtFrame(prev, anchorFrame, sampleRate).absBeats;
  const lastMatchIdx = findLastMatchingSeqIndex(prev, first.seqId, first.measureIdx);
  const lastMatch = lastMatchIdx >= 0 ? prev[lastMatchIdx] : null;

  let remBeats: number;
  if (lastMatch) {
    remBeats = Math.max(1e-4, (lastMatch.startAbsBeats + lastMatch.beatsSpan) - anchorBeats);
  } else {
    const spanFrames = Math.max(1, (first.endFrame ?? anchorFrame + 1) - first.startFrame);
    const prog = Math.max(0, Math.min(0.9999, (anchorFrame - first.startFrame) / spanFrames));
    remBeats = Math.max(1e-4, (1 - prog) * first.beatsSpan);
  }

  const keptPast = collectKeptPastSegments(prev, anchorFrame, anchorBeats);
  const curEndFrame = Math.max(anchorFrame + 1, first.endFrame ?? anchorFrame + 1);
  const futureCur: VocalTempoHorizonSegment = {
    startFrame: anchorFrame,
    endFrame: curEndFrame,
    startAbsBeats: anchorBeats,
    beatsSpan: remBeats,
    startBpm: first.startBpm,
    endBpm: first.endBpm,
    curve: first.curve,
    curveStartRatio: Math.max(0, Math.min(0.9999, 1 - remBeats / Math.max(1e-4, first.beatsSpan))),
    isMidMeasureSplit: true,
    measureIdx: first.measureIdx,
    seqId: first.seqId,
  };

  const tail = inputs.length > 1
    ? buildWeldedHorizonSegmentsFromMeasures(inputs.slice(1), anchorBeats + remBeats, sampleRate)
    : [];
  mgr.setTempoHorizon([...keptPast.slice(-6), futureCur, ...tail]);
}

/**
 * Ré-ancre l'horizon vocal en repli (hors PercussionWorklet) au frame courant lors d'un clic BPM live.
 */
export function reanchorVocalWorkletHorizonNow(nowAudioSec: number, sampleRate: number): void {
  const mgr = getVocalPsolaWorkletManager();
  if (!mgr.isReady) return;
  const prev = mgr.getCompiledHorizon();
  if (prev.length === 0) return;

  const seqState = useSequencerStore.getState();
  const totalM = Math.max(1, seqState.totalMeasures || 1);
  const cur = resolveVisualCursor(nowAudioSec);
  const curM = cur.valid ? cur.measureIdx : 0;
  const progress = cur.valid && !cur.isPreRoll ? Math.max(0, Math.min(0.9999, cur.progressRatio)) : 0;
  const sig = cur.valid ? cur.currTimeSig : (seqState.measureTimeSigs?.[curM] || seqState.timeSig || '4/4');
  const remBeats = Math.max(1e-4, (1 - progress) * resolveBeatsSpan(sig));
  const nextM = resolvePredictedNextMeasure(curM, totalM, null, seqState, null);
  const curTempo = resolveMeasureTempoSpec(seqState, curM, nextM);

  const following: Omit<HorizonMeasureInput, 'startFrame'>[] = [];
  let scanM = nextM;
  for (let h = 0; h < 3 && scanM !== null; h++) {
    const mSig = seqState.measureTimeSigs?.[scanM] || seqState.timeSig || '4/4';
    const mNext = resolvePredictedNextMeasure(scanM, totalM, null, seqState, null);
    following.push({
      measureIdx: scanM,
      beatsSpan: resolveBeatsSpan(mSig),
      ...resolveMeasureTempoSpec(seqState, scanM, mNext),
    });
    scanM = mNext;
  }

  const nowFrame = Math.round((nowAudioSec || sampleVisualAudioClock().audibleSec) * sampleRate);
  const updated = reanchorHorizonSegmentsAtFrame({
    previousSegments: prev,
    nowFrame,
    sampleRate,
    remainingMeasureInput: {
      measureIdx: curM,
      beatsSpan: remBeats,
      ...curTempo,
      curveStartRatio: progress,
    },
    followingMeasures: following,
  });
  mgr.setTempoHorizon(updated);
}
