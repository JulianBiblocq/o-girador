/**
 * useHostElementSize.ts — Taille d'un élément via le `ResizeObserver` de la fenêtre HÔTE (< 45 lignes).
 * Callback découplé de toute boucle RAF : un seul `setState` arrondi, uniquement si la taille change.
 * Fonctionne à l'identique sur l'Écran 1 et dans la Fenêtre Satellite (`ownerDocument.defaultView`).
 */
import { useEffect, useState, type RefObject } from 'react';

export interface ElementSize {
  width: number;
  height: number;
}

export function useHostElementSize<T extends HTMLElement>(
  ref: RefObject<T | null>,
  fallback: ElementSize
): ElementSize {
  const [size, setSize] = useState<ElementSize>(fallback);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const hostWin = (el.ownerDocument?.defaultView ?? window) as Window & typeof globalThis;
    const RO = hostWin.ResizeObserver ?? window.ResizeObserver;
    if (typeof RO !== 'function') return;

    const observer = new RO((entries) => {
      const box = entries[0]?.contentRect;
      if (!box || box.width <= 0 || box.height < 0) return;
      const next = { width: Math.round(box.width), height: Math.round(box.height) };
      setSize((prev) => (prev.width === next.width && prev.height === next.height ? prev : next));
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [ref]);

  return size;
}
