/**
 * rodaToadaSweepHash.ts — Empreinte FNV-1a discrète de la couronne `Toada` sous le Balai.
 * Alignée strictement sur `rodaToadaSweepPainter.ts` : tolérance angulaire `|d - 1| < 1e-4`,
 * hachage de `isAnacrusis` / `isProlongation` et comparaison à `bundle.prev` sur `6h -> 12h`.
 */
import { InstrumentConfig, TrackGroup } from '../../types';
import { angleToNormalizedRodaRatio } from '../../utils/rodaTimeSigGeometry';
import { evaluateBroomWindowAtP } from './rodaBroomFadeMath';
import { buildCandidateAnglesForSweep } from './rodaDiscreteStepState';
import {
  buildBundleRibbonSegments,
  classifyRibbonSegmentBroomState,
} from './rodaToadaRibbonBroomClassifier';
import {
  areVoicePastillesIdentical,
  resolveToadaSlotWeightAtTheta,
  resolveToadaSweepBundle,
} from './rodaToadaSweepMath';
import { VoiceStepData } from './voiceStepExtraction';

const TOADA_FADING_SENTINEL = 0x5f3759df;

function fnvMixInt(h: number, v: number): number {
  return Math.imul((h ^ (v | 0)) >>> 0, 16777619) >>> 0;
}

function hashChars(h: number, s: string): number {
  let x = h >>> 0;
  for (let i = 0; i < s.length; i++) {
    x = Math.imul(x ^ s.charCodeAt(i), 16777619) >>> 0;
  }
  return x;
}

function findMatchingStepAngleIndex(stepAngles: readonly number[], p: number): number {
  return stepAngles.findIndex((a) => {
    const d = Math.abs(angleToNormalizedRodaRatio(a) - p);
    return d < 1e-4 || Math.abs(d - 1) < 1e-4;
  });
}

function encodeVoiceStepForHash(st: VoiceStepData | undefined): string {
  if (!st?.active) return '0';
  return `1:${st.isProlongation ? 1 : 0}:${st.isAnacrusis ? 1 : 0}:${st.syl}:${st.note}`;
}

export interface MixToadaTrackSweepHashParams {
  h: number;
  track: TrackGroup;
  inst: InstrumentConfig;
  rawTracks: TrackGroup[];
  liveSmooth: boolean;
  isPlayheadActive: boolean;
  disableSmoothBroomFade: boolean;
  playheadRatio: number;
  rodaSweepMode: 'sweep6h' | 'fullMeasure';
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
  isPreRollNow?: boolean;
  usePreRollVirtualPrev?: boolean;
}

export function mixToadaTrackSweepHash(p: MixToadaTrackSweepHashParams): number {
  let h = p.h;
  const b = resolveToadaSweepBundle({
    track: p.track,
    inst: p.inst,
    rawTracks: p.rawTracks,
    measureIdx: p.measureIdx,
    nextMeasureIdx: p.nextMeasureIdx,
    prevMeasureIdx: p.prevMeasureIdx,
    hasPrevMeasure: p.hasPrevMeasure,
    hasNextMeasure: p.hasNextMeasure,
    canSweepN: p.canSweepN,
    canSweepP: p.canSweepP,
    currTimeSig: p.currTimeSig,
    soloId: p.soloId,
    currMap: p.currMap,
    nextMap: p.nextMap,
    prevMap: p.prevMap,
    isPlayheadActive: p.isPlayheadActive,
    isPreRollNow: p.isPreRollNow,
    usePreRollVirtualPrev: p.usePreRollVirtualPrev,
  });
  const cands = buildCandidateAnglesForSweep(
    b.curr.stepAngles,
    b.next.stepAngles,
    b.prev.stepAngles,
    p.isPlayheadActive,
    p.rodaSweepMode,
    p.canSweepN,
    p.canSweepP
  );
  h = fnvMixInt(h, cands.length);

  for (let k = 0; k < cands.length; k++) {
    const normP = cands[k].p;
    const win = evaluateBroomWindowAtP(
      normP,
      p.playheadRatio,
      p.isPlayheadActive,
      p.rodaSweepMode,
      p.canSweepN,
      p.canSweepP,
      p.disableSmoothBroomFade
    );
    const oS = win.pair === 1 ? b.prev : b.curr;
    const nS = win.pair === 2 ? b.next : b.curr;
    const iO = findMatchingStepAngleIndex(oS.stepAngles, normP);
    const iN = findMatchingStepAngleIndex(nS.stepAngles, normP);
    const pO = iO >= 0 ? oS.geom.puxSteps[iO] : undefined;
    const cO = iO >= 0 ? oS.geom.coroSteps[iO] : undefined;
    const pN = iN >= 0 ? nS.geom.puxSteps[iN] : undefined;
    const cN = iN >= 0 ? nS.geom.coroSteps[iN] : undefined;
    const same = areVoicePastillesIdentical(pO, cO, pN, cN);
    const pick = same || win.phase === 0 ? [pO, cO] : (win.phase === 2 ? [pN, cN] : null);
    if (pick) {
      h = hashChars(h, `${encodeVoiceStepForHash(pick[0])}|${encodeVoiceStepForHash(pick[1])}`);
    } else {
      h = fnvMixInt(h, p.liveSmooth ? TOADA_FADING_SENTINEL : Math.round(win.smoothAlpha * 64));
    }
  }

  const segmentsBySlot = buildBundleRibbonSegments(b, 300, 1);
  const slots = [
    [0, b.curr, segmentsBySlot.curr] as const,
    ...(p.canSweepN && b.next !== b.curr ? [[1, b.next, segmentsBySlot.next] as const] : []),
    ...(p.canSweepP && b.prev !== b.curr ? [[2, b.prev, segmentsBySlot.prev] as const] : []),
  ];

  for (let s = 0; s < slots.length; s++) {
    const [sk, sl, segs] = slots[s];
    for (let si = 0; si < segs.length; si++) {
      const seg = segs[si];
      const st = classifyRibbonSegmentBroomState(
        seg,
        sl,
        sk,
        b,
        segmentsBySlot,
        p.playheadRatio,
        p.isPlayheadActive,
        p.rodaSweepMode,
        p.canSweepN,
        p.canSweepP,
        p.disableSmoothBroomFade
      );
      if (st === 0) continue;
      h = fnvMixInt(h, seg.voice === 'puxador' ? 1 : 2);
      h = fnvMixInt(h, (seg.isShared ? 4 : 0) | (seg.isAnacrusis ? 2 : 0) | st);
      h = fnvMixInt(h, Math.round(seg.thetaStart * 1000));
      h = fnvMixInt(h, Math.round(seg.thetaEnd * 1000));
      if (st === 1 && !p.liveSmooth) {
        const wA = resolveToadaSlotWeightAtTheta(sk, seg.thetaStart, p.playheadRatio, p.isPlayheadActive, p.rodaSweepMode, p.canSweepN, p.canSweepP, p.disableSmoothBroomFade);
        const wB = resolveToadaSlotWeightAtTheta(sk, seg.thetaEnd, p.playheadRatio, p.isPlayheadActive, p.rodaSweepMode, p.canSweepN, p.canSweepP, p.disableSmoothBroomFade);
        h = fnvMixInt(h, Math.round((wA + wB) * 32));
      }
    }
  }
  return h >>> 0;
}
