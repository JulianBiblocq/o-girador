/**
 * Règles pures de comparaison de titre, ligne de base `loadedBaselineToada`
 * (morceaux renommés dans Firestore), réconciliation autosave et import Toada.
 */

import { normalizePresetName } from '../services/cloud-presets/presetCache';
import { SANCTUARIZED_PRESET_IDS } from './presetPermissions';

export interface CatalogPresetRef {
  id: string;
  name?: string;
  isLocked?: boolean;
}

export interface LoadedCloudPresetAnchor {
  activeCloudPresetId: string | null;
  loadedCatalogName: string;
  loadedBaselineToada: string;
}

/** Retourne vrai si le document est sanctuarisé ou porte le drapeau `isLocked: true`. */
export function isPresetLockedOrSanctuarized(
  presetOrId: { id?: string | null; isLocked?: boolean } | string | null | undefined
): boolean {
  if (!presetOrId) return false;
  if (typeof presetOrId === 'string') {
    return SANCTUARIZED_PRESET_IDS.has(presetOrId);
  }
  if (presetOrId.isLocked === true) return true;
  return Boolean(presetOrId.id && SANCTUARIZED_PRESET_IDS.has(presetOrId.id));
}

/** Indique si deux titres non vides divergent après normalisation stricte. */
export function hasPresetTitleDivergence(
  candidateTitle: string | null | undefined,
  targetPresetName: string | null | undefined
): boolean {
  const normCandidate = normalizePresetName(candidateTitle || '');
  const normTarget = normalizePresetName(targetPresetName || '');
  if (!normCandidate || !normTarget) return false;
  return normCandidate !== normTarget;
}

/** Recherche un autre preset du catalogue portant exactement le même titre normalisé. */
export function findCatalogPresetByNormalizedName<T extends CatalogPresetRef>(
  catalog: T[] | undefined,
  title: string | null | undefined,
  excludeId?: string | null
): T | null {
  if (!Array.isArray(catalog) || catalog.length === 0) return null;
  const normTitle = normalizePresetName(title || '');
  if (!normTitle) return null;
  return (
    catalog.find(
      (item) =>
        Boolean(item?.id) &&
        item.id !== excludeId &&
        normalizePresetName(item.name || '') === normTitle
    ) ?? null
  );
}

/**
 * Détermine si `metadata.toada` a véritablement divergé depuis le chargement initial du preset.
 * Préserve les morceaux renommés dans Firestore (`doc.name !== baseline metadata.toada`)
 * tant que l'utilisateur n'a pas modifié `metadata.toada` après chargement.
 */
export function hasEditedToadaDivergedFromActivePreset(
  currentMetadataToada: string | null | undefined,
  activePreset: CatalogPresetRef | null | undefined,
  loadedAnchor: LoadedCloudPresetAnchor | null | undefined,
  catalog?: CatalogPresetRef[]
): boolean {
  if (!activePreset) return false;
  const normCurrent = normalizePresetName(currentMetadataToada || '');
  if (!normCurrent) return false;

  const targetName = activePreset.name || loadedAnchor?.loadedCatalogName || '';
  if (!hasPresetTitleDivergence(currentMetadataToada, targetName)) {
    return false;
  }

  if (findCatalogPresetByNormalizedName(catalog, currentMetadataToada, activePreset.id)) {
    return true;
  }

  const isAnchorForActive = Boolean(
    loadedAnchor && loadedAnchor.activeCloudPresetId === activePreset.id
  );
  if (isAnchorForActive) {
    const normBaseline = normalizePresetName(loadedAnchor?.loadedBaselineToada || '');
    return normCurrent !== normBaseline;
  }

  return false;
}

/**
 * Détermine si un `morceauId` restauré depuis l'autosave IndexedDB doit être détaché
 * parce que `metadata.toada` correspond à un autre morceau existant du catalogue.
 */
export function shouldDetachAutosaveCloudId(
  savedMorceauId: string | null | undefined,
  savedMetadataToada: string | null | undefined,
  targetDocName: string | null | undefined,
  catalog?: CatalogPresetRef[]
): boolean {
  if (!savedMorceauId) return false;
  if (!hasPresetTitleDivergence(savedMetadataToada, targetDocName)) return false;
  return Boolean(findCatalogPresetByNormalizedName(catalog, savedMetadataToada, savedMorceauId));
}

/**
 * Détermine si l'import d'un pack Toada doit détacher `morceauId` / `activeCloudPresetId`
 * pour éviter d'associer une nouvelle Toada au document Cloud précédent.
 */
export function shouldDetachCloudIdOnToadaImport(params: {
  currentMorceauId?: string | null;
  currentToadaTitle?: string | null;
  incomingToadaTitle?: string | null;
  hasExistingMusicalContent: boolean;
  isNonDestructiveReimport: boolean;
}): boolean {
  const {
    currentMorceauId,
    currentToadaTitle,
    incomingToadaTitle,
    hasExistingMusicalContent,
    isNonDestructiveReimport,
  } = params;
  if (!currentMorceauId || isNonDestructiveReimport) return false;
  if (!hasExistingMusicalContent) return true;
  if (hasPresetTitleDivergence(incomingToadaTitle, currentToadaTitle)) {
    return isPresetLockedOrSanctuarized(currentMorceauId);
  }
  return false;
}
