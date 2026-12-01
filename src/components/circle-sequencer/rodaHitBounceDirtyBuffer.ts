/**
 * rodaHitBounceDirtyBuffer.ts — Buffer pré-alloué Zéro-GC de 64 rectangles sales (`Float32Array(256)`)
 * pour l'effacement chirurgical O(1) et la purge immédiate à l'arrêt de `hitCanvas` (`z-[3]`, < 105 L).
 */

export const MAX_RODA_HIT_DIRTY_RECTS = 64;

export interface RodaHitBounceState {
  dirtyRects: Float32Array;
  dirtyCount: number;
  dirtyFullClear: boolean;
}

export function createRodaHitBounceState(): RodaHitBounceState {
  return {
    dirtyRects: new Float32Array(MAX_RODA_HIT_DIRTY_RECTS * 4),
    dirtyCount: 0,
    dirtyFullClear: false,
  };
}

export function clearPreviousHitDirtyRects(
  ctx: CanvasRenderingContext2D,
  canvasPx: number,
  state: RodaHitBounceState
): void {
  if (state.dirtyCount === 0 && !state.dirtyFullClear) return;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  if (state.dirtyFullClear) {
    ctx.clearRect(0, 0, canvasPx, canvasPx);
  } else {
    const buf = state.dirtyRects;
    const n = state.dirtyCount;
    for (let i = 0; i < n; i++) {
      const base = i * 4;
      ctx.clearRect(buf[base], buf[base + 1], buf[base + 2], buf[base + 3]);
    }
  }
  state.dirtyCount = 0;
  state.dirtyFullClear = false;
}

export function recordHitDirtyBox(
  state: RodaHitBounceState,
  minLogicalX: number,
  minLogicalY: number,
  maxLogicalX: number,
  maxLogicalY: number,
  scaleFactor: number
): void {
  if (state.dirtyFullClear) return;
  if (state.dirtyCount >= MAX_RODA_HIT_DIRTY_RECTS) {
    state.dirtyFullClear = true;
    return;
  }
  const rx = Math.max(0, Math.floor(minLogicalX * scaleFactor) - 3);
  const ry = Math.max(0, Math.floor(minLogicalY * scaleFactor) - 3);
  const rw = Math.ceil((maxLogicalX - minLogicalX) * scaleFactor) + 6;
  const rh = Math.ceil((maxLogicalY - minLogicalY) * scaleFactor) + 6;
  const base = state.dirtyCount * 4;
  state.dirtyRects[base] = rx;
  state.dirtyRects[base + 1] = ry;
  state.dirtyRects[base + 2] = rw;
  state.dirtyRects[base + 3] = rh;
  state.dirtyCount++;
}

export function recordHitDirtyRect(
  state: RodaHitBounceState,
  logicalCx: number,
  logicalCy: number,
  logicalHalfExtent: number,
  scaleFactor: number
): void {
  recordHitDirtyBox(
    state,
    logicalCx - logicalHalfExtent,
    logicalCy - logicalHalfExtent,
    logicalCx + logicalHalfExtent,
    logicalCy + logicalHalfExtent,
    scaleFactor
  );
}

export function purgeRodaHitBounceCanvas(
  hitCanvas: HTMLCanvasElement | null,
  state: RodaHitBounceState
): void {
  if (!hitCanvas) {
    state.dirtyCount = 0;
    state.dirtyFullClear = false;
    return;
  }
  if (state.dirtyCount === 0 && !state.dirtyFullClear) return;
  const ctx = hitCanvas.getContext('2d');
  if (ctx) {
    clearPreviousHitDirtyRects(ctx, hitCanvas.width, state);
  } else {
    state.dirtyCount = 0;
    state.dirtyFullClear = false;
  }
}
