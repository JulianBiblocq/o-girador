/**
 * offlineVocalPhraseCache.ts — Cache intra-bounce à 3 niveaux (PCM mono maître,
 * asset élastique découpé au Trim + Garde 250 ms, AudioBuffer WSOLA rendu) (< 140 lignes utiles).
 */
import {
  buildElasticVocalAssetAsync,
  type ElasticVocalAsset,
  extractMonoPcmFromAudioBuffer,
} from '../../audio/vocalDsp/elasticVocalAssetBuilder';
import { getCachedElasticVocalAsset } from '../../audio/vocalDsp/elasticVocalAssetCache';
import type { VocalSyllableAnchor } from '../../types/pattern.types';
import {
  computeVocalSliceWindow,
  rebaseVocalSyllableAnchors,
  type VocalSliceWindow,
} from './offlineVocalSliceWindow';

const UNITY_SEMITONES_EPS = 0.02;

export interface RenderedVocalPhraseCacheEntry {
  audioBuffer: AudioBuffer;
  startOffsetFramesFromT1: number;
}

export interface SlicedElasticAssetResult {
  asset: ElasticVocalAsset;
  sliceAssetKey: string;
  window: VocalSliceWindow;
}

export interface OfflineVocalBounceCache {
  getOrExtractMonoPcm: (rawBuffer: AudioBuffer) => { bufferId: number; monoPcm: Float32Array };
  getOrBuildSlicedElasticAsset: (params: {
    patternKey: string;
    rawBuffer: AudioBuffer;
    deltaSemitones: number;
    trimStartSec: number;
    trimEndSec: number;
    vocalSyllableAnchors?: readonly VocalSyllableAnchor[];
    recordedBpm?: number;
    isPolyphonic: boolean;
    disableTrimSlice?: boolean;
    signal?: AbortSignal;
  }) => Promise<SlicedElasticAssetResult>;
  getRenderedPhrase: (key: string) => RenderedVocalPhraseCacheEntry | undefined;
  setRenderedPhrase: (key: string, entry: RenderedVocalPhraseCacheEntry) => void;
  clear: () => void;
}

/** Instancie un cache éphémère à 3 niveaux pour la durée d'un seul bounce offline. */
export function createOfflineVocalBounceCache(): OfflineVocalBounceCache {
  let nextBufferId = 1;
  const monoPcmByBuffer = new Map<AudioBuffer, { bufferId: number; monoPcm: Float32Array }>();
  const assetBySliceKey = new Map<string, ElasticVocalAsset>();
  const renderedAudioBufferByKey = new Map<string, RenderedVocalPhraseCacheEntry>();

  const getOrExtractMonoPcm = (rawBuffer: AudioBuffer) => {
    const existing = monoPcmByBuffer.get(rawBuffer);
    if (existing) return existing;
    const entry = { bufferId: nextBufferId++, monoPcm: extractMonoPcmFromAudioBuffer(rawBuffer) };
    monoPcmByBuffer.set(rawBuffer, entry);
    return entry;
  };

  return {
    getOrExtractMonoPcm,
    async getOrBuildSlicedElasticAsset(params) {
      const { bufferId, monoPcm } = getOrExtractMonoPcm(params.rawBuffer);
      const win = computeVocalSliceWindow(
        params.rawBuffer,
        params.trimStartSec,
        params.trimEndSec,
        params.disableTrimSlice
      );
      const clampedDelta = Math.max(-12, Math.min(12, Number.isFinite(params.deltaSemitones) ? params.deltaSemitones : 0));
      const isUnity = Math.abs(clampedDelta) < UNITY_SEMITONES_EPS;
      const quantizedSt = isUnity ? 0 : Math.round(clampedDelta * 1000);
      const sliceAssetKey = `${bufferId}:${win.sliceStartSample}:${win.sliceEndSample}:${quantizedSt}:${params.isPolyphonic ? 1 : 0}`;

      const cached = assetBySliceKey.get(sliceAssetKey);
      if (cached) return { asset: cached, sliceAssetKey, window: win };

      if (win.isFullBuffer) {
        const liveAsset = getCachedElasticVocalAsset(params.patternKey, win.sampleRate, clampedDelta, params.isPolyphonic);
        if (
          liveAsset &&
          liveAsset.pcm.length === monoPcm.length &&
          Math.round(liveAsset.sampleRate) === Math.round(win.sampleRate) &&
          (isUnity || Math.abs(liveAsset.bakedSemitones - clampedDelta) < 0.01)
        ) {
          assetBySliceKey.set(sliceAssetKey, liveAsset);
          return { asset: liveAsset, sliceAssetKey, window: win };
        }
      }

      const slicedMonoPcm = win.isFullBuffer ? monoPcm : monoPcm.subarray(win.sliceStartSample, win.sliceEndSample);
      let asset: ElasticVocalAsset;
      if (isUnity) {
        asset = {
          assetKey: sliceAssetKey,
          patternKey: params.patternKey,
          sampleRate: win.sampleRate,
          deltaSemitones: 0,
          bakedSemitones: 0,
          pcm: slicedMonoPcm,
          epochs: new Float32Array(0),
          epochPeriods: new Float32Array(0),
          epochVoiced: new Uint8Array(0),
          protectedSpans: [],
          isPolyphonic: Boolean(params.isPolyphonic),
          durationSec: slicedMonoPcm.length / win.sampleRate,
        };
      } else {
        asset = await buildElasticVocalAssetAsync({
          assetKey: sliceAssetKey,
          patternKey: params.patternKey,
          rawPcm: slicedMonoPcm,
          sampleRate: win.sampleRate,
          deltaSemitones: clampedDelta,
          vocalSyllableAnchors: rebaseVocalSyllableAnchors(params.vocalSyllableAnchors, win.sliceOriginSec),
          recordedBpm: params.recordedBpm,
          isPolyphonic: Boolean(params.isPolyphonic),
          signal: params.signal,
        });
      }

      assetBySliceKey.set(sliceAssetKey, asset);
      return { asset, sliceAssetKey, window: win };
    },
    getRenderedPhrase: (key) => renderedAudioBufferByKey.get(key),
    setRenderedPhrase: (key, entry) => {
      renderedAudioBufferByKey.set(key, entry);
    },
    clear: () => {
      monoPcmByBuffer.clear();
      assetBySliceKey.clear();
      renderedAudioBufferByKey.clear();
    },
  };
}
