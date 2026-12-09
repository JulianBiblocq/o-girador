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
  evaluateTempoHorizonAtFrame,
  type HorizonMeasureInput,
  reanchorHorizonSegmentsAtFrame,
} from '../worklet/vocalTempoHorizonMath';

function toCurveType(raw: unknown): VocalTempoCurveType {
  if (raw === 'ramp' || raw === 'bezier') return raw;
  return 'immediate';
}

function resolveBeatsSpan(timeSig: string | undefined): number {
  return Math.max(1, getMaxTicks((timeSig || '4/4') as any) / 24);
}

function buildHorizonInputsFromProjected(
  projected: readonly ProjectedHorizonMeasure[],
  seqState: any
): HorizonMeasureInput[] {
  const totalM = Math.max(1, seqState.totalMeasures || 1);
  const measureBpms = seqState.measureBpms;
  const transitions = seqState.measureBpmTransitions || {};
  const fallbackBpm = Number(seqState.bpm) || 100;
  const isSpeedTrainer = Boolean(seqState.isSpeedTrainerActive);

  return projected.map((pm, idx) => {
    const sig = pm.timing.timeSig || seqState.measureTimeSigs?.[pm.measureIdx] || '4/4';
    const beatsSpan = resolveBeatsSpan(sig);
    const startBpm = pm.speedTrainerBpm && pm.speedTrainerBpm > 0
      ? pm.speedTrainerBpm
      : resolveEffectiveMeasureBpm(pm.measureIdx, measureBpms, fallbackBpm);
    const nextPm = idx + 1 < projected.length ? projected[idx + 1] : null;
    const rawTrans = transitions[pm.measureIdx];
    const canRamp = !isSpeedTrainer && (rawTrans === 'ramp' || rawTrans === 'bezier') && nextPm !== null && pm.measureIdx < totalM - 1;
    const endBpm = canRamp
      ? resolveEffectiveMeasureBpm(nextPm!.measureIdx, measureBpms, fallbackBpm)
      : startBpm;
    return {
      seqId: pm.seqId,
      measureIdx: pm.measureIdx,
      startFrame: pm.timing.startFrame,
      beatsSpan,
      startBpm,
      endBpm,
      curve: canRamp ? toCurveType(rawTrans) : 'immediate',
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

  const keptPast: VocalTempoHorizonSegment[] = [];
  let initialAbsBeats = 0;

  if (prev.length > 0) {
    const tolFrames = Math.max(2, Math.round(0.05 * sampleRate));
    const matched = prev.find(
      (s) =>
        s.seqId !== undefined &&
        s.seqId === inputs[0].seqId &&
        s.measureIdx === inputs[0].measureIdx &&
        Math.abs(s.startFrame - firstStartFrame) <= tolFrames
    );
    if (matched) {
      initialAbsBeats = matched.startAbsBeats;
    } else {
      initialAbsBeats = evaluateTempoHorizonAtFrame(prev, firstStartFrame, sampleRate).absBeats;
    }

    for (let i = 0; i < prev.length; i++) {
      const s = prev[i];
      if (s.startFrame >= firstStartFrame) break;
      if (s.endFrame <= firstStartFrame) {
        keptPast.push({ ...s });
      } else {
        const spanAtBoundary = Math.max(0, initialAbsBeats - s.startAbsBeats);
        keptPast.push({ ...s, endFrame: firstStartFrame, beatsSpan: spanAtBoundary });
        break;
      }
    }
  }

  const welded = buildWeldedHorizonSegmentsFromMeasures(inputs, initialAbsBeats, sampleRate);
  mgr.setTempoHorizon([...keptPast.slice(-4), ...welded]);
}

/**
 * Ré-ancre immédiatement l'horizon vocal au frame courant lors d'un clic -/+ BPM live
 * en garantissant la continuité `C⁰` exacte sur `absBeats`.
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
  const fullBeats = resolveBeatsSpan(sig);
  const remBeats = Math.max(1e-4, (1 - progress) * fullBeats);

  const fallbackBpm = Number(seqState.bpm) || 100;
  const isSpeedTrainer = Boolean(seqState.isSpeedTrainerActive);
  const speedBpm = Number(seqState.speedTrainerCurrentBpm || 0);
  const nextM = resolvePredictedNextMeasure(curM, totalM, null, seqState, null);
  const curBpm = isSpeedTrainer && speedBpm > 0
    ? speedBpm
    : resolveEffectiveMeasureBpm(curM, seqState.measureBpms, fallbackBpm);
  const rawTrans = seqState.measureBpmTransitions?.[curM];
  const canRamp = !isSpeedTrainer && (rawTrans === 'ramp' || rawTrans === 'bezier') && nextM !== null && curM < totalM - 1;
  const nextBpm = canRamp ? resolveEffectiveMeasureBpm(nextM!, seqState.measureBpms, fallbackBpm) : curBpm;

  const following: Omit<HorizonMeasureInput, 'startFrame'>[] = [];
  let scanM = nextM;
  for (let h = 0; h < 3 && scanM !== null; h++) {
    const mSig = seqState.measureTimeSigs?.[scanM] || seqState.timeSig || '4/4';
    const mNext = resolvePredictedNextMeasure(scanM, totalM, null, seqState, null);
    const mB0 = isSpeedTrainer && speedBpm > 0 ? speedBpm : resolveEffectiveMeasureBpm(scanM, seqState.measureBpms, fallbackBpm);
    const mTrans = seqState.measureBpmTransitions?.[scanM];
    const mCanRamp = !isSpeedTrainer && (mTrans === 'ramp' || mTrans === 'bezier') && mNext !== null && scanM < totalM - 1;
    const mB1 = mCanRamp ? resolveEffectiveMeasureBpm(mNext!, seqState.measureBpms, fallbackBpm) : mB0;
    following.push({
      measureIdx: scanM,
      beatsSpan: resolveBeatsSpan(mSig),
      startBpm: mB0,
      endBpm: mB1,
      curve: mCanRamp ? toCurveType(mTrans) : 'immediate',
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
      startBpm: curBpm,
      endBpm: nextBpm,
      curve: canRamp ? toCurveType(rawTrans) : 'immediate',
      curveStartRatio: progress,
    },
    followingMeasures: following,
  });
  mgr.setTempoHorizon(updated);
}
