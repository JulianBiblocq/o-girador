/**
 * elasticVocalAssetCache.ts
 * Cache LRU borné et orchestration Web Worker des assets vocaux élastiques
 * indexés par `(patternKey, sampleRate, deltaSemitones)` — 100 % indépendant du BPM.
 * Inclut la continuité live (fallback sur le dernier asset WSOLA chargé pendant le calcul Worker)
 * et le versionnage `generationId` anti-engorgement (`elasticVocalWorkerQueue.ts`).
 */
import type { VocalSyllableAnchor } from '../../types/pattern.types';
import {
  buildElasticVocalAsset,
  buildElasticVocalAssetAsync,
  type ElasticVocalAsset,
  extractMonoPcmFromAudioBuffer,
} from './elasticVocalAssetBuilder';
import {
  advanceElasticVocalGeneration,
  clearPendingElasticWorkerJobs,
  enqueueElasticVocalWorkerJob,
  evictPendingElasticJobsByPrefix,
  getCurrentElasticVocalGeneration,
  getOrCreateElasticWorker,
  getPendingElasticPromises,
  setElasticWorkerFactoryForTests,
} from './elasticVocalWorkerQueue';
import { registerVocalDspClearHook, registerVocalDspPrefixEvictionHook } from './vocalDspLruStore';

export type { ElasticVocalAsset };
export {
  advanceElasticVocalGeneration,
  getCurrentElasticVocalGeneration,
  setElasticWorkerFactoryForTests,
};

export const DEFAULT_MAX_ELASTIC_VOCAL_ASSETS = 32;

const assetCache = new Map<string, ElasticVocalAsset>();
const assetReadyListeners = new Set<(asset: ElasticVocalAsset) => void>();
const assetEvictListeners = new Set<(evictedKeys: string[]) => void>();
const assetClearListeners = new Set<() => void>();

let maxElasticAssets = DEFAULT_MAX_ELASTIC_VOCAL_ASSETS;
let vocalWorkletActiveFlag = false;

export function setVocalWorkletActiveFlag(active: boolean): void {
  vocalWorkletActiveFlag = Boolean(active);
}

export function isVocalWorkletActive(): boolean {
  return vocalWorkletActiveFlag;
}

export function buildElasticVocalAssetKey(
  patternKey: string | number,
  sampleRate: number,
  deltaSemitones: number,
  isPolyphonic = false
): string {
  const safeSr = Math.round(sampleRate > 0 ? sampleRate : 44100);
  const safeSt = Math.round((Number.isFinite(deltaSemitones) ? deltaSemitones : 0) * 100);
  return isPolyphonic
    ? `${String(patternKey)}__elastic_${safeSr}_${safeSt}_poly`
    : `${String(patternKey)}__elastic_${safeSr}_${safeSt}`;
}

export function registerElasticAssetCallbacks(callbacks: {
  onReady?: (asset: ElasticVocalAsset) => void;
  onEvictKeys?: (evictedKeys: string[]) => void;
  onClear?: () => void;
}): () => void {
  if (callbacks.onReady) assetReadyListeners.add(callbacks.onReady);
  if (callbacks.onEvictKeys) assetEvictListeners.add(callbacks.onEvictKeys);
  if (callbacks.onClear) assetClearListeners.add(callbacks.onClear);
  return () => {
    if (callbacks.onReady) assetReadyListeners.delete(callbacks.onReady);
    if (callbacks.onEvictKeys) assetEvictListeners.delete(callbacks.onEvictKeys);
    if (callbacks.onClear) assetClearListeners.delete(callbacks.onClear);
  };
}

function getLruElasticAsset(assetKey: string): ElasticVocalAsset | undefined {
  const existing = assetCache.get(assetKey);
  if (!existing) return undefined;
  assetCache.delete(assetKey);
  assetCache.set(assetKey, existing);
  return existing;
}

export function getCachedElasticVocalAsset(
  patternKey: string | number,
  sampleRate: number,
  deltaSemitones: number,
  isPolyphonic = false
): ElasticVocalAsset | undefined {
  return getLruElasticAsset(buildElasticVocalAssetKey(patternKey, sampleRate, deltaSemitones, isPolyphonic));
}

/**
 * Retourne le dernier asset élastique déjà en cache (idéalement déjà chargé dans le Worklet)
 * pour un motif donné, afin d'assurer la continuité WSOLA au bon BPM pendant un calcul Worker.
 */
export function getLatestCachedElasticVocalAssetForPattern(
  patternKey: string | number,
  sampleRate: number,
  isPolyphonic = false,
  preferredAssetKeys?: ReadonlySet<string>
): ElasticVocalAsset | undefined {
  const targetPattern = String(patternKey);
  const safeSr = Math.round(sampleRate > 0 ? sampleRate : 44100);
  const poly = Boolean(isPolyphonic);
  const entries = Array.from(assetCache.values());
  let fallback: ElasticVocalAsset | undefined;

  for (let i = entries.length - 1; i >= 0; i--) {
    const asset = entries[i];
    if (asset.patternKey !== targetPattern) continue;
    if (Math.round(asset.sampleRate) !== safeSr) continue;
    if (Boolean(asset.isPolyphonic) !== poly) continue;
    if (preferredAssetKeys && preferredAssetKeys.has(asset.assetKey)) {
      return asset;
    }
    if (!fallback) fallback = asset;
  }
  return fallback;
}

function setLruElasticAsset(asset: ElasticVocalAsset): void {
  if (assetCache.has(asset.assetKey)) {
    assetCache.delete(asset.assetKey);
  }
  assetCache.set(asset.assetKey, asset);
  const evictedKeys: string[] = [];
  while (assetCache.size > maxElasticAssets) {
    const oldestKey = assetCache.keys().next().value;
    if (oldestKey === undefined) break;
    assetCache.delete(oldestKey);
    evictedKeys.push(oldestKey);
  }
  if (evictedKeys.length > 0) {
    assetEvictListeners.forEach((cb) => cb(evictedKeys));
  }
  assetReadyListeners.forEach((cb) => cb(asset));
}

export function getOrComputeElasticVocalAssetSync(
  patternKey: string | number,
  sourceBuffer: AudioBuffer,
  deltaSemitones: number,
  vocalSyllableAnchors?: readonly VocalSyllableAnchor[],
  recordedBpm?: number,
  isPolyphonic = false
): ElasticVocalAsset {
  const assetKey = buildElasticVocalAssetKey(patternKey, sourceBuffer.sampleRate, deltaSemitones, isPolyphonic);
  const hit = getLruElasticAsset(assetKey);
  if (hit) return hit;

  const rawPcm = extractMonoPcmFromAudioBuffer(sourceBuffer);
  const asset = buildElasticVocalAsset({
    assetKey,
    patternKey: String(patternKey),
    rawPcm,
    sampleRate: sourceBuffer.sampleRate,
    deltaSemitones,
    vocalSyllableAnchors,
    recordedBpm,
    isPolyphonic,
  });
  setLruElasticAsset(asset);
  return asset;
}

export interface RequestElasticVocalAssetOptions {
  priority?: number;
  generationId?: number;
}

export async function requestElasticVocalAssetAsync(
  patternKey: string | number,
  sourceBuffer: AudioBuffer,
  deltaSemitones: number,
  vocalSyllableAnchors?: readonly VocalSyllableAnchor[],
  recordedBpm?: number,
  isPolyphonic = false,
  options: RequestElasticVocalAssetOptions = {}
): Promise<ElasticVocalAsset | null> {
  const assetKey = buildElasticVocalAssetKey(patternKey, sourceBuffer.sampleRate, deltaSemitones, isPolyphonic);
  const hit = getLruElasticAsset(assetKey);
  if (hit) return hit;

  const worker = getOrCreateElasticWorker();
  if (!worker) {
    const rawPcm = extractMonoPcmFromAudioBuffer(sourceBuffer);
    const asset = await buildElasticVocalAssetAsync({
      assetKey,
      patternKey: String(patternKey),
      rawPcm,
      sampleRate: sourceBuffer.sampleRate,
      deltaSemitones,
      vocalSyllableAnchors,
      recordedBpm,
      isPolyphonic,
    });
    setLruElasticAsset(asset);
    return asset;
  }

  return enqueueElasticVocalWorkerJob(
    {
      assetKey,
      patternKey: String(patternKey),
      sourceBuffer,
      deltaSemitones,
      vocalSyllableAnchors,
      recordedBpm,
      isPolyphonic: Boolean(isPolyphonic),
      priority: options.priority ?? 10,
      generationId: options.generationId ?? getCurrentElasticVocalGeneration(),
    },
    (asset) => {
      setLruElasticAsset(asset);
    }
  );
}

/**
 * Attend de manière bornée la fin des pré-calculs d'assets élastiques déjà en cours.
 * Si `targetAssetKeys` est fourni, attend exclusivement les motifs nécessaires au démarrage immédiat.
 */
export async function awaitPendingElasticVocalAssets(
  timeoutMs = 1500,
  targetAssetKeys?: readonly string[]
): Promise<void> {
  const pending = getPendingElasticPromises(targetAssetKeys);
  if (pending.length === 0) return;
  const all = Promise.allSettled(pending).then(() => undefined);
  let timer: ReturnType<typeof setTimeout> | null = null;
  await Promise.race([
    all,
    new Promise<void>((resolve) => {
      timer = setTimeout(resolve, Math.max(50, timeoutMs));
    }),
  ]).finally(() => {
    if (timer) clearTimeout(timer);
  });
}

export function evictElasticVocalAssetsByPrefix(baseKeyOrPatternId: string | number): number {
  const token = String(baseKeyOrPatternId).trim();
  if (!token) return 0;
  const directPrefix = `${token}__elastic_`;
  const suffixPrefix = `_${token}__elastic_`;
  const removedKeys: string[] = [];

  for (const key of Array.from(assetCache.keys())) {
    if (key.startsWith(directPrefix) || key.includes(suffixPrefix)) {
      assetCache.delete(key);
      removedKeys.push(key);
    }
  }
  evictPendingElasticJobsByPrefix(token);
  if (removedKeys.length > 0) {
    assetEvictListeners.forEach((cb) => cb(removedKeys));
  }
  return removedKeys.length;
}

export function clearElasticVocalAssetCache(): void {
  assetCache.clear();
  clearPendingElasticWorkerJobs();
  assetClearListeners.forEach((cb) => cb());
}

export function getElasticVocalAssetCacheSize(): number {
  return assetCache.size;
}

export function getElasticVocalAssetCacheKeys(): string[] {
  return Array.from(assetCache.keys());
}

export function setMaxElasticVocalAssetsForTests(limit: number = DEFAULT_MAX_ELASTIC_VOCAL_ASSETS): void {
  maxElasticAssets = Math.max(1, Math.floor(limit));
}

registerVocalDspPrefixEvictionHook(evictElasticVocalAssetsByPrefix);
registerVocalDspClearHook(clearElasticVocalAssetCache);
