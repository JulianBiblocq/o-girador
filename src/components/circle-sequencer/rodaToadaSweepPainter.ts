/**
 * rodaToadaSweepPainter.ts — Rendu Balai sans `ctx.clip()` de la couronne `Toada` (`stepsCanvas` `z-[2]` + `hitCanvas` `z-[3]`, < 125 L).
 */
import { angleToNormalizedRodaRatio } from '../../utils/rodaTimeSigGeometry';
import { buildCandidateAnglesForSweep } from './rodaDiscreteStepState';
import { drawGouacheRibbon } from './drawGouacheRibbon';
import { drawSingleVoicePastille } from './drawSingleVoicePastille';
import { evaluateBroomWindowAtP } from './rodaBroomFadeMath';
import { recordHitDirtyBox, recordHitDirtyRect, RodaHitBounceState } from './rodaHitBounceDirtyBuffer';
import {
  areVoicePastillesIdentical, computeVoiceBlockArc, hasMatchingVoiceBlock,
  ResolvedToadaSweepBundle, ResolvedToadaSweepSlot, resolveToadaSlotWeightAtTheta,
} from './rodaToadaSweepMath';
import { VoiceBlock } from './voiceBlockHelpers';

const EMPTY_VOICE = { active: false, note: '', syl: '', isProlongation: false, isAnacrusis: false };

function drawSweptRibbonSlices(
  ctx: CanvasRenderingContext2D, tRad: number, thetaStart: number, thetaEnd: number, color: string,
  dScale: number, trkAlpha: number, slotKind: 0 | 1 | 2, playheadRatio: number, isPlayheadActive: boolean,
  rodaSweepMode: 'sweep6h' | 'fullMeasure', canSweepN: boolean, canSweepP: boolean, discreteOnly: boolean,
  hitState?: RodaHitBounceState, scaleFactor = 1
): void {
  const slices = 16, dTheta = (thetaEnd - thetaStart) / slices, taperStart = thetaEnd - (thetaEnd - thetaStart) * 0.15;
  const mainW = 9 * dScale, ext = 7 * dScale;
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity, drew = false;
  ctx.save(); ctx.strokeStyle = color; ctx.lineCap = 'butt';
  for (let s = 0; s < slices; s++) {
    const a0 = thetaStart + s * dTheta, a1 = a0 + dTheta, aMid = (a0 + a1) * 0.5;
    const w = resolveToadaSlotWeightAtTheta(slotKind, aMid, playheadRatio, isPlayheadActive, rodaSweepMode, canSweepN, canSweepP, discreteOnly);
    if (w <= 0.01) continue;
    const taper = aMid >= taperStart ? Math.max(0.1, 1 - (aMid - taperStart) / Math.max(1e-4, thetaEnd - taperStart)) : 1;
    ctx.lineWidth = Math.max(0.5, mainW * taper); ctx.globalAlpha = trkAlpha * w * taper;
    ctx.beginPath(); ctx.arc(600, 600, tRad, a0, a1 + 0.003, false); ctx.stroke();
    drew = true;
    if (hitState) {
      for (const ang of [a0, aMid, a1]) {
        const cx = 600 + Math.cos(ang) * tRad, cy = 600 + Math.sin(ang) * tRad;
        minX = Math.min(minX, cx - ext); minY = Math.min(minY, cy - ext);
        maxX = Math.max(maxX, cx + ext); maxY = Math.max(maxY, cy + ext);
      }
    }
  }
  ctx.restore();
  if (drew && hitState && minX <= maxX) recordHitDirtyBox(hitState, minX, minY, maxX, maxY, scaleFactor);
}

function classifyRibbonBroomState(
  b: VoiceBlock, slot: ResolvedToadaSweepSlot, slotKind: 0 | 1 | 2, bundle: ResolvedToadaSweepBundle,
  isPux: boolean, playheadRatio: number, isPlayheadActive: boolean, rodaSweepMode: 'sweep6h' | 'fullMeasure',
  canSweepN: boolean, canSweepP: boolean, discreteOnly: boolean
) {
  const { thetaStart, thetaEnd, thetaFilEnd } = computeVoiceBlockArc(b, slot.stepAngles, slot.stepCount);
  const w0 = evaluateBroomWindowAtP(angleToNormalizedRodaRatio(thetaStart), playheadRatio, isPlayheadActive, rodaSweepMode, canSweepN, canSweepP, discreteOnly);
  const counterpart = w0.pair === 1 ? (slotKind === 2 ? bundle.curr : bundle.prev) : (w0.pair === 2 ? (slotKind === 0 ? bundle.next : bundle.curr) : null);
  if (counterpart && slot !== counterpart && hasMatchingVoiceBlock(b, slot.stepAngles, slot.stepCount, isPux ? counterpart.geom.puxBlocks : counterpart.geom.coroBlocks, counterpart.stepAngles, counterpart.stepCount)) {
    return { state: (slotKind === 0 ? 2 : 0) as 0 | 1 | 2, thetaStart, thetaEnd, thetaFilEnd };
  }
  let minW = 1, maxW = 0;
  for (let j = 0; j <= 8; j++) {
    const w = resolveToadaSlotWeightAtTheta(slotKind, thetaStart + (j / 8) * (thetaEnd - thetaStart), playheadRatio, isPlayheadActive, rodaSweepMode, canSweepN, canSweepP, discreteOnly);
    minW = Math.min(minW, w); maxW = Math.max(maxW, w);
  }
  return { state: (maxW <= 0.01 ? 0 : (minW >= 0.99 ? 2 : 1)) as 0 | 1 | 2, thetaStart, thetaEnd, thetaFilEnd };
}

export function paintToadaBroomLayer(params: {
  ctx: CanvasRenderingContext2D; targetLayer: 'steps' | 'hit'; bundle: ResolvedToadaSweepBundle;
  tRad: number; trkAlpha: number; dynamicScale: number; themeBorder: string;
  isCurrentlyPlaying: boolean; isPlayheadActive: boolean; playheadRatio: number;
  rodaSweepMode: 'sweep6h' | 'fullMeasure'; canSweepN: boolean; canSweepP: boolean;
  disableSmoothBroomFade: boolean; hitState?: RodaHitBounceState; scaleFactor?: number;
}): void {
  const { ctx, targetLayer, bundle, tRad, trkAlpha, dynamicScale, themeBorder, isCurrentlyPlaying, isPlayheadActive, playheadRatio, rodaSweepMode, canSweepN, canSweepP, disableSmoothBroomFade, hitState, scaleFactor = 1 } = params;
  const liveSmooth = isCurrentlyPlaying && !disableSmoothBroomFade;
  const slots: Array<[0 | 1 | 2, ResolvedToadaSweepSlot]> = [[0, bundle.curr]];
  if (canSweepN && bundle.next !== bundle.curr) slots.push([1, bundle.next]);
  if (canSweepP && bundle.prev !== bundle.curr) slots.push([2, bundle.prev]);

  for (const [slotKind, slot] of slots) {
    for (const [isPux, blocks] of [[true, slot.geom.puxBlocks], [false, slot.geom.coroBlocks]] as const) {
      for (let bi = 0; bi < blocks.length; bi++) {
        const b = blocks[bi];
        if (b.endIndex <= b.startIndex) continue;
        const cls = classifyRibbonBroomState(b, slot, slotKind, bundle, isPux, playheadRatio, isPlayheadActive, rodaSweepMode, canSweepN, canSweepP, disableSmoothBroomFade);
        if (cls.state === 0) continue;
        const col = isPux ? (b.isAnacrusis ? 'rgba(194, 94, 56, 0.72)' : '#c25e38') : (b.isAnacrusis ? 'rgba(42, 157, 143, 0.72)' : '#2a9d8f');
        if (targetLayer === 'steps' && cls.state === 2) {
          ctx.save(); ctx.globalAlpha = trkAlpha; drawGouacheRibbon(ctx, 600, 600, tRad, cls.thetaStart, cls.thetaEnd, cls.thetaFilEnd, col, dynamicScale); ctx.restore();
        } else if (cls.state === 1 && ((targetLayer === 'hit' && liveSmooth) || (targetLayer === 'steps' && !liveSmooth))) {
          drawSweptRibbonSlices(ctx, tRad, cls.thetaStart, cls.thetaEnd, col, dynamicScale, trkAlpha, slotKind, playheadRatio, isPlayheadActive, rodaSweepMode, canSweepN, canSweepP, disableSmoothBroomFade, hitState, scaleFactor);
        }
      }
    }
  }

  const cands = buildCandidateAnglesForSweep(bundle.curr.stepAngles, bundle.next.stepAngles, bundle.prev.stepAngles, isPlayheadActive, rodaSweepMode, canSweepN, canSweepP);
  const vRad = 22 * dynamicScale;
  const pickAt = (slot: ResolvedToadaSweepSlot, p: number) => {
    const i = slot.stepAngles.findIndex((a) => { const d = Math.abs(angleToNormalizedRodaRatio(a) - p); return d < 1e-4 || Math.abs(d - 1) < 1e-4; });
    return i >= 0 ? { pS: slot.geom.puxSteps[i] || EMPTY_VOICE, cS: slot.geom.coroSteps[i] || EMPTY_VOICE } : { pS: EMPTY_VOICE, cS: EMPTY_VOICE };
  };

  for (let k = 0; k < cands.length; k++) {
    const { p, angle } = cands[k], x = 600 + Math.cos(angle) * tRad, y = 600 + Math.sin(angle) * tRad;
    const win = evaluateBroomWindowAtP(p, playheadRatio, isPlayheadActive, rodaSweepMode, canSweepN, canSweepP, disableSmoothBroomFade);
    const oldV = pickAt(win.pair === 1 ? bundle.prev : bundle.curr, p), newV = pickAt(win.pair === 2 ? bundle.next : bundle.curr, p);
    const same = areVoicePastillesIdentical(oldV.pS, oldV.cS, newV.pS, newV.cS);
    const drawOne = (v: typeof oldV, a: number) => {
      if (a <= 0.01 || (!((v.pS.active && !v.pS.isProlongation) || (v.cS.active && !v.cS.isProlongation)))) return false;
      ctx.save(); ctx.globalAlpha = trkAlpha * a; drawSingleVoicePastille(ctx, x, y, vRad, v.pS, v.cS, dynamicScale, themeBorder); ctx.restore();
      return true;
    };
    if (targetLayer === 'steps') {
      if (same || win.phase === 0) drawOne(oldV, 1);
      else if (win.phase === 2) drawOne(newV, 1);
      else if (!liveSmooth) { drawOne(oldV, 1 - win.smoothAlpha); drawOne(newV, win.smoothAlpha); }
    } else if (liveSmooth && !same && win.phase === 1) {
      const d1 = drawOne(oldV, 1 - win.smoothAlpha), d2 = drawOne(newV, win.smoothAlpha);
      if ((d1 || d2) && hitState) recordHitDirtyRect(hitState, x, y, vRad + 6, scaleFactor);
    }
  }
}
