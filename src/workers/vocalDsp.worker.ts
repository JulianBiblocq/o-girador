/**
 * vocalDsp.worker.ts
 * Web Worker dédié au calcul DSP Vocal Studio hors du Main Thread UI :
 * - Pré-analyse élastique indépendante du BPM (`PREPARE_ELASTIC_VOCAL_ASSET`) : GCI, consonnes 1:1 et passe LPC à `alpha = 1.0`.
 * - Mode legacy (`VocalDspWorkerRequest`) conservé pour le repli sans AudioWorklet.
 * Opère sur des TypedArrays transférables (Transferable) sans copie mémoire.
 */
import type { VocalSyllableAnchor } from '../types/pattern.types';
import { buildElasticVocalAssetAsync } from '../audio/vocalDsp/elasticVocalAssetBuilder';
import { synthesizeTimePitchHybridTdPsola } from '../audio/vocalDsp/formantPreservingTimePitchEngine';
import { preloadSignalsmithStretchWasm } from '../audio/vocalDsp/signalsmithStretchWasm';

export interface VocalDspWorkerRequest {
  type?: 'LEGACY_TIME_PITCH';
  requestId: string;
  cacheKey: string;
  channels: Float32Array[];
  sampleRate: number;
  alpha: number;
  semitones: number;
  timeStretchRatio?: number;
  pitchShiftSemitones?: number;
}

export interface VocalDspWorkerResponse {
  type?: 'LEGACY_TIME_PITCH_READY';
  requestId: string;
  cacheKey: string;
  channels: Float32Array[];
  sampleRate: number;
}

export interface PrepareElasticVocalAssetRequest {
  type: 'PREPARE_ELASTIC_VOCAL_ASSET';
  requestId: string;
  assetKey: string;
  patternKey: string;
  rawPcm: Float32Array;
  sampleRate: number;
  deltaSemitones: number;
  vocalSyllableAnchors?: VocalSyllableAnchor[];
  recordedBpm?: number;
  isPolyphonic?: boolean;
  generationId?: number;
}

export interface SetElasticGenerationRequest {
  type: 'SET_ELASTIC_GENERATION';
  generationId: number;
}

export interface PrepareElasticVocalAssetResponse {
  type: 'ELASTIC_VOCAL_ASSET_READY';
  requestId: string;
  assetKey: string;
  patternKey: string;
  sampleRate: number;
  deltaSemitones: number;
  bakedSemitones: number;
  pcm: Float32Array;
  epochs: Float32Array;
  epochPeriods: Float32Array;
  epochVoiced: Uint8Array;
  protectedSpanStarts: Int32Array;
  protectedSpanEnds: Int32Array;
  isPolyphonic: boolean;
  generationId: number;
}

export interface ElasticVocalAssetCancelledResponse {
  type: 'ELASTIC_VOCAL_ASSET_CANCELLED';
  requestId: string;
  assetKey: string;
  generationId: number;
}

export type VocalDspWorkerAnyRequest =
  | VocalDspWorkerRequest
  | PrepareElasticVocalAssetRequest
  | SetElasticGenerationRequest;
export type VocalDspWorkerAnyResponse =
  | VocalDspWorkerResponse
  | PrepareElasticVocalAssetResponse
  | ElasticVocalAssetCancelledResponse;

let workerActiveElasticGenerationId = 0;

export function shouldSkipObsoleteElasticJob(
  reqGenerationId: number | undefined,
  activeGenerationId: number
): boolean {
  return reqGenerationId !== undefined && reqGenerationId < activeGenerationId;
}

export function setWorkerActiveElasticGenerationForTests(generationId: number): void {
  workerActiveElasticGenerationId = Math.max(0, Math.floor(generationId));
}

export function processVocalDspRequest(req: VocalDspWorkerRequest): VocalDspWorkerResponse {
  const effectiveAlpha = Number.isFinite(req.timeStretchRatio) && req.timeStretchRatio! > 0
    ? req.timeStretchRatio!
    : req.alpha;
  const effectiveSemitones = Number.isFinite(req.pitchShiftSemitones)
    ? req.pitchShiftSemitones!
    : req.semitones;

  const outChannels: Float32Array[] = [];
  for (let ch = 0; ch < req.channels.length; ch++) {
    outChannels.push(synthesizeTimePitchHybridTdPsola(req.channels[ch], req.sampleRate, effectiveAlpha, effectiveSemitones));
  }
  return {
    type: 'LEGACY_TIME_PITCH_READY',
    requestId: req.requestId,
    cacheKey: req.cacheKey,
    channels: outChannels,
    sampleRate: req.sampleRate,
  };
}

export async function processElasticVocalAssetRequest(
  req: PrepareElasticVocalAssetRequest
): Promise<PrepareElasticVocalAssetResponse> {
  const asset = await buildElasticVocalAssetAsync({
    assetKey: req.assetKey,
    patternKey: req.patternKey,
    rawPcm: req.rawPcm,
    sampleRate: req.sampleRate,
    deltaSemitones: req.deltaSemitones,
    vocalSyllableAnchors: req.vocalSyllableAnchors,
    recordedBpm: req.recordedBpm,
    isPolyphonic: req.isPolyphonic,
  });

  const spanCount = asset.protectedSpans.length;
  const protectedSpanStarts = new Int32Array(spanCount);
  const protectedSpanEnds = new Int32Array(spanCount);
  for (let i = 0; i < spanCount; i++) {
    protectedSpanStarts[i] = asset.protectedSpans[i].startSample;
    protectedSpanEnds[i] = asset.protectedSpans[i].endSample;
  }

  return {
    type: 'ELASTIC_VOCAL_ASSET_READY',
    requestId: req.requestId,
    assetKey: asset.assetKey,
    patternKey: asset.patternKey,
    sampleRate: asset.sampleRate,
    deltaSemitones: asset.deltaSemitones,
    bakedSemitones: asset.bakedSemitones,
    pcm: asset.pcm,
    epochs: asset.epochs,
    epochPeriods: asset.epochPeriods,
    epochVoiced: asset.epochVoiced,
    protectedSpanStarts,
    protectedSpanEnds,
    isPolyphonic: asset.isPolyphonic,
    generationId: req.generationId ?? workerActiveElasticGenerationId,
  };
}

if (typeof self !== 'undefined' && typeof (self as any).postMessage === 'function' && typeof window === 'undefined') {
  void preloadSignalsmithStretchWasm().catch(() => {});
  self.onmessage = async (event: MessageEvent<VocalDspWorkerAnyRequest>) => {
    const data = event.data;
    if (data && data.type === 'SET_ELASTIC_GENERATION') {
      if (Number.isFinite(data.generationId) && data.generationId > workerActiveElasticGenerationId) {
        workerActiveElasticGenerationId = data.generationId;
      }
      return;
    }
    if (data && data.type === 'PREPARE_ELASTIC_VOCAL_ASSET') {
      if (shouldSkipObsoleteElasticJob(data.generationId, workerActiveElasticGenerationId)) {
        const cancelled: ElasticVocalAssetCancelledResponse = {
          type: 'ELASTIC_VOCAL_ASSET_CANCELLED',
          requestId: data.requestId,
          assetKey: data.assetKey,
          generationId: data.generationId ?? 0,
        };
        (self as any).postMessage(cancelled);
        return;
      }
      if (data.generationId !== undefined && data.generationId > workerActiveElasticGenerationId) {
        workerActiveElasticGenerationId = data.generationId;
      }
      const res = await processElasticVocalAssetRequest(data);
      if (shouldSkipObsoleteElasticJob(data.generationId, workerActiveElasticGenerationId)) {
        const cancelled: ElasticVocalAssetCancelledResponse = {
          type: 'ELASTIC_VOCAL_ASSET_CANCELLED',
          requestId: data.requestId,
          assetKey: data.assetKey,
          generationId: data.generationId ?? 0,
        };
        (self as any).postMessage(cancelled);
        return;
      }
      const transfer = [
        res.pcm.buffer,
        res.epochs.buffer,
        res.epochPeriods.buffer,
        res.epochVoiced.buffer,
        res.protectedSpanStarts.buffer,
        res.protectedSpanEnds.buffer,
      ];
      (self as any).postMessage(res, transfer);
      return;
    }
    const res = processVocalDspRequest(data as VocalDspWorkerRequest);
    const transfer = res.channels.map((c) => c.buffer);
    (self as any).postMessage(res, transfer);
  };
}
