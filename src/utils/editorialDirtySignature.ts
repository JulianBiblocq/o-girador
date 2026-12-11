/**
 * Empreinte éditoriale pure de la partition et du mixage sauvegardables.
 * Exclut formellement les états volatils de lecture, boucles d'écoute et pliage UI.
 */

import { useSequencerStore } from '../stores/useSequencerStore';
import { useAudioStore } from '../stores/useAudioStore';
import { useTransportStore } from '../stores/useTransportStore';
import { isMestreOrAdminProfile, PresetPermissionProfile } from './presetPermissions';
import {
  computeEditorialDirtySignatureFromSnapshot,
  markEditorialBaselineCleanFromSnapshot,
  type EditorialDirtySnapshot,
} from './editorialDirtySnapshot';

export {
  computeEditorialDirtySignatureFromSnapshot,
  markEditorialBaselineCleanFromSnapshot,
  type EditorialDirtySnapshot,
};

/**
 * Détermine si un profil dispose du droit d'édition sur Sequenciador
 * (Mestre, Admin ou membre habilité `canWriteSequenciador`).
 * N'utilise jamais `useAuth().isAdmin` pour éviter toute confusion de rôle.
 */
export function canUserEditSequenciador(
  userProfile: PresetPermissionProfile | null | undefined
): boolean {
  if (!userProfile) return false;
  const isMestre = isMestreOrAdminProfile(userProfile);
  return Boolean(isMestre || userProfile.canWriteSequenciador);
}

/**
 * Calcule l'empreinte éditoriale courante depuis les stores Zustand actifs.
 */
export function computeEditorialDirtySignature(): string {
  return computeEditorialDirtySignatureFromSnapshot({
    sequencer: useSequencerStore.getState(),
    audio: useAudioStore.getState(),
    transport: useTransportStore.getState(),
  });
}

/**
 * Pose ou réinitialise la référence éditoriale propre à partir des stores actifs.
 */
export function markEditorialBaselineClean(): void {
  markEditorialBaselineCleanFromSnapshot(
    useSequencerStore.getState(),
    useAudioStore.getState(),
    useTransportStore.getState()
  );
}
