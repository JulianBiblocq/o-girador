/**
 * Exécution asynchrone de la sauvegarde Cloud JSON éclair (`generateAudio: false`)
 * déclenchée depuis la modale d'interception des modifications non enregistrées.
 */

import type { QueryClient } from '@tanstack/react-query';
import { useSequencerStore } from '../../stores/useSequencerStore';
import { markEditorialBaselineClean } from '../../utils/editorialDirtySignature';
import { savePresetToCloud } from '../../cloudLibrary';
import { savePresetToLibrary } from '../../db';
import { getLoadedCloudPresetAnchor, setActiveCloudPresetId } from '../../utils/cloudPresetState';
import { isPresetLockedOrSanctuarized } from '../../utils/presetTargetIntegrity';
import { evaluateCloudPresetSave, UserAccessPolicy } from '../../utils/userAccessPolicy';
import { applyGateDecisionToModals } from '../../utils/cloudWriteGuard';
import { syncPresetMasterToToadaCloud } from '../../services/cloud-presets/presetToadaMasterSync';
import { resolveOfficialPresetBpm } from '../../utils/resolveOfficialPresetBpm';
import { notifyToast } from '../../utils/toastHelper';
import { tUnsaved } from '../../i18n/unsavedChangesTranslations';
import { resolveSavePresetTarget } from './resolveSavePresetTarget';
import { buildQuickInterceptPresetPayload } from './buildQuickInterceptPayload';
import { withCloudSaveInFlight } from '../../utils/unloadProtectionRegistry';
import type { CatalogVisibility, CloudPreset } from '../../types';

export interface QuickInterceptSaveParams {
  presetName: string;
  lang: 'fr' | 'pt';
  userProfile: any;
  policy: UserAccessPolicy;
  isMestre: boolean;
  effectiveMestreId: string | null | undefined;
  effectiveGroupId: string | undefined;
  activePreset: CloudPreset | null;
  loadedMorceauId: string | null;
  isUpdateInPlace: boolean;
  cloudPresets: CloudPreset[];
  audio: any;
  sequencer: any;
  queryClient: QueryClient;
}

export interface QuickInterceptSaveOutcome {
  ok: boolean;
  errorMessage?: string;
}

export async function executeQuickInterceptCloudSave(
  params: QuickInterceptSaveParams
): Promise<QuickInterceptSaveOutcome> {
  const {
    presetName, lang, userProfile, policy, isMestre,
    effectiveMestreId, effectiveGroupId, activePreset, loadedMorceauId,
    isUpdateInPlace, cloudPresets, audio, sequencer, queryClient,
  } = params;

  const loadedAnchor = getLoadedCloudPresetAnchor();
  const storeMetadataToada = useSequencerStore.getState().metadata?.toada || '';
  if (isUpdateInPlace && isPresetLockedOrSanctuarized(activePreset)) {
    return {
      ok: false,
      errorMessage: `${tUnsaved(lang, 'lockedPresetNoticePrefix')}${activePreset?.name || presetName}${tUnsaved(lang, 'lockedPresetNoticeSuffix')}`,
    };
  }

  let targetError: string | null = null;
  const resolved = await resolveSavePresetTarget({
    presetName,
    metadataToada: storeMetadataToada,
    loadedAnchor,
    saveSource: 'quick_intercept',
    explicitUnlockConfirmed: false,
    userProfile,
    effectiveMestreId,
    effectiveGroupId,
    matchedPreset: isUpdateInPlace ? activePreset : null,
    loadedMorceauId,
    cloudPresets,
    forceNew: !isUpdateInPlace,
    lang,
    alertAsync: async (msg) => { targetError = msg; },
  });
  if (resolved.aborted) {
    return { ok: false, errorMessage: targetError || tUnsaved(lang, 'homonymConflict') };
  }

  const { targetDocId, targetPreset } = resolved;
  if (targetDocId && isPresetLockedOrSanctuarized(targetPreset || targetDocId)) {
    return {
      ok: false,
      errorMessage: `${tUnsaved(lang, 'lockedPresetNoticePrefix')}${targetPreset?.name || presetName}${tUnsaved(lang, 'lockedPresetNoticeSuffix')}`,
    };
  }
  const requestedVisibility: CatalogVisibility = isUpdateInPlace && activePreset?.visibility
    ? activePreset.visibility
    : (policy.canPublishToGroup ? 'mestre_group' : 'private');
  const finalDraft = isUpdateInPlace && activePreset ? Boolean(activePreset.isDraft) : true;
  const ownedPrivateCount = cloudPresets.filter(
    (p) => p.ownerId === userProfile.uid && p.visibility === 'private' && !p.groupId
  ).length;

  const gate = evaluateCloudPresetSave(policy, {
    isUpdatingExisting: Boolean(targetDocId),
    ownedPrivatePresetsCount: ownedPrivateCount,
    requestedVisibility,
  });
  if (!gate.allowed) {
    applyGateDecisionToModals(gate);
    return { ok: false, errorMessage: tUnsaved(lang, 'saveGenericError') };
  }

  const { finalPresetData, existingAudioUrl, effectiveShowcase, keepInGroup } =
    buildQuickInterceptPresetPayload({
      presetName,
      targetDocId,
      targetPreset,
      activePreset,
      isUpdateInPlace,
      finalDraft,
      audio,
      sequencer,
    });

  const targetGroupId = requestedVisibility === 'private' || (effectiveShowcase && !keepInGroup)
    ? undefined
    : effectiveGroupId;
  const canWrite = policy.canPublishToGroup && Boolean(userProfile.canWriteSequenciador);
  const effectiveRole = policy.isSuperAdmin
    ? 'admin'
    : (isMestre || policy.isTrialActive ? 'mestre' : userProfile.role);

  const presetId = await withCloudSaveInFlight(() =>
    savePresetToCloud(
      presetName, finalPresetData, userProfile.uid, requestedVisibility, undefined, existingAudioUrl,
      targetDocId, targetGroupId ? (effectiveMestreId || undefined) : undefined, targetGroupId,
      canWrite, finalDraft, effectiveRole,
      {
        isShowcase: policy.isSuperAdmin ? effectiveShowcase : undefined,
        keepInGroup,
        skipVocalUpload: !policy.canUploadVocalCloud,
        saveSource: 'quick_intercept',
        explicitUnlockConfirmed: false,
        catalogSnapshot: cloudPresets,
        loadedAnchor,
      }
    )
  );

  try { await savePresetToLibrary(presetName, finalPresetData); } catch (_) {}
  const masterSync = await syncPresetMasterToToadaCloud({
    presetId,
    presetData: finalPresetData,
    isDraft: finalDraft,
    canPropagateMaster: Boolean(requestedVisibility !== 'private' && (policy.isSuperAdmin || isMestre || canWrite)),
  });

  setActiveCloudPresetId(presetId, { catalogName: presetName, baselineToada: presetName });
  const newMeta = {
    nacao: '', compositor: '', ritmo: '', rhythmSignals: [],
    ...finalPresetData.metadata,
    toada: presetName,
    morceauId: presetId,
    officialBpm: masterSync.officialBpm ?? resolveOfficialPresetBpm(finalPresetData),
    ...(masterSync.resolvedDocId ? { toadaDocId: masterSync.resolvedDocId } : {}),
    ...(masterSync.troupeKey ? { troupeKey: masterSync.troupeKey } : {}),
  };
  useSequencerStore.getState().setMetadata(newMeta);
  if (sequencer.setMetadata) sequencer.setMetadata(newMeta);

  queryClient.invalidateQueries({ queryKey: ['cloudPresets'] });
  window.dispatchEvent(new Event('refresh-cloud-presets'));
  window.dispatchEvent(new CustomEvent('force-autosave'));
  markEditorialBaselineClean();
  notifyToast(tUnsaved(lang, 'saveSuccessToast'), 'success');
  return { ok: true };
}
