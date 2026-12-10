/**
 * elasticTdPsolaKernel.ts
 * Noyau temporel unifié WSOLA verrouillé sur cycle à bande morte (`Puxador` + `Coro`, tous `pitchRatio`) :
 * - Lecture conjointe Hauteur (`pitchRatio = 2^(deltaSemitones / 12)`) + Tempo (`liveBpm / recordedBpm`)
 *   en une seule passe temporelle via `stepSrc = srRatio * voice.pitchRatio` (zéro Phase Vocoder).
 * - Bypass direct 1:1 conditionné strictement à `|liveBpm - recordedBpm| < 0.05 && |pitchRatio - 1.0| < 0.0005`.
 * - Module 100 % pur (zéro DOM, zéro Tone, zéro allocation dans `process()`).
 */
import {
  advanceElasticSourceCursor,
  clampElastic,
  type ElasticPsolaCursorAsset,
  type ElasticPsolaVoiceState,
  resolveStaticSrcSample,
  sampleHermite4,
} from './elasticTdPsolaCursor';
import {
  createElasticWsolaState,
  renderElasticWsolaSample,
  syncWsolaToCursor,
} from './elasticWsolaKernel';

export type ElasticVocalKernelAsset = ElasticPsolaCursorAsset;
export type { ElasticPsolaVoiceState };

export interface ElasticPsolaVoiceConfig {
  recordedBpm: number;
  t1OffsetSec: number;
  trimStartSec: number;
  trimEndSec: number;
  isPolyphonic?: boolean;
  pitchRatio?: number;
}

/** Crée l'état d'une voix WSOLA unifiée prête à être rendue par blocs sans allocation. */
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
  const isPolyphonic = Boolean(config.isPolyphonic || asset.isPolyphonic);
  const pitchRatio = Number.isFinite(config.pitchRatio) && config.pitchRatio! > 0 ? config.pitchRatio! : 1.0;

  return {
    recordedBpm: recBpm,
    t1OffsetSec: Number.isFinite(config.t1OffsetSec) ? config.t1OffsetSec : 0,
    trimStartSample,
    trimEndSample,
    isPolyphonic,
    pitchRatio,
    srcCursorSample: trimStartSample,
    lastTauNom: trimStartSample,
    epochHint: 0,
    spanHint: 0,
    inConsonantSpanIdx: -1,
    consonantBlend: 0,
    useWsolaBlend: 1,
    bypassBlend: 0,
    wsola: createElasticWsolaState(outputSampleRate),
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
 * Route 100 % des voix (`Puxador` + `Coro`, tous `pitchRatio`) vers `renderElasticWsolaSample`.
 */
export function renderElasticTdPsolaFrames(
  voice: ElasticPsolaVoiceState,
  asset: ElasticVocalKernelAsset,
  outBuffer: Float32Array,
  relBeatsPerFrame: Float64Array,
  liveBpmPerFrame: Float32Array,
  frameCount: number,
  outputSampleRate: number,
  gainLinear = 1.0,
  stopAtBlockIdx = -1
): void {
  if (voice.finished || asset.pcm.length === 0) return;
  const srRatio = asset.sampleRate / Math.max(1, outputSampleRate);
  const stepSrc = srRatio * voice.pitchRatio;
  const cfStep = 1 / Math.max(8, Math.round(0.004 * outputSampleRate));
  const fadeOutSrcLen = voice.fadeOutTotal * srRatio;
  const pcm = asset.pcm;
  const isUnityPitch = Math.abs(voice.pitchRatio - 1.0) < 0.0005;

  for (let i = 0; i < frameCount; i++) {
    if (stopAtBlockIdx >= 0 && i >= stopAtBlockIdx && !voice.stopping) {
      requestElasticVoiceStop(voice, outputSampleRate, 0.005);
    }
    const liveBpm = liveBpmPerFrame[i] > 0 ? liveBpmPerFrame[i] : voice.recordedBpm;
    const tauNom = (voice.t1OffsetSec + (relBeatsPerFrame[i] * 60) / voice.recordedBpm) * asset.sampleRate;

    if (!voice.started) {
      if (tauNom < voice.trimStartSample) continue;
      voice.started = true;
      const init = resolveStaticSrcSample(
        tauNom,
        liveBpm,
        voice.recordedBpm,
        voice.trimStartSample,
        asset.protectedSpans,
        true,
        voice.pitchRatio
      );
      voice.srcCursorSample = init.srcSample;
      voice.spanHint = init.spanHint;
      voice.inConsonantSpanIdx = -1;
      voice.consonantBlend = 0;
      voice.lastTauNom = tauNom;
      voice.useWsolaBlend = 1;
      const startBypass =
        isUnityPitch &&
        Math.abs(liveBpm - voice.recordedBpm) < 0.05 &&
        Math.abs(voice.srcCursorSample - tauNom) < 1.5;
      voice.bypassBlend = startBypass ? 1 : 0;
      syncWsolaToCursor(voice.wsola, voice.srcCursorSample);
    } else {
      advanceElasticSourceCursor(voice, asset, tauNom, liveBpm, stepSrc);
    }

    if (voice.srcCursorSample >= voice.trimEndSample) {
      voice.finished = true;
      break;
    }

    const wsolaPhaseAligned =
      voice.bypassBlend > 0 ||
      !voice.wsola.initialized ||
      Math.abs(voice.wsola.readPosB + voice.wsola.posInHop * stepSrc - voice.srcCursorSample) < 1.5;
    const wantBypass =
      isUnityPitch &&
      wsolaPhaseAligned &&
      Math.abs(liveBpm - voice.recordedBpm) < 0.05 &&
      Math.abs(voice.srcCursorSample - tauNom) < 1.5;

    const prevBypass = voice.bypassBlend;
    voice.bypassBlend = wantBypass
      ? Math.min(1, voice.bypassBlend + cfStep)
      : Math.max(0, voice.bypassBlend - cfStep);

    if (prevBypass === 1 && voice.bypassBlend < 1) {
      syncWsolaToCursor(voice.wsola, voice.srcCursorSample);
    }

    let sample: number;
    if (voice.bypassBlend >= 1) {
      sample = sampleHermite4(pcm, voice.srcCursorSample);
    } else {
      const stretched = renderElasticWsolaSample(voice.wsola, pcm, asset.sampleRate, voice.srcCursorSample, stepSrc);
      if (voice.bypassBlend > 0) {
        const dMix = 0.5 * (1 - Math.cos(Math.PI * voice.bypassBlend));
        sample = dMix * sampleHermite4(pcm, voice.srcCursorSample) + (1 - dMix) * stretched;
      } else {
        sample = stretched;
      }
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
