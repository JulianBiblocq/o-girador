import { Preset } from '../../types';
import { savePresetToCloud } from '../../cloudLibrary';
import { useSequencerStore } from '../../stores/useSequencerStore';
import { useAudioStore } from '../../stores/useAudioStore';
import { setActiveCloudPresetId } from '../../utils/cloudPresetState';
import { sanitizeMasterVolumeDb } from '../../utils/audioMath';
import { buildCurrentPresetData } from '../../contexts/audio/audioPresetDataBuilder';
import { savePresetToLibrary } from '../../db';
import { isMestreOrAdminProfile } from '../../utils/presetPermissions';
import { evaluateCloudPresetSave, resolveUserAccessPolicy } from '../../utils/userAccessPolicy';
import { applyGateDecisionToModals } from '../../utils/cloudWriteGuard';
import { collectPendingVocalUploads } from '../../services/cloud-presets/vocalRecordingsUploader';
import { syncPresetMasterToToadaCloud } from '../../services/cloud-presets/presetToadaMasterSync';
import { resolveOfficialPresetBpm } from '../../utils/resolveOfficialPresetBpm';
import { resolveSavePresetTarget } from './resolveSavePresetTarget';
import type { ExecuteSaveParams } from './usePresetCloudSaverTypes';

export async function executeSavePresetToCloud({
  name, presetData, userProfile, isAdmin, visibility, isDraft, isShowcase, keepInGroup,
  effectiveMestreId, effectiveGroupId, matchedPreset, loadedMorceauId,
  cloudPresets, autoGenerateAudio, genererEtUploaderPresetCloudBounce, setStage,
  lang, sequencer, queryClient, onClose, options,
}: ExecuteSaveParams) {
  const presetName = name.trim();
  const policy = resolveUserAccessPolicy(userProfile, { hasAuthUser: Boolean(userProfile?.uid), isAdminFlag: isAdmin });
  const isMestreOrAdmin = isMestreOrAdminProfile(userProfile, isAdmin) || policy.isTrialActive;

  const resolved = await resolveSavePresetTarget({
    presetName, userProfile, effectiveMestreId, effectiveGroupId,
    matchedPreset, loadedMorceauId, cloudPresets,
    forceNew: options?.forceNew, lang, alertAsync: sequencer.alertAsync,
  });
  if (resolved.aborted) return;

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
    return;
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

  const existingAudioUrl = targetDocId ? ((targetPreset as any)?.audioUrl || (presetData as any)?.audioUrl) : undefined;
  const finalDraft = effectiveShowcase ? false : (isDraft !== undefined ? isDraft : Boolean((presetData as any)?.isDraft));
  const finalPresetData: Preset = {
    ...freshData, vocalPreset: currentVocalPreset, vocalTransposeSteps: freshData.vocalTransposeSteps,
    defaultDisplayMeasure: presetData?.defaultDisplayMeasure ?? freshData.defaultDisplayMeasure,
    isDraft: finalDraft, isShowcase: effectiveShowcase,
    metadata: {
      ...freshData.metadata, ...presetData?.metadata, toada: presetName, morceauId: targetDocId,
      vocalPreset: currentVocalPreset, vocalTransposeSteps: freshData.vocalTransposeSteps, transpositionSemitones: freshData.vocalTransposeSteps,
    } as any,
  };

  const effectiveRoleForSave = policy.isSuperAdmin ? 'admin' : (isMestreOrAdmin ? 'mestre' : userProfile.role);
  const targetGroupIdForSave = requestedVisibility === 'private' || (effectiveShowcase && !keepInGroup) ? undefined : effectiveGroupId;
  const canWrite = policy.canPublishToGroup && Boolean(userProfile.canWriteSequenciador);
  const mestreForSave = targetGroupIdForSave ? (effectiveMestreId || undefined) : undefined;
  const shouldBounce = Boolean(autoGenerateAudio && policy.canUploadVocalCloud);
  const baseSaveOpts = { isShowcase: policy.isSuperAdmin ? effectiveShowcase : undefined, keepInGroup };

  const presetId = await savePresetToCloud(
    presetName, finalPresetData, userProfile.uid, requestedVisibility, undefined, existingAudioUrl,
    targetDocId, mestreForSave, targetGroupIdForSave, canWrite, finalDraft, effectiveRoleForSave,
    { ...baseSaveOpts, skipVocalUpload: shouldBounce || !policy.canUploadVocalCloud, onUploadProgress: setStage, vocalPctRange: { start: 78, end: 96 } }
  );
  try { await savePresetToLibrary(presetName, finalPresetData); } catch (_) {}

  if (shouldBounce) {
    let bouncedUrl: string | null = null;
    try {
      const pendingVocals = await collectPendingVocalUploads(finalPresetData);
      const hasVocals = pendingVocals.length > 0;
      bouncedUrl = await genererEtUploaderPresetCloudBounce(presetId, finalPresetData, finalPresetData.bpm || 100, {
        tenantId: targetGroupIdForSave, isLoopRegionActive: storeState.isLoopRegionActive,
        loopStartMeasure: storeState.loopStartMeasure, loopEndMeasure: storeState.loopEndMeasure,
        loopMode: storeState.loopMode, lang, uploadPctStart: 78, uploadPctEnd: hasVocals ? 89 : 96,
        preserveInitialProgress: true, deferFinalStage: true,
      });
      await savePresetToCloud(
        presetName, finalPresetData, userProfile.uid, requestedVisibility, undefined, bouncedUrl ?? existingAudioUrl ?? null,
        presetId, mestreForSave, targetGroupIdForSave, canWrite, finalDraft, effectiveRoleForSave,
        { ...baseSaveOpts, skipVocalUpload: false, onUploadProgress: setStage, vocalPctRange: { start: 90, end: 96 } }
      );
    } catch (e) { console.warn('Audio cloud bounce non-bloquant:', e); }
  }

  const officialBpm = resolveOfficialPresetBpm(finalPresetData);
  const canPropagateMaster = Boolean(
    requestedVisibility !== 'private' &&
    (policy.isSuperAdmin || isMestreOrAdminProfile(userProfile, isAdmin) || canWrite)
  );
  const masterSync = await syncPresetMasterToToadaCloud({
    presetId,
    presetData: finalPresetData,
    isDraft: finalDraft,
    canPropagateMaster,
  });

  setStage?.(100, 'Terminé !', 'Concluído!');
  setActiveCloudPresetId(presetId);
  const newMeta = {
    nacao: '',
    compositor: '',
    ritmo: '',
    rhythmSignals: [],
    ...finalPresetData.metadata,
    toada: presetName,
    morceauId: presetId,
    officialBpm: masterSync.officialBpm ?? officialBpm,
    ...(masterSync.resolvedDocId ? { toadaDocId: masterSync.resolvedDocId } : {}),
    ...(masterSync.troupeKey ? { troupeKey: masterSync.troupeKey } : {}),
  };
  useSequencerStore.getState().setMetadata(newMeta);
  if (sequencer.setMetadata) sequencer.setMetadata(newMeta);
  queryClient.invalidateQueries({ queryKey: ['cloudPresets'] });
  window.dispatchEvent(new Event('refresh-cloud-presets'));
  window.dispatchEvent(new CustomEvent('force-autosave'));
  await sequencer.alertAsync(lang === 'pt' ? 'Salvo na nuvem!' : 'Sauvegardé dans le cloud !');
  onClose();
}
