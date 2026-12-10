/**
 * rodaToadaSweepMath.ts — Résolution 3-slots (`curr | next | prev`) et sélectivité Balai de la couronne `Toada`.
 * Gère le découpage multi-mesures (`0..15` / `16..31`), la chute `+1T` au repos et la mesure virtuelle de précompte.
 */
import { resolvePredictedNextMeasure } from '../../audio/clock/measureTimelineMath';
import { useSequencerStore } from '../../stores/useSequencerStore';
import { InstrumentConfig, TrackGroup } from '../../types';
import {
  angleToNormalizedRodaRatio,
  computeRodaStepAngles,
  resolveActiveBeatResolutions,
} from '../../utils/rodaTimeSigGeometry';
import { resolvePatternForMeasure } from './measurePatternHelpers';
import { evaluateBroomWindowAtP } from './rodaBroomFadeMath';
import { hasTargetMeasureVocalAnacrusis, resolveVocalTrackPair } from './rodaToadaPreRollHelpers';
import { CachedToadaGeometry, resolveCachedToadaStepsAndBlocks } from './rodaToadaTrackCache';
import { VoiceBlock } from './voiceBlockHelpers';
import { computeVoicePatternStepOffset, resolveVoiceMeasureWindowMeta } from './voiceMultiMeasureHelpers';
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

export interface ResolveToadaSweepBundleParams {
  track: TrackGroup;
  inst: InstrumentConfig;
  rawTracks: TrackGroup[];
  measureIdx: number;
  nextMeasureIdx: number;
  prevMeasureIdx: number | null;
  hasPrevMeasure: boolean;
  hasNextMeasure: boolean;
  canSweepN: boolean;
  canSweepP: boolean;
  currTimeSig: string;
  soloId: number | null;
  currMap: Record<number, any> | null | undefined;
  nextMap: Record<number, any> | null | undefined;
  prevMap: Record<number, any> | null | undefined;
  isPlayheadActive?: boolean;
  isPreRollNow?: boolean;
  usePreRollVirtualPrev?: boolean;
}

export function buildPreRollVirtualToadaSlot(
  slotIdx: 0 | 1 | 2,
  track: TrackGroup,
  inst: InstrumentConfig,
  rawTracks: TrackGroup[],
  targetM: number,
  timeSig: string,
  soloId: number | null
): ResolvedToadaSweepSlot {
  const { pux, coro } = resolveVocalTrackPair(track, inst, rawTracks);
  const nextPuxPat = targetM >= 0 ? resolvePatternForMeasure(pux, targetM, soloId) : null;
  const nextCoroPat = targetM >= 0 ? resolvePatternForMeasure(coro, targetM, soloId) : null;
  const beatRes = resolveActiveBeatResolutions(timeSig, nextPuxPat || nextCoroPat);
  const stepAngles = computeRodaStepAngles(timeSig, beatRes);
  const stepCount = stepAngles.length;

  const nextPuxIsBlockStart = Boolean(
    nextPuxPat && computeVoicePatternStepOffset(pux, nextPuxPat, targetM, stepCount, soloId) === 0
  );
  const nextCoroIsBlockStart = Boolean(
    nextCoroPat && computeVoicePatternStepOffset(coro, nextCoroPat, targetM, stepCount, soloId) === 0
  );

  const geom = resolveCachedToadaStepsAndBlocks({
    slotIdx,
    trackId: track.id,
    effectiveStepCount: stepCount,
    hasSeparateVoiceTracks: Boolean(pux || coro),
    puxPattern: null,
    coroPattern: null,
    nextPuxPattern: nextPuxPat,
    nextCoroPattern: nextCoroPat,
    prevPuxPattern: null,
    prevCoroPattern: null,
    activePattern: null,
    currentInst: inst,
    puxPlayingSteps: undefined,
    coroPlayingSteps: undefined,
    activePlayingSteps: undefined,
    soloPlayId: null,
    currentStep: -1,
    stepsInFirstBeat: beatRes[0] || 4,
    stepsInLastBeat: beatRes[beatRes.length - 1] || 4,
    puxStepOffset: 0,
    coroStepOffset: 0,
    nextPuxIsBlockStart,
    nextCoroIsBlockStart,
    prevPuxIsBlockEnd: false,
    prevCoroIsBlockEnd: false,
  });
  return { measureIdx: -1, stepAngles, stepCount, geom };
}

function buildSingleToadaSlot(
  slotIdx: 0 | 1 | 2,
  track: TrackGroup,
  inst: InstrumentConfig,
  rawTracks: TrackGroup[],
  mIdx: number,
  prevM: number | null,
  nextM: number | null,
  timeSig: string,
  soloId: number | null,
  stepsMap: Record<number, any> | null | undefined
): ResolvedToadaSweepSlot {
  const { pux, coro } = resolveVocalTrackPair(track, inst, rawTracks);
  const puxPat = resolvePatternForMeasure(pux, mIdx, soloId);
  const coroPat = resolvePatternForMeasure(coro, mIdx, soloId);
  const nextPuxPat = nextM !== null && nextM >= 0 ? resolvePatternForMeasure(pux, nextM, soloId) : null;
  const nextCoroPat = nextM !== null && nextM >= 0 ? resolvePatternForMeasure(coro, nextM, soloId) : null;
  const prevPuxPat = prevM !== null && prevM >= 0 ? resolvePatternForMeasure(pux, prevM, soloId) : null;
  const prevCoroPat = prevM !== null && prevM >= 0 ? resolvePatternForMeasure(coro, prevM, soloId) : null;

  const refPat = puxPat || coroPat;
  const resPat = refPat || nextPuxPat || nextCoroPat || prevPuxPat || prevCoroPat;
  const beatRes = resolveActiveBeatResolutions(timeSig, resPat);
  const stepAngles = computeRodaStepAngles(timeSig, beatRes);
  const stepCount = stepAngles.length;

  const puxMeta = resolveVoiceMeasureWindowMeta({
    track: pux, currPattern: puxPat, nextPattern: nextPuxPat, prevPattern: prevPuxPat,
    measureIdx: mIdx, nextMeasureIdx: nextM, prevMeasureIdx: prevM, effectiveStepCount: stepCount, soloPlayId: soloId,
  });
  const coroMeta = resolveVoiceMeasureWindowMeta({
    track: coro, currPattern: coroPat, nextPattern: nextCoroPat, prevPattern: prevCoroPat,
    measureIdx: mIdx, nextMeasureIdx: nextM, prevMeasureIdx: prevM, effectiveStepCount: stepCount, soloPlayId: soloId,
  });

  const geom = resolveCachedToadaStepsAndBlocks({
    slotIdx, trackId: track.id, effectiveStepCount: stepCount, hasSeparateVoiceTracks: Boolean(pux || coro),
    puxPattern: puxPat, coroPattern: coroPat, nextPuxPattern: nextPuxPat, nextCoroPattern: nextCoroPat,
    prevPuxPattern: prevPuxPat, prevCoroPattern: prevCoroPat, activePattern: refPat, currentInst: inst,
    puxPlayingSteps: stepsMap && pux ? (stepsMap[pux.id] || puxPat?.activeSteps) : puxPat?.activeSteps,
    coroPlayingSteps: stepsMap && coro ? (stepsMap[coro.id] || coroPat?.activeSteps) : coroPat?.activeSteps,
    activePlayingSteps: refPat?.activeSteps, soloPlayId: soloId, currentStep: -1,
    stepsInFirstBeat: beatRes[0] || 4, stepsInLastBeat: beatRes[beatRes.length - 1] || 4,
    puxStepOffset: puxMeta.stepOffset, coroStepOffset: coroMeta.stepOffset,
    nextPuxIsBlockStart: puxMeta.nextIsBlockStart, nextCoroIsBlockStart: coroMeta.nextIsBlockStart,
    prevPuxIsBlockEnd: puxMeta.prevIsBlockEnd, prevCoroIsBlockEnd: coroMeta.prevIsBlockEnd,
  });
  return { measureIdx: mIdx, stepAngles, stepCount, geom };
}

export function resolveToadaSweepBundle(p: ResolveToadaSweepBundleParams): ResolvedToadaSweepBundle {
  const hasAnacOnCurr = Boolean(
    (p.isPreRollNow || p.usePreRollVirtualPrev) &&
    hasTargetMeasureVocalAnacrusis({
      track: p.track, inst: p.inst, rawTracks: p.rawTracks,
      targetMeasureIdx: p.measureIdx, timeSig: p.currTimeSig, soloId: p.soloId,
    })
  );

  if (p.isPreRollNow && hasAnacOnCurr) {
    const preSlot = buildPreRollVirtualToadaSlot(0, p.track, p.inst, p.rawTracks, p.measureIdx, p.currTimeSig, p.soloId);
    return { curr: preSlot, next: preSlot, prev: preSlot };
  }

  const st = useSequencerStore.getState();
  const totalM = st.totalMeasures || 1;
  const isAtRest = p.isPlayheadActive === false && !p.isPreRollNow;
  const staticPrevM = isAtRest && p.measureIdx > 0 ? p.measureIdx - 1 : null;
  const currPrevM = p.hasPrevMeasure ? p.prevMeasureIdx : staticPrevM;
  const currNextM = p.hasNextMeasure ? p.nextMeasureIdx : null;

  const curr = buildSingleToadaSlot(0, p.track, p.inst, p.rawTracks, p.measureIdx, currPrevM, currNextM, p.currTimeSig, p.soloId, p.currMap);
  const afterNextM = p.canSweepN ? resolvePredictedNextMeasure(p.nextMeasureIdx, totalM, p.soloId, st) : null;
  const next = p.canSweepN
    ? buildSingleToadaSlot(1, p.track, p.inst, p.rawTracks, p.nextMeasureIdx, p.measureIdx, afterNextM, p.currTimeSig, p.soloId, p.nextMap)
    : curr;

  let prev: ResolvedToadaSweepSlot = curr;
  if (p.canSweepP && p.prevMeasureIdx !== null && p.hasPrevMeasure) {
    const beforePrevM = p.prevMeasureIdx > 0 ? p.prevMeasureIdx - 1 : null;
    prev = buildSingleToadaSlot(2, p.track, p.inst, p.rawTracks, p.prevMeasureIdx, beforePrevM, p.measureIdx, p.currTimeSig, p.soloId, p.prevMap);
  } else if (p.canSweepP && p.usePreRollVirtualPrev && hasAnacOnCurr) {
    prev = buildPreRollVirtualToadaSlot(2, p.track, p.inst, p.rawTracks, p.measureIdx, p.currTimeSig, p.soloId);
  }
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
  const span = normEnd < stepCount - 1
    ? stepAngles[normEnd + 1] - stepAngles[normEnd]
    : (-Math.PI / 2 + Math.PI * 2) - stepAngles[normEnd];
  const baseEnd = isWrapped ? stepAngles[normEnd] + Math.PI * 2 : stepAngles[normEnd];
  return { thetaStart, thetaEnd: baseEnd + span * 0.45, thetaFilEnd: baseEnd + span * 0.35 };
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
