/**
 * pendingEndStopTimer.ts — Verrou d'annulation de démarrage Play & Timer d'arrêt audible fin `×1` (< 55 L).
 * Purgé systématiquement sur tout `Stop`, `Pause`, `Play`, `Seek`, clic de section ou changement de `loopMode`.
 */

let pendingEndStopTimerId: ReturnType<typeof setTimeout> | null = null;
let playLaunchSeq = 0;

export function bumpPlayLaunchSeq(): number {
  playLaunchSeq += 1;
  return playLaunchSeq;
}

export function getPlayLaunchSeq(): number {
  return playLaunchSeq;
}

export function hasPendingEndStopTimer(): boolean {
  return pendingEndStopTimerId !== null;
}

export function clearPendingEndStopTimer(autoStopRef?: { current: number | null }): void {
  if (pendingEndStopTimerId !== null) {
    clearTimeout(pendingEndStopTimerId);
    pendingEndStopTimerId = null;
  }
  if (autoStopRef && autoStopRef.current !== null) {
    clearTimeout(autoStopRef.current);
    autoStopRef.current = null;
  }
}

export function schedulePendingEndStopTimer(
  delayMs: number,
  onAudibleEnd: () => void,
  autoStopRef?: { current: number | null }
): void {
  clearPendingEndStopTimer(autoStopRef);
  if (delayMs <= 8) {
    onAudibleEnd();
    return;
  }
  const id = setTimeout(() => {
    pendingEndStopTimerId = null;
    if (autoStopRef) autoStopRef.current = null;
    onAudibleEnd();
  }, Math.round(delayMs));
  pendingEndStopTimerId = id;
  if (autoStopRef) autoStopRef.current = id as unknown as number;
}
