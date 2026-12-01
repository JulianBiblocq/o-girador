/**
 * rodaToadaSweepMath.ts — Résolution 3-slots (`curr | next | prev`) et sélectivité Balai de la couronne `Toada` (< 125 L).
 */
import { instrumentsConfig } from '../../data';
import { resolvePredictedNextMeasure } from '../../audio/clock/measureTimelineMath';
import { isToadaBus, useSequencerStore } from '../../stores/useSequencerStore';
import { InstrumentConfig, TrackGroup } from '../../types';
import { angleToNormalizedRodaRatio, computeRodaStepAngles, resolveActiveBeatResolutions } from '../../utils/rodaTimeSigGeometry';
import { resolvePatternForMeasure } from './measurePatternHelpers';
import { evaluateBroomWindowAtP } from './rodaBroomFadeMath';
import { CachedToadaGeometry, resolveCachedToadaStepsAndBlocks } from './rodaToadaTrackCache';
import { VoiceBlock } from './voiceBlockHelpers';
import { VoiceStepData } from './voiceStepExtraction';

export interface ResolvedToadaSweepSlot {
  measureIdx: number;
  stepAngles: number[];
  stepCount: number;
  geom: CachedToadaGeometry;
}

export interface ResolvedToadaSweepBundle {
  curr: ResolvedToadaSweepSlot;
  next: ResolvedToadaSweepSlot;
  prev: ResolvedToadaSweepSlot;
}

function buildSingleToadaSlot(
  slotIdx: 0 | 1 | 2, track: TrackGroup, inst: InstrumentConfig, isToada: boolean, rawTracks: TrackGroup[],
  mIdx: number, prevM: number | null, nextM: number | null, timeSig: string, soloId: number | null,
  stepsMap: Record<number, any> | null | undefined
): ResolvedToadaSweepSlot {
  const pux = isToada ? rawTracks.find((t) => instrumentsConfig[t.instrumentIdx]?.id === 'puxador') : (inst.id !== 'coro' ? track : undefined);
  const coro = isToada ? rawTracks.find((t) => instrumentsConfig[t.instrumentIdx]?.id === 'coro') : (inst.id === 'coro' ? track : undefined);
  const puxPat = resolvePatternForMeasure(pux, mIdx, soloId);
  const coroPat = resolvePatternForMeasure(coro, mIdx, soloId);
  const refPat = puxPat || coroPat;
  const beatRes = resolveActiveBeatResolutions(timeSig, refPat);
  const stepAngles = computeRodaStepAngles(timeSig, beatRes), stepCount = stepAngles.length;
  const geom = resolveCachedToadaStepsAndBlocks({
    slotIdx, trackId: track.id, effectiveStepCount: stepCount, hasSeparateVoiceTracks: Boolean(pux || coro),
    puxPattern: puxPat, coroPattern: coroPat,
    nextPuxPattern: nextM !== null && nextM >= 0 ? resolvePatternForMeasure(pux, nextM, soloId) : null,
    nextCoroPattern: nextM !== null && nextM >= 0 ? resolvePatternForMeasure(coro, nextM, soloId) : null,
    prevPuxPattern: prevM !== null && prevM >= 0 ? resolvePatternForMeasure(pux, prevM, soloId) : null,
    prevCoroPattern: prevM !== null && prevM >= 0 ? resolvePatternForMeasure(coro, prevM, soloId) : null,
    activePattern: refPat, currentInst: inst,
    puxPlayingSteps: stepsMap && pux ? (stepsMap[pux.id] || puxPat?.activeSteps) : puxPat?.activeSteps,
    coroPlayingSteps: stepsMap && coro ? (stepsMap[coro.id] || coroPat?.activeSteps) : coroPat?.activeSteps,
    activePlayingSteps: refPat?.activeSteps, soloPlayId: soloId, currentStep: -1,
    stepsInFirstBeat: beatRes[0] || 4, stepsInLastBeat: beatRes[beatRes.length - 1] || 4,
  });
  return { measureIdx: mIdx, stepAngles, stepCount, geom };
}

export function resolveToadaSweepBundle(params: {
  track: TrackGroup; inst: InstrumentConfig; rawTracks: TrackGroup[];
  measureIdx: number; nextMeasureIdx: number; prevMeasureIdx: number | null;
  hasPrevMeasure: boolean; hasNextMeasure: boolean; canSweepN: boolean; canSweepP: boolean;
  currTimeSig: string; soloId: number | null;
  currMap: Record<number, any> | null | undefined;
  nextMap: Record<number, any> | null | undefined;
  prevMap: Record<number, any> | null | undefined;
}): ResolvedToadaSweepBundle {
  const { track, inst, rawTracks, measureIdx, nextMeasureIdx, prevMeasureIdx, hasPrevMeasure, hasNextMeasure, canSweepN, canSweepP, currTimeSig, soloId, currMap, nextMap, prevMap } = params;
  const isToada = isToadaBus(track), st = useSequencerStore.getState(), totalM = st.totalMeasures || 1;
  const currPrevM = hasPrevMeasure ? prevMeasureIdx : null;
  const currNextM = hasNextMeasure ? nextMeasureIdx : null;
  const curr = buildSingleToadaSlot(0, track, inst, isToada, rawTracks, measureIdx, currPrevM, currNextM, currTimeSig, soloId, currMap);
  const afterNextM = canSweepN ? resolvePredictedNextMeasure(nextMeasureIdx, totalM, soloId, st) : null;
  const next = canSweepN ? buildSingleToadaSlot(1, track, inst, isToada, rawTracks, nextMeasureIdx, measureIdx, afterNextM, currTimeSig, soloId, nextMap) : curr;
  const beforePrevM = canSweepP && prevMeasureIdx !== null && prevMeasureIdx > 0 ? prevMeasureIdx - 1 : null;
  const prev = canSweepP && prevMeasureIdx !== null ? buildSingleToadaSlot(2, track, inst, isToada, rawTracks, prevMeasureIdx, beforePrevM, measureIdx, currTimeSig, soloId, prevMap) : curr;
  return { curr, next, prev };
}

export function areVoicePastillesIdentical(
  pA: VoiceStepData | undefined, cA: VoiceStepData | undefined,
  pB: VoiceStepData | undefined, cB: VoiceStepData | undefined
): boolean {
  const sPA = Boolean(pA?.active && !pA.isProlongation), sPB = Boolean(pB?.active && !pB.isProlongation);
  const sCA = Boolean(cA?.active && !cA.isProlongation), sCB = Boolean(cB?.active && !cB.isProlongation);
  if (sPA !== sPB || sCA !== sCB) return false;
  if (!sPA && !sCA) return true;
  if (sPA && (pA!.syl !== pB!.syl || pA!.note !== pB!.note || Boolean(pA!.isAnacrusis) !== Boolean(pB!.isAnacrusis))) return false;
  if (sCA && (cA!.syl !== cB!.syl || cA!.note !== cB!.note || Boolean(cA!.isAnacrusis) !== Boolean(cB!.isAnacrusis))) return false;
  return true;
}

export function computeVoiceBlockArc(b: VoiceBlock, stepAngles: readonly number[], stepCount: number) {
  const thetaStart = stepAngles[b.startIndex] ?? -Math.PI / 2;
  const isWrapped = b.endIndex >= stepCount;
  const normEnd = isWrapped ? (b.endIndex % stepCount) : b.endIndex;
  const span = normEnd < stepCount - 1 ? stepAngles[normEnd + 1] - stepAngles[normEnd] : (-Math.PI / 2 + Math.PI * 2) - stepAngles[normEnd];
  const baseEnd = isWrapped ? stepAngles[normEnd] + Math.PI * 2 : stepAngles[normEnd];
  return { thetaStart, thetaEnd: baseEnd + span * 0.45, thetaFilEnd: baseEnd + span * 0.35 };
}

export function hasMatchingVoiceBlock(
  b: VoiceBlock, anglesA: readonly number[], countA: number,
  otherBlocks: readonly VoiceBlock[], anglesB: readonly number[], countB: number
): boolean {
  if (countA <= 0 || countB <= 0) return false;
  const arcA = computeVoiceBlockArc(b, anglesA, countA);
  for (let i = 0; i < otherBlocks.length; i++) {
    const o = otherBlocks[i];
    if (o.endIndex <= o.startIndex || Boolean(o.isAnacrusis) !== Boolean(b.isAnacrusis)) continue;
    const arcB = computeVoiceBlockArc(o, anglesB, countB);
    if (Math.abs(arcA.thetaStart - arcB.thetaStart) < 1e-3 && Math.abs(arcA.thetaEnd - arcB.thetaEnd) < 1e-3) return true;
  }
  return false;
}

export function resolveToadaSlotWeightAtTheta(
  slotKind: 0 | 1 | 2, theta: number, playheadRatio: number, isPlayheadActive: boolean,
  rodaSweepMode: 'sweep6h' | 'fullMeasure', canSweepN: boolean, canSweepP: boolean, discreteOnly: boolean
): number {
  const w = evaluateBroomWindowAtP(angleToNormalizedRodaRatio(theta), playheadRatio, isPlayheadActive, rodaSweepMode, canSweepN, canSweepP, discreteOnly);
  if (w.pair === 0) return slotKind === 0 ? 1 : 0;
  if (w.pair === 1) return slotKind === 2 ? 1 - w.smoothAlpha : (slotKind === 0 ? w.smoothAlpha : 0);
  return slotKind === 0 ? 1 - w.smoothAlpha : (slotKind === 1 ? w.smoothAlpha : 0);
}
