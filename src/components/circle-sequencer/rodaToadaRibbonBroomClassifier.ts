/**
 * rodaToadaRibbonBroomClassifier.ts — Classification partagée des rubans `Toada` sous le Balai.
 * Garantit l'alignement 1:1 entre `rodaToadaSweepPainter.ts` et `rodaToadaSweepHash.ts`.
 */
import { angleToNormalizedRodaRatio } from '../../utils/rodaTimeSigGeometry';
import { evaluateBroomWindowAtP } from './rodaBroomFadeMath';
import {
  buildToadaRibbonSegments,
  hasMatchingRibbonSegment,
  ToadaRibbonSegment,
} from './rodaToadaRibbonLayout';
import {
  ResolvedToadaSweepBundle,
  ResolvedToadaSweepSlot,
  resolveToadaSlotWeightAtTheta,
} from './rodaToadaSweepMath';

export interface BundleRibbonSegments {
  curr: ToadaRibbonSegment[];
  next: ToadaRibbonSegment[];
  prev: ToadaRibbonSegment[];
}

export function buildBundleRibbonSegments(
  bundle: ResolvedToadaSweepBundle,
  tRad: number,
  dScale: number
): BundleRibbonSegments {
  const curr = buildToadaRibbonSegments(
    bundle.curr.geom.puxBlocks,
    bundle.curr.geom.coroBlocks,
    bundle.curr.stepAngles,
    bundle.curr.stepCount,
    tRad,
    dScale
  );
  const next = bundle.next === bundle.curr
    ? curr
    : buildToadaRibbonSegments(
        bundle.next.geom.puxBlocks,
        bundle.next.geom.coroBlocks,
        bundle.next.stepAngles,
        bundle.next.stepCount,
        tRad,
        dScale
      );
  const prev = bundle.prev === bundle.curr
    ? curr
    : buildToadaRibbonSegments(
        bundle.prev.geom.puxBlocks,
        bundle.prev.geom.coroBlocks,
        bundle.prev.stepAngles,
        bundle.prev.stepCount,
        tRad,
        dScale
      );
  return { curr, next, prev };
}

export function classifyRibbonSegmentBroomState(
  seg: ToadaRibbonSegment,
  slot: ResolvedToadaSweepSlot,
  slotKind: 0 | 1 | 2,
  bundle: ResolvedToadaSweepBundle,
  segmentsBySlot: BundleRibbonSegments,
  playheadRatio: number,
  isPlayheadActive: boolean,
  rodaSweepMode: 'sweep6h' | 'fullMeasure',
  canSweepN: boolean,
  canSweepP: boolean,
  discreteOnly: boolean
): 0 | 1 | 2 {
  const w0 = evaluateBroomWindowAtP(
    angleToNormalizedRodaRatio(seg.thetaStart),
    playheadRatio,
    isPlayheadActive,
    rodaSweepMode,
    canSweepN,
    canSweepP,
    discreteOnly
  );
  const wEnd = w0.pair !== 0
    ? w0
    : evaluateBroomWindowAtP(
        angleToNormalizedRodaRatio(seg.thetaEnd),
        playheadRatio,
        isPlayheadActive,
        rodaSweepMode,
        canSweepN,
        canSweepP,
        discreteOnly
      );

  const effPair = w0.pair !== 0 ? w0.pair : wEnd.pair;
  const counterpartSlot = effPair === 1
    ? (slotKind === 2 ? bundle.curr : bundle.prev)
    : (effPair === 2 ? (slotKind === 0 ? bundle.next : bundle.curr) : null);
  const counterpartSegs = effPair === 1
    ? (slotKind === 2 ? segmentsBySlot.curr : segmentsBySlot.prev)
    : (effPair === 2 ? (slotKind === 0 ? segmentsBySlot.next : segmentsBySlot.curr) : null);

  if (counterpartSlot && counterpartSegs && slot !== counterpartSlot && hasMatchingRibbonSegment(seg, counterpartSegs)) {
    return slotKind === 0 ? 2 : 0;
  }

  let minW = 1;
  let maxW = 0;
  for (let j = 0; j <= 8; j++) {
    const theta = seg.thetaStart + (j / 8) * (seg.thetaEnd - seg.thetaStart);
    const w = resolveToadaSlotWeightAtTheta(
      slotKind,
      theta,
      playheadRatio,
      isPlayheadActive,
      rodaSweepMode,
      canSweepN,
      canSweepP,
      discreteOnly
    );
    minW = Math.min(minW, w);
    maxW = Math.max(maxW, w);
  }
  return maxW <= 0.01 ? 0 : (minW >= 0.99 ? 2 : 1);
}
