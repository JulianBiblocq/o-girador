/**
 * rodaStepsStateHash.ts — Empreinte FNV-1a 32-bit Zéro-GC de `stepsCanvas` (< 120 L).
 * - Ostinato (`M == M+1`) : hachage invariant sur 360° (`Draws/f = 0`, `0.00 ms/frame`).
 * - Transition PC : hache uniquement `BEFORE | FADING_MASKED | AFTER` (`2` mises à jour discrètes par pas modifié).
 */
import { instrumentsConfig } from '../../data';
import { getEffectiveMuteState, isToadaBus } from '../../stores/useSequencerStore';
import { TrackGroup } from '../../types';
import { areStepValuesEqual, SlaveFocusContext } from '../../utils/slaveStepOpacityResolver';
import { resolveStepPastilleData } from './resolveStepPastilleData';
import {
  arePastilleVisualsIdentical, BROOM_LEAD_PAD_P, createSlotStepLookup,
  evaluateBroomWindowAtP, fillSlotStepAtP, resolveSlotStepAlphaAndVar,
} from './rodaBroomFadeMath';
import { mixToadaTrackSweepHash } from './rodaToadaSweepHash';
import { getCachedCandidateAnglesForSweep, resolveCachedTrackStepsForMeasure } from './rodaTrackFrameCache';

const FADING_MASK_SENTINEL = 0x5f3759df;
const lookOld = createSlotStepLookup();
const lookNew = createSlotStepLookup();

function fnvMixInt(h: number, v: number): number {
  return Math.imul((h ^ (v | 0)) >>> 0, 16777619) >>> 0;
}

function hashTokenChars(h: number, s: string): number {
  let x = h >>> 0;
  for (let i = 0; i < s.length; i++) x = Math.imul(x ^ s.charCodeAt(i), 16777619) >>> 0;
  return x;
}

function hashStepVal(h: number, v: any): number {
  if (!v || v === 0 || v === '0') return fnvMixInt(h, 48);
  if (Array.isArray(v)) return hashStepVal(fnvMixInt(hashStepVal(fnvMixInt(h, 91), v[0]), 47), v[1]);
  return typeof v === 'number' ? fnvMixInt(h, v + 1000) : hashTokenChars(h, String(v));
}

export function computeQuantizedSweepKey(
  baseSig: string, isCurrentlyPlaying: boolean, isPlayheadActive: boolean, playheadRatio: number,
  rodaSweepMode: 'sweep6h' | 'fullMeasure', measureIdx: number, nextMeasureIdx: number, prevMeasureIdx: number | null,
  canSweepN: boolean, canSweepP: boolean
): string {
  if (!isPlayheadActive || rodaSweepMode === 'fullMeasure' || (!canSweepN && !canSweepP)) {
    return `${baseSig}|FM:${measureIdx}`;
  }
  const r = ((playheadRatio % 1) + 1) % 1;
  const slot = isCurrentlyPlaying ? Math.floor(r * 384) : Math.round(r * 4096);
  const half = r >= 0.5 - BROOM_LEAD_PAD_P ? (canSweepN ? 2 : 0) : (canSweepP ? 1 : 0);
  return `${baseSig}|SW:${measureIdx}:${nextMeasureIdx}:${prevMeasureIdx ?? -1}:${half}:${slot}`;
}

export function computeRodaDisplayedStepsHash(params: {
  rodaTracks: TrackGroup[]; rawTracks: TrackGroup[];
  isCurrentlyPlaying: boolean; isPlayheadActive: boolean; disableSmoothBroomFade: boolean;
  playheadRatio: number; rodaSweepMode: 'sweep6h' | 'fullMeasure';
  measureIdx: number; nextMeasureIdx: number; prevMeasureIdx: number | null;
  hasPrevMeasure: boolean; hasNextMeasure: boolean;
  canSweepN: boolean; canSweepP: boolean; currTimeSig: string; soloId: number | null;
  dynamicScale: number; isLeftHanded: boolean;
  currMap: Record<number, any> | null | undefined;
  nextMap: Record<number, any> | null | undefined;
  prevMap: Record<number, any> | null | undefined;
  measureTimeSigs: Record<number, string> | undefined; defaultTimeSig: string | undefined;
  focusCtx: SlaveFocusContext;
  isPreRollNow?: boolean;
  usePreRollVirtualPrev?: boolean;
}): number {
  const { rodaTracks, rawTracks, isCurrentlyPlaying, isPlayheadActive, disableSmoothBroomFade, playheadRatio, rodaSweepMode, measureIdx, nextMeasureIdx, prevMeasureIdx, hasPrevMeasure, hasNextMeasure, canSweepN, canSweepP, currTimeSig, soloId, dynamicScale, isLeftHanded, currMap, nextMap, prevMap, measureTimeSigs, defaultTimeSig, focusCtx, isPreRollNow = false, usePreRollVirtualPrev = false } = params;
  const totalRings = rodaTracks.length, liveSmooth = isCurrentlyPlaying && !disableSmoothBroomFade;
  const hasVarCtx = Boolean(isPlayheadActive || currMap || soloId !== null);
  let h = 2166136261;

  for (let i = 0; i < totalRings; i++) {
    const track = rodaTracks[i], inst = instrumentsConfig[track.instrumentIdx];
    if (!inst) continue;
    const muted = soloId == null && getEffectiveMuteState(rawTracks, track.id);
    const trkAlpha = muted ? 0.26 : 1.0;
    h = fnvMixInt(fnvMixInt(h, track.id), muted ? 1 : 0);

    if (isToadaBus(track) || inst.type === 'voice') {
      const canSweepPVocal = Boolean(canSweepP || (isPlayheadActive && !isPreRollNow && rodaSweepMode !== 'fullMeasure' && usePreRollVirtualPrev));
      h = mixToadaTrackSweepHash({ h, track, inst, rawTracks, liveSmooth, isPlayheadActive, disableSmoothBroomFade, playheadRatio, rodaSweepMode, measureIdx, nextMeasureIdx, prevMeasureIdx, hasPrevMeasure, hasNextMeasure, canSweepN, canSweepP: canSweepPVocal, currTimeSig, soloId, currMap, nextMap, prevMap, isPreRollNow, usePreRollVirtualPrev });
      continue;
    }

    const curr = resolveCachedTrackStepsForMeasure(0, track, rawTracks, measureIdx, soloId, currMap, measureTimeSigs, defaultTimeSig);
    const next = canSweepN ? resolveCachedTrackStepsForMeasure(1, track, rawTracks, nextMeasureIdx, soloId, nextMap, measureTimeSigs, defaultTimeSig) : curr;
    const prev = canSweepP && prevMeasureIdx !== null ? resolveCachedTrackStepsForMeasure(2, track, rawTracks, prevMeasureIdx, soloId, prevMap, measureTimeSigs, defaultTimeSig) : curr;
    const cands = getCachedCandidateAnglesForSweep(track.id, curr.stepAngles, next.stepAngles, prev.stepAngles, isPlayheadActive, rodaSweepMode, canSweepN, canSweepP);
    h = fnvMixInt(h, cands.length);

    for (let k = 0; k < cands.length; k++) {
      const p = cands[k].p;
      const win = evaluateBroomWindowAtP(p, playheadRatio, isPlayheadActive, rodaSweepMode, canSweepN, canSweepP, disableSmoothBroomFade);
      const oM = win.pair === 1 ? (prevMeasureIdx ?? measureIdx) : measureIdx, nM = win.pair === 2 ? nextMeasureIdx : measureIdx;
      fillSlotStepAtP(win.pair === 1 ? prev : curr, oM, p, lookOld);
      fillSlotStepAtP(win.pair === 2 ? next : curr, nM, p, lookNew);
      const oAV = resolveSlotStepAlphaAndVar(trkAlpha, lookOld, track, rawTracks, hasVarCtx, soloId, oM === measureIdx ? currMap : (oM === nextMeasureIdx ? nextMap : prevMap), focusCtx);
      const nAV = resolveSlotStepAlphaAndVar(trkAlpha, lookNew, track, rawTracks, hasVarCtx, soloId, nM === measureIdx ? currMap : (nM === nextMeasureIdx ? nextMap : prevMap), focusCtx);
      const oP = resolveStepPastilleData(lookOld.masterState, [], inst, track, rawTracks, instrumentsConfig, isLeftHanded, dynamicScale, totalRings, 300, lookOld.stepCount);
      const nP = resolveStepPastilleData(lookNew.masterState, [], inst, track, rawTracks, instrumentsConfig, isLeftHanded, dynamicScale, totalRings, 300, lookNew.stepCount);
      const sameMain = arePastilleVisualsIdentical(oP, oAV.isVar, nP, nAV.isVar) && Math.abs(oAV.alpha - nAV.alpha) <= 0.01;
      h = fnvMixInt(h, Math.round(p * 10000));
      if (sameMain || win.phase === 0) h = fnvMixInt(fnvMixInt(hashStepVal(h, lookOld.masterState), oAV.isVar ? 1 : 0), Math.round(oAV.alpha * 40));
      else if (win.phase === 2) h = fnvMixInt(fnvMixInt(hashStepVal(h, lookNew.masterState), nAV.isVar ? 1 : 0), Math.round(nAV.alpha * 40));
      else h = fnvMixInt(h, liveSmooth ? FADING_MASK_SENTINEL : Math.round(win.smoothAlpha * 64));

      if (lookOld.hasSub || lookNew.hasSub) {
        const spanRad = lookNew.hasSub ? lookNew.spanRad : lookOld.spanRad;
        const pSub = ((p + (0.5 * spanRad) / (Math.PI * 2)) % 1 + 1) % 1;
        const subWin = evaluateBroomWindowAtP(pSub, playheadRatio, isPlayheadActive, rodaSweepMode, canSweepN, canSweepP, disableSmoothBroomFade);
        const sameSub = lookOld.hasSub === lookNew.hasSub && areStepValuesEqual(lookOld.subState, lookNew.subState) && Math.abs(lookOld.spanRad - lookNew.spanRad) < 1e-4 && Math.abs(oAV.alpha - nAV.alpha) <= 0.01;
        if (sameSub || subWin.phase === 0) h = fnvMixInt(hashStepVal(h, lookOld.subState), Math.round(oAV.alpha * 40));
        else if (subWin.phase === 2) h = fnvMixInt(hashStepVal(h, lookNew.subState), Math.round(nAV.alpha * 40));
        else h = fnvMixInt(h, liveSmooth ? FADING_MASK_SENTINEL ^ 0x9e37 : Math.round(subWin.smoothAlpha * 64));
      }
    }
  }
  return h >>> 0;
}
