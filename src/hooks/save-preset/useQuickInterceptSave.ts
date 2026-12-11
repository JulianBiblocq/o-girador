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
import { getActiveCloudPresetId, getLoadedCloudPresetAnchor } from '../../utils/cloudPresetState';
import {
  canMutatePreset,
  findMestrePresetNameConflict,
} from '../../utils/presetPermissions';
import {
  hasEditedToadaDivergedFromActivePreset,
  isPresetLockedOrSanctuarized,
  resolveInitialSaveName,
} from '../../utils/presetTargetIntegrity';
import { tUnsaved } from '../../i18n/unsavedChangesTranslations';
import { executeQuickInterceptCloudSave } from './quickInterceptSaveAction';
import { resolveSaveModalContext } from './resolveSaveModalContext';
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
  const {
    effectiveUid,
    policy,
    isMestreRole: isMestre,
    effectiveMestreId,
    effectiveGroupId,
    cloudPresetsQueryParams,
  } = resolveSaveModalContext(userProfile, currentUser, isAdmin);

  const { data: cloudPresets = [] } = useCloudPresets(cloudPresetsQueryParams);

  const loadedMorceauId = pendingAction ? getActiveCloudPresetId() : null;
  const loadedAnchor = pendingAction ? getLoadedCloudPresetAnchor() : null;
  const rawActivePreset = useMemo(
    () => (loadedMorceauId ? cloudPresets.find((p) => p.id === loadedMorceauId) ?? null : null),
    [cloudPresets, loadedMorceauId]
  );
  const storeToadaTitle = pendingAction ? (useSequencerStore.getState().metadata?.toada || '').trim() : '';
  const isTitleDivergentFromActive = useMemo(
    () => hasEditedToadaDivergedFromActivePreset(storeToadaTitle, rawActivePreset, loadedAnchor, cloudPresets),
    [storeToadaTitle, rawActivePreset, loadedAnchor, cloudPresets]
  );
  const activePreset = isTitleDivergentFromActive ? null : rawActivePreset;
  const effectiveLoadedMorceauId = isTitleDivergentFromActive ? null : loadedMorceauId;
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
    const currentToada = (useSequencerStore.getState().metadata?.toada || '').trim();
    if (rawActivePreset && !canMutatePreset(rawActivePreset, userProfile) && !isTitleDivergentFromActive) {
      setTitle('');
      return;
    }
    const { initialName } = resolveInitialSaveName({
      metadataToada: currentToada,
      activePreset: rawActivePreset,
      loadedAnchor,
      catalog: cloudPresets,
    });
    const conflict = !isMestre && initialName
      ? findMestrePresetNameConflict(cloudPresets, initialName, userProfile, effectiveMestreId, effectiveGroupId)
      : null;
    setTitle(conflict ? '' : initialName);
  }, [pendingAction, rawActivePreset, isTitleDivergentFromActive, loadedAnchor, cloudPresets, userProfile, isMestre, effectiveMestreId, effectiveGroupId]);

  const matchedLockedPreset = useMemo(() => {
    const normTitle = normalizePresetName(title);
    if (activePreset && isPresetLockedOrSanctuarized(activePreset) && normTitle === normalizePresetName(activePreset.name)) {
      return activePreset;
    }
    if (!normTitle) return null;
    return cloudPresets.find((p) => isPresetLockedOrSanctuarized(p) && normalizePresetName(p.name) === normTitle) ?? null;
  }, [activePreset, cloudPresets, title]);

  const requiresFullSaveModal = Boolean(matchedLockedPreset);
  const isUpdateInPlace = Boolean(
    !requiresFullSaveModal &&
    canMutateActive &&
    activePreset &&
    normalizePresetName(title) === normalizePresetName(activePreset.name)
  );
  const hasMestreNameConflict = Boolean(
    !isMestre &&
    title.trim() &&
    findMestrePresetNameConflict(cloudPresets, title, userProfile, effectiveMestreId, effectiveGroupId)
  );

  const handleOpenFullSaveModal = () => {
    cancelPending();
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('open-save-modal'));
    }
  };

  const handleQuickSave = async () => {
    if (requiresFullSaveModal) {
      handleOpenFullSaveModal();
      return;
    }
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
        effectiveMestreId, effectiveGroupId, activePreset, loadedMorceauId: effectiveLoadedMorceauId,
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
    isTitleDivergentFromActive, matchedLockedPreset, requiresFullSaveModal,
    handleQuickSave, handleOpenFullSaveModal, handleDiscardAndContinue, handleCancel: cancelPending,
  };
}
