/**
 * xiloTextureAtlas.ts — Tampons Xilogravura percussions sur l'atlas partagé `2048×2048`.
 */
import { applyCordelInkedPatina } from '../../utils/cordelPatina';
import {
  allocateXiloAtlasCell,
  ATLAS_SIZE,
  computeXiloGougePts,
  drawXiloWoodgrainOverlay,
  getCachedXiloAtlasStamp,
  getXiloAtlasEntryCount,
  getXiloAtlasEpoch,
  hashXiloSeed,
  registerXiloAtlasStamp,
  resetXiloTextureAtlas,
  SPRITE_DPR,
  traceXiloPoly,
  XiloAtlasStamp,
} from './xiloAtlasCore';

export {
  ATLAS_SIZE,
  getXiloAtlasEntryCount,
  getXiloAtlasEpoch,
  resetXiloTextureAtlas,
};
export type { XiloAtlasStamp };

const INK_STROKE_FALLBACK = 'rgb(26, 26, 26)';
const ACCENT_RING_STROKE = 'rgb(245, 158, 11)';

export function getOrCreateXiloAtlasStamp(
  fillColor: string,
  txtColor: string,
  text: string,
  radiusSize: number,
  dynamicScale: number,
  isAccentRing = false
): XiloAtlasStamp {
  const inked = applyCordelInkedPatina(fillColor || INK_STROKE_FALLBACK);
  const qR = Math.max(4, Math.round(radiusSize * 2) / 2);
  const qS = Math.round(dynamicScale * 20) / 20;
  const key = `v5_${inked}_${txtColor}_${text}_${qR}_${qS}_${isAccentRing ? 1 : 0}`;
  const hit = getCachedXiloAtlasStamp(key);
  if (hit) return hit;

  const logicalSize = Math.ceil((qR + 6) * 2);
  const cell = allocateXiloAtlasCell(logicalSize);
  const { ctx, sx, sy, physSize } = cell;
  const cx = logicalSize * 0.5;
  const cy = logicalSize * 0.5;
  const seed = hashXiloSeed(`${inked}:${text}`);
  const pts = computeXiloGougePts(cx, cy, qR, seed);

  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.beginPath();
  ctx.rect(sx, sy, physSize, physSize);
  ctx.clip();
  ctx.translate(sx, sy);
  ctx.scale(SPRITE_DPR, SPRITE_DPR);

  ctx.save();
  traceXiloPoly(ctx, pts);
  ctx.fillStyle = inked;
  ctx.fill();
  ctx.clip();
  drawXiloWoodgrainOverlay(ctx, cx, cy, qR, pts, seed);
  ctx.restore();

  traceXiloPoly(ctx, pts);
  ctx.lineWidth = isAccentRing ? 2.1 : 1.1;
  ctx.strokeStyle = isAccentRing ? ACCENT_RING_STROKE : INK_STROKE_FALLBACK;
  ctx.stroke();

  if (!isAccentRing) {
    ctx.beginPath();
    const s0 = seed % pts.length;
    ctx.moveTo(pts[s0].x, pts[s0].y);
    for (let k = 1; k <= 7; k++) {
      const p = pts[(s0 + k) % pts.length];
      ctx.lineTo(p.x, p.y);
    }
    ctx.lineWidth = 1.85;
    ctx.strokeStyle = INK_STROKE_FALLBACK;
    ctx.stroke();
  }

  if (text) {
    const fs = Math.max(9, Math.round(qR * (text.length > 1 ? 0.88 : 1.12)));
    ctx.font = `900 ${fs}px "Outfit", "Inter", sans-serif`;
    ctx.fillStyle = txtColor;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    if (['↑', '↓', '←', '→'].includes(text)) {
      ctx.strokeStyle = txtColor;
      ctx.lineWidth = Math.max(1.8, qR * 0.11);
      ctx.strokeText(text, cx, cy + 1.5);
    }
    ctx.fillText(text, cx, cy + 1.5);
  }
  ctx.restore();

  return registerXiloAtlasStamp(key, cell);
}
