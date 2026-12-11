/**
 * offlineProgressHelper.ts — Progression temps réel OfflineAudioContext,
 * micro-yields anti-gel (< 30 ms) et course d'annulation immédiate via `AbortSignal`.
 */
import {
  createBounceAbortError,
  resolveSignalAbortReason,
  throwIfBounceAborted,
} from '../bounceAbortController';

export type BounceProgressCallback = (pct: number, labelFr: string, labelPt: string) => void;

/** Horloge monotone en millisecondes pour le découpage coopératif du Main Thread. */
export function nowPerfMs(): number {
  return typeof performance !== 'undefined' && typeof performance.now === 'function'
    ? performance.now()
    : Date.now();
}

let yieldChannel: MessageChannel | null = null;
const yieldCallbacks: Array<() => void> = [];
let yieldFlushScheduled = false;

function getOrCreateYieldChannel(): MessageChannel | null {
  if (yieldChannel) return yieldChannel;
  if (typeof MessageChannel === 'undefined') return null;
  yieldChannel = new MessageChannel();
  yieldChannel.port1.onmessage = () => {
    const batch = yieldCallbacks.splice(0, yieldCallbacks.length);
    yieldFlushScheduled = false;
    if (yieldCallbacks.length === 0) {
      (yieldChannel?.port1 as any)?.unref?.();
    }
    for (let i = 0; i < batch.length; i++) {
      batch[i]();
    }
  };
  (yieldChannel.port1 as any).unref?.();
  (yieldChannel.port2 as any).unref?.();
  return yieldChannel;
}

/**
 * Cède une macrotask sans dépendre de `requestAnimationFrame` ni subir
 * le bridage à 1 000 ms de `setTimeout` lorsque l'onglet passe en arrière-plan.
 */
export function yieldBrowserFrame(): Promise<void> {
  const channel = getOrCreateYieldChannel();
  if (channel) {
    return new Promise<void>((resolve) => {
      yieldCallbacks.push(resolve);
      if (!yieldFlushScheduled) {
        yieldFlushScheduled = true;
        (channel.port1 as any).ref?.();
        channel.port2.postMessage(null);
      }
    });
  }
  return new Promise<void>((resolve) => setTimeout(resolve, 0));
}

/** Cède le Main Thread si le budget temps est atteint et vérifie l'annulation avant/après. */
export async function maybeYieldTimeSlice(
  lastYieldMsRef: { value: number },
  budgetMs = 32,
  signal?: AbortSignal
): Promise<void> {
  throwIfBounceAborted(signal);
  if (nowPerfMs() - lastYieldMsRef.value >= budgetMs) {
    await yieldBrowserFrame();
    throwIfBounceAborted(signal);
    lastYieldMsRef.value = nowPerfMs();
  }
}

/**
 * Exécute `offlineCtx.startRendering()` avec suivi de progression temps réel
 * et interruption immédiate via `Promise.race` si `signal` est déclenché.
 */
export async function renderOfflineContextWithProgress(params: {
  offlineCtx: OfflineAudioContext;
  totalDurationSec: number;
  pctStart: number;
  pctEnd: number;
  durationRatioStart?: number;
  durationRatioEnd?: number;
  onProgress?: BounceProgressCallback;
  signal?: AbortSignal;
}): Promise<AudioBuffer> {
  const {
    offlineCtx,
    totalDurationSec,
    pctStart,
    pctEnd,
    durationRatioStart = 0,
    durationRatioEnd = 1,
    onProgress,
    signal,
  } = params;

  throwIfBounceAborted(signal);
  const safeTotalSec = Math.max(1, Math.round(totalDurationSec));
  const denom = Math.max(0.1, totalDurationSec);

  const emitProgressTick = () => {
    if (!onProgress || signal?.aborted) return;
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

  const emitFinalTick = () => {
    if (!onProgress || signal?.aborted) return;
    const finalSec = Math.min(safeTotalSec, Math.round(Math.min(1, Math.max(0, durationRatioEnd)) * safeTotalSec));
    onProgress(
      pctEnd,
      `Mixage audio du morceau (${finalSec} s / ${safeTotalSec} s)...`,
      `Mixagem de áudio da música (${finalSec} s / ${safeTotalSec} s)...`
    );
  };

  emitProgressTick();
  const intervalId = setInterval(emitProgressTick, 120);
  const renderPromise = offlineCtx.startRendering();

  if (!signal) {
    try {
      const result = await renderPromise;
      clearInterval(intervalId);
      emitFinalTick();
      return result;
    } finally {
      clearInterval(intervalId);
    }
  }

  let onAbort!: () => void;
  const abortPromise = new Promise<never>((_, reject) => {
    onAbort = () => {
      clearInterval(intervalId);
      renderPromise.catch(() => {});
      reject(createBounceAbortError(resolveSignalAbortReason(signal)));
    };
    signal.addEventListener('abort', onAbort, { once: true });
  });

  try {
    const result = await Promise.race([renderPromise, abortPromise]);
    clearInterval(intervalId);
    emitFinalTick();
    return result;
  } finally {
    clearInterval(intervalId);
    signal.removeEventListener('abort', onAbort);
  }
}
