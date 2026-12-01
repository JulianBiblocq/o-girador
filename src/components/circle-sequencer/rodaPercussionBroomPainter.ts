/**
 * rodaPercussionBroomPainter.ts — Peintre unifié (`stepsCanvas` `z-[2]` + `hitCanvas` `z-[3]`) des pas percussifs sous le Balai (< 115 L).
 * Garantit la symétrie 1:1 entre le masquage discret sur `z-[2]` et le fondu `smoothstep` Zéro-GC sur `z-[3]`.
 */
import { instrumentsConfig } from '../../data';
import { InstrumentConfig, TrackGroup } from '../../types';
import { areStepValuesEqual, SlaveFocusContext } from '../../utils/slaveStepOpacityResolver';
import { drawRasSubStep } from './drawRasSubStep';
import { drawSplitStepPastille } from './drawSplitStepPastille';
import { resolveStepPastilleData } from './resolveStepPastilleData';
import {
  arePastilleVisualsIdentical, createSlotStepLookup, evaluateBroomWindowAtP,
  fillSlotStepAtP, resolveSlotStepAlphaAndVar,
} from './rodaBroomFadeMath';
import { recordHitDirtyRect, RodaHitBounceState } from './rodaHitBounceDirtyBuffer';
import { getCachedCandidateAnglesForSweep, resolveCachedTrackStepsForMeasure } from './rodaTrackFrameCache';

const sOld = createSlotStepLookup();
const sNew = createSlotStepLookup();

export function paintPercussionTrackBroomLayer(params: {
  ctx: CanvasRenderingContext2D; targetLayer: 'steps' | 'hit';
  track: TrackGroup; inst: InstrumentConfig; rawTracks: TrackGroup[];
  totalRings: number; tRad: number; trkAlpha: number;
  isCurrentlyPlaying: boolean; isPlayheadActive: boolean; disableSmoothBroomFade: boolean;
  playheadRatio: number; rodaSweepMode: 'sweep6h' | 'fullMeasure';
  measureIdx: number; nextMeasureIdx: number; prevMeasureIdx: number | null;
  canSweepN: boolean; canSweepP: boolean; soloId: number | null;
  dynamicScale: number; isEco: boolean; isLeftHanded: boolean;
  themeWood: string; themeBorder: string; focusCtx: SlaveFocusContext;
  currMap: Record<number, any> | null | undefined;
  nextMap: Record<number, any> | null | undefined;
  prevMap: Record<number, any> | null | undefined;
  measureTimeSigs: Record<number, string> | undefined; defaultTimeSig: string | undefined;
  hitState?: RodaHitBounceState; scaleFactor?: number;
}): void {
  const { ctx, targetLayer, track, inst, rawTracks, totalRings, tRad, trkAlpha, isCurrentlyPlaying, isPlayheadActive, disableSmoothBroomFade, playheadRatio, rodaSweepMode, measureIdx, nextMeasureIdx, prevMeasureIdx, canSweepN, canSweepP, soloId, dynamicScale, isEco, isLeftHanded, themeWood, themeBorder, focusCtx, currMap, nextMap, prevMap, measureTimeSigs, defaultTimeSig, hitState, scaleFactor = 1 } = params;
  const liveSmooth = isCurrentlyPlaying && !disableSmoothBroomFade;
  if (targetLayer === 'hit' && !liveSmooth) return;

  const curr = resolveCachedTrackStepsForMeasure(0, track, rawTracks, measureIdx, soloId, currMap, measureTimeSigs, defaultTimeSig);
  const next = canSweepN ? resolveCachedTrackStepsForMeasure(1, track, rawTracks, nextMeasureIdx, soloId, nextMap, measureTimeSigs, defaultTimeSig) : curr;
  const prev = canSweepP && prevMeasureIdx !== null ? resolveCachedTrackStepsForMeasure(2, track, rawTracks, prevMeasureIdx, soloId, prevMap, measureTimeSigs, defaultTimeSig) : curr;
  const cands = getCachedCandidateAnglesForSweep(track.id, curr.stepAngles, next.stepAngles, prev.stepAngles, isPlayheadActive, rodaSweepMode, canSweepN, canSweepP);
  const hasVarCtx = Boolean(isPlayheadActive || currMap || soloId !== null);

  for (let k = 0; k < cands.length; k++) {
    const { p, angle } = cands[k], x = 600 + Math.cos(angle) * tRad, y = 600 + Math.sin(angle) * tRad;
    const win = evaluateBroomWindowAtP(p, playheadRatio, isPlayheadActive, rodaSweepMode, canSweepN, canSweepP, disableSmoothBroomFade);
    const oM = win.pair === 1 ? (prevMeasureIdx ?? measureIdx) : measureIdx, nM = win.pair === 2 ? nextMeasureIdx : measureIdx;
    fillSlotStepAtP(win.pair === 1 ? prev : curr, oM, p, sOld);
    fillSlotStepAtP(win.pair === 2 ? next : curr, nM, p, sNew);
    const oAV = resolveSlotStepAlphaAndVar(trkAlpha, sOld, track, rawTracks, hasVarCtx, soloId, oM === measureIdx ? currMap : (oM === nextMeasureIdx ? nextMap : prevMap), focusCtx);
    const nAV = resolveSlotStepAlphaAndVar(trkAlpha, sNew, track, rawTracks, hasVarCtx, soloId, nM === measureIdx ? currMap : (nM === nextMeasureIdx ? nextMap : prevMap), focusCtx);
    const oP = resolveStepPastilleData(sOld.masterState, [], inst, track, rawTracks, instrumentsConfig, isLeftHanded, dynamicScale, totalRings, tRad, sOld.stepCount);
    const nP = resolveStepPastilleData(sNew.masterState, [], inst, track, rawTracks, instrumentsConfig, isLeftHanded, dynamicScale, totalRings, tRad, sNew.stepCount);
    const sameStamp = arePastilleVisualsIdentical(oP, oAV.isVar, nP, nAV.isVar);
    const sameMainFull = sameStamp && Math.abs(oAV.alpha - nAV.alpha) <= 0.01;

    const drawMain = (pd: typeof oP, a: number, isV: boolean): boolean => {
      if (!pd.hasEvent || a <= 0.01) return false;
      ctx.save(); ctx.globalAlpha = a;
      drawSplitStepPastille(ctx, x, y, pd.radiusSize, pd.isSplit, pd.isRightHalfOnly, pd.leftFillColor, pd.rightFillColor, pd.leftText, pd.rightText, pd.leftTxtColor, pd.rightTxtColor, false, isEco, themeWood, themeBorder, dynamicScale, 0, isV);
      ctx.restore();
      return true;
    };

    if (targetLayer === 'steps') {
      if (sameMainFull || win.phase === 0) drawMain(oP, oAV.alpha, oAV.isVar);
      else if (win.phase === 2) drawMain(nP, nAV.alpha, nAV.isVar);
      else if (!liveSmooth) {
        if (sameStamp) drawMain(nP, oAV.alpha + (nAV.alpha - oAV.alpha) * win.smoothAlpha, nAV.isVar);
        else { drawMain(oP, oAV.alpha * (1 - win.smoothAlpha), oAV.isVar); drawMain(nP, nAV.alpha * win.smoothAlpha, nAV.isVar); }
      }
    } else if (!sameMainFull && win.phase === 1) {
      let drew = false;
      if (sameStamp) {
        drew = drawMain(nP, oAV.alpha + (nAV.alpha - oAV.alpha) * win.smoothAlpha, nAV.isVar);
      } else {
        const d1 = drawMain(oP, oAV.alpha * (1 - win.smoothAlpha), oAV.isVar);
        const d2 = drawMain(nP, nAV.alpha * win.smoothAlpha, nAV.isVar);
        drew = d1 || d2;
      }
      if (drew && hitState) recordHitDirtyRect(hitState, x, y, Math.max(oP.radiusSize, nP.radiusSize) + 8, scaleFactor);
    }

    if (sOld.hasSub || sNew.hasSub) {
      const spanRad = sNew.hasSub ? sNew.spanRad : sOld.spanRad;
      const pSub = ((p + (0.5 * spanRad) / (Math.PI * 2)) % 1 + 1) % 1;
      const sWin = evaluateBroomWindowAtP(pSub, playheadRatio, isPlayheadActive, rodaSweepMode, canSweepN, canSweepP, disableSmoothBroomFade);
      const sameSubG = sOld.hasSub === sNew.hasSub && areStepValuesEqual(sOld.subState, sNew.subState) && Math.abs(sOld.spanRad - sNew.spanRad) < 1e-4;
      const sameSubFull = sameSubG && Math.abs(oAV.alpha - nAV.alpha) <= 0.01;
      const drawSub = (subVal: any, sp: number, a: number): boolean => {
        if (!subVal || subVal === 0 || subVal === '0' || a <= 0.01) return false;
        ctx.save(); ctx.globalAlpha = a; drawRasSubStep(ctx, subVal, angle, sp, 600, 600, tRad, inst, track, rawTracks, instrumentsConfig, isLeftHanded, dynamicScale, themeBorder, false, 0, isEco, 0); ctx.restore();
        return true;
      };
      if (targetLayer === 'steps') {
        if (sameSubFull || sWin.phase === 0) drawSub(sOld.subState, sOld.spanRad, oAV.alpha);
        else if (sWin.phase === 2) drawSub(sNew.subState, sNew.spanRad, nAV.alpha);
        else if (!liveSmooth) {
          if (sameSubG) drawSub(sNew.subState, sNew.spanRad, oAV.alpha + (nAV.alpha - oAV.alpha) * sWin.smoothAlpha);
          else { drawSub(sOld.subState, sOld.spanRad, oAV.alpha * (1 - sWin.smoothAlpha)); drawSub(sNew.subState, sNew.spanRad, nAV.alpha * sWin.smoothAlpha); }
        }
      } else if (!sameSubFull && sWin.phase === 1) {
        const dA = sameSubG ? drawSub(sNew.subState, sNew.spanRad, oAV.alpha + (nAV.alpha - oAV.alpha) * sWin.smoothAlpha) : drawSub(sOld.subState, sOld.spanRad, oAV.alpha * (1 - sWin.smoothAlpha));
        const dB = sameSubG ? false : drawSub(sNew.subState, sNew.spanRad, nAV.alpha * sWin.smoothAlpha);
        if ((dA || dB) && hitState) {
          const subAng = angle + 0.5 * spanRad;
          recordHitDirtyRect(hitState, 600 + Math.cos(subAng) * tRad, 600 + Math.sin(subAng) * tRad, 9 * dynamicScale + 9, scaleFactor);
        }
      }
    }
  }
}
