/**
 * Détecte si une injection de partition papier enrichit le morceau déjà ouvert
 * (mode `__active_song__` ou titre normalisé identique) plutôt qu'elle ne le remplace.
 */

import { useSequencerStore } from '../../stores/useSequencerStore';
import { normalizePresetName } from '../../hooks/queries/useCloudPresets';

export function isPaperEnrichmentMode(
  presetId?: string,
  incomingTitle?: string
): boolean {
  if (presetId === '__active_song__') return true;
  const curMeta = useSequencerStore.getState().metadata;
  const currentSongName = curMeta?.toada || curMeta?.ritmo || '';
  const candidate = (incomingTitle || '').trim();
  if (!candidate || !currentSongName) return false;
  return normalizePresetName(candidate) === normalizePresetName(currentSongName);
}
