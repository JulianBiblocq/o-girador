/**
 * offlineProgressHelper.ts — Progression temps réel OfflineAudioContext & micro-yields anti-gel (< 90 lignes).
 */

export type BounceProgressCallback = (pct: number, labelFr: string, labelPt: string) => void;

export function nowPerfMs(): number {
  return typeof performance !== 'undefined' && typeof performance.now === 'function'
    ? performance.now()
    : Date.now();
}

/**
 * Cède une frame réelle au navigateur lorsqu'il est au premier plan,
 * avec repli `setTimeout(0)` en onglet masqué ou environnement Node/Vitest.
 */
export function yieldBrowserFrame(): Promise<void> {
  if (
    typeof requestAnimationFrame === 'function' &&
    (typeof document === 'undefined' || document.visibilityState !== 'hidden')
  ) {
    return new Promise<void>((r) => {
      requestAnimationFrame(() => setTimeout(r, 0));
    });
  }
  return new Promise<void>((r) => setTimeout(r, 0));
}

export async function maybeYieldTimeSlice(
  lastYieldMsRef: { value: number },
  budgetMs = 30
): Promise<void> {
  if (nowPerfMs() - lastYieldMsRef.value >= budgetMs) {
    await yieldBrowserFrame();
    lastYieldMsRef.value = nowPerfMs();
  }
}

export async function renderOfflineContextWithProgress(params: {
  offlineCtx: OfflineAudioContext;
  totalDurationSec: number;
  pctStart: number;
  pctEnd: number;
  durationRatioStart?: number;
  durationRatioEnd?: number;
  onProgress?: BounceProgressCallback;
}): Promise<AudioBuffer> {
  const {
    offlineCtx,
    totalDurationSec,
    pctStart,
    pctEnd,
    durationRatioStart = 0,
    durationRatioEnd = 1,
    onProgress,
  } = params;

  const safeTotalSec = Math.max(1, Math.round(totalDurationSec));
  const denom = Math.max(0.1, totalDurationSec);

  const emitProgressTick = () => {
    if (!onProgress) return;
    const rawCurrent = Math.max(0, Number(offlineCtx.currentTime) || 0);
    const passRatio = Math.min(1, rawCurrent / denom);
    const pct = Math.round(pctStart + (pctEnd - pctStart) * passRatio);
    const overallRatio = Math.min(1, Math.max(0, durationRatioStart + (durationRatioEnd - durationRatioStart) * passRatio));
    const renderedSec = Math.min(safeTotalSec, Math.floor(overallRatio * safeTotalSec));
    onProgress(
      pct,
      `Mixage audio du morceau (${renderedSec} s / ${safeTotalSec} s)...`,
      `Mixagem de áudio da música (${renderedSec} s / ${safeTotalSec} s)...`
    );
  };

  emitProgressTick();
  const intervalId = setInterval(emitProgressTick, 120);
  try {
    return await offlineCtx.startRendering();
  } finally {
    clearInterval(intervalId);
  }
}
