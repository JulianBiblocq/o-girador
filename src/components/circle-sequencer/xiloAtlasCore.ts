/**
 * xiloAtlasCore.ts — Socle acyclique de l'atlas unique `2048×2048` à recyclage `Epoch Reset`.
 * Partagé par les tampons de percussions (`xiloTextureAtlas.ts`) et vocaux (`xiloVoiceAtlasStamp.ts`).
 */

export const ATLAS_SIZE = 2048;
export const SPRITE_DPR = 2;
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

export interface AllocatedAtlasCell {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  sx: number;
  sy: number;
  physSize: number;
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
    save: noop,
    restore: noop,
    beginPath: noop,
    closePath: noop,
    moveTo: noop,
    lineTo: noop,
    arc: noop,
    quadraticCurveTo: noop,
    rect: noop,
    clip: noop,
    fill: noop,
    stroke: noop,
    setLineDash: noop,
    clearRect: noop,
    translate: noop,
    scale: noop,
    setTransform: noop,
    fillText: noop,
    strokeText: noop,
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    lineJoin: 'miter',
    globalAlpha: 1,
    font: '',
    textAlign: 'center',
    textBaseline: 'middle',
  } as unknown as CanvasRenderingContext2D;
}

function ensureAtlasSurface(): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } {
  if (atlasCanvas && atlasCtx) return { canvas: atlasCanvas, ctx: atlasCtx };
  if (typeof document !== 'undefined' && typeof document.createElement === 'function') {
    const c = document.createElement('canvas');
    c.width = ATLAS_SIZE;
    c.height = ATLAS_SIZE;
    atlasCanvas = c;
    atlasCtx = c.getContext('2d') ?? makeHeadless2dCtx();
  } else {
    atlasCanvas = { width: ATLAS_SIZE, height: ATLAS_SIZE } as unknown as HTMLCanvasElement;
    atlasCtx = makeHeadless2dCtx();
  }
  return { canvas: atlasCanvas, ctx: atlasCtx };
}

export function getXiloAtlasEpoch(): number {
  return atlasEpoch;
}

export function getXiloAtlasEntryCount(): number {
  return regionMap.size;
}

export function resetXiloTextureAtlas(): void {
  if (atlasCtx) {
    atlasCtx.setTransform(1, 0, 0, 1, 0, 0);
    atlasCtx.clearRect(0, 0, ATLAS_SIZE, ATLAS_SIZE);
  }
  regionMap.clear();
  shelfX = 0;
  shelfY = 0;
  shelfRowH = 0;
  atlasEpoch++;
}

export function getCachedXiloAtlasStamp(key: string): XiloAtlasStamp | null {
  const hit = regionMap.get(key);
  return hit && hit.epoch === atlasEpoch ? hit : null;
}

export function allocateXiloAtlasCell(logicalSize: number): AllocatedAtlasCell {
  const { canvas, ctx } = ensureAtlasSurface();
  const physSize = logicalSize * SPRITE_DPR;
  const cellPx = physSize + CELL_PAD * 2;
  if (shelfX + cellPx > ATLAS_SIZE) {
    shelfX = 0;
    shelfY += shelfRowH;
    shelfRowH = 0;
  }
  if (shelfY + cellPx > ATLAS_SIZE) {
    resetXiloTextureAtlas();
  }
  const sx = shelfX + CELL_PAD;
  const sy = shelfY + CELL_PAD;
  shelfX += cellPx;
  if (cellPx > shelfRowH) shelfRowH = cellPx;
  return { canvas, ctx, sx, sy, physSize, logicalSize, epoch: atlasEpoch };
}

export function registerXiloAtlasStamp(key: string, cell: AllocatedAtlasCell): XiloAtlasStamp {
  const stamp: XiloAtlasStamp = {
    canvas: cell.canvas,
    sx: cell.sx,
    sy: cell.sy,
    sw: cell.physSize,
    sh: cell.physSize,
    logicalSize: cell.logicalSize,
    epoch: cell.epoch,
  };
  regionMap.set(key, stamp);
  return stamp;
}

export function hashXiloSeed(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h = Math.imul(h ^ str.charCodeAt(i), 16777619);
  }
  return h >>> 0;
}

export function computeXiloGougePts(
  cx: number,
  cy: number,
  radius: number,
  seed: number
): Array<{ x: number; y: number }> {
  const facets = 13;
  const pts: Array<{ x: number; y: number }> = [];
  for (let i = 0; i < facets; i++) {
    const a0 = (i / facets) * Math.PI * 2;
    const ps = Math.sin(seed * 0.019 + i * 2.39996) * 0.58 + Math.cos(seed * 0.037 + i * 4.13) * 0.42;
    pts.push({
      x: cx + Math.cos(a0 + ps * 0.035) * radius * (1 + ps * 0.082),
      y: cy + Math.sin(a0 + ps * 0.035) * radius * (1 + ps * 0.082),
    });
  }
  return pts;
}

export function traceXiloPoly(ctx: CanvasRenderingContext2D, pts: Array<{ x: number; y: number }>): void {
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) {
    ctx.lineTo(pts[i].x, pts[i].y);
  }
  ctx.closePath();
}

export function drawXiloWoodgrainOverlay(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  qR: number,
  pts: Array<{ x: number; y: number }>,
  seed: number
): void {
  ctx.strokeStyle = 'rgba(26, 26, 26, 0.20)';
  ctx.lineWidth = 1.0;
  ctx.beginPath();
  ctx.moveTo(cx - qR * 0.85, cy - qR * 0.35);
  ctx.quadraticCurveTo(cx, cy - qR * 0.48, cx + qR * 0.85, cy - qR * 0.30);
  ctx.moveTo(cx - qR * 0.85, cy + qR * 0.32);
  ctx.quadraticCurveTo(cx, cy + qR * 0.44, cx + qR * 0.85, cy + qR * 0.28);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(244, 236, 216, 0.16)';
  ctx.lineWidth = 0.9;
  ctx.beginPath();
  ctx.moveTo(cx - qR * 0.82, cy - qR * 0.18);
  ctx.quadraticCurveTo(cx, cy - qR * 0.08, cx + qR * 0.82, cy - qR * 0.22);
  ctx.moveTo(cx - qR * 0.78, cy + qR * 0.48);
  ctx.quadraticCurveTo(cx, cy + qR * 0.58, cx + qR * 0.78, cy + qR * 0.45);
  ctx.stroke();

  ctx.fillStyle = 'rgba(244, 236, 216, 0.24)';
  for (let n = 0; n < 2; n++) {
    const idx = ((seed + n * 5) % pts.length + pts.length) % pts.length;
    const pA = pts[idx];
    const pB = pts[(idx + 1) % pts.length];
    const mx = (pA.x + pB.x) * 0.5;
    const my = (pA.y + pB.y) * 0.5;
    ctx.beginPath();
    ctx.moveTo(pA.x * 0.76 + pB.x * 0.24, pA.y * 0.76 + pB.y * 0.24);
    ctx.lineTo(mx + (cx - mx) * 0.18, my + (cy - my) * 0.18);
    ctx.lineTo(pA.x * 0.24 + pB.x * 0.76, pA.y * 0.24 + pB.y * 0.76);
    ctx.closePath();
    ctx.fill();
  }
}
