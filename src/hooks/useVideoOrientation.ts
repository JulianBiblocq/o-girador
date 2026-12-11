/**
 * Hook modulaire de détection et résolution d'orientation vidéo (9:16 Portrait / 16:9 Paysage).
 * - Priorité 1 : choix sauvegardé `savedOrientation` (`'portrait' | 'landscape'`).
 * - Priorité 2 (`'auto'` / `undefined`) : détection synchrone par URL, cache `localStorage`,
 *   métadonnées natives `<video>` ou sonde `oEmbed` asynchrone (YouTube / Vimeo).
 * - Ne mute jamais `metadata` ni `isDirty` lors d'une détection automatique en consultation.
 */

import { useCallback, useEffect, useState, type SyntheticEvent } from 'react';
import type { ResolvedVideoAspect, VideoOrientationPreference } from '../types';
import {
  detectSynchronousVideoAspect,
  isDirectVideoFileUrl,
  normalizeVideoUrlKey,
} from '../utils/videoOrientationHelpers';
import {
  getCachedVideoAspect,
  probeVideoAspectViaOEmbed,
  setCachedVideoAspect,
} from '../utils/videoAspectCache';

export interface UseVideoOrientationParams {
  url?: string | null;
  savedOrientation?: VideoOrientationPreference;
}

export interface UseVideoOrientationResult {
  orientation: ResolvedVideoAspect;
  preference: VideoOrientationPreference;
  isDetecting: boolean;
  handleVideoLoadedMetadata: (event: SyntheticEvent<HTMLVideoElement>) => void;
}

function resolveInitialAutoAspect(url: string): ResolvedVideoAspect | null {
  if (!url) return null;
  const syncAspect = detectSynchronousVideoAspect(url);
  if (syncAspect) return syncAspect;
  return getCachedVideoAspect(url);
}

export function useVideoOrientation({
  url,
  savedOrientation,
}: UseVideoOrientationParams): UseVideoOrientationResult {
  const normalizedUrl = normalizeVideoUrlKey(url);
  const preference: VideoOrientationPreference =
    savedOrientation === 'portrait' || savedOrientation === 'landscape'
      ? savedOrientation
      : 'auto';

  const [detectedAspect, setDetectedAspect] = useState<ResolvedVideoAspect>(
    () => resolveInitialAutoAspect(normalizedUrl) ?? 'landscape'
  );
  const [isDetecting, setIsDetecting] = useState(false);

  useEffect(() => {
    if (preference !== 'auto' || !normalizedUrl) {
      setIsDetecting(false);
      return;
    }

    const immediate = resolveInitialAutoAspect(normalizedUrl);
    if (immediate) {
      setDetectedAspect(immediate);
      setIsDetecting(false);
      return;
    }

    setDetectedAspect('landscape');

    if (isDirectVideoFileUrl(normalizedUrl)) {
      setIsDetecting(false);
      return;
    }

    const controller = new AbortController();
    let active = true;
    setIsDetecting(true);

    void probeVideoAspectViaOEmbed(normalizedUrl, controller.signal).then((aspect) => {
      if (!active || controller.signal.aborted) return;
      setIsDetecting(false);
      if (aspect) {
        setCachedVideoAspect(normalizedUrl, aspect);
        setDetectedAspect(aspect);
      }
    });

    return () => {
      active = false;
      controller.abort();
    };
  }, [normalizedUrl, preference]);

  const handleVideoLoadedMetadata = useCallback(
    (event: SyntheticEvent<HTMLVideoElement>) => {
      const videoEl = event.currentTarget;
      if (!videoEl || !videoEl.videoWidth || !videoEl.videoHeight) return;
      const aspect: ResolvedVideoAspect =
        videoEl.videoHeight > videoEl.videoWidth ? 'portrait' : 'landscape';
      if (normalizedUrl) {
        setCachedVideoAspect(normalizedUrl, aspect);
      }
      if (preference === 'auto') {
        setDetectedAspect(aspect);
      }
    },
    [normalizedUrl, preference]
  );

  const orientation: ResolvedVideoAspect =
    preference === 'auto' ? detectedAspect : preference;

  return {
    orientation,
    preference,
    isDetecting,
    handleVideoLoadedMetadata,
  };
}
