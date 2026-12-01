/**
 * rodaBroomFadeMath.ts — Géométrie pure Zéro-GC de la fenêtre angulaire du Balai 6h (< 130 L).
 * Calibrée 1:1 sur `CircleSweepBroomOverlay.tsx` (18 brins `17.83°` + halo bois `26.36°`).
 */
import { Pattern, TrackGroup } from '../../types';
import { findStepIndexAtNormalizedP, getStepAngularSpan } from '../../utils/rodaTimeSigGeometry';
import {
  areStepValuesEqual, isStepValueActive, resolveSlaveStepOpacity, SlaveFocusContext,
} from '../../utils/slaveStepOpacityResolver';
import { StepPastilleData } from './resolveStepPastilleData';
import { ResolvedRodaTrackMeasure } from './rodaDiscreteStepState';

export const BROOM_BRISTLE_SPAN_RAD = 0.311;
export const BROOM_WAKE_SPAN_RAD = 0.46;
export const BROOM_LEAD_PAD_P = 0.006;
export const BROOM_TRAIL_SPAN_P = 0.054;
export const BROOM_FADE_SPAN_P = BROOM_LEAD_PAD_P + BROOM_TRAIL_SPAN_P;
export const BROOM_ENTER_AHEAD_P = 0.5 + BROOM_LEAD_PAD_P;
export const BROOM_EXIT_AHEAD_P = 0.5 - BROOM_TRAIL_SPAN_P;

export type BroomPhase = 0 | 1 | 2;
export type BroomPairKind = 0 | 1 | 2;

export interface BroomWindowEval {
  pair: BroomPairKind;
  phase: BroomPhase;
  smoothAlpha: number;
}

export interface SlotStepLookup {
  measureIdx: number; stepIdx: number; rawState: any; baseState: any;
  masterState: any; subState: any; hasSub: boolean; spanRad: number;
  stepCount: number; pattern: Pattern | null;
}

const sharedWin: BroomWindowEval = { pair: 0, phase: 2, smoothAlpha: 1 };

export function createSlotStepLookup(): SlotStepLookup {
  return {
    measureIdx: 0, stepIdx: -1, rawState: 0, baseState: 0, masterState: 0,
    subState: 0, hasSub: false, spanRad: Math.PI / 8, stepCount: 16, pattern: null,
  };
}

export function smoothstep01(u: number): number {
  const c = u <= 0 ? 0 : (u >= 1 ? 1 : u);
  return c * c * (3 - 2 * c);
}

export function evaluateBroomWindowAtP(
  p: number, playheadRatio: number, isPlayheadActive: boolean,
  rodaSweepMode: 'sweep6h' | 'fullMeasure' | undefined,
  canSweepN: boolean, canSweepP: boolean, discreteOnly: boolean,
  out: BroomWindowEval = sharedWin
): BroomWindowEval {
  if (!isPlayheadActive || rodaSweepMode === 'fullMeasure' || playheadRatio < 0 || (!canSweepN && !canSweepP)) {
    out.pair = 0; out.phase = 2; out.smoothAlpha = 1; return out;
  }
  const r = ((playheadRatio % 1) + 1) % 1, normP = ((p % 1) + 1) % 1;
  if (r <= normP && !canSweepP) { out.pair = 0; out.phase = 2; out.smoothAlpha = 1; return out; }
  if (r > normP && !canSweepN) { out.pair = 0; out.phase = 2; out.smoothAlpha = 1; return out; }

  out.pair = r <= normP ? 1 : 2;
  const needleAhead = r <= normP ? normP - r : 1 + normP - r;
  if (discreteOnly) {
    out.phase = needleAhead > 0.5 ? 0 : 2;
    out.smoothAlpha = out.phase === 2 ? 1 : 0;
    return out;
  }
  if (needleAhead >= BROOM_ENTER_AHEAD_P) { out.phase = 0; out.smoothAlpha = 0; }
  else if (needleAhead <= BROOM_EXIT_AHEAD_P) { out.phase = 2; out.smoothAlpha = 1; }
  else {
    out.phase = 1;
    out.smoothAlpha = smoothstep01((BROOM_ENTER_AHEAD_P - needleAhead) / BROOM_FADE_SPAN_P);
  }
  return out;
}

export function fillSlotStepAtP(slot: ResolvedRodaTrackMeasure, measureIdx: number, p: number, out: SlotStepLookup): SlotStepLookup {
  const idx = slot.stepAngles.length > 0 ? findStepIndexAtNormalizedP(slot.stepAngles, p) : -1;
  out.measureIdx = measureIdx; out.stepCount = slot.stepCount; out.pattern = slot.pattern;
  if (idx >= 0 && idx < slot.stepCount) {
    const raw = slot.activeSteps?.[idx] ?? 0, isRas = Array.isArray(raw) && raw.length === 2;
    out.stepIdx = idx; out.rawState = raw; out.baseState = slot.baseSteps?.[idx] ?? 0;
    out.masterState = isRas ? raw[0] : raw; out.subState = isRas ? raw[1] : 0;
    out.hasSub = isRas && isStepValueActive(raw[1]); out.spanRad = getStepAngularSpan(slot.stepAngles, idx);
  } else {
    out.stepIdx = -1; out.rawState = 0; out.baseState = 0; out.masterState = 0; out.subState = 0;
    out.hasSub = false; out.spanRad = (Math.PI * 2) / Math.max(1, slot.stepCount);
  }
  return out;
}

export function resolveSlotStepAlphaAndVar(
  trkAlpha: number, lookup: SlotStepLookup, track: TrackGroup, rawTracks: TrackGroup[],
  hasVarCtx: boolean, soloId: number | null, vMap: Record<number, any> | null | undefined, focusCtx: SlaveFocusContext
): { alpha: number; isVar: boolean } {
  if (!isStepValueActive(lookup.rawState)) return { alpha: 0, isVar: false };
  const canVary = Boolean(hasVarCtx && lookup.pattern?.variations?.length && (soloId !== null || lookup.pattern.measureAllowVariations?.[lookup.measureIdx] !== false));
  const isVar = canVary && !areStepValuesEqual(lookup.rawState, lookup.baseState);
  const slv = isVar ? 1.0 : resolveSlaveStepOpacity({ track, allTracks: rawTracks, measureIdx: lookup.measureIdx, stepIdx: Math.max(0, lookup.stepIdx), ownStepVal: lookup.rawState, focusCtx, activeVariationsMap: vMap ?? undefined });
  return { alpha: trkAlpha * slv, isVar };
}

export function arePastilleVisualsIdentical(a: StepPastilleData, aVar: boolean, b: StepPastilleData, bVar: boolean): boolean {
  if (!a.hasEvent && !b.hasEvent) return true;
  if (a.hasEvent !== b.hasEvent || aVar !== bVar) return false;
  return (
    a.isSplit === b.isSplit && a.isRightHalfOnly === b.isRightHalfOnly &&
    a.leftFillColor === b.leftFillColor && a.rightFillColor === b.rightFillColor &&
    a.leftText === b.leftText && a.rightText === b.rightText &&
    a.leftTxtColor === b.leftTxtColor && a.rightTxtColor === b.rightTxtColor &&
    Math.abs(a.radiusSize - b.radiusSize) < 0.05
  );
}
