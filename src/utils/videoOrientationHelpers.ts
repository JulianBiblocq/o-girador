/**
 * Utilitaires purs d'extraction d'URL vidéo, détection synchrone d'orientation
 * (YouTube Shorts, Reels, TikTok) et réinitialisation de `videoOrientation` au changement d'URL.
 */

import type {
  PresetMetadata,
  ResolvedVideoAspect,
  VideoOrientationPreference,
} from '../types';

export type VideoMediaKind = 'youtube' | 'vimeo' | 'direct';

export interface ResolvedVideoMedia {
  kind: VideoMediaKind;
  videoId?: string;
  embedUrl?: string;
  thumbUrl?: string;
  directUrl?: string;
}

const YOUTUBE_ID_RE =
  /(?:youtu\.be\/|youtube\.com\/(?:embed\/|v\/|watch\?v=|watch\?.+&v=|shorts\/))([\w-]{11})/;
const VIMEO_ID_RE = /vimeo\.com\/(?:video\/)?(\d+)/i;
const DIRECT_VIDEO_RE = /\.(?:mp4|webm|mov|m4v|ogg)(?:[?#].*)?$/i;
const PORTRAIT_URL_RE = /(?:\/shorts\/|\/reels?\/|tiktok\.com)/i;

export function normalizeVideoUrlKey(rawUrl?: string | null): string {
  return typeof rawUrl === 'string' ? rawUrl.trim() : '';
}

export function extractYouTubeVideoId(rawUrl?: string | null): string | null {
  const url = normalizeVideoUrlKey(rawUrl);
  if (!url) return null;
  const match = url.match(YOUTUBE_ID_RE);
  return match ? match[1] : null;
}

export function extractVimeoVideoId(rawUrl?: string | null): string | null {
  const url = normalizeVideoUrlKey(rawUrl);
  if (!url) return null;
  const match = url.match(VIMEO_ID_RE);
  return match ? match[1] : null;
}

export function isDirectVideoFileUrl(rawUrl?: string | null): boolean {
  const url = normalizeVideoUrlKey(rawUrl);
  if (!url) return false;
  if (DIRECT_VIDEO_RE.test(url)) return true;
  if (
    url.includes('firebasestorage.googleapis.com') &&
    /(?:%2F|\/)[^?]+\.(?:mp4|webm|mov|m4v|ogg)/i.test(url)
  ) {
    return true;
  }
  return false;
}

/** Détection synchrone par motif d'URL (YouTube Shorts, Reels, TikTok). */
export function detectSynchronousVideoAspect(rawUrl?: string | null): ResolvedVideoAspect | null {
  const url = normalizeVideoUrlKey(rawUrl);
  if (!url) return null;
  if (PORTRAIT_URL_RE.test(url)) return 'portrait';
  return null;
}

export function resolveVideoMediaSource(rawUrl?: string | null): ResolvedVideoMedia | null {
  const url = normalizeVideoUrlKey(rawUrl);
  if (!url) return null;
  const ytId = extractYouTubeVideoId(url);
  if (ytId) {
    return {
      kind: 'youtube',
      videoId: ytId,
      embedUrl: `https://www.youtube.com/embed/${ytId}?autoplay=1&rel=0`,
      thumbUrl: `https://i.ytimg.com/vi/${ytId}/hqdefault.jpg`,
    };
  }
  const vimeoId = extractVimeoVideoId(url);
  if (vimeoId) {
    return {
      kind: 'vimeo',
      videoId: vimeoId,
      embedUrl: `https://player.vimeo.com/video/${vimeoId}?autoplay=1`,
    };
  }
  if (isDirectVideoFileUrl(url)) {
    return { kind: 'direct', directUrl: url };
  }
  return null;
}

/**
 * Met à jour `youtubeUrl` dans `PresetMetadata` en réinitialisant automatiquement
 * `videoOrientation` sur `'auto'` dès que l'adresse change.
 */
export function buildMetadataWithVideoUrl(
  metadata: PresetMetadata,
  nextUrl: string
): PresetMetadata {
  const prevNorm = normalizeVideoUrlKey(metadata.youtubeUrl);
  const nextNorm = normalizeVideoUrlKey(nextUrl);
  if (prevNorm === nextNorm) return metadata;
  const resetPref: VideoOrientationPreference = 'auto';
  return {
    ...metadata,
    youtubeUrl: nextUrl,
    videoOrientation: resetPref,
  };
}
