/**
 * Gestion centralisée de l'ID Cloud actif, de son ancre catalogue (`loadedCatalogName`,
 * `loadedBaselineToada`) et synchronisation atomique URL / LocalStorage / Store.
 */
import { useSequencerStore } from '../stores/useSequencerStore';
import {
  type CatalogPresetRef,
  shouldDetachAutosaveCloudId,
  shouldDetachCloudIdOnToadaImport,
} from './presetTargetIntegrity';
import {
  ACTIVE_CLOUD_PRESET_STORAGE_KEY,
  type ActiveCloudPresetAnchorInput,
  clearBrowserCloudPresetPointer,
  getLoadedCloudPresetAnchor,
  updateLoadedCloudPresetAnchor,
} from './cloudPresetAnchorStore';

export type { ActiveCloudPresetAnchorInput };
export { getLoadedCloudPresetAnchor, updateLoadedCloudPresetAnchor };

export function resetActiveCloudPresetId(): void {
  const store = useSequencerStore.getState();
  if (store.metadata?.morceauId) {
    store.setMetadata({ ...store.metadata, morceauId: undefined });
  }
  clearBrowserCloudPresetPointer();
}

export function setActiveCloudPresetId(
  presetId: string,
  anchor?: ActiveCloudPresetAnchorInput
): void {
  if (!presetId) return;
  const store = useSequencerStore.getState();
  const currentMeta = store.metadata || ({} as any);
  const resolvedBaseline =
    anchor?.baselineToada !== undefined ? anchor.baselineToada : (currentMeta.toada || '');
  updateLoadedCloudPresetAnchor(presetId, {
    catalogName: anchor?.catalogName,
    baselineToada: resolvedBaseline,
  });

  if (currentMeta.morceauId !== presetId) {
    store.setMetadata({ ...currentMeta, morceauId: presetId });
  }
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(ACTIVE_CLOUD_PRESET_STORAGE_KEY, presetId);
    const url = new URL(window.location.href);
    url.searchParams.set('loadPreset', presetId);
    window.history.replaceState(null, '', url.toString());
    window.dispatchEvent(new Event('force-autosave'));
  } catch (err) {
    console.warn("[CloudPresetState] Erreur lors de l'activation:", err);
  }
}

/**
 * Synchronise atomiquement `activeCloudPresetId` sur `morceauId` (ou réinitialise si vide
 * ou si un conflit catalogue avéré est détecté sur un autosave restauré).
 */
export function syncActiveCloudPresetId(params: {
  morceauId?: string | null;
  metadataToada?: string | null;
  targetDocName?: string | null;
  catalog?: CatalogPresetRef[];
  fromAutosave?: boolean;
}): string | null {
  const cleanId = typeof params.morceauId === 'string' ? params.morceauId.trim() : '';
  if (!cleanId) {
    resetActiveCloudPresetId();
    return null;
  }
  if (
    params.fromAutosave &&
    shouldDetachAutosaveCloudId(cleanId, params.metadataToada, params.targetDocName, params.catalog)
  ) {
    resetActiveCloudPresetId();
    return null;
  }
  setActiveCloudPresetId(cleanId, {
    catalogName: params.targetDocName ?? undefined,
    baselineToada: params.metadataToada ?? '',
  });
  return cleanId;
}

export function getActiveCloudPresetId(presetData?: any): string | null {
  const explicitId = (presetData?.metadata as any)?.morceauId || useSequencerStore.getState().metadata?.morceauId;
  if (explicitId) return explicitId;
  if (typeof window === 'undefined') return null;
  return new URLSearchParams(window.location.search).get('loadPreset') || localStorage.getItem(ACTIVE_CLOUD_PRESET_STORAGE_KEY) || null;
}

/** Détache l'ID Cloud actif après un import Toada s'il crée ou diverge d'un morceau lié. */
export function reconcileToadaImportCloudPointer(params: {
  previousToadaTitle?: string | null;
  incomingToadaTitle?: string | null;
  hasExistingMusicalContent: boolean;
  isNonDestructiveReimport: boolean;
}): void {
  const currentId = getActiveCloudPresetId();
  if (
    shouldDetachCloudIdOnToadaImport({
      currentMorceauId: currentId,
      currentToadaTitle: params.previousToadaTitle,
      incomingToadaTitle: params.incomingToadaTitle,
      hasExistingMusicalContent: params.hasExistingMusicalContent,
      isNonDestructiveReimport: params.isNonDestructiveReimport,
    })
  ) {
    resetActiveCloudPresetId();
  }
}
