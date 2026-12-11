/**
 * Verrou défensif avant écriture Cloud :
 * - empêche tout non-Mestre d'écraser le preset d'autrui ;
 * - protège TOUS les profils (y compris le Mestre) contre l'écrasement croisé par divergence
 *   de titre et contre toute écriture implicite ou non déverrouillée sur un preset verrouillé/sanctuarisé.
 */
import { doc, getDoc } from 'firebase/firestore';
import { db } from '../../firebase/config';
import { CLOUD_PRESETS_COLLECTION, presetCache, presetDocMetaCache } from './presetCache';
import { resetActiveCloudPresetId } from '../../utils/cloudPresetState';
import { SANCTUARIZED_PRESET_IDS, isMestreOrAdminProfile } from '../../utils/presetPermissions';
import {
  type CatalogPresetRef,
  type CloudSaveSource,
  type LoadedCloudPresetAnchor,
  evaluateSaveTargetIntegrity,
} from '../../utils/presetTargetIntegrity';

export interface DefensiveTargetGuardContext {
  requestedName?: string;
  metadataToada?: string | null;
  catalog?: CatalogPresetRef[];
  loadedAnchor?: LoadedCloudPresetAnchor | null;
  saveSource?: CloudSaveSource;
  explicitUnlockConfirmed?: boolean;
  allowExplicitRename?: boolean;
}

export interface DefensiveTargetResolution {
  resolvedTargetId?: string;
  wasForeignTargetReset: boolean;
  wasTitleDivergenceDetached?: boolean;
}

interface ExistingTargetDocInfo {
  exists: boolean;
  name?: string;
  ownerId?: string | null;
  isLocked?: boolean;
}

async function resolveExistingTargetDocInfo(
  targetPresetId: string,
  catalog?: CatalogPresetRef[]
): Promise<ExistingTargetDocInfo> {
  const fromCatalog = catalog?.find((item) => item.id === targetPresetId);
  const fromMetaCache = presetDocMetaCache.get(targetPresetId);
  if (fromCatalog || fromMetaCache) {
    return {
      exists: true,
      name: fromCatalog?.name ?? fromMetaCache?.name,
      ownerId: fromMetaCache?.ownerId,
      isLocked: fromCatalog?.isLocked === true || fromMetaCache?.isLocked === true,
    };
  }

  try {
    const snap = await getDoc(doc(db, CLOUD_PRESETS_COLLECTION, targetPresetId));
    if (!snap.exists()) return { exists: false };
    const data = snap.data() || {};
    presetDocMetaCache.set(targetPresetId, {
      id: targetPresetId,
      name: typeof data.name === 'string' ? data.name : undefined,
      ownerId: typeof data.ownerId === 'string' ? data.ownerId : null,
      isLocked: data.isLocked === true,
      audioUrl: typeof data.audioUrl === 'string' ? data.audioUrl : null,
    });
    return {
      exists: true,
      name: typeof data.name === 'string' ? data.name : undefined,
      ownerId: typeof data.ownerId === 'string' ? data.ownerId : null,
      isLocked: data.isLocked === true,
    };
  } catch {
    return { exists: false };
  }
}

export async function resolveDefensiveTargetPresetId(
  targetPresetId: string | undefined,
  currentAuthUid: string,
  userRole?: string,
  isRestoration = false,
  isPlaywrightTest = false,
  guardContext?: DefensiveTargetGuardContext
): Promise<DefensiveTargetResolution> {
  if (!targetPresetId) {
    return { resolvedTargetId: undefined, wasForeignTargetReset: false };
  }

  if (isRestoration) {
    return { resolvedTargetId: targetPresetId, wasForeignTargetReset: false };
  }

  const isMestreOrAdmin = isMestreOrAdminProfile({ uid: currentAuthUid, role: userRole });

  if (isPlaywrightTest) {
    if (SANCTUARIZED_PRESET_IDS.has(targetPresetId)) {
      throw new Error(`[Sanctuarisation E2E] Écrasement formellement interdit du preset officiel sanctuarisé "${targetPresetId}" en test.`);
    }
    if (isMestreOrAdmin && !targetPresetId.startsWith('test_e2e_')) {
      throw new Error(`[Sanctuarisation E2E] Écrasement interdit : targetPresetId doit être préfixé par "test_e2e_". Reçu: "${targetPresetId}".`);
    }
  }

  if (!isMestreOrAdmin) {
    if (SANCTUARIZED_PRESET_IDS.has(targetPresetId)) {
      resetActiveCloudPresetId();
      return { resolvedTargetId: undefined, wasForeignTargetReset: true };
    }
    const cached = presetCache.get(targetPresetId) as { ownerId?: string } | undefined;
    if (cached?.ownerId && cached.ownerId !== currentAuthUid) {
      resetActiveCloudPresetId();
      return { resolvedTargetId: undefined, wasForeignTargetReset: true };
    }
  }

  const existingDoc = await resolveExistingTargetDocInfo(targetPresetId, guardContext?.catalog);

  if (!isMestreOrAdmin) {
    if (!existingDoc.exists) {
      if (isPlaywrightTest && !targetPresetId.startsWith('test_e2e_')) {
        resetActiveCloudPresetId();
        return { resolvedTargetId: undefined, wasForeignTargetReset: true };
      }
      return { resolvedTargetId: targetPresetId, wasForeignTargetReset: false };
    }
    if (!existingDoc.ownerId || existingDoc.ownerId !== currentAuthUid) {
      resetActiveCloudPresetId();
      return { resolvedTargetId: undefined, wasForeignTargetReset: true };
    }
    if (isPlaywrightTest && !targetPresetId.startsWith('test_e2e_')) {
      throw new Error(`[Sanctuarisation E2E] Écrasement interdit : targetPresetId doit être préfixé par "test_e2e_". Reçu: "${targetPresetId}".`);
    }
  }

  const integrityVerdict = evaluateSaveTargetIntegrity({
    requestedName: guardContext?.requestedName || '',
    metadataToada: guardContext?.metadataToada,
    targetPreset: {
      id: targetPresetId,
      name: existingDoc.name,
      isLocked: existingDoc.isLocked,
    },
    catalog: guardContext?.catalog,
    loadedAnchor: guardContext?.loadedAnchor,
    saveSource: guardContext?.saveSource ?? 'modal',
    explicitUnlockConfirmed: guardContext?.explicitUnlockConfirmed ?? false,
    allowExplicitRename: guardContext?.allowExplicitRename ?? false,
  });

  if (integrityVerdict.action === 'detach_to_name_lookup') {
    resetActiveCloudPresetId();
    return {
      resolvedTargetId: undefined,
      wasForeignTargetReset: false,
      wasTitleDivergenceDetached: true,
    };
  }

  if (integrityVerdict.action === 'block_locked') {
    throw new Error(
      `[Sanctuarisation] Écriture refusée sur le morceau verrouillé ou sanctuarisé "${existingDoc.name || targetPresetId}" (${integrityVerdict.reason}).`
    );
  }

  return { resolvedTargetId: targetPresetId, wasForeignTargetReset: false };
}
