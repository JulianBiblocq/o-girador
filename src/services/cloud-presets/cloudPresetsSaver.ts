import { auth, db } from '../../firebase/config';
import { collection, addDoc, doc, setDoc } from 'firebase/firestore';
import { Preset, CatalogVisibility } from '../../types';
import LZString from 'lz-string';
import { CLOUD_PRESETS_COLLECTION, presetCache, presetDocMetaCache } from './presetCache';
import { isTestEnvironment } from './sanctuarization';
import { resolveDefensiveTargetPresetId } from './defensiveTargetGuard';
import { useSequencerStore } from '../../stores/useSequencerStore';
import { uploadPendingVocalRecordings } from './vocalRecordingsUploader';
import { findExistingPresetId } from './existingPresetMatcher';
import { setActiveCloudPresetId } from '../../utils/cloudPresetState';
import { markAutosaveBaselineClean } from '../../hooks/app-audio/autosavePayloadBuilder';
import { isMestreOrAdminProfile, OFFICIAL_MESTRE_UID } from '../../utils/presetPermissions';
import { isLegacySamambaiaGroup } from '../../utils/tenantGroupHelpers';
import { buildPresetTopLevelFields, preparePresetForCloudSave } from './presetTopLevelFieldsBuilder';
import type {
  CatalogPresetRef,
  CloudSaveSource,
  LoadedCloudPresetAnchor,
} from '../../utils/presetTargetIntegrity';

export interface SavePresetCloudOptions {
  isShowcase?: boolean;
  keepInGroup?: boolean;
  skipVocalUpload?: boolean;
  onUploadProgress?: (pct: number, labelFr: string, labelPt: string) => void;
  vocalPctRange?: { start: number; end: number };
  saveSource?: CloudSaveSource;
  explicitUnlockConfirmed?: boolean;
  allowExplicitRename?: boolean;
  catalogSnapshot?: CatalogPresetRef[];
  loadedAnchor?: LoadedCloudPresetAnchor | null;
}

export async function savePresetToCloud(
  name: string, presetData: Preset, ownerId: string, visibility: CatalogVisibility,
  targetUserId?: string, audioUrl?: string | null, targetPresetId?: string, mestreId?: string,
  groupId?: string, canWriteSequenciador?: boolean, isDraft?: boolean, userRole?: string, options?: SavePresetCloudOptions
): Promise<string> {
  const isRestoration = typeof window !== 'undefined' && (window as any).__ALLOW_SANCTUARIZED_RESTORE__ === true;
  const isPlaywrightTest = isTestEnvironment();
  const currentAuthUid = auth.currentUser?.uid || ownerId;
  const isMestre = isMestreOrAdminProfile({ uid: currentAuthUid, role: userRole });
  const { resolvedTargetId, wasForeignTargetReset, wasTitleDivergenceDetached } = await resolveDefensiveTargetPresetId(
    targetPresetId,
    currentAuthUid,
    userRole,
    isRestoration,
    isPlaywrightTest,
    {
      requestedName: name,
      metadataToada: presetData?.metadata?.toada,
      catalog: options?.catalogSnapshot,
      loadedAnchor: options?.loadedAnchor,
      saveSource: options?.saveSource,
      explicitUnlockConfirmed: options?.explicitUnlockConfirmed,
      allowExplicitRename: options?.allowExplicitRename,
    }
  );
  const effectiveOwnerId = (!isMestre && currentAuthUid) ? currentAuthUid : (ownerId || currentAuthUid || '');

  const { presetToSave, alfaiaEquipment } = preparePresetForCloudSave(
    presetData,
    wasForeignTargetReset || Boolean(wasTitleDivergenceDetached)
  );
  markAutosaveBaselineClean();
  const updatedMap = options?.skipVocalUpload
    ? new Map()
    : await uploadPendingVocalRecordings(presetToSave, options?.onUploadProgress, options?.vocalPctRange);

  if (updatedMap.size > 0) {
    try {
      const currentTracks = useSequencerStore.getState().tracks;
      useSequencerStore.getState().setTracks(
        currentTracks.map((t) => ({
          ...t,
          patterns: t.patterns.map((p) => {
            const newUrl = updatedMap.get(p.id) || (p.vocalClip?.id ? updatedMap.get(p.vocalClip.id) : undefined);
            return newUrl ? { ...p, vocalAudioUrl: newUrl } : p;
          }),
        }))
      );
    } catch (_) {}
  }

  const dataString = LZString.compressToBase64(JSON.stringify(presetToSave));
  const isShowcase = options?.isShowcase === true;
  const rawGroup = groupId ? groupId.trim() : '';
  const isPrivatePersonal = visibility === 'private' && !isShowcase;
  const detachGroupForShowcase = isShowcase && !options?.keepInGroup;

  let effectiveGroupId = '';
  let effectiveMestreId: string | null = null;
  if (!isPrivatePersonal && !detachGroupForShowcase) {
    if (isLegacySamambaiaGroup(rawGroup)) {
      effectiveGroupId = 'samambaia';
      effectiveMestreId = mestreId || OFFICIAL_MESTRE_UID;
    } else if (rawGroup) {
      effectiveGroupId = rawGroup.toLowerCase();
      effectiveMestreId = mestreId || null;
    } else if (mestreId) {
      effectiveMestreId = mestreId;
    }
  }

  const defaultVis = effectiveGroupId && (isMestre || canWriteSequenciador) ? 'mestre_group' : 'private';
  const effectiveVisibility = isShowcase ? 'admin_global' : (visibility || defaultVis);
  const finalPresetId = wasForeignTargetReset
    ? null
    : (resolvedTargetId || (effectiveOwnerId ? await findExistingPresetId(name, effectiveOwnerId, effectiveGroupId) : null));
  const docData: any = {
    name: name || 'Preset Sans Nom',
    data: dataString,
    ownerId: effectiveOwnerId,
    visibility: effectiveVisibility,
    targetUserId: targetUserId || null,
    mestreId: effectiveMestreId,
    groupId: effectiveGroupId || null,
    alfaiaEquipment,
    updatedAt: Date.now(),
    ...buildPresetTopLevelFields(presetToSave, { isMergeUpdate: Boolean(finalPresetId) }),
  };
  // Protection stricte de existingAudioUrl : ne jamais écraser un audioUrl existant avec null/undefined.
  if (typeof audioUrl === 'string' && audioUrl.trim().length > 0) {
    docData.audioUrl = audioUrl;
  } else if (audioUrl === null && !finalPresetId) {
    docData.audioUrl = null;
  }
  if (isShowcase) {
    docData.isShowcase = true;
    docData.isDraft = false;
  } else {
    if (options?.isShowcase === false) docData.isShowcase = false;
    if (isDraft !== undefined) docData.isDraft = isDraft;
  }

  const persistCacheAndAnchor = (savedId: string) => {
    const prevMeta = presetDocMetaCache.get(savedId);
    presetCache.set(savedId, presetToSave);
    presetDocMetaCache.set(savedId, {
      id: savedId,
      name: docData.name,
      ownerId: effectiveOwnerId,
      isLocked: prevMeta?.isLocked === true,
      audioUrl: typeof docData.audioUrl === 'string' ? docData.audioUrl : (prevMeta?.audioUrl ?? null),
    });
    setActiveCloudPresetId(savedId, {
      catalogName: docData.name,
      baselineToada: presetToSave.metadata?.toada || docData.name,
    });
  };

  if (finalPresetId) {
    await setDoc(doc(db, CLOUD_PRESETS_COLLECTION, finalPresetId), docData, { merge: true });
    persistCacheAndAnchor(finalPresetId);
    return finalPresetId;
  }

  docData.createdAt = Date.now();
  if (isTestEnvironment()) {
    const testId = `test_e2e_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
    await setDoc(doc(db, CLOUD_PRESETS_COLLECTION, testId), docData);
    persistCacheAndAnchor(testId);
    return testId;
  }
  const docRef = await addDoc(collection(db, CLOUD_PRESETS_COLLECTION), docData);
  persistCacheAndAnchor(docRef.id);
  return docRef.id;
}
