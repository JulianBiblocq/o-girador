/**
 * elasticTdPsolaKernel.ts
 * Noyau hybride pur WSOLA verrouillé sur cycle à bande morte (`|pitchRatio - 1.0| < 0.001`,
 * Puxador + Coro) + TD-PSOLA à période fondamentale locale (`|pitchRatio - 1.0| >= 0.001`) :
 * - Asservi en continu à `relBeats` (0.0 pile sur T1) et `liveBpm` instantané.
 * - Zéro divergence de période GCI (`grainHopOut = pHop / stepSrc` avec `pHop = pLocalNext`),
 *   pas fractionnaire exact `srRatio * pitchRatio` (Verrou A), fondu bypass nominal doux `4 ms`.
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

/** Crée l'état d'une voix hybride TD-PSOLA + WSOLA prête à être rendue par blocs sans allocation. */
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
  const usePureWsola = isPolyphonic || Math.abs(pitchRatio - 1.0) < 0.001;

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
    useWsolaBlend: usePureWsola ? 1 : 0,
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

function isEpochVoicedAtCursor(
  voice: ElasticPsolaVoiceState,
  asset: ElasticVocalKernelAsset
): boolean {
  if (voice.isPolyphonic || asset.epochs.length < 2) return false;
  const idx = findNearestEpochIndex(asset.epochs, voice.srcCursorSample, voice.epochHint);
  voice.epochHint = idx;
  if (!asset.epochVoiced || asset.epochVoiced.length === 0) return true;
  return asset.epochVoiced[idx] === 1;
}

function renderZeroLagPsolaSample(
  voice: ElasticPsolaVoiceState,
  asset: ElasticVocalKernelAsset,
  stepSrc: number,
  vEff: number,
  nextSpanGuardSample: number,
  outputSampleRate: number
): number {
  const pcm = asset.pcm;
  const epochs = asset.epochs;
  const periods = asset.epochPeriods;

  while (voice.outSampleIdx >= voice.grainStartOutPos + voice.grainHopOut) {
    voice.grainStartOutPos += voice.grainHopOut;
    voice.grainEpochA = voice.grainEpochB;
    if (epochs.length > 0) {
      const curIdx = findNearestEpochIndex(epochs, voice.grainEpochA, voice.epochHint);
      const pLocal = periods[curIdx] > 12 ? periods[curIdx] : (asset.sampleRate / 180);
      let targetNext = voice.srcCursorSample + clampElastic(vEff, 0.25, 2.0) * pLocal;
      if (nextSpanGuardSample > 0 && voice.srcCursorSample < nextSpanGuardSample) {
        targetNext = Math.min(targetNext, nextSpanGuardSample - 1);
      }
      let nextIdx = findNearestEpochIndex(epochs, targetNext, curIdx);
      if (nextSpanGuardSample > 0 && voice.srcCursorSample < nextSpanGuardSample) {
        while (nextIdx > 0 && epochs[nextIdx] >= nextSpanGuardSample) nextIdx--;
      }
      voice.epochHint = nextIdx;
      voice.grainEpochB = epochs[nextIdx];
      // Période fondamentale locale stricte (jamais `deltaEpochs`, évitant la divergence vers 60 Hz)
      const pHop = periods[nextIdx] > 12 ? periods[nextIdx] : pLocal;
      voice.grainHopOut = clampElastic(pHop / stepSrc, 16, outputSampleRate / 55);
    }
  }

  const u = clampElastic((voice.outSampleIdx - voice.grainStartOutPos) / Math.max(1, voice.grainHopOut), 0, 1);
  const wA = 0.5 * (1 + Math.cos(Math.PI * u));
  const sA = sampleHermite4(pcm, voice.grainEpochA + (voice.outSampleIdx - voice.grainStartOutPos) * stepSrc);
  const sB = sampleHermite4(pcm, voice.grainEpochB - (voice.grainStartOutPos + voice.grainHopOut - voice.outSampleIdx) * stepSrc);
  return wA * sA + (1 - wA) * sB;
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
  gainLinear = 1.0,
  stopAtBlockIdx = -1
): void {
  if (voice.finished || asset.pcm.length === 0) return;
  const srRatio = asset.sampleRate / Math.max(1, outputSampleRate);
  const stepSrc = srRatio * voice.pitchRatio;
  const cfStep = 1 / Math.max(8, Math.round(0.004 * outputSampleRate));
  const modeCfStep = 1 / Math.max(12, Math.round(0.005 * outputSampleRate));
  const fadeOutSrcLen = voice.fadeOutTotal * srRatio;
  const pcm = asset.pcm;
  const isUnityPitch = Math.abs(voice.pitchRatio - 1.0) < 0.001;
  const usePureWsola = voice.isPolyphonic || isUnityPitch;

  for (let i = 0; i < frameCount; i++) {
    if (stopAtBlockIdx >= 0 && i >= stopAtBlockIdx && !voice.stopping) {
      requestElasticVoiceStop(voice, outputSampleRate, 0.005);
    }
    const liveBpm = liveBpmPerFrame[i] > 0 ? liveBpmPerFrame[i] : voice.recordedBpm;
    const tauNom = (voice.t1OffsetSec + (relBeatsPerFrame[i] * 60) / voice.recordedBpm) * asset.sampleRate;

    const prevSrcCursor = voice.srcCursorSample;
    if (!voice.started) {
      if (tauNom < voice.trimStartSample) continue;
      voice.started = true;
      const init = resolveStaticSrcSample(
        tauNom,
        liveBpm,
        voice.recordedBpm,
        voice.trimStartSample,
        asset.protectedSpans,
        usePureWsola,
        voice.pitchRatio
      );
      voice.srcCursorSample = init.srcSample;
      voice.spanHint = init.spanHint;
      voice.inConsonantSpanIdx = init.inSpanIdx;
      voice.consonantBlend = init.inSpanIdx >= 0 ? 1 : 0;
      voice.lastTauNom = tauNom;
      voice.useWsolaBlend = usePureWsola || !isEpochVoicedAtCursor(voice, asset) ? 1 : 0;
      const startBypass =
        voice.inConsonantSpanIdx < 0 &&
        isUnityPitch &&
        Math.abs(liveBpm - voice.recordedBpm) < 0.05 &&
        Math.abs(voice.srcCursorSample - tauNom) < 1.5;
      voice.bypassBlend = startBypass ? 1 : 0;
      syncWsolaToCursor(voice.wsola, voice.srcCursorSample);
      if (!usePureWsola) {
        syncPsolaGrainsToCursor(voice, asset, stepSrc, outputSampleRate);
      }
    } else {
      advanceElasticSourceCursor(voice, asset, tauNom, liveBpm, stepSrc);
    }

    if (voice.srcCursorSample >= voice.trimEndSample) {
      voice.finished = true;
      break;
    }

    const vEff =
      voice.outSampleIdx > 0
        ? (voice.srcCursorSample - prevSrcCursor) / Math.max(1e-6, stepSrc)
        : (liveBpm / voice.recordedBpm) / Math.max(0.25, voice.pitchRatio);
    const nextSpanGuardSample =
      !usePureWsola && voice.inConsonantSpanIdx < 0 && voice.spanHint < asset.protectedSpans.length
        ? asset.protectedSpans[voice.spanHint].startSample
        : -1;

    const wantWsola =
      usePureWsola ||
      (voice.inConsonantSpanIdx >= 0
        ? voice.useWsolaBlend >= 0.5
        : !isEpochVoicedAtCursor(voice, asset));
    const wsolaPhaseAligned =
      voice.bypassBlend > 0 ||
      !voice.wsola.initialized ||
      Math.abs(voice.wsola.readPosB + voice.wsola.posInHop * stepSrc - voice.srcCursorSample) < 1.5;
    const wantBypass =
      voice.inConsonantSpanIdx < 0 &&
      isUnityPitch &&
      wsolaPhaseAligned &&
      Math.abs(liveBpm - voice.recordedBpm) < 0.05 &&
      Math.abs(voice.srcCursorSample - tauNom) < 1.5;

    const prevWsolaBlend = voice.useWsolaBlend;
    const prevDirectMix = Math.max(voice.consonantBlend, voice.bypassBlend);

    voice.useWsolaBlend = wantWsola
      ? Math.min(1, voice.useWsolaBlend + modeCfStep)
      : Math.max(0, voice.useWsolaBlend - modeCfStep);
    voice.bypassBlend = wantBypass
      ? Math.min(1, voice.bypassBlend + cfStep)
      : Math.max(0, voice.bypassBlend - cfStep);
    voice.consonantBlend = voice.inConsonantSpanIdx >= 0
      ? Math.min(1, voice.consonantBlend + cfStep)
      : Math.max(0, voice.consonantBlend - cfStep);

    const directMix = Math.max(voice.consonantBlend, voice.bypassBlend);

    // Resynchronisation phase-cohérente au réveil d'une branche dormante
    if (prevWsolaBlend === 0 && voice.useWsolaBlend > 0) {
      syncWsolaToCursor(voice.wsola, voice.srcCursorSample);
    } else if (prevWsolaBlend === 1 && voice.useWsolaBlend < 1 && !usePureWsola) {
      syncPsolaGrainsToCursor(voice, asset, stepSrc, outputSampleRate);
    }
    if (prevDirectMix === 1 && directMix < 1) {
      if (voice.useWsolaBlend > 0) syncWsolaToCursor(voice.wsola, voice.srcCursorSample);
      if (voice.useWsolaBlend < 1 && !usePureWsola) {
        syncPsolaGrainsToCursor(voice, asset, stepSrc, outputSampleRate);
      }
    }

    let sample = 0;
    if (directMix >= 1) {
      sample = sampleHermite4(pcm, voice.srcCursorSample);
    } else {
      let stretched = 0;
      if (usePureWsola || voice.useWsolaBlend >= 1) {
        stretched = renderElasticWsolaSample(voice.wsola, pcm, asset.sampleRate, voice.srcCursorSample, stepSrc);
      } else if (voice.useWsolaBlend <= 0) {
        stretched = renderZeroLagPsolaSample(voice, asset, stepSrc, vEff, nextSpanGuardSample, outputSampleRate);
      } else {
        const psolaSample = renderZeroLagPsolaSample(voice, asset, stepSrc, vEff, nextSpanGuardSample, outputSampleRate);
        const wsolaSample = renderElasticWsolaSample(voice.wsola, pcm, asset.sampleRate, voice.srcCursorSample, stepSrc);
        const mMix = 0.5 * (1 - Math.cos(Math.PI * voice.useWsolaBlend));
        stretched = mMix * wsolaSample + (1 - mMix) * psolaSample;
      }

      if (directMix > 0) {
        const dMix = 0.5 * (1 - Math.cos(Math.PI * directMix));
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
