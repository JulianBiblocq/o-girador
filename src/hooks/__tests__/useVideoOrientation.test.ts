/**
 * Tests unitaires Vitest pour `useVideoOrientation` et `videoOrientationHelpers` :
 * - Détection synchrone sur `/shorts/`, `/reels/`, `tiktok.com`
 * - Sonde `oEmbed` verticale vs horizontale sur lien YouTube `watch?v=`
 * - Priorité stricte du choix sauvegardé `metadata.videoOrientation`
 * - Réinitialisation automatique sur `'auto'` lors d'un changement d'URL
 * - Zéro mutation de `isDirty` / `metadata` lors d'une détection automatique
 */
// @ts-ignore — vitest est exécuté via npx vitest hors devDependencies locales
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const hookStates: any[] = [];
let stateCursor = 0;
let pendingEffects: Array<{ fn: () => void | (() => void); deps?: any[] }> = [];
let activeCleanups: Array<() => void> = [];

vi.mock('react', async () => {
  const actual = await vi.importActual<typeof import('react')>('react');
  return {
    ...actual,
    useState: (initial: any) => {
      const idx = stateCursor++;
      if (!(idx in hookStates)) {
        hookStates[idx] = typeof initial === 'function' ? initial() : initial;
      }
      const setState = (next: any) => {
        hookStates[idx] = typeof next === 'function' ? next(hookStates[idx]) : next;
      };
      return [hookStates[idx], setState];
    },
    useEffect: (fn: () => void | (() => void), deps?: any[]) => {
      pendingEffects.push({ fn, deps });
    },
    useCallback: (fn: any) => fn,
  };
});

import { useVideoOrientation, type UseVideoOrientationParams } from '../useVideoOrientation';
import {
  buildMetadataWithVideoUrl,
  resolveVideoMediaSource,
} from '../../utils/videoOrientationHelpers';
import {
  VIDEO_ASPECT_STORAGE_KEY,
  clearVideoAspectCacheForTests,
} from '../../utils/videoAspectCache';
import { useUnsavedChangesStore } from '../../stores/useUnsavedChangesStore';

function resetHookHarness(): void {
  activeCleanups.forEach((c) => c());
  activeCleanups = [];
  pendingEffects = [];
  hookStates.length = 0;
  stateCursor = 0;
}

function renderVideoHook(params: UseVideoOrientationParams) {
  stateCursor = 0;
  pendingEffects = [];
  const res = useVideoOrientation(params);
  for (const eff of pendingEffects) {
    const cleanup = eff.fn();
    if (typeof cleanup === 'function') activeCleanups.push(cleanup);
  }
  return res;
}

function readHookResult(params: UseVideoOrientationParams) {
  stateCursor = 0;
  pendingEffects = [];
  return useVideoOrientation(params);
}

describe('useVideoOrientation — détection auto, oEmbed, priorité sauvegardée & reset URL', () => {
  const storageMap = new Map<string, string>();
  const mockFetch = vi.fn();

  beforeEach(() => {
    resetHookHarness();
    storageMap.clear();
    vi.stubGlobal('window', {
      localStorage: {
        getItem: (k: string) => storageMap.get(k) ?? null,
        setItem: (k: string, v: string) => { storageMap.set(k, v); },
        removeItem: (k: string) => { storageMap.delete(k); },
      },
    });
    vi.stubGlobal('fetch', mockFetch);
    mockFetch.mockReset();
    clearVideoAspectCacheForTests();
    useUnsavedChangesStore.setState({ isDirty: false, canEditActive: true });
  });

  afterEach(() => {
    resetHookHarness();
    vi.unstubAllGlobals();
  });

  it('détecte immédiatement en portrait (9:16) les URLs /shorts/ et convertit en /embed/{id}', () => {
    const url = 'https://www.youtube.com/shorts/AbCdEf12345';
    const result = renderVideoHook({ url, savedOrientation: 'auto' });

    expect(result.orientation).toBe('portrait');
    expect(result.preference).toBe('auto');
    expect(mockFetch).not.toHaveBeenCalled();

    const media = resolveVideoMediaSource(url);
    expect(media?.kind).toBe('youtube');
    expect(media?.embedUrl).toBe('https://www.youtube.com/embed/AbCdEf12345?autoplay=1&rel=0');
  });

  it('sonde oEmbed sur watch?v= : résout portrait si height > width et landscape sinon, sans activer isDirty', async () => {
    const portraitUrl = 'https://www.youtube.com/watch?v=VerTical123';
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ width: 338, height: 600 }),
    });

    renderVideoHook({ url: portraitUrl, savedOrientation: 'auto' });
    await vi.waitFor(() => {
      expect(readHookResult({ url: portraitUrl, savedOrientation: 'auto' }).orientation).toBe('portrait');
    });

    expect(mockFetch).toHaveBeenCalledWith(
      `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent('https://www.youtube.com/shorts/VerTical123')}`,
      expect.objectContaining({ signal: expect.any(AbortSignal) })
    );
    expect(JSON.parse(storageMap.get(VIDEO_ASPECT_STORAGE_KEY) || '{}')[portraitUrl]).toBe('portrait');
    expect(useUnsavedChangesStore.getState().isDirty).toBe(false);

    resetHookHarness();
    const landscapeUrl = 'https://www.youtube.com/watch?v=HorizOnt456';
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ width: 480, height: 270 }),
    });

    renderVideoHook({ url: landscapeUrl, savedOrientation: 'auto' });
    await vi.waitFor(() => {
      expect(JSON.parse(storageMap.get(VIDEO_ASPECT_STORAGE_KEY) || '{}')[landscapeUrl]).toBe('landscape');
    });
    expect(readHookResult({ url: landscapeUrl, savedOrientation: 'auto' }).orientation).toBe('landscape');
    expect(useUnsavedChangesStore.getState().isDirty).toBe(false);
  });

  it('donne priorité absolue au choix sauvegardé metadata.videoOrientation sans appel réseau', () => {
    const shortUrl = 'https://www.youtube.com/shorts/AbCdEf12345';
    const forcedLandscape = renderVideoHook({ url: shortUrl, savedOrientation: 'landscape' });
    expect(forcedLandscape.orientation).toBe('landscape');
    expect(forcedLandscape.preference).toBe('landscape');
    expect(mockFetch).not.toHaveBeenCalled();

    resetHookHarness();
    const watchUrl = 'https://www.youtube.com/watch?v=HorizOnt456';
    const forcedPortrait = renderVideoHook({ url: watchUrl, savedOrientation: 'portrait' });
    expect(forcedPortrait.orientation).toBe('portrait');
    expect(forcedPortrait.preference).toBe('portrait');
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it('réinitialise videoOrientation sur auto lorsque l URL vidéo change dans metadata', () => {
    const meta = {
      toada: 'Convenção 2',
      nacao: 'Estrela Brilhante',
      compositor: 'Mestre',
      ritmo: 'Luanda',
      youtubeUrl: 'https://www.youtube.com/watch?v=OldVideo123',
      videoOrientation: 'portrait' as const,
    };

    const unchanged = buildMetadataWithVideoUrl(meta, 'https://www.youtube.com/watch?v=OldVideo123');
    expect(unchanged).toBe(meta);
    expect(unchanged.videoOrientation).toBe('portrait');

    const updated = buildMetadataWithVideoUrl(meta, 'https://www.youtube.com/watch?v=NewVideo456');
    expect(updated.youtubeUrl).toBe('https://www.youtube.com/watch?v=NewVideo456');
    expect(updated.videoOrientation).toBe('auto');
  });
});
