/**
 * rodaDiscreteStepState.ts — Résolution discrète sans `ctx.clip()` ni fondu alpha des pas de la Roda (< 130 L).
 * Partagé 1:1 entre `rodaStepsCanvasPainter` (`z-[2]`) et `resolveRodaPedagogicalHit` (clics pédagogiques).
 */
import { getLiveVariationRodaSnapshots } from '../../hooks/audio-sync/liveVariationLookaheadEngine';
import { useSequencerStore } from '../../stores/useSequencerStore';
import { useTransportStore } from '../../stores/useTransportStore';
import { Pattern, TrackGroup } from '../../types';
import {
  angleToNormalizedRodaRatio, computeMeasurePatternStepOffset, computeRodaStepAngles,
  findStepIndexAtNormalizedP, normalizeTimeSig, resolveActiveBeatResolutions,
} from '../../utils/rodaTimeSigGeometry';
import { resolveEffectivePatternStepsForSoloOrLive } from '../../utils/soloVariationMatcher';
import { resolveActivePattern } from '../../workers/compiler/patternResolver';

export interface ResolvedRodaTrackMeasure {
  activeSteps: any[];
  baseSteps: any[];
  pattern: Pattern | null;
  stepAngles: number[];
  stepCount: number;
  timeSig: string;
}

export interface DiscreteStepSelection {
  ownerMeasureIdx: number;
  rawState: any;
  baseState: any;
  stepIdx: number;
  stepCount: number;
  stepAngles: readonly number[];
  pattern: Pattern | null;
}

export function resolveTrackStepsForMeasure(
  track: TrackGroup, rawTracks: TrackGroup[], measureIdx: number, soloPatternPlayId: number | null,
  stepsSnapshot?: Record<number, any> | null, measureTimeSigs?: Record<number, string>, defaultTimeSig?: string
): ResolvedRodaTrackMeasure {
  const isSolo = soloPatternPlayId !== null;
  const soloVarId = isSolo ? useTransportStore.getState().soloPatternVariationId : null;
  const pattern = resolveActivePattern(track, rawTracks, measureIdx, isSolo, soloPatternPlayId) as Pattern | null;
  const rawBase = pattern?.activeSteps || [];
  const canVary = Boolean(pattern?.variations?.length && (isSolo || pattern.measureAllowVariations?.[measureIdx] !== false));
  const { steps: rawActive, beatResolutions: varBeatRes } = resolveEffectivePatternStepsForSoloOrLive({
    pattern, trackId: track.id, tracks: rawTracks, soloPatternPlayId, soloPatternVariationId: soloVarId,
    liveStepsMap: stepsSnapshot, canUseLiveVariation: canVary,
  });
  const timeSig = normalizeTimeSig(measureTimeSigs?.[measureIdx] || defaultTimeSig || '4/4');
  const beatRes = resolveActiveBeatResolutions(timeSig, pattern ? { ...pattern, beatResolutions: varBeatRes } : null);
  const stepAngles = computeRodaStepAngles(timeSig, beatRes), stepCount = stepAngles.length;
  const pred = isSolo ? undefined : (m: number) => resolveActivePattern(track, rawTracks, m, false, null)?.id === pattern?.id;
  const offset = computeMeasurePatternStepOffset(pattern, stepCount, measureIdx, pred);
  return {
    activeSteps: offset > 0 ? rawActive.slice(offset, offset + stepCount) : rawActive,
    baseSteps: offset > 0 ? rawBase.slice(offset, offset + stepCount) : rawBase,
    pattern, stepAngles, stepCount, timeSig,
  };
}

export function buildCandidateAnglesForSweep(
  currAngles: number[], nextAngles: number[], prevAngles: number[],
  isPlaying: boolean, rodaSweepMode?: 'sweep6h' | 'fullMeasure', canSweepNext = true, canSweepPrev = true
): { p: number; angle: number }[] {
  const list = currAngles.map((angle) => ({ p: angleToNormalizedRodaRatio(angle), angle }));
  if (!isPlaying || rodaSweepMode === 'fullMeasure') return list;
  const addUnique = (angles: number[]) => {
    for (let i = 0; i < angles.length; i++) {
      const p = angleToNormalizedRodaRatio(angles[i]);
      if (!list.some((item) => Math.abs(item.p - p) < 1e-4)) list.push({ p, angle: -Math.PI / 2 + p * Math.PI * 2 });
    }
  };
  if (canSweepNext) addUnique(nextAngles);
  if (canSweepPrev) addUnique(prevAngles);
  return list.sort((a, b) => a.p - b.p);
}

export function computeDiscreteSweepFrontP(
  isPlayheadActive: boolean, playheadRatio: number, rodaSweepMode?: 'sweep6h' | 'fullMeasure',
  currentMeasureIdx?: number, nextMeasureIdx?: number | null, measureTimeSigs?: Record<number, string>, defaultTimeSig?: string
): number | null {
  if (!isPlayheadActive || rodaSweepMode === 'fullMeasure' || playheadRatio < 0) return null;
  const st = useSequencerStore.getState(), mSigs = measureTimeSigs ?? st.measureTimeSigs, defSig = defaultTimeSig ?? st.timeSig ?? '4/4';
  const currM = currentMeasureIdx ?? st.currentMeasure ?? 0, currSig = normalizeTimeSig(mSigs?.[currM] || defSig);
  const r = ((playheadRatio % 1) + 1) % 1;
  if (r >= 0.5) {
    if (nextMeasureIdx === null) return null;
    const totalM = st.totalMeasures || 1;
    const atEnd = st.isLoopRegionActive && st.loopEndMeasure !== null && currM === st.loopEndMeasure && !st.isLoopExitRequested;
    const nextM = nextMeasureIdx ?? (st.queuedMeasure ?? (atEnd ? (st.loopStartMeasure ?? 0) : (currM + 1) % totalM));
    return currSig === normalizeTimeSig(mSigs?.[nextM] || defSig) ? r - 0.5 : null;
  }
  const snaps = getLiveVariationRodaSnapshots();
  if (!snaps.hasPrevMeasure || snaps.prevMeasureIdx === null) return null;
  return currSig === normalizeTimeSig(mSigs?.[snaps.prevMeasureIdx] || defSig) ? r + 0.5 : null;
}

export function resolveDiscreteStepAtP(params: {
  p: number; isPlayheadActive: boolean; playheadRatio: number; rodaSweepMode?: 'sweep6h' | 'fullMeasure';
  measureIdx: number; nextMeasureIdx: number; prevMeasureIdx: number | null;
  hasPrevMeasure: boolean; hasNextMeasure?: boolean;
  curr: ResolvedRodaTrackMeasure; next: ResolvedRodaTrackMeasure; prev: ResolvedRodaTrackMeasure;
}): DiscreteStepSelection {
  const { p, isPlayheadActive, playheadRatio, rodaSweepMode, measureIdx, nextMeasureIdx, prevMeasureIdx, hasPrevMeasure, hasNextMeasure = true, curr, next, prev } = params;
  let owner: ResolvedRodaTrackMeasure = curr;
  let ownerM = measureIdx;

  if (isPlayheadActive && rodaSweepMode !== 'fullMeasure' && playheadRatio >= 0) {
    const r = ((playheadRatio % 1) + 1) % 1;
    if (r >= 0.5) {
      if (hasNextMeasure && curr.timeSig === next.timeSig && p <= r - 0.5) { owner = next; ownerM = nextMeasureIdx; }
    } else if (hasPrevMeasure && prevMeasureIdx !== null && curr.timeSig === prev.timeSig && p > r + 0.5) {
      owner = prev; ownerM = prevMeasureIdx;
    }
  }

  const idx = owner.stepAngles.length > 0 ? findStepIndexAtNormalizedP(owner.stepAngles, p) : -1;
  return idx >= 0 && idx < owner.stepCount
    ? { ownerMeasureIdx: ownerM, rawState: owner.activeSteps?.[idx] ?? 0, baseState: owner.baseSteps?.[idx] ?? 0, stepIdx: idx, stepCount: owner.stepCount, stepAngles: owner.stepAngles, pattern: owner.pattern }
    : { ownerMeasureIdx: ownerM, rawState: 0, baseState: 0, stepIdx: -1, stepCount: owner.stepCount, stepAngles: owner.stepAngles, pattern: owner.pattern };
}
