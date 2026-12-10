/**
 * xiloVoiceAtlasStamp.ts — Tampons vocaux Xilogravura pré-cuits dans l'atlas unique `2048×2048`.
 * - Pastilles simples (`Puxador` seul ou `Coro` seul) et bicolores coupées (`Puxador + Coro`).
 * - Zéro `ctx.clip()` sur le Canvas cible lors du blit (`drawSingleVoicePastille.ts`).
 */
import { applyCordelInkedPatina } from '../../utils/cordelPatina';
import { VoiceThemeColors } from './circleSequencerTypes';
import type { VoiceStepData } from './voiceStepExtraction';
import {
  allocateXiloAtlasCell,
  computeXiloGougePts,
  drawXiloWoodgrainOverlay,
  getCachedXiloAtlasStamp,
  hashXiloSeed,
  registerXiloAtlasStamp,
  SPRITE_DPR,
  traceXiloPoly,
  XiloAtlasStamp,
} from './xiloAtlasCore';
import { ResolvedVoiceLabels, resolveVoicePastilleLabels } from './xiloVoicePastilleLabels';

export { resolveVoicePastilleLabels };
export type { ResolvedVoiceLabels, VoiceStampMode } from './xiloVoicePastilleLabels';

function bakeSingleVoiceFill(
  ctx: CanvasRenderingContext2D,
  pts: Array<{ x: number; y: number }>,
  fillColor: string,
  isAnacrusis: boolean,
  cx: number,
  cy: number,
  qR: number,
  seed: number
): void {
  ctx.save();
  traceXiloPoly(ctx, pts);
  ctx.globalAlpha = isAnacrusis ? 0.88 : 1.0;
  ctx.fillStyle = fillColor;
  ctx.fill();
  ctx.clip();
  ctx.globalAlpha = 1.0;
  drawXiloWoodgrainOverlay(ctx, cx, cy, qR, pts, seed);
  ctx.restore();
}

function bakeSplitVoiceFill(
  ctx: CanvasRenderingContext2D,
  pts: Array<{ x: number; y: number }>,
  pFill: string,
  cFill: string,
  pAnacrusis: boolean,
  cAnacrusis: boolean,
  themeBorder: string,
  logicalSize: number,
  cx: number,
  cy: number,
  qR: number,
  seed: number
): void {
  ctx.save();
  traceXiloPoly(ctx, pts);
  ctx.clip();

  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, cx, logicalSize);
  ctx.clip();
  traceXiloPoly(ctx, pts);
  ctx.globalAlpha = pAnacrusis ? 0.85 : 1.0;
  ctx.fillStyle = pFill;
  ctx.fill();
  ctx.restore();

  ctx.save();
  ctx.beginPath();
  ctx.rect(cx, 0, logicalSize - cx, logicalSize);
  ctx.clip();
  traceXiloPoly(ctx, pts);
  ctx.globalAlpha = cAnacrusis ? 0.85 : 1.0;
  ctx.fillStyle = cFill;
  ctx.fill();
  ctx.restore();

  ctx.globalAlpha = 1.0;
  drawXiloWoodgrainOverlay(ctx, cx, cy, qR, pts, seed);

  ctx.beginPath();
  ctx.moveTo(cx, cy - qR * 1.1);
  ctx.lineTo(cx, cy + qR * 1.1);
  ctx.strokeStyle = themeBorder;
  ctx.lineWidth = 1.3;
  ctx.stroke();

  ctx.restore();
}

function bakeVoiceText(
  ctx: CanvasRenderingContext2D,
  labels: ResolvedVoiceLabels,
  cx: number,
  cy: number,
  qR: number,
  dynamicScale: number,
  inkOnFill: string,
  themeBorder: string
): void {
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  if (labels.mode === 'split' && !labels.isUnison) {
    const maxLen = Math.max(labels.pText.length, labels.cText.length);
    const fontSize = Math.max(8, Math.floor((maxLen > 2 ? 10 : 13) * dynamicScale * 0.9));
    ctx.font = `900 ${fontSize}px "Outfit", "Inter", sans-serif`;
    ctx.fillStyle = inkOnFill;
    if (labels.pText) ctx.fillText(labels.pText, cx - qR * 0.45, cy + 1.5);
    if (labels.cText) ctx.fillText(labels.cText, cx + qR * 0.45, cy + 1.5);
    return;
  }

  const text = labels.centerText;
  if (!text) return;
  const fontSize = Math.max(10, Math.floor((text.length > 2 ? 13 : 16) * dynamicScale * 0.9));
  ctx.font = `900 ${fontSize}px "Outfit", "Inter", sans-serif`;
  if (labels.mode === 'split') {
    ctx.strokeStyle = themeBorder;
    ctx.lineWidth = Math.max(2.2, qR * 0.14);
    ctx.lineJoin = 'round';
    ctx.strokeText(text, cx, cy + 1.5);
  }
  ctx.fillStyle = inkOnFill;
  ctx.fillText(text, cx, cy + 1.5);
}

export function getOrCreateXiloVoiceAtlasStamp(params: {
  pStep: VoiceStepData;
  cStep: VoiceStepData;
  radiusSize: number;
  dynamicScale: number;
  themeBorder: string;
  voiceColors: VoiceThemeColors;
}): XiloAtlasStamp | null {
  const { pStep, cStep, radiusSize, dynamicScale, themeBorder, voiceColors } = params;
  const labels = resolveVoicePastilleLabels(pStep, cStep);
  if (!labels) return null;

  const pFill = applyCordelInkedPatina(voiceColors.voicePuxador);
  const cFill = applyCordelInkedPatina(voiceColors.voiceCoro);
  const pAnac = labels.mode !== 'coro' && Boolean(pStep.isAnacrusis);
  const cAnac = labels.mode !== 'puxador' && Boolean(cStep.isAnacrusis);
  const anyAnac = pAnac || cAnac;
  const qR = Math.max(4, Math.round(radiusSize * 2) / 2);
  const qS = Math.round(dynamicScale * 20) / 20;

  const key = [
    'voice_v1',
    labels.mode,
    pFill,
    cFill,
    voiceColors.voicePuxadorRim,
    voiceColors.voiceCoroRim,
    voiceColors.voiceAnacrusisRim,
    voiceColors.voiceInkOnFill,
    themeBorder,
    labels.pText,
    labels.cText,
    pAnac ? 1 : 0,
    cAnac ? 1 : 0,
    qR,
    qS,
  ].join('|');

  const hit = getCachedXiloAtlasStamp(key);
  if (hit) return hit;

  const logicalSize = Math.ceil((qR + 6) * 2);
  const cell = allocateXiloAtlasCell(logicalSize);
  const { ctx, sx, sy, physSize } = cell;
  const cx = logicalSize * 0.5;
  const cy = logicalSize * 0.5;
  const seed = hashXiloSeed(`${labels.mode}:${labels.pText}:${labels.cText}`);
  const pts = computeXiloGougePts(cx, cy, qR, seed);

  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.beginPath();
  ctx.rect(sx, sy, physSize, physSize);
  ctx.clip();
  ctx.translate(sx, sy);
  ctx.scale(SPRITE_DPR, SPRITE_DPR);

  if (labels.mode === 'split') {
    bakeSplitVoiceFill(ctx, pts, pFill, cFill, pAnac, cAnac, themeBorder, logicalSize, cx, cy, qR, seed);
  } else {
    const fill = labels.mode === 'puxador' ? pFill : cFill;
    bakeSingleVoiceFill(ctx, pts, fill, anyAnac, cx, cy, qR, seed);
  }

  traceXiloPoly(ctx, pts);
  if (anyAnac) {
    ctx.setLineDash([4, 2.5]);
    ctx.strokeStyle = voiceColors.voiceAnacrusisRim;
    ctx.lineWidth = 2.2;
  } else if (labels.mode === 'split') {
    ctx.setLineDash([]);
    ctx.strokeStyle = themeBorder;
    ctx.lineWidth = 2.0;
  } else {
    ctx.setLineDash([]);
    ctx.strokeStyle = labels.mode === 'puxador' ? voiceColors.voicePuxadorRim : voiceColors.voiceCoroRim;
    ctx.lineWidth = 2.0;
  }
  ctx.stroke();
  ctx.setLineDash([]);

  bakeVoiceText(ctx, labels, cx, cy, qR, dynamicScale, voiceColors.voiceInkOnFill, themeBorder);
  ctx.restore();

  return registerXiloAtlasStamp(key, cell);
}
