/**
 * elasticVocalAssetCache.ts
 * Cache LRU borné et orchestration Web Worker des assets vocaux élastiques
 * indexés par `(patternKey, sampleRate, deltaSemitones)` — 100 % indépendant du BPM.
 */
import type { VocalSyllableAnchor } from '../../types/pattern.types';
import type {
  PrepareElasticVocalAssetRequest,
  PrepareElasticVocalAssetResponse,
  VocalDspWorkerAnyResponse,
} from '../../workers/vocalDsp.worker';
import {
  buildElasticVocalAsset,
  type ElasticVocalAsset,
  extractMonoPcmFromAudioBuffer,
} from './elasticVocalAssetBuilder';
import { registerVocalDspClearHook, registerVocalDspPrefixEvictionHook } from './vocalDspLruStore';

export type { ElasticVocalAsset };

export const DEFAULT_MAX_ELASTIC_VOCAL_ASSETS = 32;

const assetCache = new Map<string, ElasticVocalAsset>();
const pendingAssetPromises = new Map<string, Promise<ElasticVocalAsset>>();
const assetReadyListeners = new Set<(asset: ElasticVocalAsset) => void>();
const assetEvictListeners = new Set<(evictedKeys: string[]) => void>();
const assetClearListeners = new Set<() => void>();

let maxElasticAssets = DEFAULT_MAX_ELASTIC_VOCAL_ASSETS;
let elasticWorkerInstance: Worker | null = null;
const elasticWorkerResolvers = new Map<string, (res: PrepareElasticVocalAssetResponse) => void>();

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

function getElasticDspWorker(): Worker | null {
  if (elasticWorkerInstance) return elasticWorkerInstance;
  if (typeof Worker === 'undefined' || typeof window === 'undefined') return null;
  try {
    elasticWorkerInstance = new Worker(new URL('../../workers/vocalDsp.worker.ts', import.meta.url), {
      type: 'module',
    });
    elasticWorkerInstance.onmessage = (e: MessageEvent<VocalDspWorkerAnyResponse>) => {
      const data = e.data;
      if (data && data.type === 'ELASTIC_VOCAL_ASSET_READY') {
        const cb = elasticWorkerResolvers.get(data.requestId);
        if (cb) {
          elasticWorkerResolvers.delete(data.requestId);
          cb(data);
        }
      }
    };
    return elasticWorkerInstance;
  } catch {
    return null;
  }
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

export async function requestElasticVocalAssetAsync(
  patternKey: string | number,
  sourceBuffer: AudioBuffer,
  deltaSemitones: number,
  vocalSyllableAnchors?: readonly VocalSyllableAnchor[],
  recordedBpm?: number,
  isPolyphonic = false
): Promise<ElasticVocalAsset> {
  const assetKey = buildElasticVocalAssetKey(patternKey, sourceBuffer.sampleRate, deltaSemitones, isPolyphonic);
  const hit = getLruElasticAsset(assetKey);
  if (hit) return hit;
  if (pendingAssetPromises.has(assetKey)) return pendingAssetPromises.get(assetKey)!;

  const worker = getElasticDspWorker();
  if (!worker) {
    return getOrComputeElasticVocalAssetSync(
      patternKey,
      sourceBuffer,
      deltaSemitones,
      vocalSyllableAnchors,
      recordedBpm,
      isPolyphonic
    );
  }

  const requestId = `${assetKey}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const rawPcm = extractMonoPcmFromAudioBuffer(sourceBuffer);
  const promise = new Promise<ElasticVocalAsset>((resolve) => {
    elasticWorkerResolvers.set(requestId, (res) => {
      pendingAssetPromises.delete(assetKey);
      const protectedSpans = Array.from({ length: res.protectedSpanStarts.length }, (_, idx) => ({
        startSample: res.protectedSpanStarts[idx],
        endSample: res.protectedSpanEnds[idx],
      }));
      const asset: ElasticVocalAsset = {
        assetKey: res.assetKey,
        patternKey: res.patternKey,
        sampleRate: res.sampleRate,
        deltaSemitones: res.deltaSemitones,
        pcm: res.pcm,
        epochs: res.epochs,
        epochPeriods: res.epochPeriods,
        epochVoiced: res.epochVoiced,
        protectedSpans,
        isPolyphonic: Boolean(res.isPolyphonic),
        durationSec: res.pcm.length / Math.max(1, res.sampleRate),
      };
      setLruElasticAsset(asset);
      resolve(asset);
    });

    const req: PrepareElasticVocalAssetRequest = {
      type: 'PREPARE_ELASTIC_VOCAL_ASSET',
      requestId,
      assetKey,
      patternKey: String(patternKey),
      rawPcm,
      sampleRate: sourceBuffer.sampleRate,
      deltaSemitones,
      vocalSyllableAnchors: vocalSyllableAnchors ? vocalSyllableAnchors.map((a) => ({ ...a })) : undefined,
      recordedBpm,
      isPolyphonic,
    };
    worker.postMessage(req, [rawPcm.buffer]);
  });

  pendingAssetPromises.set(assetKey, promise);
  return promise;
}

/** Attend de manière bornée la fin des pré-calculs d'assets élastiques déjà en cours (barrière à froid). */
export async function awaitPendingElasticVocalAssets(timeoutMs = 1500): Promise<void> {
  if (pendingAssetPromises.size === 0) return;
  const all = Promise.allSettled(Array.from(pendingAssetPromises.values())).then(() => undefined);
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
      pendingAssetPromises.delete(key);
      removedKeys.push(key);
    }
  }
  if (removedKeys.length > 0) {
    assetEvictListeners.forEach((cb) => cb(removedKeys));
  }
  return removedKeys.length;
}

export function clearElasticVocalAssetCache(): void {
  assetCache.clear();
  pendingAssetPromises.clear();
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
