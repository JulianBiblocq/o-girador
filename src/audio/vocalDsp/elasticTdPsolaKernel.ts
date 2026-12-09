/**
 * elasticTdPsolaKernel.ts
 * Noyau pur de synthèse TD-PSOLA élastique par blocs de frames :
 * - Asservi en continu à `relBeats` (0.0 pile sur T1) et `liveBpm` instantané.
 * - Consonne 1:1 avec fondu cosinus 4 ms et voyelle TD-PSOLA à `pitchRatio = 1.0` (0.00 cent).
 * - Module 100 % pur (zéro DOM, zéro Tone, zéro allocation en boucle de rendu).
 */
import {
  advanceElasticSourceCursor,
  clampElastic,
  type ElasticPsolaCursorAsset,
  type ElasticPsolaVoiceState,
  findNearestEpochIndex,
  resolveStaticSrcSample,
  sampleHermite4,
  syncPsolaGrainsToCursor,
} from './elasticTdPsolaCursor';

export type ElasticVocalKernelAsset = ElasticPsolaCursorAsset;
export type { ElasticPsolaVoiceState };

export interface ElasticPsolaVoiceConfig {
  recordedBpm: number;
  t1OffsetSec: number;
  trimStartSec: number;
  trimEndSec: number;
}

/** Crée l'état d'une voix TD-PSOLA élastique prête à être rendue par blocs. */
export function createElasticPsolaVoiceState(
  config: ElasticPsolaVoiceConfig,
  asset: ElasticVocalKernelAsset,
  outputSampleRate: number
): ElasticPsolaVoiceState {
  const sr = asset.sampleRate > 0 ? asset.sampleRate : 44100;
  const recBpm = config.recordedBpm > 0 ? config.recordedBpm : 88;
  const trimStartSample = clampElastic(Math.round(Math.max(0, config.trimStartSec) * sr), 0, Math.max(0, asset.pcm.length - 1));
  const rawEndSec = config.trimEndSec > config.trimStartSec ? config.trimEndSec : asset.pcm.length / sr;
  const trimEndSample = clampElastic(Math.round(rawEndSec * sr), trimStartSample + 1, asset.pcm.length);
  const fadeSamples = Math.max(16, Math.round(0.005 * outputSampleRate));

  return {
    recordedBpm: recBpm,
    t1OffsetSec: Number.isFinite(config.t1OffsetSec) ? config.t1OffsetSec : 0,
    trimStartSample,
    trimEndSample,
    srcCursorSample: trimStartSample,
    lastTauNom: trimStartSample,
    epochHint: 0,
    spanHint: 0,
    inConsonantSpanIdx: -1,
    consonantBlend: 0,
    grainStartOutPos: 0,
    grainHopOut: Math.max(16, Math.round(outputSampleRate / 180)),
    grainEpochA: trimStartSample,
    grainEpochB: trimStartSample,
    outSampleIdx: 0,
    started: false,
    stopping: false,
    finished: false,
    fadeInTotal: fadeSamples,
    fadeInPos: 0,
    fadeOutTotal: fadeSamples,
    fadeOutPos: 0,
    stopFadeTotal: fadeSamples,
    stopFadeRemaining: fadeSamples,
  };
}

/** Arme un fondu anti-clic de sortie (défaut 5 ms) pour stopper proprement une voix active. */
export function requestElasticVoiceStop(
  voice: ElasticPsolaVoiceState,
  outputSampleRate: number,
  fadeOutSec = 0.005
): void {
  if (voice.finished || voice.stopping) return;
  const total = Math.max(16, Math.round(fadeOutSec * outputSampleRate));
  voice.stopping = true;
  voice.stopFadeTotal = total;
  voice.stopFadeRemaining = total;
}

/**
 * Synthétise un bloc de `frameCount` échantillons en accumulant dans `outBuffer` (`+=`).
 * Supporte des trajectoires `relBeatsPerFrame` et `liveBpmPerFrame` continues ou discontinues sans clic.
 */
export function renderElasticTdPsolaFrames(
  voice: ElasticPsolaVoiceState,
  asset: ElasticVocalKernelAsset,
  outBuffer: Float32Array,
  relBeatsPerFrame: Float64Array,
  liveBpmPerFrame: Float32Array,
  frameCount: number,
  outputSampleRate: number,
  gainLinear = 1.0
): void {
  if (voice.finished || asset.pcm.length === 0) return;
  const srRatio = asset.sampleRate / Math.max(1, outputSampleRate);
  const cfStep = 1 / Math.max(8, Math.round(0.004 * outputSampleRate));
  const fadeOutSrcLen = voice.fadeOutTotal * srRatio;
  const pcm = asset.pcm;
  const epochs = asset.epochs;
  const periods = asset.epochPeriods;

  for (let i = 0; i < frameCount; i++) {
    const liveBpm = liveBpmPerFrame[i] > 0 ? liveBpmPerFrame[i] : voice.recordedBpm;
    const tauNom = (voice.t1OffsetSec + (relBeatsPerFrame[i] * 60) / voice.recordedBpm) * asset.sampleRate;

    if (!voice.started) {
      if (tauNom < voice.trimStartSample) continue;
      voice.started = true;
      const init = resolveStaticSrcSample(tauNom, liveBpm, voice.recordedBpm, voice.trimStartSample, asset.protectedSpans);
      voice.srcCursorSample = init.srcSample;
      voice.spanHint = init.spanHint;
      voice.inConsonantSpanIdx = init.inSpanIdx;
      voice.consonantBlend = init.inSpanIdx >= 0 ? 1 : 0;
      voice.lastTauNom = tauNom;
      syncPsolaGrainsToCursor(voice, asset, srRatio, outputSampleRate);
    } else {
      advanceElasticSourceCursor(voice, asset, tauNom, liveBpm, srRatio, outputSampleRate);
    }

    if (voice.srcCursorSample >= voice.trimEndSample) {
      voice.finished = true;
      break;
    }

    while (voice.outSampleIdx >= voice.grainStartOutPos + voice.grainHopOut) {
      voice.grainStartOutPos += voice.grainHopOut;
      voice.grainEpochA = voice.grainEpochB;
      if (epochs.length > 0) {
        const idx = findNearestEpochIndex(epochs, voice.srcCursorSample, voice.epochHint);
        voice.epochHint = idx;
        voice.grainEpochB = epochs[idx];
        const pSrc = periods[idx] > 12 ? periods[idx] : (asset.sampleRate / 180);
        voice.grainHopOut = clampElastic(pSrc / srRatio, 16, outputSampleRate / 60);
      }
    }

    const u = clampElastic((voice.outSampleIdx - voice.grainStartOutPos) / Math.max(1, voice.grainHopOut), 0, 1);
    const wA = 0.5 * (1 + Math.cos(Math.PI * u));
    const sA = sampleHermite4(pcm, voice.grainEpochA + (voice.outSampleIdx - voice.grainStartOutPos) * srRatio);
    const sB = sampleHermite4(pcm, voice.grainEpochB - (voice.grainStartOutPos + voice.grainHopOut - voice.outSampleIdx) * srRatio);
    const psolaSample = wA * sA + (1 - wA) * sB;

    if (voice.inConsonantSpanIdx >= 0) voice.consonantBlend = Math.min(1, voice.consonantBlend + cfStep);
    else voice.consonantBlend = Math.max(0, voice.consonantBlend - cfStep);

    let sample = psolaSample;
    if (voice.consonantBlend > 0) {
      const cMix = 0.5 * (1 - Math.cos(Math.PI * voice.consonantBlend));
      const directSample = sampleHermite4(pcm, voice.srcCursorSample);
      sample = cMix * directSample + (1 - cMix) * psolaSample;
    }

    let env = 1.0;
    if (voice.fadeInPos < voice.fadeInTotal) {
      env *= voice.fadeInPos / voice.fadeInTotal;
      voice.fadeInPos++;
    }
    if (voice.srcCursorSample >= voice.trimEndSample - fadeOutSrcLen) {
      env *= clampElastic((voice.trimEndSample - voice.srcCursorSample) / Math.max(1, fadeOutSrcLen), 0, 1);
    }
    if (voice.stopping) {
      env *= voice.stopFadeRemaining / Math.max(1, voice.stopFadeTotal);
      voice.stopFadeRemaining--;
      if (voice.stopFadeRemaining <= 0) {
        outBuffer[i] += sample * env * gainLinear;
        voice.finished = true;
        break;
      }
    }

    outBuffer[i] += sample * env * gainLinear;
    voice.outSampleIdx++;
  }
}
