/**
 * elasticVocalAssetBuilder.ts
 * Pré-analyse et transposition studio indépendantes du BPM pour le lecteur vocal AudioWorklet :
 * - Court-circuit bit-exact `0 st` (`|deltaSemitones| < 0.02`, `bakedSemitones = 0`).
 * - Transposition `Signalsmith Stretch` C++/WASM (`rate = 1.0`, `formantCompensation = true`,
 *   `formantBaseHz = 170`, `tonalityHz = 7000`) conservant `out.length === rawPcm.length` et `0.00 ms`
 *   de dérive sur `t1OffsetSec` -> `bakedSemitones = clampedDelta`, autorisant `voice.pitchRatio === 1.0`
 *   (`wantBypass === true` à tempo nominal, zéro double-découpage WSOLA).
 * Module 100 % pur (zéro DOM, zéro Tone).
 */
import type { VocalSyllableAnchor } from '../../types/pattern.types';
import { throwIfBounceAborted } from '../../utils/bounceAbortController';
import {
  pitchShiftVocalWithSignalsmithAsync,
  pitchShiftVocalWithSignalsmithSync,
} from './signalsmithStretchWasm';
import type { ProtectedConsonantSpan } from './vocalProtectedSpansBuilder';

const SHORT_CIRCUIT_ST = 0.02;

export interface ElasticVocalAsset {
  assetKey: string;
  patternKey: string;
  sampleRate: number;
  deltaSemitones: number;
  /** Nombre de demi-tons déjà cuits dans `pcm` par Signalsmith Stretch (`0` si PCM brut). */
  bakedSemitones: number;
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
  signal?: AbortSignal;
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

function finalizeElasticAsset(
  params: BuildElasticVocalAssetParams,
  safeSr: number,
  clampedDelta: number,
  bakedSemitones: number,
  pcm: Float32Array
): ElasticVocalAsset {
  return {
    assetKey: params.assetKey,
    patternKey: params.patternKey,
    sampleRate: safeSr,
    deltaSemitones: clampedDelta,
    bakedSemitones,
    pcm,
    epochs: new Float32Array(0),
    epochPeriods: new Float32Array(0),
    epochVoiced: new Uint8Array(0),
    protectedSpans: [],
    isPolyphonic: Boolean(params.isPolyphonic),
    durationSec: pcm.length / safeSr,
  };
}

/**
 * Construit un asset vocal élastique de manière asynchrone via `Signalsmith Stretch` WASM
 * (chemin principal Worker & Bounce WAV hors-ligne).
 */
export async function buildElasticVocalAssetAsync(
  params: BuildElasticVocalAssetParams
): Promise<ElasticVocalAsset> {
  throwIfBounceAborted(params.signal);
  const safeSr = params.sampleRate > 0 ? params.sampleRate : 44100;
  const rawDelta = Number.isFinite(params.deltaSemitones) ? params.deltaSemitones : 0;
  const clampedDelta = Math.max(-12, Math.min(12, rawDelta));

  if (Math.abs(clampedDelta) < SHORT_CIRCUIT_ST) {
    return finalizeElasticAsset(params, safeSr, 0, 0, new Float32Array(params.rawPcm));
  }

  const shifted = await pitchShiftVocalWithSignalsmithAsync(
    params.rawPcm,
    safeSr,
    clampedDelta,
    { isPolyphonic: Boolean(params.isPolyphonic), signal: params.signal }
  );
  return finalizeElasticAsset(params, safeSr, clampedDelta, clampedDelta, shifted);
}

/**
 * Construit un asset vocal élastique de manière synchrone :
 * - Utilise `Signalsmith Stretch` si le module WASM est déjà préchargé (`bakedSemitones = clampedDelta`).
 * - Sinon retourne le PCM brut avec `bakedSemitones = 0` afin que le Worklet compense sans fausse note.
 */
export function buildElasticVocalAsset(params: BuildElasticVocalAssetParams): ElasticVocalAsset {
  const safeSr = params.sampleRate > 0 ? params.sampleRate : 44100;
  const rawDelta = Number.isFinite(params.deltaSemitones) ? params.deltaSemitones : 0;
  const clampedDelta = Math.max(-12, Math.min(12, rawDelta));

  if (Math.abs(clampedDelta) < SHORT_CIRCUIT_ST) {
    return finalizeElasticAsset(params, safeSr, 0, 0, new Float32Array(params.rawPcm));
  }

  const shifted = pitchShiftVocalWithSignalsmithSync(
    params.rawPcm,
    safeSr,
    clampedDelta,
    { isPolyphonic: Boolean(params.isPolyphonic) }
  );
  if (shifted) {
    return finalizeElasticAsset(params, safeSr, clampedDelta, clampedDelta, shifted);
  }
  return finalizeElasticAsset(params, safeSr, clampedDelta, 0, new Float32Array(params.rawPcm));
}
