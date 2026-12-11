import { vouVadiarPreset, baqueDeImalePreset, ASSETS_BASE_URL, instrumentsConfig } from '../../data';
import { getLocalLibrary } from '../../library';
import { notifyToast } from '../../utils/toastHelper';
import { presetDocMetaCache } from '../../services/cloud-presets/presetCache';
import { getDefaultSignatureTuning } from '../../utils/audio/lutherieFactoryPresets';

export interface FetchedFallbackPresetResult {
  preset: any;
  cloudPresetId: string | null;
  cloudPresetName?: string | null;
}

function stampSignatureTuningOnStaticFallback(rawPreset: any): any {
  if (!rawPreset || typeof rawPreset !== 'object') return rawPreset;
  const cloned = JSON.parse(JSON.stringify(rawPreset));
  if (Array.isArray(cloned.tracks)) {
    cloned.tracks.forEach((tr: any) => {
      if (tr && !tr.isBusFolder && tr.tuning === undefined) {
        tr.tuning = getDefaultSignatureTuning(instrumentsConfig[tr.instrumentIdx]?.id);
      }
    });
  } else if (Array.isArray(cloned.circles)) {
    cloned.circles.forEach((c: any) => {
      if (c && c.tuning === undefined) {
        c.tuning = getDefaultSignatureTuning(instrumentsConfig[c.instrumentIdx]?.id);
      }
    });
  }
  return cloned;
}

export async function fetchFallbackPresetData(
  name: string,
  lang: string,
  t: (key: string) => string
): Promise<FetchedFallbackPresetResult | null> {
  if (name.startsWith('cloud:')) {
    const id = name.replace('cloud:', '');
    const { getCloudPreset } = await import('../../cloudLibrary');
    const p = await getCloudPreset(id);
    if (!p || !Array.isArray(p.tracks) || p.tracks.length === 0) {
      console.warn('[loadFallbackPreset] Invalid cloud preset or empty tracks, falling back to default preset:', id);
      return {
        preset: stampSignatureTuningOnStaticFallback(vouVadiarPreset),
        cloudPresetId: null,
        cloudPresetName: null,
      };
    }
    const cachedMeta = presetDocMetaCache.get(id);
    return {
      preset: { ...p, metadata: { ...(p.metadata || ({} as any)), morceauId: id } },
      cloudPresetId: id,
      cloudPresetName: cachedMeta?.name ?? null,
    };
  }

  if (name.startsWith('local:')) {
    const id = name.replace('local:', '');
    const localLib = await getLocalLibrary();
    const p = localLib[id];
    if (!p) {
      notifyToast(t('invalidFile') || (lang === 'fr' ? 'Fichier invalide' : 'Arquivo inválido'), 'error');
      return null;
    }
    return { preset: p, cloudPresetId: null, cloudPresetName: null };
  }

  if (name.endsWith('.json')) {
    try {
      const response = await fetch(`${ASSETS_BASE_URL}presets/${encodeURI(name)}`);
      const ct = response.headers?.get?.('content-type') || '';
      if (!response.ok || ct.toLowerCase().includes('text/html')) throw new Error('Network response was not valid JSON');
      return {
        preset: stampSignatureTuningOnStaticFallback(await response.json()),
        cloudPresetId: null,
        cloudPresetName: null,
      };
    } catch (error) {
      console.warn('[audioPresetLoader] Fallback to embedded static preset after fetch failure:', name, error);
      return {
        preset: stampSignatureTuningOnStaticFallback(name.toLowerCase().includes('imale') ? baqueDeImalePreset : vouVadiarPreset),
        cloudPresetId: null,
        cloudPresetName: null,
      };
    }
  }

  return {
    preset: stampSignatureTuningOnStaticFallback(name === 'baque-de-imale' ? baqueDeImalePreset : vouVadiarPreset),
    cloudPresetId: null,
    cloudPresetName: null,
  };
}
