/**
 * Store Zustand autonome dédié à l'état de modifications non enregistrées.
 * Isolé de `useSequencerStore.ts` pour garantir zéro render thrashing.
 */

import { create } from 'zustand';

export interface LastUnsavedBackupMeta {
  title: string;
  totalMeasures: number;
  updatedAt: number;
}

export type PendingProtectedAction = () => void | Promise<void>;

export interface UnsavedChangesState {
  isDirty: boolean;
  baselineSignature: string | null;
  pendingAction: PendingProtectedAction | null;
  canEditActive: boolean;
  restoredUnsavedSession: boolean;
  lastBackupMeta: LastUnsavedBackupMeta | null;
  isReloadModalOpen: boolean;
  setCanEditActive: (canEdit: boolean) => void;
  setBaselineClean: (sig: string) => void;
  markRestoredUnsaved: () => void;
  markRestoredAsDirty: () => void;
  setLastBackupMeta: (meta: LastUnsavedBackupMeta | null) => void;
  markDirtyNow: () => void;
  setDirty: (dirty: boolean) => void;
  openInterception: (action: PendingProtectedAction) => void;
  confirmAndRunPending: () => Promise<void>;
  cancelPending: () => void;
  openReloadModal: () => void;
  closeReloadModal: () => void;
}

export const useUnsavedChangesStore = create<UnsavedChangesState>((set, get) => ({
  isDirty: false,
  baselineSignature: null,
  pendingAction: null,
  canEditActive: false,
  restoredUnsavedSession: false,
  lastBackupMeta: null,
  isReloadModalOpen: false,

  setCanEditActive: (canEdit) => {
    const state = get();
    if (!canEdit) {
      if (
        state.canEditActive ||
        state.isDirty ||
        state.pendingAction ||
        state.isReloadModalOpen ||
        state.lastBackupMeta !== null
      ) {
        set({
          canEditActive: false,
          isDirty: false,
          pendingAction: null,
          isReloadModalOpen: false,
          lastBackupMeta: null,
        });
      }
      return;
    }

    const nextDirty = state.restoredUnsavedSession ? true : state.isDirty;
    if (!state.canEditActive || nextDirty !== state.isDirty) {
      set({
        canEditActive: true,
        isDirty: nextDirty,
      });
    }
  },

  setBaselineClean: (sig) => {
    set({
      baselineSignature: sig,
      isDirty: false,
      restoredUnsavedSession: false,
    });
  },

  markRestoredUnsaved: () => {
    const canEdit = get().canEditActive;
    set({
      baselineSignature: null,
      restoredUnsavedSession: true,
      isDirty: canEdit,
    });
  },

  markRestoredAsDirty: () => {
    set({
      baselineSignature: '__restored_unsaved_backup__',
      restoredUnsavedSession: true,
      isDirty: true,
    });
  },

  setLastBackupMeta: (meta) => {
    set({ lastBackupMeta: meta });
  },

  markDirtyNow: () => {
    const state = get();
    if (!state.canEditActive) return;
    if (!state.isDirty) {
      set({ isDirty: true });
    }
  },

  setDirty: (dirty) => {
    const state = get();
    const effective = state.canEditActive ? dirty : false;
    if (effective !== state.isDirty) {
      set({ isDirty: effective });
    }
  },

  openInterception: (action) => {
    set({ pendingAction: action });
  },

  confirmAndRunPending: async () => {
    const action = get().pendingAction;
    set({
      isDirty: false,
      restoredUnsavedSession: false,
      pendingAction: null,
    });
    if (action) {
      await action();
    }
  },

  cancelPending: () => {
    set({ pendingAction: null });
  },

  openReloadModal: () => {
    set({ isReloadModalOpen: true });
  },

  closeReloadModal: () => {
    set({ isReloadModalOpen: false });
  },
}));
