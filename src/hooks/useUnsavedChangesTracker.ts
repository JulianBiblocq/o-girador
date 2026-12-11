/**
 * Suivi impératif des modifications éditoriales non enregistrées et garde synchrone anti-course.
 * Zéro sérialisation pendant la lecture audio ; déclenche `beforeunload` uniquement pour les éditeurs.
 */

import { useEffect, useRef } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { useSequencerStore } from '../stores/useSequencerStore';
import { useAudioStore } from '../stores/useAudioStore';
import { useTransportStore } from '../stores/useTransportStore';
import {
  canUserEditSequenciador,
  computeEditorialDirtySignature,
} from '../utils/editorialDirtySignature';
import {
  PendingProtectedAction,
  useUnsavedChangesStore,
} from '../stores/useUnsavedChangesStore';
import { getLastUnsavedBackup, toLastUnsavedBackupMeta } from '../utils/unsavedBackupIdb';

function evaluateDirtySynchronously(effectiveCanEdit?: boolean): boolean {
  const store = useUnsavedChangesStore.getState();
  if (!(effectiveCanEdit ?? store.canEditActive)) return false;
  if (store.restoredUnsavedSession && store.baselineSignature === null) {
    return true;
  }
  if (store.baselineSignature !== null) {
    return computeEditorialDirtySignature() !== store.baselineSignature;
  }
  return store.isDirty;
}

/**
 * Protège une action destructrice ou de navigation.
 * Si l'utilisateur peut éditer et possède des modifications non enregistrées
 * (évaluées synchronement à l'instant du clic), ouvre la modale Cordel d'interception.
 */
export function requestProtectedAction(
  canEdit: boolean | undefined,
  action: PendingProtectedAction
): void {
  const store = useUnsavedChangesStore.getState();
  const effectiveCanEdit = canEdit ?? store.canEditActive;
  if (!effectiveCanEdit) {
    void action();
    return;
  }

  const dirty = evaluateDirtySynchronously(effectiveCanEdit);
  store.setDirty(dirty);
  if (dirty) {
    store.openInterception(action);
    return;
  }
  void action();
}

/**
 * Hook monté une fois dans le cycle audio principal (`useAppAudio`) pour suivre
 * l'état éditorial sans re-render inutile et protéger la fermeture d'onglet.
 */
export function useUnsavedChangesTracker(audio: {
  isLoading?: boolean;
  isPresetLoading?: boolean;
}): void {
  const { userProfile } = useAuth();
  const canEdit = canUserEditSequenciador(userProfile);
  const canEditActive = useUnsavedChangesStore((s) => s.canEditActive);
  const setCanEditActive = useUnsavedChangesStore((s) => s.setCanEditActive);
  const pendingCheckRef = useRef(false);

  useEffect(() => {
    setCanEditActive(canEdit);
    if (!canEdit) return;
    let active = true;
    void getLastUnsavedBackup().then((record) => {
      if (active) {
        useUnsavedChangesStore.getState().setLastBackupMeta(toLastUnsavedBackupMeta(record));
      }
    });
    return () => {
      active = false;
    };
  }, [canEdit, setCanEditActive]);

  useEffect(() => {
    if (!canEdit || audio.isLoading || audio.isPresetLoading) return;

    const currentStore = useUnsavedChangesStore.getState();
    const seqTracks = useSequencerStore.getState().tracks;
    if (
      currentStore.baselineSignature === null &&
      !currentStore.restoredUnsavedSession &&
      Array.isArray(seqTracks) &&
      seqTracks.length > 0
    ) {
      currentStore.setBaselineClean(computeEditorialDirtySignature());
    }

    let timeoutId: ReturnType<typeof setTimeout> | undefined;

    const runSignatureEvaluation = () => {
      const storeState = useUnsavedChangesStore.getState();
      if (!storeState.canEditActive) return;
      if (storeState.restoredUnsavedSession && storeState.baselineSignature === null) {
        storeState.setDirty(true);
        return;
      }
      if (storeState.baselineSignature === null) return;
      const currentSig = computeEditorialDirtySignature();
      storeState.setDirty(currentSig !== storeState.baselineSignature);
    };

    const scheduleEvaluation = () => {
      if (timeoutId) clearTimeout(timeoutId);
      if (useSequencerStore.getState().isPlaying) {
        pendingCheckRef.current = true;
        return;
      }
      timeoutId = setTimeout(() => {
        if (useSequencerStore.getState().isPlaying) {
          pendingCheckRef.current = true;
          return;
        }
        if (typeof window !== 'undefined' && 'requestIdleCallback' in window) {
          (window as any).requestIdleCallback(() => {
            if (useSequencerStore.getState().isPlaying) {
              pendingCheckRef.current = true;
              return;
            }
            runSignatureEvaluation();
          }, { timeout: 600 });
        } else {
          runSignatureEvaluation();
        }
      }, 400);
    };

    const unsubSeq = useSequencerStore.subscribe((state, prevState) => {
      if (state.isPlaying) {
        pendingCheckRef.current = true;
        if (timeoutId) clearTimeout(timeoutId);
        return;
      }
      if (prevState?.isPlaying && pendingCheckRef.current) {
        pendingCheckRef.current = false;
        if (timeoutId) clearTimeout(timeoutId);
        runSignatureEvaluation();
        return;
      }
      scheduleEvaluation();
    });

    const unsubAudio = useAudioStore.subscribe((state, prevState) => {
      if (state.vocalPreset !== prevState?.vocalPreset) {
        scheduleEvaluation();
      }
    });

    const unsubTransport = useTransportStore.subscribe((state, prevState) => {
      if (state.globalSwing !== prevState?.globalSwing) {
        scheduleEvaluation();
      }
    });

    return () => {
      if (timeoutId) clearTimeout(timeoutId);
      unsubSeq();
      unsubAudio();
      unsubTransport();
    };
  }, [canEdit, audio.isLoading, audio.isPresetLoading]);

  useEffect(() => {
    if (!canEditActive || typeof window === 'undefined') return;
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      const dirty = evaluateDirtySynchronously();
      if (!dirty) return;
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [canEditActive]);
}
