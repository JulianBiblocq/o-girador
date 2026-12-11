/**
 * Cache mémoire + `localStorage` (`girador_video_aspect_v1`) et sonde `oEmbed`
 * sans clé API (YouTube / Vimeo) pour l'orientation vidéo automatique.
 */

import type { ResolvedVideoAspect } from '../types';
import {
  extractVimeoVideoId,
  extractYouTubeVideoId,
  normalizeVideoUrlKey,
} from './videoOrientationHelpers';

export const VIDEO_ASPECT_STORAGE_KEY = 'girador_video_aspect_v1';
const MAX_CACHE_ENTRIES = 200;

const memoryAspectCache = new Map<string, ResolvedVideoAspect>();

function readStorageCache(): Record<string, ResolvedVideoAspect> {
  if (typeof window === 'undefined' || !window.localStorage) return {};
  try {
    const raw = window.localStorage.getItem(VIDEO_ASPECT_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function getCachedVideoAspect(rawUrl?: string | null): ResolvedVideoAspect | null {
  const key = normalizeVideoUrlKey(rawUrl);
  if (!key) return null;
  const inMem = memoryAspectCache.get(key);
  if (inMem) return inMem;
  const stored = readStorageCache()[key];
  if (stored === 'portrait' || stored === 'landscape') {
    memoryAspectCache.set(key, stored);
    return stored;
  }
  return null;
}

export function setCachedVideoAspect(rawUrl: string, aspect: ResolvedVideoAspect): void {
  const key = normalizeVideoUrlKey(rawUrl);
  if (!key) return;
  memoryAspectCache.set(key, aspect);
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    const cache = readStorageCache();
    cache[key] = aspect;
    const keys = Object.keys(cache);
    if (keys.length > MAX_CACHE_ENTRIES) {
      for (const oldKey of keys.slice(0, keys.length - MAX_CACHE_ENTRIES)) {
        delete cache[oldKey];
      }
    }
    window.localStorage.setItem(VIDEO_ASPECT_STORAGE_KEY, JSON.stringify(cache));
  } catch {
    // Quota ou navigation privée : repli silencieux en cache mémoire.
  }
}

export function clearVideoAspectCacheForTests(): void {
  memoryAspectCache.clear();
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.removeItem(VIDEO_ASPECT_STORAGE_KEY);
    } catch {}
  }
}

/** Sonde `oEmbed` sans clé API pour YouTube et Vimeo (repli silencieux sur `null`). */
export async function probeVideoAspectViaOEmbed(
  rawUrl: string,
  signal?: AbortSignal
): Promise<ResolvedVideoAspect | null> {
  const url = normalizeVideoUrlKey(rawUrl);
  if (!url || typeof fetch !== 'function') return null;

  let endpoint: string | null = null;
  const ytId = extractYouTubeVideoId(url);
  if (ytId) {
    const shortsUrl = `https://www.youtube.com/shorts/${ytId}`;
    endpoint = `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(shortsUrl)}`;
  } else if (extractVimeoVideoId(url)) {
    endpoint = `https://vimeo.com/api/oembed.json?url=${encodeURIComponent(url)}`;
  }
  if (!endpoint) return null;

  try {
    const response = await fetch(endpoint, { signal });
    if (!response.ok) return null;
    const data = await response.json();
    const width = Number(data?.width);
    const height = Number(data?.height);
    if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
      return null;
    }
    return height > width ? 'portrait' : 'landscape';
  } catch {
    return null;
  }
}
