/**
 * Hook de sauvegarde Cloud JSON éclair (`generateAudio: false`) depuis la modale d'interception.
 * Préserve l'upload éventuel des clips vocaux individuels sans jamais lancer de mixage WAV 48 kHz.
 */

import { useEffect, useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useAuth } from '../../contexts/AuthContext';
import { useAudio } from '../../contexts/AudioContext';
import { useSequencer } from '../../contexts/SequencerContext';
import { useSequencerStore } from '../../stores/useSequencerStore';
import { useUnsavedChangesStore } from '../../stores/useUnsavedChangesStore';
import { useCloudPresets, normalizePresetName } from '../queries/useCloudPresets';
import { getActiveCloudPresetId } from '../../utils/cloudPresetState';
import {
  canMutatePreset,
  findMestrePresetNameConflict,
  isMestreOrAdminProfile,
  OFFICIAL_MESTRE_UID,
} from '../../utils/presetPermissions';
import { isLegacySamambaiaGroup } from '../../utils/tenantGroupHelpers';
import { resolveUserAccessPolicy } from '../../utils/userAccessPolicy';
import { tUnsaved } from '../../i18n/unsavedChangesTranslations';
import { executeQuickInterceptCloudSave } from './quickInterceptSaveAction';
import { saveLastUnsavedBackupFromCurrentState } from '../../utils/unsavedBackupIdb';

export function useQuickInterceptSave() {
  const { currentUser, userProfile, isAdmin } = useAuth();
  const audio = useAudio();
  const sequencer = useSequencer();
  const queryClient = useQueryClient();

  const pendingAction = useUnsavedChangesStore((s) => s.pendingAction);
  const confirmAndRunPending = useUnsavedChangesStore((s) => s.confirmAndRunPending);
  const cancelPending = useUnsavedChangesStore((s) => s.cancelPending);

  const lang = (sequencer.lang || 'fr') as 'fr' | 'pt';
  const effectiveUid = userProfile?.uid || currentUser?.uid || null;
  const policy = resolveUserAccessPolicy(userProfile, { hasAuthUser: Boolean(effectiveUid), isAdminFlag: isAdmin });
  const isMestre = isMestreOrAdminProfile(userProfile);

  const rawGroupId = (userProfile?.groupId || '').trim();
  const isSamambaia = isLegacySamambaiaGroup(rawGroupId);
  const effectiveMestreId = policy.canPublishToGroup
    ? (isMestre ? userProfile?.uid : (userProfile?.mestreId || (isSamambaia ? OFFICIAL_MESTRE_UID : null)))
    : null;
  const effectiveGroupId = policy.canPublishToGroup && rawGroupId
    ? (isSamambaia ? 'samambaia' : rawGroupId.toLowerCase())
    : undefined;

  const { data: cloudPresets = [] } = useCloudPresets({
    userUid: effectiveUid,
    userRole: policy.isSuperAdmin ? 'admin' : (userProfile?.role || 'visiteur'),
    mestreId: effectiveMestreId || null,
    groupId: rawGroupId || null,
    groupName: userProfile?.groupName || null,
    canWriteSequenciador: userProfile?.canWriteSequenciador,
  });

  const loadedMorceauId = pendingAction ? getActiveCloudPresetId() : null;
  const activePreset = useMemo(
    () => (loadedMorceauId ? cloudPresets.find((p) => p.id === loadedMorceauId) ?? null : null),
    [cloudPresets, loadedMorceauId]
  );
  const canMutateActive = Boolean(activePreset && canMutatePreset(activePreset, userProfile));

  const [title, setTitle] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [isDiscarding, setIsDiscarding] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  useEffect(() => {
    if (!pendingAction) return;
    setSaveError(null);
    setIsSaving(false);
    setIsDiscarding(false);
    if (canMutateActive && activePreset) {
      setTitle(activePreset.name || '');
      return;
    }
    if (activePreset && !canMutateActive) {
      setTitle('');
      return;
    }
    const draftTitle = (useSequencerStore.getState().metadata?.toada || '').trim();
    const conflict = draftTitle
      ? findMestrePresetNameConflict(cloudPresets, draftTitle, userProfile, effectiveMestreId, effectiveGroupId)
      : null;
    setTitle(conflict ? '' : draftTitle);
  }, [pendingAction, canMutateActive, activePreset, cloudPresets, userProfile, effectiveMestreId, effectiveGroupId]);

  const isUpdateInPlace = Boolean(
    canMutateActive && activePreset && normalizePresetName(title) === normalizePresetName(activePreset.name)
  );
  const hasMestreNameConflict = Boolean(
    !isMestre &&
    title.trim() &&
    findMestrePresetNameConflict(cloudPresets, title, userProfile, effectiveMestreId, effectiveGroupId)
  );

  const handleQuickSave = async () => {
    const presetName = title.trim();
    if (!presetName || hasMestreNameConflict || isSaving) return;
    if (!effectiveUid || !userProfile) {
      useSequencerStore.getState().openVisitorAuthModal('save_cloud');
      return;
    }
    if (policy.isTrialExpired) {
      useSequencerStore.getState().openSubscriptionModal('trial_expired');
      return;
    }

    setIsSaving(true);
    setSaveError(null);
    try {
      const outcome = await executeQuickInterceptCloudSave({
        presetName, lang, userProfile, policy, isMestre,
        effectiveMestreId, effectiveGroupId, activePreset, loadedMorceauId,
        isUpdateInPlace, cloudPresets, audio, sequencer, queryClient,
      });
      if (!outcome.ok) {
        setSaveError(outcome.errorMessage || tUnsaved(lang, 'saveGenericError'));
        return;
      }
      await confirmAndRunPending();
    } catch (err: any) {
      console.error('[useQuickInterceptSave] Échec sauvegarde JSON éclair :', err);
      setSaveError(err?.message || tUnsaved(lang, 'saveGenericError'));
    } finally {
      setIsSaving(false);
    }
  };

  const handleDiscardAndContinue = async () => {
    if (isSaving || isDiscarding) return;
    setIsDiscarding(true);
    try {
      const meta = await saveLastUnsavedBackupFromCurrentState(activePreset?.name, audio);
      if (meta) {
        useUnsavedChangesStore.getState().setLastBackupMeta(meta);
      }
    } finally {
      setIsDiscarding(false);
    }
    await confirmAndRunPending();
  };

  return {
    lang, isOpen: Boolean(pendingAction), title, setTitle, isSaving, isDiscarding, saveError,
    activePreset, canMutateActive, isUpdateInPlace, hasMestreNameConflict,
    handleQuickSave, handleDiscardAndContinue, handleCancel: cancelPending,
  };
}
