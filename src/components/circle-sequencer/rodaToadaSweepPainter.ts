/**
 * rodaToadaSweepPainter.ts — Rendu Balai sans `ctx.clip()` de la couronne `Toada` (`stepsCanvas` `z-[2]` + `hitCanvas` `z-[3]`).
 * Intègre le double arc concentrique `Puxador + Coro`, les jetons CSS sémantiques et les tampons Xilogravura de l'atlas.
 */
import { angleToNormalizedRodaRatio } from '../../utils/rodaTimeSigGeometry';
import { VoiceThemeColors } from './circleSequencerTypes';
import { drawGouacheRibbon } from './drawGouacheRibbon';
import { drawSingleVoicePastille } from './drawSingleVoicePastille';
import { evaluateBroomWindowAtP } from './rodaBroomFadeMath';
import { buildCandidateAnglesForSweep } from './rodaDiscreteStepState';
import { recordHitDirtyBox, recordHitDirtyRect, RodaHitBounceState } from './rodaHitBounceDirtyBuffer';
import {
  buildBundleRibbonSegments,
  classifyRibbonSegmentBroomState,
} from './rodaToadaRibbonBroomClassifier';
import { ToadaRibbonSegment } from './rodaToadaRibbonLayout';
import {
  areVoicePastillesIdentical,
  ResolvedToadaSweepBundle,
  ResolvedToadaSweepSlot,
  resolveToadaSlotWeightAtTheta,
} from './rodaToadaSweepMath';
import { resolveVoiceThemeColors } from './useThemeColors';

const EMPTY_VOICE = { active: false, note: '', syl: '', isProlongation: false, isAnacrusis: false };

export interface PaintToadaBroomLayerParams {
  ctx: CanvasRenderingContext2D;
  targetLayer: 'steps' | 'hit';
  bundle: ResolvedToadaSweepBundle;
  tRad: number;
  trkAlpha: number;
  dynamicScale: number;
  themeBorder: string;
  voiceColors?: VoiceThemeColors;
  isCurrentlyPlaying: boolean;
  isPlayheadActive: boolean;
  playheadRatio: number;
  rodaSweepMode: 'sweep6h' | 'fullMeasure';
  canSweepN: boolean;
  canSweepP: boolean;
  disableSmoothBroomFade: boolean;
  hitState?: RodaHitBounceState;
  scaleFactor?: number;
}

function drawSweptRibbonSlices(
  ctx: CanvasRenderingContext2D,
  seg: ToadaRibbonSegment,
  color: string,
  trkAlpha: number,
  slotKind: 0 | 1 | 2,
  p: PaintToadaBroomLayerParams
): void {
  const slices = 16;
  const span = seg.thetaEnd - seg.thetaStart;
  const dTheta = span / slices;
  const taperStart = seg.applyEndTaper ? seg.thetaEnd - span * 0.15 : seg.thetaEnd + 1;
  const anacMul = seg.isAnacrusis ? 0.72 : 1.0;
  const ext = seg.lineWidth * 0.75 + 2;
  const scaleFactor = p.scaleFactor ?? 1;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let drew = false;

  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineCap = 'butt';
  for (let s = 0; s < slices; s++) {
    const a0 = seg.thetaStart + s * dTheta;
    const a1 = a0 + dTheta;
    const aMid = (a0 + a1) * 0.5;
    const w = resolveToadaSlotWeightAtTheta(
      slotKind,
      aMid,
      p.playheadRatio,
      p.isPlayheadActive,
      p.rodaSweepMode,
      p.canSweepN,
      p.canSweepP,
      p.disableSmoothBroomFade
    );
    if (w <= 0.01) continue;
    const taper = seg.applyEndTaper && aMid >= taperStart
      ? Math.max(0.1, 1 - (aMid - taperStart) / Math.max(1e-4, seg.thetaEnd - taperStart))
      : 1;
    ctx.lineWidth = Math.max(0.5, seg.lineWidth * taper);
    ctx.globalAlpha = trkAlpha * anacMul * w * taper;
    ctx.beginPath();
    ctx.arc(600, 600, seg.radius, a0, a1 + 0.003, false);
    ctx.stroke();
    drew = true;
    if (p.hitState) {
      for (const ang of [a0, aMid, a1]) {
        const cx = 600 + Math.cos(ang) * seg.radius;
        const cy = 600 + Math.sin(ang) * seg.radius;
        minX = Math.min(minX, cx - ext);
        minY = Math.min(minY, cy - ext);
        maxX = Math.max(maxX, cx + ext);
        maxY = Math.max(maxY, cy + ext);
      }
    }
  }
  ctx.restore();
  if (drew && p.hitState && minX <= maxX) {
    recordHitDirtyBox(p.hitState, minX, minY, maxX, maxY, scaleFactor);
  }
}

export function paintToadaBroomLayer(p: PaintToadaBroomLayerParams): void {
  const { ctx, targetLayer, bundle, tRad, trkAlpha, dynamicScale, themeBorder } = p;
  const scaleFactor = p.scaleFactor ?? 1;
  const colors = resolveVoiceThemeColors(p.voiceColors);
  const liveSmooth = p.isCurrentlyPlaying && !p.disableSmoothBroomFade;

  const segmentsBySlot = buildBundleRibbonSegments(bundle, tRad, dynamicScale);
  const slots: Array<[0 | 1 | 2, ResolvedToadaSweepSlot, ToadaRibbonSegment[]]> = [
    [0, bundle.curr, segmentsBySlot.curr],
  ];
  if (p.canSweepN && bundle.next !== bundle.curr) slots.push([1, bundle.next, segmentsBySlot.next]);
  if (p.canSweepP && bundle.prev !== bundle.curr) slots.push([2, bundle.prev, segmentsBySlot.prev]);

  for (const [slotKind, slot, segs] of slots) {
    for (let si = 0; si < segs.length; si++) {
      const seg = segs[si];
      const state = classifyRibbonSegmentBroomState(
        seg,
        slot,
        slotKind,
        bundle,
        segmentsBySlot,
        p.playheadRatio,
        p.isPlayheadActive,
        p.rodaSweepMode,
        p.canSweepN,
        p.canSweepP,
        p.disableSmoothBroomFade
      );
      if (state === 0) continue;
      const col = seg.voice === 'puxador' ? colors.voicePuxador : colors.voiceCoro;
      if (targetLayer === 'steps' && state === 2) {
        ctx.save();
        ctx.globalAlpha = trkAlpha * (seg.isAnacrusis ? 0.72 : 1.0);
        drawGouacheRibbon(ctx, 600, 600, seg.radius, seg.thetaStart, seg.thetaEnd, seg.thetaFilEnd, col, dynamicScale, {
          mainWidth: seg.lineWidth,
          filWidth: seg.filWidth,
          filOffset: seg.filOffset,
          applyEndTaper: seg.applyEndTaper,
        });
        ctx.restore();
      } else if (state === 1 && ((targetLayer === 'hit' && liveSmooth) || (targetLayer === 'steps' && !liveSmooth))) {
        drawSweptRibbonSlices(ctx, seg, col, trkAlpha, slotKind, p);
      }
    }
  }

  const cands = buildCandidateAnglesForSweep(
    bundle.curr.stepAngles,
    bundle.next.stepAngles,
    bundle.prev.stepAngles,
    p.isPlayheadActive,
    p.rodaSweepMode,
    p.canSweepN,
    p.canSweepP
  );
  const vRad = 22 * dynamicScale;
  const pickAt = (slot: ResolvedToadaSweepSlot, normP: number) => {
    const idx = slot.stepAngles.findIndex((a) => {
      const d = Math.abs(angleToNormalizedRodaRatio(a) - normP);
      return d < 1e-4 || Math.abs(d - 1) < 1e-4;
    });
    return idx >= 0
      ? { pS: slot.geom.puxSteps[idx] || EMPTY_VOICE, cS: slot.geom.coroSteps[idx] || EMPTY_VOICE }
      : { pS: EMPTY_VOICE, cS: EMPTY_VOICE };
  };

  for (let k = 0; k < cands.length; k++) {
    const { p: normP, angle } = cands[k];
    const x = 600 + Math.cos(angle) * tRad;
    const y = 600 + Math.sin(angle) * tRad;
    const win = evaluateBroomWindowAtP(
      normP,
      p.playheadRatio,
      p.isPlayheadActive,
      p.rodaSweepMode,
      p.canSweepN,
      p.canSweepP,
      p.disableSmoothBroomFade
    );
    const oldV = pickAt(win.pair === 1 ? bundle.prev : bundle.curr, normP);
    const newV = pickAt(win.pair === 2 ? bundle.next : bundle.curr, normP);
    const same = areVoicePastillesIdentical(oldV.pS, oldV.cS, newV.pS, newV.cS);
    const drawOne = (v: typeof oldV, a: number) => {
      if (a <= 0.01 || (!((v.pS.active && !v.pS.isProlongation) || (v.cS.active && !v.cS.isProlongation)))) {
        return false;
      }
      ctx.save();
      ctx.globalAlpha = trkAlpha * a;
      drawSingleVoicePastille(ctx, x, y, vRad, v.pS, v.cS, dynamicScale, themeBorder, colors);
      ctx.restore();
      return true;
    };
    if (targetLayer === 'steps') {
      if (same || win.phase === 0) drawOne(oldV, 1);
      else if (win.phase === 2) drawOne(newV, 1);
      else if (!liveSmooth) {
        drawOne(oldV, 1 - win.smoothAlpha);
        drawOne(newV, win.smoothAlpha);
      }
    } else if (liveSmooth && !same && win.phase === 1) {
      const d1 = drawOne(oldV, 1 - win.smoothAlpha);
      const d2 = drawOne(newV, win.smoothAlpha);
      if ((d1 || d2) && p.hitState) recordHitDirtyRect(p.hitState, x, y, vRad + 6, scaleFactor);
    }
  }
}
