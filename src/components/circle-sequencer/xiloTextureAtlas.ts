/**
 * xiloTextureAtlas.ts — Texture Atlas unique `2048×2048` à recyclage automatique sans perte (`< 135 L`).
 * Remplace les 512 `<canvas>` individuels par 1 seule texture GPU + Epoch Reset automatique si saturé.
 */
import { applyCordelInkedPatina } from '../../utils/cordelPatina';

export const ATLAS_SIZE = 2048;
const SPRITE_DPR = 2;
const CELL_PAD = 2;

export interface XiloAtlasStamp {
  canvas: HTMLCanvasElement;
  sx: number;
  sy: number;
  sw: number;
  sh: number;
  logicalSize: number;
  epoch: number;
}

const regionMap = new Map<string, XiloAtlasStamp>();
let atlasCanvas: HTMLCanvasElement | null = null;
let atlasCtx: CanvasRenderingContext2D | null = null;
let shelfX = 0;
let shelfY = 0;
let shelfRowH = 0;
let atlasEpoch = 0;

function noop() {}
function makeHeadless2dCtx(): CanvasRenderingContext2D {
  return {
    save: noop, restore: noop, beginPath: noop, closePath: noop, moveTo: noop, lineTo: noop,
    quadraticCurveTo: noop, rect: noop, clip: noop, fill: noop, stroke: noop, clearRect: noop,
    translate: noop, scale: noop, setTransform: noop, fillText: noop, strokeText: noop,
    fillStyle: '', strokeStyle: '', lineWidth: 1, font: '', textAlign: 'center', textBaseline: 'middle',
  } as unknown as CanvasRenderingContext2D;
}

function ensureAtlasSurface(): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } {
  if (atlasCanvas && atlasCtx) return { canvas: atlasCanvas, ctx: atlasCtx };
  if (typeof document !== 'undefined' && typeof document.createElement === 'function') {
    const c = document.createElement('canvas');
    c.width = ATLAS_SIZE; c.height = ATLAS_SIZE;
    atlasCanvas = c;
    atlasCtx = c.getContext('2d') ?? makeHeadless2dCtx();
  } else {
    atlasCanvas = { width: ATLAS_SIZE, height: ATLAS_SIZE } as unknown as HTMLCanvasElement;
    atlasCtx = makeHeadless2dCtx();
  }
  return { canvas: atlasCanvas, ctx: atlasCtx };
}

export function getXiloAtlasEpoch(): number { return atlasEpoch; }
export function getXiloAtlasEntryCount(): number { return regionMap.size; }

export function resetXiloTextureAtlas(): void {
  if (atlasCtx) { atlasCtx.setTransform(1, 0, 0, 1, 0, 0); atlasCtx.clearRect(0, 0, ATLAS_SIZE, ATLAS_SIZE); }
  regionMap.clear(); shelfX = 0; shelfY = 0; shelfRowH = 0; atlasEpoch++;
}

function hashSeed(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 16777619);
  return h >>> 0;
}

function computeGougePts(cx: number, cy: number, radius: number, seed: number): Array<{ x: number; y: number }> {
  const facets = 13, pts: Array<{ x: number; y: number }> = [];
  for (let i = 0; i < facets; i++) {
    const a0 = (i / facets) * Math.PI * 2;
    const ps = Math.sin(seed * 0.019 + i * 2.39996) * 0.58 + Math.cos(seed * 0.037 + i * 4.13) * 0.42;
    pts.push({ x: cx + Math.cos(a0 + ps * 0.035) * radius * (1 + ps * 0.082), y: cy + Math.sin(a0 + ps * 0.035) * radius * (1 + ps * 0.082) });
  }
  return pts;
}

function tracePoly(ctx: CanvasRenderingContext2D, pts: Array<{ x: number; y: number }>): void {
  ctx.beginPath(); ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
  ctx.closePath();
}

export function getOrCreateXiloAtlasStamp(
  fillColor: string, txtColor: string, text: string, radiusSize: number, dynamicScale: number, isAccentRing = false
): XiloAtlasStamp {
  const inked = applyCordelInkedPatina(fillColor || '#1a1a1a');
  const qR = Math.max(4, Math.round(radiusSize * 2) / 2), qS = Math.round(dynamicScale * 20) / 20;
  const key = `v5_${inked}_${txtColor}_${text}_${qR}_${qS}_${isAccentRing ? 1 : 0}`;
  const hit = regionMap.get(key);
  if (hit && hit.epoch === atlasEpoch) return hit;

  const { canvas, ctx } = ensureAtlasSurface();
  const logicalSize = Math.ceil((qR + 6) * 2), physSize = logicalSize * SPRITE_DPR, cellPx = physSize + CELL_PAD * 2;
  if (shelfX + cellPx > ATLAS_SIZE) { shelfX = 0; shelfY += shelfRowH; shelfRowH = 0; }
  if (shelfY + cellPx > ATLAS_SIZE) resetXiloTextureAtlas();

  const sx = shelfX + CELL_PAD, sy = shelfY + CELL_PAD;
  shelfX += cellPx;
  if (cellPx > shelfRowH) shelfRowH = cellPx;

  const cx = logicalSize * 0.5, cy = logicalSize * 0.5, seed = hashSeed(`${inked}:${text}`);
  const pts = computeGougePts(cx, cy, qR, seed);

  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.beginPath(); ctx.rect(sx, sy, physSize, physSize); ctx.clip();
  ctx.translate(sx, sy); ctx.scale(SPRITE_DPR, SPRITE_DPR);

  ctx.save();
  tracePoly(ctx, pts); ctx.fillStyle = inked; ctx.fill(); ctx.clip();
  ctx.strokeStyle = 'rgba(26, 26, 26, 0.20)'; ctx.lineWidth = 1.0; ctx.beginPath();
  ctx.moveTo(cx - qR * 0.85, cy - qR * 0.35); ctx.quadraticCurveTo(cx, cy - qR * 0.48, cx + qR * 0.85, cy - qR * 0.30);
  ctx.moveTo(cx - qR * 0.85, cy + qR * 0.32); ctx.quadraticCurveTo(cx, cy + qR * 0.44, cx + qR * 0.85, cy + qR * 0.28); ctx.stroke();
  ctx.strokeStyle = 'rgba(244, 236, 216, 0.16)'; ctx.lineWidth = 0.9; ctx.beginPath();
  ctx.moveTo(cx - qR * 0.82, cy - qR * 0.18); ctx.quadraticCurveTo(cx, cy - qR * 0.08, cx + qR * 0.82, cy - qR * 0.22);
  ctx.moveTo(cx - qR * 0.78, cy + qR * 0.48); ctx.quadraticCurveTo(cx, cy + qR * 0.58, cx + qR * 0.78, cy + qR * 0.45); ctx.stroke();
  ctx.fillStyle = 'rgba(244, 236, 216, 0.24)';
  for (let n = 0; n < 2; n++) {
    const idx = ((seed + n * 5) % pts.length + pts.length) % pts.length, pA = pts[idx], pB = pts[(idx + 1) % pts.length];
    const mx = (pA.x + pB.x) * 0.5, my = (pA.y + pB.y) * 0.5;
    ctx.beginPath(); ctx.moveTo(pA.x * 0.76 + pB.x * 0.24, pA.y * 0.76 + pB.y * 0.24);
    ctx.lineTo(mx + (cx - mx) * 0.18, my + (cy - my) * 0.18); ctx.lineTo(pA.x * 0.24 + pB.x * 0.76, pA.y * 0.24 + pB.y * 0.76);
    ctx.closePath(); ctx.fill();
  }
  ctx.restore();

  tracePoly(ctx, pts); ctx.lineWidth = isAccentRing ? 2.1 : 1.1; ctx.strokeStyle = isAccentRing ? '#f59e0b' : '#1a1a1a'; ctx.stroke();
  if (!isAccentRing) {
    ctx.beginPath(); const s0 = seed % pts.length; ctx.moveTo(pts[s0].x, pts[s0].y);
    for (let k = 1; k <= 7; k++) { const p = pts[(s0 + k) % pts.length]; ctx.lineTo(p.x, p.y); }
    ctx.lineWidth = 1.85; ctx.strokeStyle = '#1a1a1a'; ctx.stroke();
  }
  if (text) {
    const fs = Math.max(9, Math.round(qR * (text.length > 1 ? 0.88 : 1.12)));
    ctx.font = `900 ${fs}px "Outfit", "Inter", sans-serif`; ctx.fillStyle = txtColor; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    if (['↑', '↓', '←', '→'].includes(text)) { ctx.strokeStyle = txtColor; ctx.lineWidth = Math.max(1.8, qR * 0.11); ctx.strokeText(text, cx, cy + 1.5); }
    ctx.fillText(text, cx, cy + 1.5);
  }
  ctx.restore();

  const stamp: XiloAtlasStamp = { canvas, sx, sy, sw: physSize, sh: physSize, logicalSize, epoch: atlasEpoch };
  regionMap.set(key, stamp);
  return stamp;
}
