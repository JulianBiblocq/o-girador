/**
 * usePresetCloudSaverAction.ts — Orchestration complète de sauvegarde Cloud :
 * écriture Firestore immédiate, bounce audio interruptible, gestion Piste B
 * (`skip-audio` vs `cancel-bounce`) et protection stricte de `existingAudioUrl`.
 */
import { Preset } from '../../types';
import { savePresetToCloud } from '../../cloudLibrary';
import { useSequencerStore } from '../../stores/useSequencerStore';
import { useAudioStore } from '../../stores/useAudioStore';
import { setActiveCloudPresetId, getLoadedCloudPresetAnchor } from '../../utils/cloudPresetState';
import { presetDocMetaCache } from '../../services/cloud-presets/presetCache';
import { sanitizeMasterVolumeDb } from '../../utils/audioMath';
import { buildCurrentPresetData } from '../../contexts/audio/audioPresetDataBuilder';
import { savePresetToLibrary } from '../../db';
import { isMestreOrAdminProfile } from '../../utils/presetPermissions';
import { evaluateCloudPresetSave, resolveUserAccessPolicy } from '../../utils/userAccessPolicy';
import { applyGateDecisionToModals } from '../../utils/cloudWriteGuard';
import { collectPendingVocalUploads } from '../../services/cloud-presets/vocalRecordingsUploader';
import { getBounceAbortReason } from '../../utils/bounceAbortController';
import { resolveSavePresetTarget } from './resolveSavePresetTarget';
import { markEditorialBaselineClean } from '../../utils/editorialDirtySignature';
import { finalizeCloudPresetSave } from './finalizeCloudPresetSave';
import type { ExecuteSaveOutcome, ExecuteSaveParams } from './usePresetCloudSaverTypes';

/** Exécute la sauvegarde Cloud d'un morceau et orchestre les interruptions Piste B. */
export async function executeSavePresetToCloud({
  name, presetData, userProfile, isAdmin, visibility, isDraft, isShowcase, keepInGroup,
  effectiveMestreId, effectiveGroupId, matchedPreset, loadedMorceauId,
  cloudPresets, autoGenerateAudio, genererEtUploaderPresetCloudBounce, bounceAbortSignal, setStage,
  lang, sequencer, queryClient, onClose, explicitUnlockConfirmed = false, options,
}: ExecuteSaveParams): Promise<ExecuteSaveOutcome> {
  const presetName = name.trim();
  const policy = resolveUserAccessPolicy(userProfile, { hasAuthUser: Boolean(userProfile?.uid), isAdminFlag: isAdmin });
  const isMestreOrAdmin = isMestreOrAdminProfile(userProfile, isAdmin) || policy.isTrialActive;
  const loadedAnchor = getLoadedCloudPresetAnchor();
  const storeMetadataToada = useSequencerStore.getState().metadata?.toada || presetData?.metadata?.toada || '';

  const resolved = await resolveSavePresetTarget({
    presetName, metadataToada: storeMetadataToada, loadedAnchor, saveSource: 'modal',
    explicitUnlockConfirmed, userProfile, effectiveMestreId, effectiveGroupId,
    matchedPreset, loadedMorceauId, cloudPresets,
    forceNew: options?.forceNew, lang, alertAsync: sequencer.alertAsync,
  });
  if (resolved.aborted) return 'aborted';

  const { targetDocId, targetPreset } = resolved;
  const effectiveShowcase = Boolean(policy.isSuperAdmin && isShowcase);
  const requestedVisibility = effectiveShowcase
    ? 'admin_global'
    : (!policy.canPublishToGroup ? 'private' : ((isMestreOrAdmin && visibility === 'public') ? 'admin_global' : visibility));

  const ownedPrivateCount = cloudPresets.filter(
    (p) => p.ownerId === userProfile.uid && p.visibility === 'private' && !p.groupId
  ).length;
  const gate = evaluateCloudPresetSave(policy, {
    isUpdatingExisting: Boolean(targetDocId), ownedPrivatePresetsCount: ownedPrivateCount, requestedVisibility,
  });
  if (!gate.allowed) {
    onClose();
    applyGateDecisionToModals(gate);
    return 'aborted';
  }

  setStage?.(6, 'Préparation de la sauvegarde Cloud...', 'Preparando salvamento na nuvem...');
  const storeState = useSequencerStore.getState();
  const currentVocalPreset = useAudioStore.getState().vocalPreset || presetData?.vocalPreset || 'guide';
  const effectiveMasterVol = sanitizeMasterVolumeDb(presetData?.masterVol, true);
  const freshData = buildCurrentPresetData(
    sequencer, presetData?.masterEQ || (sequencer as any)?.masterEQ || { low: 0, mid: 0, high: 0 },
    presetData?.masterCompressor || (sequencer as any)?.masterCompressor || { threshold: -24, ratio: 4 },
    effectiveMasterVol, (sequencer as any)?.audioSync || {}
  );

  const rawExistingAudio = targetDocId
    ? ((targetPreset as any)?.audioUrl || presetDocMetaCache.get(targetDocId)?.audioUrl || (presetData as any)?.audioUrl)
    : undefined;
  const existingAudioUrl = typeof rawExistingAudio === 'string' && rawExistingAudio.trim().length > 0
    ? rawExistingAudio
    : undefined;
  const finalDraft = effectiveShowcase ? false : (isDraft !== undefined ? isDraft : Boolean((presetData as any)?.isDraft));
  const finalPresetData: Preset = {
    ...freshData, vocalPreset: currentVocalPreset, vocalTransposeSteps: freshData.vocalTransposeSteps,
    defaultDisplayMeasure: presetData?.defaultDisplayMeasure ?? freshData.defaultDisplayMeasure,
    isDraft: finalDraft, isShowcase: effectiveShowcase,
    metadata: {
      ...presetData?.metadata, ...freshData.metadata, toada: presetName, morceauId: targetDocId,
      vocalPreset: currentVocalPreset, vocalTransposeSteps: freshData.vocalTransposeSteps, transpositionSemitones: freshData.vocalTransposeSteps,
    } as any,
  };

  const effectiveRoleForSave = policy.isSuperAdmin ? 'admin' : (isMestreOrAdmin ? 'mestre' : userProfile.role);
  const targetGroupIdForSave = requestedVisibility === 'private' || (effectiveShowcase && !keepInGroup) ? undefined : effectiveGroupId;
  const canWrite = policy.canPublishToGroup && Boolean(userProfile.canWriteSequenciador);
  const mestreForSave = targetGroupIdForSave ? (effectiveMestreId || undefined) : undefined;
  const shouldBounce = Boolean(autoGenerateAudio && policy.canUploadVocalCloud);
  const baseSaveOpts = {
    isShowcase: policy.isSuperAdmin ? effectiveShowcase : undefined,
    keepInGroup,
    saveSource: 'modal' as const,
    explicitUnlockConfirmed,
    catalogSnapshot: cloudPresets,
    loadedAnchor,
  };

  const presetId = await savePresetToCloud(
    presetName, finalPresetData, userProfile.uid, requestedVisibility, undefined, existingAudioUrl,
    targetDocId, mestreForSave, targetGroupIdForSave, canWrite, finalDraft, effectiveRoleForSave,
    { ...baseSaveOpts, skipVocalUpload: shouldBounce || !policy.canUploadVocalCloud, onUploadProgress: setStage, vocalPctRange: { start: 78, end: 96 } }
  );
  try { await savePresetToLibrary(presetName, finalPresetData); } catch (_) {}

  const canPropagateMaster = Boolean(
    requestedVisibility !== 'private' &&
    (policy.isSuperAdmin || isMestreOrAdminProfile(userProfile, isAdmin) || canWrite)
  );

  if (shouldBounce) {
    const pendingVocals = await collectPendingVocalUploads(finalPresetData);
    const hasVocals = pendingVocals.length > 0;
    const finalizeWithVocals = async (audioUrlValue: string | null | undefined) => {
      const safeAudioUrl = typeof audioUrlValue === 'string' && audioUrlValue.trim().length > 0
        ? audioUrlValue
        : existingAudioUrl;
      await savePresetToCloud(
        presetName, finalPresetData, userProfile.uid, requestedVisibility, undefined, safeAudioUrl,
        presetId, mestreForSave, targetGroupIdForSave, canWrite, finalDraft, effectiveRoleForSave,
        { ...baseSaveOpts, skipVocalUpload: false, onUploadProgress: setStage, vocalPctRange: { start: 90, end: 96 } }
      );
    };

    try {
      const bouncedUrl = await genererEtUploaderPresetCloudBounce(presetId, finalPresetData, finalPresetData.bpm || 100, {
        tenantId: targetGroupIdForSave, isLoopRegionActive: storeState.isLoopRegionActive,
        loopStartMeasure: storeState.loopStartMeasure, loopEndMeasure: storeState.loopEndMeasure,
        loopMode: storeState.loopMode, lang, uploadPctStart: 78, uploadPctEnd: hasVocals ? 89 : 96,
        preserveInitialProgress: true, deferFinalStage: true, signal: bounceAbortSignal,
      });
      await finalizeWithVocals(bouncedUrl ?? existingAudioUrl);
    } catch (e) {
      const abortReason = getBounceAbortReason(e);
      if (abortReason === 'skip-audio') {
        if (hasVocals) await finalizeWithVocals(existingAudioUrl);
        await finalizeCloudPresetSave({
          presetId, presetName, finalPresetData, isDraft: finalDraft, canPropagateMaster, setStage,
          sequencer, queryClient, onClose,
          alertMessage: lang === 'pt'
            ? 'Partitura salva na nuvem (sem regenerar o mix de áudio)!'
            : 'Partition sauvegardée dans le cloud (sans regénération du mix audio) !',
        });
        return 'skipped-audio';
      }
      if (abortReason === 'cancel-bounce') {
        setActiveCloudPresetId(presetId, { catalogName: presetName, baselineToada: presetName });
        if (!hasVocals) markEditorialBaselineClean();
        queryClient.invalidateQueries({ queryKey: ['cloudPresets'] });
        window.dispatchEvent(new Event('refresh-cloud-presets'));
        return 'cancelled-bounce';
      }
      console.warn('Audio cloud bounce non-bloquant:', e);
      if (hasVocals) await finalizeWithVocals(existingAudioUrl);
    }
  }

  await finalizeCloudPresetSave({
    presetId, presetName, finalPresetData, isDraft: finalDraft, canPropagateMaster, setStage,
    sequencer, queryClient, onClose,
    alertMessage: lang === 'pt' ? 'Salvo na nuvem!' : 'Sauvegardé dans le cloud !',
  });
  return 'saved';
}
