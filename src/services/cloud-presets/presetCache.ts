import { Preset } from '../../types';

export interface CachedCloudPresetDocMeta {
  id: string;
  name?: string;
  ownerId?: string | null;
  isLocked?: boolean;
  audioUrl?: string | null;
}

export const CLOUD_PRESETS_COLLECTION = 'presets';
export const presetCache = new Map<string, Preset>();
export const presetDocMetaCache = new Map<string, CachedCloudPresetDocMeta>();

export const normalizePresetName = (name: string): string =>
  (name || '')
    .replace(/\.json$/i, '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')
    .trim();
