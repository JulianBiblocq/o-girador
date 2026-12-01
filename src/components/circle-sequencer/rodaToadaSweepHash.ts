/**
 * rodaToadaSweepHash.ts — Empreinte FNV-1a discrète de la couronne `Toada` sous le Balai (< 75 L).
 */
import { InstrumentConfig, TrackGroup } from '../../types';
import { angleToNormalizedRodaRatio } from '../../utils/rodaTimeSigGeometry';
import { evaluateBroomWindowAtP } from './rodaBroomFadeMath';
import { buildCandidateAnglesForSweep } from './rodaDiscreteStepState';
import {
  areVoicePastillesIdentical, computeVoiceBlockArc, hasMatchingVoiceBlock,
  resolveToadaSlotWeightAtTheta, resolveToadaSweepBundle,
} from './rodaToadaSweepMath';

const TOADA_FADING_SENTINEL = 0x5f3759df;

function fnvMixInt(h: number, v: number): number {
  return Math.imul((h ^ (v | 0)) >>> 0, 16777619) >>> 0;
}

function hashChars(h: number, s: string): number {
  let x = h >>> 0;
  for (let i = 0; i < s.length; i++) x = Math.imul(x ^ s.charCodeAt(i), 16777619) >>> 0;
  return x;
}

export function mixToadaTrackSweepHash(params: {
  h: number; track: TrackGroup; inst: InstrumentConfig; rawTracks: TrackGroup[];
  liveSmooth: boolean; isPlayheadActive: boolean; disableSmoothBroomFade: boolean;
  playheadRatio: number; rodaSweepMode: 'sweep6h' | 'fullMeasure';
  measureIdx: number; nextMeasureIdx: number; prevMeasureIdx: number | null;
  hasPrevMeasure: boolean; hasNextMeasure: boolean; canSweepN: boolean; canSweepP: boolean;
  currTimeSig: string; soloId: number | null;
  currMap: Record<number, any> | null | undefined;
  nextMap: Record<number, any> | null | undefined;
  prevMap: Record<number, any> | null | undefined;
}): number {
  const { track, inst, rawTracks, liveSmooth, isPlayheadActive, disableSmoothBroomFade, playheadRatio, rodaSweepMode, measureIdx, nextMeasureIdx, prevMeasureIdx, hasPrevMeasure, hasNextMeasure, canSweepN, canSweepP, currTimeSig, soloId, currMap, nextMap, prevMap } = params;
  let h = params.h;
  const b = resolveToadaSweepBundle({ track, inst, rawTracks, measureIdx, nextMeasureIdx, prevMeasureIdx, hasPrevMeasure, hasNextMeasure, canSweepN, canSweepP, currTimeSig, soloId, currMap, nextMap, prevMap });
  const cands = buildCandidateAnglesForSweep(b.curr.stepAngles, b.next.stepAngles, b.prev.stepAngles, isPlayheadActive, rodaSweepMode, canSweepN, canSweepP);
  h = fnvMixInt(h, cands.length);

  for (let k = 0; k < cands.length; k++) {
    const p = cands[k].p;
    const win = evaluateBroomWindowAtP(p, playheadRatio, isPlayheadActive, rodaSweepMode, canSweepN, canSweepP, disableSmoothBroomFade);
    const oS = win.pair === 1 ? b.prev : b.curr, nS = win.pair === 2 ? b.next : b.curr;
    const iO = oS.stepAngles.findIndex((a) => Math.abs(angleToNormalizedRodaRatio(a) - p) < 1e-4);
    const iN = nS.stepAngles.findIndex((a) => Math.abs(angleToNormalizedRodaRatio(a) - p) < 1e-4);
    const pO = iO >= 0 ? oS.geom.puxSteps[iO] : undefined, cO = iO >= 0 ? oS.geom.coroSteps[iO] : undefined;
    const pN = iN >= 0 ? nS.geom.puxSteps[iN] : undefined, cN = iN >= 0 ? nS.geom.coroSteps[iN] : undefined;
    const same = areVoicePastillesIdentical(pO, cO, pN, cN);
    const pick = same || win.phase === 0 ? [pO, cO] : (win.phase === 2 ? [pN, cN] : null);
    if (pick) h = hashChars(h, `${pick[0]?.active ? pick[0].syl + pick[0].note : ''}|${pick[1]?.active ? pick[1].syl + pick[1].note : ''}`);
    else h = fnvMixInt(h, liveSmooth ? TOADA_FADING_SENTINEL : Math.round(win.smoothAlpha * 64));
  }

  const slots = [[0, b.curr], ...(canSweepN ? [[1, b.next] as const] : []), ...(canSweepP ? [[2, b.prev] as const] : [])] as const;
  for (let s = 0; s < slots.length; s++) {
    const [sk, sl] = slots[s];
    for (const [isP, blks] of [[true, sl.geom.puxBlocks], [false, sl.geom.coroBlocks]] as const) {
      for (let bi = 0; bi < blks.length; bi++) {
        if (blks[bi].endIndex <= blks[bi].startIndex) continue;
        const arc = computeVoiceBlockArc(blks[bi], sl.stepAngles, sl.stepCount);
        const other = sk === 0 ? (canSweepN ? b.next : b.curr) : b.curr;
        const matched = sl !== other && hasMatchingVoiceBlock(blks[bi], sl.stepAngles, sl.stepCount, isP ? other.geom.puxBlocks : other.geom.coroBlocks, other.stepAngles, other.stepCount);
        const wA = resolveToadaSlotWeightAtTheta(sk, arc.thetaStart, playheadRatio, isPlayheadActive, rodaSweepMode, canSweepN, canSweepP, disableSmoothBroomFade);
        const wB = resolveToadaSlotWeightAtTheta(sk, arc.thetaEnd, playheadRatio, isPlayheadActive, rodaSweepMode, canSweepN, canSweepP, disableSmoothBroomFade);
        const st = matched ? (sk === 0 ? 2 : 0) : (wA <= 0.01 && wB <= 0.01 ? 0 : (wA >= 0.99 && wB >= 0.99 ? 2 : 1));
        h = fnvMixInt(h, st === 1 && !liveSmooth ? Math.round((wA + wB) * 32) : st);
      }
    }
  }
  return h >>> 0;
}
