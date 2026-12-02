/**
 * useHostViewport.ts — Dimensions de la fenêtre HÔTE (Écran 1 ou Fenêtre Satellite Écran 2) (< 40 lignes).
 * L'écouteur `resize` est posé sur la fenêtre du `WindowContext`, jamais sur `window` global :
 * garantit un `isDesktop` / un placement de modale juste lorsque la Console est détachée sur l'Écran 2.
 */
import { useEffect, useState } from 'react';
import { useWindow } from '../contexts/WindowContext';

export interface HostViewport {
  width: number;
  height: number;
}

export const DESKTOP_MIN_WIDTH_PX = 768;

export function readHostViewport(win: Window | undefined | null): HostViewport {
  return { width: win?.innerWidth || 1280, height: win?.innerHeight || 800 };
}

export function useHostViewport(): HostViewport {
  const win = useWindow();
  const [viewport, setViewport] = useState<HostViewport>(() => readHostViewport(win));

  useEffect(() => {
    const sync = () => {
      const next = readHostViewport(win);
      setViewport((prev) => (prev.width === next.width && prev.height === next.height ? prev : next));
    };
    sync();
    win.addEventListener('resize', sync, { passive: true });
    return () => win.removeEventListener('resize', sync);
  }, [win]);

  return viewport;
}
