/**
 * Registre léger de protection contre la fermeture/actualisation réelle de l'onglet.
 * Évite tout cycle d'import entre `useAutosaveSubscription`, `useUnsavedChangesTracker`,
 * les sauvegardes/bounces Cloud et la modale Cordel d'actualisation.
 */

export type AutosaveFlushHandler = () => Promise<void>;

let autosavePending = false;
let cloudSaveInFlightCount = 0;
let cloudBounceInFlightCount = 0;
let immediateAutosaveFlushHandler: AutosaveFlushHandler | null = null;

/**
 * Référence impérative permettant de désarmer `beforeunload` juste avant
 * un `window.location.reload()` explicitement confirmé par l'utilisateur.
 */
export const allowImmediateReloadRef: { current: boolean } = { current: false };

export function setAutosavePending(pending: boolean): void {
  autosavePending = pending;
}

export function isAutosavePending(): boolean {
  return autosavePending;
}

export function beginCloudSaveInFlight(): void {
  cloudSaveInFlightCount += 1;
}

export function endCloudSaveInFlight(): void {
  cloudSaveInFlightCount = Math.max(0, cloudSaveInFlightCount - 1);
}

export async function withCloudSaveInFlight<T>(task: () => Promise<T>): Promise<T> {
  beginCloudSaveInFlight();
  try {
    return await task();
  } finally {
    endCloudSaveInFlight();
  }
}

export function beginCloudBounceInFlight(): void {
  cloudBounceInFlightCount += 1;
}

export function endCloudBounceInFlight(): void {
  cloudBounceInFlightCount = Math.max(0, cloudBounceInFlightCount - 1);
}

export function registerImmediateAutosaveFlush(handler: AutosaveFlushHandler | null): void {
  immediateAutosaveFlushHandler = handler;
}

/** Force le flush synchrone/direct vers IndexedDB avant un rechargement explicite. */
export async function flushAutosaveBeforeReload(): Promise<void> {
  if (!immediateAutosaveFlushHandler) {
    autosavePending = false;
    return;
  }
  try {
    await immediateAutosaveFlushHandler();
  } finally {
    autosavePending = false;
  }
}

/**
 * Retourne `true` uniquement lorsqu'une fermeture d'onglet présente un risque réel de perte
 * non encore persistée : sauvegarde/bounce Cloud en vol, micro actif ou autosave IndexedDB
 * en attente de debounce/écriture.
 */
export function shouldBlockNativeBeforeUnload(isVocalRecordingActive: boolean): boolean {
  if (allowImmediateReloadRef.current) return false;
  return (
    isVocalRecordingActive ||
    cloudSaveInFlightCount > 0 ||
    cloudBounceInFlightCount > 0 ||
    autosavePending
  );
}

/** Réinitialise tous les compteurs (usage exclusif tests unitaires). */
export function resetUnloadProtectionForTests(): void {
  autosavePending = false;
  cloudSaveInFlightCount = 0;
  cloudBounceInFlightCount = 0;
  immediateAutosaveFlushHandler = null;
  allowImmediateReloadRef.current = false;
}
