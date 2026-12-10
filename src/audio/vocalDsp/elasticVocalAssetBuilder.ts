/**
 * elasticVocalAssetBuilder.ts
 * Pré-analyse indépendante du BPM pour le lecteur vocal AudioWorklet TD-PSOLA :
 * - Passe unique LPC ordre 14 à `alpha = 1.0` uniquement si `|deltaSemitones| >= 0.05`.
 * - Extraction des époques GCI anti-H2>H1 et carte hybride de protection 1:1 des consonnes.
 * Module 100 % pur (zéro DOM, zéro Tone, zéro virtual:*).
 */
import type { VocalSyllableAnchor } from '../../types/pattern.types';
import { synthesizeTimePitchHybridTdPsola } from './formantPreservingTimePitchEngine';
import { detectGlottalEpochs } from './tdPsolaEpochDetector';
import { buildVocalProtectedSpans, type ProtectedConsonantSpan } from './vocalProtectedSpansBuilder';
import { analyzeVocalFrames } from './vocalTransientSeparator';

export interface ElasticVocalAsset {
  assetKey: string;
  patternKey: string;
  sampleRate: number;
  deltaSemitones: number;
  pcm: Float32Array;
  epochs: Float32Array;
  epochPeriods: Float32Array;
  epochVoiced: Uint8Array;
  protectedSpans: ProtectedConsonantSpan[];
  isPolyphonic: boolean;
  durationSec: number;
}

export interface BuildElasticVocalAssetParams {
  assetKey: string;
  patternKey: string;
  rawPcm: Float32Array;
  sampleRate: number;
  deltaSemitones: number;
  vocalSyllableAnchors?: readonly VocalSyllableAnchor[];
  recordedBpm?: number;
  isPolyphonic?: boolean;
}

/**
 * Extrait un signal mono à partir d'un `AudioBuffer` (canal 0 bit-exact si mono, moyenne L/R si stéréo).
 */
export function extractMonoPcmFromAudioBuffer(buffer: AudioBuffer): Float32Array {
  const ch0 = buffer.getChannelData(0);
  if (buffer.numberOfChannels <= 1) {
    return new Float32Array(ch0);
  }
  const ch1 = buffer.getChannelData(1);
  const out = new Float32Array(ch0.length);
  for (let i = 0; i < ch0.length; i++) {
    out[i] = 0.5 * (ch0[i] + ch1[i]);
  }
  return out;
}

/**
 * Construit un asset vocal élastique indépendant du BPM (GCI + consonnes 1:1 + LPC optionnel).
 */
export function buildElasticVocalAsset(params: BuildElasticVocalAssetParams): ElasticVocalAsset {
  const { assetKey, patternKey, rawPcm, sampleRate, deltaSemitones, vocalSyllableAnchors, recordedBpm, isPolyphonic } = params;
  const safeSr = sampleRate > 0 ? sampleRate : 44100;
  const safeDelta = Number.isFinite(deltaSemitones) ? deltaSemitones : 0;
  const poly = Boolean(isPolyphonic);

  const pcm =
    Math.abs(safeDelta) >= 0.05
      ? synthesizeTimePitchHybridTdPsola(rawPcm, safeSr, 1.0, safeDelta)
      : new Float32Array(rawPcm);

  const frames = analyzeVocalFrames(pcm, safeSr, 10);
  const { epochs, epochPeriods, epochVoiced } = poly
    ? { epochs: new Float32Array(0), epochPeriods: new Float32Array(0), epochVoiced: new Uint8Array(0) }
    : detectGlottalEpochs(pcm, safeSr, frames);
  const protectedSpans = buildVocalProtectedSpans({
    totalSamples: pcm.length,
    sampleRate: safeSr,
    frames,
    vocalSyllableAnchors,
    recordedBpm,
    isPolyphonic: poly,
  });

  return {
    assetKey,
    patternKey,
    sampleRate: safeSr,
    deltaSemitones: safeDelta,
    pcm,
    epochs,
    epochPeriods,
    epochVoiced,
    protectedSpans,
    isPolyphonic: poly,
    durationSec: pcm.length / safeSr,
  };
}
