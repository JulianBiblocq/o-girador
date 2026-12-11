import { useState, useEffect, useRef, useCallback } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { useSequencer } from '../contexts/SequencerContext';
import { CatalogVisibility, Preset } from '../types';
import { useCloudAudioBounce } from './useCloudAudioBounce';
import { useQueryClient } from '@tanstack/react-query';
import { useSequencerStore } from '../stores/useSequencerStore';
import { useCloudPresets } from './queries/useCloudPresets';
import { useMatchedPresetFinder } from './save-preset/useMatchedPresetFinder';
import { executeSavePresetToCloud } from './save-preset/usePresetCloudSaverAction';
import { getActiveCloudPresetId, getLoadedCloudPresetAnchor } from '../utils/cloudPresetState';
import { isBounceAbortError } from '../utils/bounceAbortController';
import { resolveInitialSaveName } from '../utils/presetTargetIntegrity';
import { resolveSaveModalContext } from './save-preset/resolveSaveModalContext';
import { beginCloudSaveInFlight, endCloudSaveInFlight } from '../utils/unloadProtectionRegistry';

interface UseSavePresetOptions {
  presetData: Preset;
  defaultName: string;
  onClose: () => void;
  lang: 'fr' | 'pt';
}

/** Gère l'état, l'exécution et l'interruption réactive de la modale SavePresetModal. */
export function useSavePresetToCloud({ presetData, defaultName, onClose, lang }: UseSavePresetOptions) {
  const { currentUser, userProfile, isAdmin } = useAuth();
  const sequencer = useSequencer();
  const queryClient = useQueryClient();

  const {
    effectiveUid, policy, isMestre, canPublishToGroup, isSuperAdmin,
    groupDisplayName, effectiveMestreId, effectiveGroupId, cloudPresetsQueryParams,
  } = resolveSaveModalContext(userProfile, currentUser, isAdmin);

  const [name, setNameState] = useState(() => (presetData?.metadata?.toada || defaultName || '').trim());
  const [visibility, setVisibility] = useState<CatalogVisibility>(canPublishToGroup ? 'mestre_group' : 'private');
  const [isSaving, setIsSaving] = useState(false);
  const [isSkippingAudio, setIsSkippingAudio] = useState(false);
  const [bounceAbortNotice, setBounceAbortNotice] = useState<string | null>(null);
  const [autoGenerateAudio, setAutoGenerateAudio] = useState(false);
  const [isDraft, setIsDraft] = useState<boolean>(() => Boolean((presetData as any)?.isDraft ?? false));
  const [isShowcase, setIsShowcase] = useState<boolean>(() => Boolean((presetData as any)?.isShowcase ?? false));
  const [keepInGroup, setKeepInGroup] = useState<boolean>(false);
  const [isLockedUpdateUnlocked, setIsLockedUpdateUnlocked] = useState<boolean>(false);
  const hasUserEditedNameRef = useRef(false);
  const bounceAbortRef = useRef<AbortController | null>(null);
  const setName = useCallback((v: string) => {
    hasUserEditedNameRef.current = true;
    setNameState(v);
  }, []);

  useEffect(() => {
    setVisibility(canPublishToGroup ? 'mestre_group' : 'private');
  }, [canPublishToGroup]);

  const { genererEtUploaderPresetCloudBounce, isBouncingCloud, progress, stepLabel, setStage, setProgress } = useCloudAudioBounce();
  const { data: cloudPresets = [] } = useCloudPresets(cloudPresetsQueryParams);

  const loadedMorceauId = getActiveCloudPresetId(presetData);
  const loadedAnchor = getLoadedCloudPresetAnchor();
  const metadataToada = presetData?.metadata?.toada || '';
  const finder = useMatchedPresetFinder({
    cloudPresets, name, loadedMorceauId, metadataToada, loadedAnchor, userProfile, effectiveMestreId, effectiveGroupId, isAdmin,
  });

  useEffect(() => {
    if (hasUserEditedNameRef.current) return;
    const { initialName } = resolveInitialSaveName({
      metadataToada, defaultName, activePreset: finder.activePreset, loadedAnchor, catalog: cloudPresets,
    });
    if (initialName && initialName !== name) setNameState(initialName);
  }, [finder.activePreset, cloudPresets, metadataToada, defaultName, loadedAnchor, name]);

  useEffect(() => {
    setIsLockedUpdateUnlocked(false);
  }, [finder.matchedPreset?.id]);

  useEffect(() => {
    if (finder.matchedPreset) {
      if (finder.matchedPreset.isDraft !== undefined) setIsDraft(Boolean(finder.matchedPreset.isDraft));
      setIsShowcase(Boolean(finder.matchedPreset.isShowcase));
      setKeepInGroup(Boolean(finder.matchedPreset.isShowcase && finder.matchedPreset.groupId));
    }
  }, [finder.matchedPreset]);

  const ownedPrivateCount = cloudPresets.filter(
    (p) => Boolean(effectiveUid) && p.ownerId === effectiveUid && p.visibility === 'private' && !p.groupId
  ).length;

  const handleSave = async (options?: { forceNew?: boolean }) => {
    if (!name.trim() || finder.hasMestreNameConflict) return;
    if (!effectiveUid || !userProfile) {
      useSequencerStore.getState().openVisitorAuthModal('save_cloud');
      return;
    }
    if (policy.isTrialExpired) {
      onClose();
      useSequencerStore.getState().openSubscriptionModal('trial_expired');
      return;
    }

    const controller = new AbortController();
    bounceAbortRef.current = controller;
    setBounceAbortNotice(null);
    setIsSkippingAudio(false);
    setIsSaving(true);
    setProgress(0);
    beginCloudSaveInFlight();
    try {
      const effectiveOptions = finder.isForeignActivePreset ? { ...options, forceNew: true } : options;
      const outcome = await executeSavePresetToCloud({
        name, presetData, userProfile, isAdmin, isMestre, visibility, isDraft,
        isShowcase: isSuperAdmin ? isShowcase : false, keepInGroup,
        effectiveMestreId, effectiveGroupId, matchedPreset: finder.matchedPreset, loadedMorceauId,
        cloudPresets, autoGenerateAudio, genererEtUploaderPresetCloudBounce,
        bounceAbortSignal: controller.signal, setStage,
        lang, sequencer, queryClient, onClose, explicitUnlockConfirmed: isLockedUpdateUnlocked, options: effectiveOptions,
      });
      if (outcome === 'cancelled-bounce') {
        setProgress(0);
        setStage(0, '', '');
        setBounceAbortNotice(
          lang === 'fr'
            ? "Mixage audio interrompu. La partition a été conservée ; vous pouvez décocher « Générer l'audio » ou fermer."
            : 'Mixagem de áudio interrompida. A partitura foi mantida; você pode desmarcar « Gerar áudio » ou fechar.'
        );
      }
    } catch (err: any) {
      if (!isBounceAbortError(err)) {
        console.error(err);
        await sequencer.alertAsync((lang === 'fr' ? 'Erreur lors de la sauvegarde : ' : 'Erro ao salvar : ') + (err.message || String(err)));
      }
    } finally {
      endCloudSaveInFlight();
      bounceAbortRef.current = null;
      setIsSkippingAudio(false);
      setIsSaving(false);
    }
  };

  const handleSkipAudioAndFinish = useCallback(() => {
    if (!bounceAbortRef.current || isSkippingAudio) return;
    setIsSkippingAudio(true);
    setStage(82, 'Finalisation de la partition sans mix audio...', 'Finalizando partitura sem mix de áudio...');
    bounceAbortRef.current.abort('skip-audio');
  }, [isSkippingAudio, setStage]);

  const handleCancelBounceOrClose = useCallback(() => {
    if (isBouncingCloud && bounceAbortRef.current) {
      bounceAbortRef.current.abort('cancel-bounce');
      return;
    }
    if (!isSaving) {
      onClose();
    }
  }, [isBouncingCloud, isSaving, onClose]);

  return {
    name, setName, visibility, setVisibility, isSaving, autoGenerateAudio, setAutoGenerateAudio,
    isBouncingCloud, isSkippingAudio, bounceAbortNotice, handleSave, handleSkipAudioAndFinish, handleCancelBounceOrClose,
    userProfile, groupDisplayName, progress, stepLabel, ...finder, isMestre, isDraft, setIsDraft,
    isLockedUpdateUnlocked, setIsLockedUpdateUnlocked,
    isSuperAdmin, isShowcase, setIsShowcase, keepInGroup, setKeepInGroup, canPublishToGroup,
    canUploadAudio: policy.canUploadVocalCloud, ownedPrivateCount, maxPrivateCloudPresets: policy.maxPrivateCloudPresets,
  };
}
