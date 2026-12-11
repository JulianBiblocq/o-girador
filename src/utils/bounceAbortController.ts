/**
 * bounceAbortController.ts — Contrat typé d'interruption réactive du Bounce Cloud
 * distinguant l'annulation pure (`cancel-bounce`) du passage sans audio (`skip-audio`).
 */

export type BounceAbortReason = 'cancel-bounce' | 'skip-audio';

/** Erreur typée levée lors d'une interruption volontaire du rendu ou de l'upload Cloud. */
export class BounceAbortError extends Error {
  readonly reason: BounceAbortReason;
  readonly isBounceAbort = true;

  constructor(reason: BounceAbortReason) {
    super(`Bounce interrompu (${reason})`);
    this.name = 'BounceAbortError';
    this.reason = reason;
  }
}

/** Construit une instance `BounceAbortError` pour une intention donnée. */
export function createBounceAbortError(reason: BounceAbortReason): BounceAbortError {
  return new BounceAbortError(reason);
}

/** Résout l'intention d'interruption portée par un `AbortSignal` (défaut : `cancel-bounce`). */
export function resolveSignalAbortReason(signal?: AbortSignal): BounceAbortReason {
  return signal?.reason === 'skip-audio' ? 'skip-audio' : 'cancel-bounce';
}

/** Extrait la raison d'interruption typée si l'erreur provient d'un abort Bounce ou Storage. */
export function getBounceAbortReason(err: unknown): BounceAbortReason | null {
  if (!err) return null;
  if (err === 'skip-audio' || err === 'cancel-bounce') return err;
  if (err instanceof BounceAbortError) return err.reason;
  const anyErr = err as any;
  if (anyErr?.isBounceAbort === true || anyErr?.name === 'BounceAbortError') {
    return anyErr.reason === 'skip-audio' ? 'skip-audio' : 'cancel-bounce';
  }
  if (anyErr?.code === 'storage/canceled') {
    return 'cancel-bounce';
  }
  return null;
}

/** Indique si une erreur correspond à une interruption volontaire du Bounce Cloud. */
export function isBounceAbortError(err: unknown): boolean {
  return getBounceAbortReason(err) !== null;
}

/** Lève immédiatement `BounceAbortError` si le signal fourni est déjà annulé. */
export function throwIfBounceAborted(signal?: AbortSignal): void {
  if (signal?.aborted) {
    throw createBounceAbortError(resolveSignalAbortReason(signal));
  }
}
