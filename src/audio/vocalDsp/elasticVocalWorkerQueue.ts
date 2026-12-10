/**
 * elasticVocalWorkerQueue.ts
 * File d'ordonnancement sérialisée et prioritaire pour `vocalDsp.worker.ts` :
 * - Versionnage monotone `generationId` : toute vague de transposition obsolète est purgée
 *   instantanément côté Main Thread avant copie/transfert PCM et ignorée côté Worker.
 * - Un seul job en vol à la fois : permet la promotion dynamique de priorité (`M, M+1, M+2`)
 *   et empêche tout engorgement FIFO lors de clics rapides `+1 / -1`.
 * - Aucun asset obsolète n'est jamais mis en cache ni uploadé dans l'AudioWorklet.
 */
import type { VocalSyllableAnchor } from '../../types/pattern.types';
import type {
  PrepareElasticVocalAssetRequest,
  PrepareElasticVocalAssetResponse,
  SetElasticGenerationRequest,
  VocalDspWorkerAnyResponse,
} from '../../workers/vocalDsp.worker';
import {
  type ElasticVocalAsset,
  extractMonoPcmFromAudioBuffer,
} from './elasticVocalAssetBuilder';

export interface ElasticWorkerJobDescriptor {
  assetKey: string;
  patternKey: string;
  sourceBuffer: AudioBuffer;
  deltaSemitones: number;
  vocalSyllableAnchors?: readonly VocalSyllableAnchor[];
  recordedBpm?: number;
  isPolyphonic: boolean;
  priority: number;
  generationId: number;
}

interface InternalQueuedJob extends ElasticWorkerJobDescriptor {
  requestId: string;
  orderSeq: number;
  promise: Promise<ElasticVocalAsset | null>;
  resolve: (asset: ElasticVocalAsset | null) => void;
  onAssetReady: (asset: ElasticVocalAsset) => void;
}

let currentGenerationId = 1;
let orderCounter = 0;
let workerInstance: Worker | null = null;
let customWorkerFactory: (() => Worker | null) | null = null;
let inFlightJob: InternalQueuedJob | null = null;

const queuedJobs: InternalQueuedJob[] = [];
const pendingByAssetKey = new Map<string, InternalQueuedJob>();

export function getCurrentElasticVocalGeneration(): number {
  return currentGenerationId;
}

function attachWorkerMessageHandler(worker: Worker): void {
  worker.onmessage = (e: MessageEvent<VocalDspWorkerAnyResponse>) => {
    const data = e.data;
    if (!data) return;
    if (data.type === 'ELASTIC_VOCAL_ASSET_READY') {
      handleWorkerReadyResponse(data);
    } else if (data.type === 'ELASTIC_VOCAL_ASSET_CANCELLED') {
      handleWorkerCancelledResponse(data.requestId);
    }
  };
}

export function getOrCreateElasticWorker(): Worker | null {
  if (workerInstance) return workerInstance;
  if (customWorkerFactory) {
    workerInstance = customWorkerFactory();
    if (workerInstance) attachWorkerMessageHandler(workerInstance);
    return workerInstance;
  }
  if (typeof Worker === 'undefined' || typeof window === 'undefined') return null;
  try {
    workerInstance = new Worker(new URL('../../workers/vocalDsp.worker.ts', import.meta.url), {
      type: 'module',
    });
    attachWorkerMessageHandler(workerInstance);
    return workerInstance;
  } catch {
    return null;
  }
}

function resolveAndForget(job: InternalQueuedJob, value: ElasticVocalAsset | null): void {
  if (pendingByAssetKey.get(job.assetKey) === job) {
    pendingByAssetKey.delete(job.assetKey);
  }
  job.resolve(value);
}

function handleWorkerReadyResponse(res: PrepareElasticVocalAssetResponse): void {
  const job = inFlightJob && inFlightJob.requestId === res.requestId ? inFlightJob : null;
  if (job) inFlightJob = null;

  const resGen = res.generationId ?? job?.generationId ?? currentGenerationId;
  const isObsolete = resGen < currentGenerationId;

  if (job) {
    if (isObsolete) {
      resolveAndForget(job, null);
    } else {
      const protectedSpans = Array.from({ length: res.protectedSpanStarts.length }, (_, idx) => ({
        startSample: res.protectedSpanStarts[idx],
        endSample: res.protectedSpanEnds[idx],
      }));
      const asset: ElasticVocalAsset = {
        assetKey: res.assetKey,
        patternKey: res.patternKey,
        sampleRate: res.sampleRate,
        deltaSemitones: res.deltaSemitones,
        bakedSemitones: Number.isFinite(res.bakedSemitones) ? res.bakedSemitones : res.deltaSemitones,
        pcm: res.pcm,
        epochs: res.epochs,
        epochPeriods: res.epochPeriods,
        epochVoiced: res.epochVoiced,
        protectedSpans,
        isPolyphonic: Boolean(res.isPolyphonic),
        durationSec: res.pcm.length / Math.max(1, res.sampleRate),
      };
      job.onAssetReady(asset);
      resolveAndForget(job, asset);
    }
  }

  pumpElasticWorkerQueue();
}

function handleWorkerCancelledResponse(requestId: string): void {
  if (inFlightJob && inFlightJob.requestId === requestId) {
    const job = inFlightJob;
    inFlightJob = null;
    resolveAndForget(job, null);
  }
  pumpElasticWorkerQueue();
}

function sortQueuedJobs(): void {
  queuedJobs.sort((a, b) => (a.priority !== b.priority ? a.priority - b.priority : a.orderSeq - b.orderSeq));
}

function pumpElasticWorkerQueue(): void {
  if (inFlightJob !== null) return;
  const worker = getOrCreateElasticWorker();
  if (!worker) return;

  while (queuedJobs.length > 0) {
    const nextJob = queuedJobs.shift()!;
    if (nextJob.generationId < currentGenerationId) {
      resolveAndForget(nextJob, null);
      continue;
    }

    inFlightJob = nextJob;
    const rawPcm = extractMonoPcmFromAudioBuffer(nextJob.sourceBuffer);
    const req: PrepareElasticVocalAssetRequest = {
      type: 'PREPARE_ELASTIC_VOCAL_ASSET',
      requestId: nextJob.requestId,
      assetKey: nextJob.assetKey,
      patternKey: nextJob.patternKey,
      rawPcm,
      sampleRate: nextJob.sourceBuffer.sampleRate,
      deltaSemitones: nextJob.deltaSemitones,
      vocalSyllableAnchors: nextJob.vocalSyllableAnchors
        ? nextJob.vocalSyllableAnchors.map((a) => ({ ...a }))
        : undefined,
      recordedBpm: nextJob.recordedBpm,
      isPolyphonic: nextJob.isPolyphonic,
      generationId: nextJob.generationId,
    };
    worker.postMessage(req, [rawPcm.buffer]);
    return;
  }
}

/**
 * Incrémente `generationId`, purge immédiatement de la file tous les jobs obsolètes
 * avant tout calcul/copie PCM et notifie le Worker actif.
 */
export function advanceElasticVocalGeneration(): number {
  currentGenerationId++;
  for (let i = queuedJobs.length - 1; i >= 0; i--) {
    const job = queuedJobs[i];
    if (job.generationId < currentGenerationId) {
      queuedJobs.splice(i, 1);
      resolveAndForget(job, null);
    }
  }
  if (workerInstance) {
    const msg: SetElasticGenerationRequest = {
      type: 'SET_ELASTIC_GENERATION',
      generationId: currentGenerationId,
    };
    try {
      workerInstance.postMessage(msg);
    } catch (_) {}
  }
  return currentGenerationId;
}

/**
 * Enfile (ou promeut la priorité d') un job de calcul d'asset élastique pour la génération active.
 */
export function enqueueElasticVocalWorkerJob(
  desc: ElasticWorkerJobDescriptor,
  onAssetReady: (asset: ElasticVocalAsset) => void
): Promise<ElasticVocalAsset | null> {
  if (desc.generationId < currentGenerationId) {
    return Promise.resolve(null);
  }

  const existing = pendingByAssetKey.get(desc.assetKey);
  if (existing && existing.generationId >= currentGenerationId) {
    if (desc.priority < existing.priority) {
      existing.priority = desc.priority;
      sortQueuedJobs();
    }
    return existing.promise;
  }

  let resolveFn!: (asset: ElasticVocalAsset | null) => void;
  const promise = new Promise<ElasticVocalAsset | null>((resolve) => {
    resolveFn = resolve;
  });

  const job: InternalQueuedJob = {
    ...desc,
    requestId: `${desc.assetKey}_g${desc.generationId}_${++orderCounter}`,
    orderSeq: orderCounter,
    promise,
    resolve: resolveFn,
    onAssetReady,
  };

  pendingByAssetKey.set(desc.assetKey, job);
  queuedJobs.push(job);
  sortQueuedJobs();
  pumpElasticWorkerQueue();
  return promise;
}

export function evictPendingElasticJobsByPrefix(token: string): void {
  const directPrefix = `${token}__elastic_`;
  const suffixPrefix = `_${token}__elastic_`;
  for (let i = queuedJobs.length - 1; i >= 0; i--) {
    const job = queuedJobs[i];
    if (job.assetKey.startsWith(directPrefix) || job.assetKey.includes(suffixPrefix)) {
      queuedJobs.splice(i, 1);
      resolveAndForget(job, null);
    }
  }
}

export function clearPendingElasticWorkerJobs(): void {
  while (queuedJobs.length > 0) {
    const job = queuedJobs.shift()!;
    resolveAndForget(job, null);
  }
  if (inFlightJob) {
    const stale = inFlightJob;
    inFlightJob = null;
    resolveAndForget(stale, null);
  }
  pendingByAssetKey.clear();
}

export function getPendingElasticPromises(targetAssetKeys?: readonly string[]): Promise<ElasticVocalAsset | null>[] {
  if (!targetAssetKeys || targetAssetKeys.length === 0) {
    return Array.from(pendingByAssetKey.values()).map((j) => j.promise);
  }
  const list: Promise<ElasticVocalAsset | null>[] = [];
  for (let i = 0; i < targetAssetKeys.length; i++) {
    const job = pendingByAssetKey.get(targetAssetKeys[i]);
    if (job) list.push(job.promise);
  }
  return list;
}

export function setElasticWorkerFactoryForTests(factory: (() => Worker | null) | null): void {
  clearPendingElasticWorkerJobs();
  workerInstance = null;
  customWorkerFactory = factory;
}
