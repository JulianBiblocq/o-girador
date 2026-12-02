/**
 * useSquadStageDrag.ts — Glisser-déposer 2D des musiciens du pupitre sur le cône 140° (< 90 lignes).
 * - `DOMRect` mesuré UNE fois au `pointerdown` (0 lecture géométrique pendant le geste).
 * - Écritures Zustand coalescées à 1 par trame via le `requestAnimationFrame` de la fenêtre HÔTE (Écran 1 ou Satellite).
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import type React from 'react';
import { useWindow } from '../../../contexts/WindowContext';
import { repelDraggedPawnFromNeighbors, stagePointPxToMixParams } from '../../../utils/stagePlaceBidirectionalMath';

export type SquadStageMoveHandler = (idx: number, effPan: number, effDb: number, isFinal: boolean) => void;

interface UseSquadStageDragArgs {
  widthPx: number;
  heightPx: number;
  minSepPx: number;
  restPoints: ReadonlyArray<{ pxX: number; pxY: number }>;
  onDragStart: () => void;
  onMove: SquadStageMoveHandler;
}

type PendingMove = { idx: number; pan: number; db: number };

export function useSquadStageDrag({ widthPx: W, heightPx: H, minSepPx, restPoints, onDragStart, onMove }: UseSquadStageDragArgs) {
  const hostWin = useWindow();
  const boxRef = useRef<HTMLDivElement>(null);
  const dragIdxRef = useRef<number | null>(null);
  const rectRef = useRef<DOMRect | null>(null);
  const rafRef = useRef(0);
  const pendingRef = useRef<PendingMove | null>(null);
  const onMoveRef = useRef(onMove);
  onMoveRef.current = onMove;
  const [activeIdx, setActiveIdx] = useState<number | null>(null);

  useEffect(() => () => { if (rafRef.current) hostWin.cancelAnimationFrame(rafRef.current); }, [hostWin]);

  const down = useCallback((e: React.PointerEvent<HTMLDivElement>, idx: number) => {
    e.preventDefault(); e.stopPropagation();
    dragIdxRef.current = idx; setActiveIdx(idx);
    rectRef.current = boxRef.current?.getBoundingClientRect() ?? null;
    onDragStart();
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch (_) { /* capture facultative */ }
  }, [onDragStart]);

  const move = useCallback((e: React.PointerEvent<HTMLDivElement>, idx: number) => {
    const rect = rectRef.current;
    if (dragIdxRef.current !== idx || !rect || rect.width <= 0 || rect.height <= 0) return;
    const rawX = ((e.clientX - rect.left) / rect.width) * W, rawY = ((e.clientY - rect.top) / rect.height) * H;
    const neighbors = restPoints.filter((_, i) => i !== idx);
    const rep = repelDraggedPawnFromNeighbors(rawX, rawY, neighbors, minSepPx, W, H);
    const m = stagePointPxToMixParams(rep.pxX, rep.pxY, W, H);
    pendingRef.current = { idx, pan: m.panVal, db: m.faderDb };
    if (rafRef.current) return;
    rafRef.current = hostWin.requestAnimationFrame(() => {
      rafRef.current = 0;
      const p = pendingRef.current; pendingRef.current = null;
      if (p) onMoveRef.current(p.idx, p.pan, p.db, false);
    });
  }, [W, H, minSepPx, restPoints, hostWin]);

  const up = useCallback((e: React.PointerEvent<HTMLDivElement>, idx: number) => {
    if (dragIdxRef.current !== idx) return;
    dragIdxRef.current = null; rectRef.current = null;
    try { e.currentTarget.releasePointerCapture(e.pointerId); } catch (_) { /* déjà relâché */ }
    if (rafRef.current) { hostWin.cancelAnimationFrame(rafRef.current); rafRef.current = 0; }
    const p = pendingRef.current; pendingRef.current = null;
    if (p) onMoveRef.current(p.idx, p.pan, p.db, true);
  }, [hostWin]);

  const hoverOn = useCallback((idx: number) => setActiveIdx(idx), []);
  const hoverOff = useCallback(() => { if (dragIdxRef.current === null) setActiveIdx(null); }, []);

  return { boxRef, activeIdx, down, move, up, hoverOn, hoverOff };
}
