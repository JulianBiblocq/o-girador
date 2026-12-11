/**
 * Évaluation pure de l'intégrité des cibles de sauvegarde Cloud (zéro cycle d'import).
 * Protège contre les écrasements croisés (même en session Mestre) et impose le verrouillage
 * volontaire sur les morceaux sanctuarisés ou `isLocked: true`.
 */

import {
  type CatalogPresetRef,
  type LoadedCloudPresetAnchor,
  findCatalogPresetByNormalizedName,
  hasEditedToadaDivergedFromActivePreset,
  hasPresetTitleDivergence,
  isPresetLockedOrSanctuarized,
  shouldDetachAutosaveCloudId,
  shouldDetachCloudIdOnToadaImport,
} from './presetTargetNameRules';

export type { CatalogPresetRef, LoadedCloudPresetAnchor };
export {
  findCatalogPresetByNormalizedName,
  hasEditedToadaDivergedFromActivePreset,
  hasPresetTitleDivergence,
  isPresetLockedOrSanctuarized,
  shouldDetachAutosaveCloudId,
  shouldDetachCloudIdOnToadaImport,
};

export type CloudSaveSource = 'modal' | 'quick_intercept' | 'autosave';

export interface SaveTargetIntegrityInput {
  requestedName: string;
  metadataToada?: string | null;
  targetPreset: CatalogPresetRef | null | undefined;
  catalog?: CatalogPresetRef[];
  loadedAnchor?: LoadedCloudPresetAnchor | null;
  saveSource?: CloudSaveSource;
  explicitUnlockConfirmed?: boolean;
  allowExplicitRename?: boolean;
}

export interface SaveTargetIntegrityVerdict {
  action: 'allow' | 'detach_to_name_lookup' | 'block_locked';
  reason?:
    | 'title_mismatch_with_target'
    | 'metadata_matches_other_preset'
    | 'locked_implicit_save_forbidden'
    | 'locked_requires_explicit_unlock';
  matchedOtherPresetId?: string;
}

/**
 * Résout le titre initial de `SavePresetModal` ou `useQuickInterceptSave` en respectant
 * la ligne de base `loadedBaselineToada` des morceaux renommés.
 */
export function resolveInitialSaveName(params: {
  metadataToada?: string | null;
  defaultName?: string | null;
  activePreset?: CatalogPresetRef | null;
  loadedAnchor?: LoadedCloudPresetAnchor | null;
  catalog?: CatalogPresetRef[];
}): { initialName: string; isDivergentFromActive: boolean } {
  const { metadataToada, defaultName, activePreset, loadedAnchor, catalog } = params;
  const cleanToada = (metadataToada || '').trim();
  const cleanDefault = (defaultName || '').trim();
  const catalogName = (
    activePreset?.name ||
    (loadedAnchor?.activeCloudPresetId === activePreset?.id ? loadedAnchor?.loadedCatalogName : '') ||
    ''
  ).trim();

  if (activePreset && catalogName) {
    const diverged = hasEditedToadaDivergedFromActivePreset(
      cleanToada,
      activePreset,
      loadedAnchor,
      catalog
    );
    if (diverged) {
      return { initialName: cleanToada, isDivergentFromActive: true };
    }
    return { initialName: catalogName, isDivergentFromActive: false };
  }

  return {
    initialName: cleanToada || cleanDefault || catalogName,
    isDivergentFromActive: false,
  };
}

/**
 * Évalue si une sauvegarde ciblant `targetPreset` est légitime, doit être détachée vers
 * une résolution par nom, ou doit être bloquée car le morceau est verrouillé/sanctuarisé.
 */
export function evaluateSaveTargetIntegrity(
  input: SaveTargetIntegrityInput
): SaveTargetIntegrityVerdict {
  const {
    requestedName,
    metadataToada,
    targetPreset,
    catalog,
    loadedAnchor,
    saveSource = 'modal',
    explicitUnlockConfirmed = false,
    allowExplicitRename = false,
  } = input;

  if (!targetPreset?.id) {
    return { action: 'allow' };
  }

  const targetName = targetPreset.name || '';
  if (!allowExplicitRename && hasPresetTitleDivergence(requestedName, targetName)) {
    return { action: 'detach_to_name_lookup', reason: 'title_mismatch_with_target' };
  }

  const otherByMetadata = findCatalogPresetByNormalizedName(catalog, metadataToada, targetPreset.id);
  if (
    otherByMetadata &&
    hasEditedToadaDivergedFromActivePreset(metadataToada, targetPreset, loadedAnchor, catalog)
  ) {
    return {
      action: 'detach_to_name_lookup',
      reason: 'metadata_matches_other_preset',
      matchedOtherPresetId: otherByMetadata.id,
    };
  }

  if (isPresetLockedOrSanctuarized(targetPreset)) {
    if (saveSource === 'quick_intercept' || saveSource === 'autosave') {
      return { action: 'block_locked', reason: 'locked_implicit_save_forbidden' };
    }
    if (!explicitUnlockConfirmed) {
      return { action: 'block_locked', reason: 'locked_requires_explicit_unlock' };
    }
  }

  return { action: 'allow' };
}
