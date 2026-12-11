/**
 * Filet de secours local IndexedDB (`last_unsaved_backup`) dans l'objectStore `autosave`.
 * Strictement isolé de la clé `'current'` et sans montée de version de `O GiradorDB`.
 */

import { AUTOSAVE_STORE_NAME, getDB } from '../services/db/indexedDbCore';
import { buildAutosavePayload } from '../hooks/app-audio/autosavePayloadBuilder';
import { useSequencerStore } from '../stores/useSequencerStore';
import { usePaperVigilanceStore, type VigilancePoint } from '../stores/usePaperVigilanceStore';
import { getActiveCloudPresetId } from './cloudPresetState';
import type { LastUnsavedBackupMeta } from '../stores/useUnsavedChangesStore';

export type { LastUnsavedBackupMeta };

export const LAST_UNSAVED_BACKUP_ID = 'last_unsaved_backup';

export interface LastUnsavedBackupRecord extends LastUnsavedBackupMeta {
  id: typeof LAST_UNSAVED_BACKUP_ID;
  activeCloudPresetId: string | null;
  vigilancePoints: VigilancePoint[];
  data: Record<string, any>;
}

/**
 * Résout un titre propre pour le filet de secours sans jamais injecter « Morceau Actif ».
 */
export function resolveUnsavedBackupTitle(
  toada?: string | null,
  fallbackTitle?: string | null
): string {
  const cleanToada = typeof toada === 'string' ? toada.trim() : '';
  if (cleanToada && cleanToada.toLowerCase() !== 'morceau actif') {
    return cleanToada;
  }

  const cleanFallback = typeof fallbackTitle === 'string' ? fallbackTitle.trim() : '';
  if (cleanFallback && cleanFallback.toLowerCase() !== 'morceau actif') {
    return cleanFallback;
  }

  return '';
}

/**
 * Extrait uniquement la métadonnée légère affichée par le bandeau de récupération.
 */
export function toLastUnsavedBackupMeta(
  record: LastUnsavedBackupRecord | null
): LastUnsavedBackupMeta | null {
  if (!record || !record.data) return null;
  return {
    title: record.title || '',
    totalMeasures: Number(record.totalMeasures) || 8,
    updatedAt: Number(record.updatedAt) || Date.now(),
  };
}

/**
 * Construit l'enregistrement complet de secours à partir de l'état courant des stores.
 */
export function buildLastUnsavedBackupRecord(
  fallbackTitle?: string,
  audioCtx?: any
): LastUnsavedBackupRecord | null {
  const payload = buildAutosavePayload(audioCtx);
  if (!payload) return null;

  const state = useSequencerStore.getState();
  const rawPoints = usePaperVigilanceStore.getState().points;
  const vigilancePoints = Array.isArray(rawPoints)
    ? rawPoints.map((pt) => ({ ...pt }))
    : [];

  const activeCloudPresetId =
    getActiveCloudPresetId() ?? (state.metadata as any)?.morceauId ?? null;

  const title = resolveUnsavedBackupTitle(state.metadata?.toada, fallbackTitle);
  const totalMeasures = Number(state.totalMeasures) || Number(payload.totalMeasures) || 8;

  return {
    id: LAST_UNSAVED_BACKUP_ID,
    title,
    activeCloudPresetId,
    vigilancePoints,
    totalMeasures,
    updatedAt: Date.now(),
    data: payload,
  };
}

/**
 * Sauvegarde silencieusement l'état courant comme dernier brouillon ignoré dans IndexedDB.
 */
export async function saveLastUnsavedBackupFromCurrentState(
  fallbackTitle?: string,
  audioCtx?: any
): Promise<LastUnsavedBackupMeta | null> {
  try {
    const record = buildLastUnsavedBackupRecord(fallbackTitle, audioCtx);
    if (!record) return null;

    const db = await getDB();
    return await new Promise<LastUnsavedBackupMeta | null>((resolve) => {
      const tx = db.transaction(AUTOSAVE_STORE_NAME, 'readwrite');
      const store = tx.objectStore(AUTOSAVE_STORE_NAME);
      store.put(record);

      tx.oncomplete = () => resolve(toLastUnsavedBackupMeta(record));
      tx.onerror = () => resolve(null);
      tx.onabort = () => resolve(null);
    });
  } catch {
    return null;
  }
}

/**
 * Lit l'éventuel brouillon ignoré stocké sous `'last_unsaved_backup'` dans IndexedDB.
 */
export async function getLastUnsavedBackup(): Promise<LastUnsavedBackupRecord | null> {
  try {
    const db = await getDB();
    return await new Promise<LastUnsavedBackupRecord | null>((resolve) => {
      const tx = db.transaction(AUTOSAVE_STORE_NAME, 'readonly');
      const store = tx.objectStore(AUTOSAVE_STORE_NAME);
      const req = store.get(LAST_UNSAVED_BACKUP_ID);

      req.onsuccess = () => {
        const res = req.result as LastUnsavedBackupRecord | undefined;
        resolve(res && res.data ? res : null);
      };
      req.onerror = () => resolve(null);
      tx.onerror = () => resolve(null);
      tx.onabort = () => resolve(null);
    });
  } catch {
    return null;
  }
}

/**
 * Supprime le filet de secours `'last_unsaved_backup'` sans affecter `'current'`.
 */
export async function clearLastUnsavedBackup(): Promise<void> {
  try {
    const db = await getDB();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(AUTOSAVE_STORE_NAME, 'readwrite');
      const store = tx.objectStore(AUTOSAVE_STORE_NAME);
      store.delete(LAST_UNSAVED_BACKUP_ID);

      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    });
  } catch {
    // Stockage navigateur indisponible ou verrouillé : échec silencieux.
  }
}
