/**
 * Stockage léger de l'ancre du preset Cloud chargé et purge navigateur sans dépendance store.
 * Brise tout cycle d'import entre les slices Zustand et `cloudPresetState.ts`.
 */
import type { LoadedCloudPresetAnchor } from './presetTargetNameRules';

export const ACTIVE_CLOUD_PRESET_STORAGE_KEY = 'girador_last_loaded_preset_id';

export interface ActiveCloudPresetAnchorInput {
  catalogName?: string | null;
  baselineToada?: string | null;
}

let loadedAnchor: LoadedCloudPresetAnchor = {
  activeCloudPresetId: null,
  loadedCatalogName: '',
  loadedBaselineToada: '',
};

/** Retourne l'ancre mémorisée du dernier preset Cloud chargé dans la session. */
export function getLoadedCloudPresetAnchor(): LoadedCloudPresetAnchor {
  return { ...loadedAnchor };
}

/** Met à jour l'ancre en mémoire sans effet secondaire de stockage. */
export function updateLoadedCloudPresetAnchor(
  presetId: string,
  anchor?: ActiveCloudPresetAnchorInput
): void {
  if (!presetId) return;
  const sameId = loadedAnchor.activeCloudPresetId === presetId;
  loadedAnchor = {
    activeCloudPresetId: presetId,
    loadedCatalogName:
      anchor?.catalogName !== undefined
        ? (anchor.catalogName || '').trim()
        : sameId
        ? loadedAnchor.loadedCatalogName
        : '',
    loadedBaselineToada:
      anchor?.baselineToada !== undefined
        ? (anchor.baselineToada || '').trim()
        : sameId
        ? loadedAnchor.loadedBaselineToada
        : '',
  };
}

/** Réinitialise l'ancre mémoire, `localStorage` et le paramètre URL `?loadPreset=`. */
export function clearBrowserCloudPresetPointer(): void {
  loadedAnchor = {
    activeCloudPresetId: null,
    loadedCatalogName: '',
    loadedBaselineToada: '',
  };
  if (typeof window === 'undefined') return;
  try {
    localStorage.removeItem(ACTIVE_CLOUD_PRESET_STORAGE_KEY);
    const url = new URL(window.location.href);
    if (url.searchParams.has('loadPreset')) {
      url.searchParams.delete('loadPreset');
      window.history.replaceState(null, '', url.toString());
    }
    window.dispatchEvent(new CustomEvent('girador-reset-active-preset'));
  } catch (err) {
    console.warn('[CloudPresetState] Erreur lors de la réinitialisation:', err);
  }
}
