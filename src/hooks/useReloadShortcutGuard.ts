/**
 * Interception clavier (`F5`, `Ctrl+R`, `Cmd+R`) avant le navigateur lorsque
 * l'atelier contient des modifications éditoriales non sauvegardées dans le Cloud.
 * Ouvre la modale 100 % Cordel `ReloadWorkshopCordelModal` à la place de la boîte native Chrome.
 */

import { useEffect } from 'react';
import { useAudioStore } from '../stores/useAudioStore';
import { useUnsavedChangesStore } from '../stores/useUnsavedChangesStore';
import { shouldBlockNativeBeforeUnload } from '../utils/unloadProtectionRegistry';

export interface ReloadShortcutDeps {
  canEdit?: boolean;
  evaluateDirty?: () => boolean;
  isReloadModalOpen?: boolean;
  openReloadModal?: () => void;
}

/** Retourne `true` si l'événement clavier correspond à `F5`, `Ctrl+R` ou `Cmd+R`. */
export function isBrowserReloadShortcut(e: Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'metaKey' | 'altKey'>): boolean {
  if (e.altKey) return false;
  if (e.key === 'F5') return true;
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'r') return true;
  return false;
}

/**
 * Intercepte synchronement `F5` / `Ctrl+R` / `Cmd+R` uniquement si l'utilisateur
 * est éditeur et que des modifications non enregistrées existent.
 * Retourne `true` si le raccourci a été intercepté.
 */
export function handleReloadShortcutKeyDown(
  e: KeyboardEvent,
  deps?: ReloadShortcutDeps
): boolean {
  if (!isBrowserReloadShortcut(e)) return false;

  const store = useUnsavedChangesStore.getState();
  const canEdit = deps?.canEdit ?? store.canEditActive;
  if (!canEdit) return false;

  const alreadyOpen = deps?.isReloadModalOpen ?? store.isReloadModalOpen;
  if (alreadyOpen) {
    e.preventDefault();
    e.stopPropagation();
    return true;
  }

  const dirty = deps?.evaluateDirty ? deps.evaluateDirty() : store.isDirty;
  if (!dirty) return false;

  e.preventDefault();
  e.stopPropagation();
  const openModal = deps?.openReloadModal ?? store.openReloadModal;
  openModal();
  return true;
}

/**
 * Hook monté une fois dans `useUnsavedChangesTracker` pour écouter `keydown` en phase capture
 * avant Chrome et avant les barrières d'input texte.
 */
export function useReloadShortcutGuard(
  canEditActive: boolean,
  evaluateDirty: () => boolean
): void {
  useEffect(() => {
    if (!canEditActive || typeof window === 'undefined') return;

    const onKeyDown = (e: KeyboardEvent) => {
      handleReloadShortcutKeyDown(e, {
        canEdit: canEditActive,
        evaluateDirty: () => {
          const dirty = evaluateDirty();
          useUnsavedChangesStore.getState().setDirty(dirty);
          return dirty;
        },
      });
    };

    window.addEventListener('keydown', onKeyDown, { capture: true });
    return () => window.removeEventListener('keydown', onKeyDown, { capture: true });
  }, [canEditActive, evaluateDirty]);
}

/**
 * N'arme le `beforeunload` navigateur que lorsqu'une perte réelle est possible
 * (sauvegarde/bounce Cloud en vol, micro actif ou autosave IndexedDB en attente).
 */
export function useNativeBeforeUnloadGuard(): void {
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      const recordingStatus = useAudioStore.getState().recordingStatus;
      const isVocalRecording = recordingStatus === 'recording' || recordingStatus === 'countdown';
      if (!shouldBlockNativeBeforeUnload(isVocalRecording)) return;
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, []);
}
