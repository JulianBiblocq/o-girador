/**
 * offlineVocalElasticRenderer.ts — Rendu hors-ligne des phrases vocales Toada
 * (fenêtre Trim + Garde 250 ms, cache 3 niveaux et délégation WSOLA) (< 160 lignes utiles).
 */
import { createElasticPsolaVoiceState } from '../../audio/vocalDsp/elasticTdPsolaKernel';
import {
  type CompiledVocalHorizonSegment,
  evaluateTempoHorizonAtFrame,
} from '../../audio/worklet/vocalTempoHorizonMath';
import type { BaqueCycleTimingResult } from '../baqueBounceTiming';
import { throwIfBounceAborted } from '../bounceAbortController';
import {
  createOfflineVocalBounceCache,
  type OfflineVocalBounceCache,
} from './offlineVocalPhraseCache';
import {
  buildLocalTempoTrajectorySignature,
  resolveOfflineClipTrimTiming,
} from './offlineVocalSliceWindow';
import { OFFLINE_BLOCK_FRAMES, synthesizeElasticWsolaPcm } from './offlineVocalWsolaLoop';

export { buildOfflineVocalTempoHorizon } from './offlineVocalTempoHorizon';

/**
 * Synthétise hors-ligne une phrase vocale sur toute sa durée (anacrouse + mesures + chute +1T)
 * en suivant exactement la trajectoire BPM / courbes `compiledHorizon`, avec interruption immédiate.
 */
export async function renderOfflineElasticVocalPhrase(params: {
  ctx: BaseAudioContext;
  patternKey: string;
  rawBuffer: AudioBuffer;
  pattern: any;
  measureIdx: number;
  timing: BaqueCycleTimingResult;
  compiledHorizon: readonly CompiledVocalHorizonSegment[];
  deltaSemitones: number;
  nudgeMs: number;
  balancoOffsetSec: number;
  isPolyphonic?: boolean;
  cache?: OfflineVocalBounceCache;
  disableTrimSlice?: boolean;
  signal?: AbortSignal;
}): Promise<{ buffer: AudioBuffer; startSec: number } | null> {
  const {
    ctx,
    patternKey,
    rawBuffer,
    pattern,
    measureIdx,
    timing,
    compiledHorizon,
    deltaSemitones,
    nudgeMs,
    balancoOffsetSec,
    isPolyphonic,
    disableTrimSlice,
    signal,
  } = params;

  throwIfBounceAborted(signal);
  const ownsCache = !params.cache;
  const cache = params.cache ?? createOfflineVocalBounceCache();

  try {
    const sr = ctx.sampleRate > 0 ? ctx.sampleRate : rawBuffer.sampleRate;
    const { recBpm, trimStartSec, trimEndSec, t1OffsetSec } = resolveOfflineClipTrimTiming(
      pattern,
      rawBuffer,
      timing.bpm
    );
    const anchors = pattern.vocalSyllableAnchors ?? pattern.vocalClip?.vocalSyllableAnchors;

    const { asset, sliceAssetKey, window: win } = await cache.getOrBuildSlicedElasticAsset({
      patternKey,
      rawBuffer,
      deltaSemitones,
      trimStartSec,
      trimEndSec,
      vocalSyllableAnchors: anchors,
      recordedBpm: recBpm,
      isPolyphonic: Boolean(isPolyphonic),
      disableTrimSlice,
      signal,
    });

    throwIfBounceAborted(signal);
    const localT1OffsetSec = t1OffsetSec - win.sliceOriginSec;
    const t1StartSec = timing.measureStartsSec[measureIdx] ?? 0;
    const t1Frame = Math.round(t1StartSec * sr);
    const t1Eval = evaluateTempoHorizonAtFrame(compiledHorizon, t1Frame, sr);
    const shiftSec = nudgeMs / 1000 + balancoOffsetSec;
    const shiftFrames = Math.round(shiftSec * sr);

    const approxStartSec =
      t1StartSec +
      (win.localTrimStartSec - localT1OffsetSec) * (recBpm / Math.max(20, t1Eval.liveBpm)) +
      shiftSec;
    const renderStartFrame = Math.max(0, Math.floor((approxStartSec - 0.15) * sr));
    const startOffsetFramesFromT1 = renderStartFrame - t1Frame;
    const localTrimDurationSec = win.localTrimEndSec - win.localTrimStartSec;
    const maxFrames = Math.max(
      OFFLINE_BLOCK_FRAMES,
      Math.ceil((Math.max(1, localTrimDurationSec) * 3.0 + 1.2) * sr)
    );

    const tempoSig = buildLocalTempoTrajectorySignature(
      compiledHorizon,
      measureIdx,
      renderStartFrame - shiftFrames,
      renderStartFrame + maxFrames - shiftFrames,
      t1Eval.liveBpm
    );
    const phraseKey =
      !ownsCache && tempoSig !== null
        ? [
            sliceAssetKey,
            Math.round(win.localTrimStartSec * asset.sampleRate),
            Math.round(win.localTrimEndSec * asset.sampleRate),
            Math.round(localT1OffsetSec * 100000),
            Math.round(recBpm * 1000),
            Math.round(sr),
            shiftFrames,
            startOffsetFramesFromT1,
            tempoSig,
          ].join('|')
        : null;

    if (phraseKey) {
      const cachedPhrase = cache.getRenderedPhrase(phraseKey);
      if (cachedPhrase) {
        return {
          buffer: cachedPhrase.audioBuffer,
          startSec: Math.max(0, t1Frame + cachedPhrase.startOffsetFramesFromT1) / sr,
        };
      }
    }

    const clampedDelta = Math.max(-12, Math.min(12, Number.isFinite(deltaSemitones) ? deltaSemitones : 0));
    const residualSemitones = clampedDelta - Number(asset.bakedSemitones ?? 0);
    const pitchRatio = Math.abs(residualSemitones) < 0.01 ? 1.0 : Math.pow(2, residualSemitones / 12);
    const voice = createElasticPsolaVoiceState(
      {
        recordedBpm: recBpm,
        t1OffsetSec: localT1OffsetSec,
        trimStartSec: win.localTrimStartSec,
        trimEndSec: win.localTrimEndSec,
        isPolyphonic: Boolean(isPolyphonic),
        pitchRatio,
      },
      asset,
      sr
    );

    const pcmOut = await synthesizeElasticWsolaPcm({
      voice,
      asset,
      compiledHorizon,
      renderStartFrame,
      shiftFrames,
      targetT1AbsBeats: t1Eval.absBeats,
      sr,
      recBpm,
      startBpmAtMeasure: t1Eval.liveBpm,
      localTrimDurationSec,
      maxFrames,
      signal,
    });
    if (!pcmOut) return null;

    const outBuf = ctx.createBuffer(1, pcmOut.length, sr);
    outBuf.getChannelData(0).set(pcmOut);
    if (phraseKey) {
      cache.setRenderedPhrase(phraseKey, { audioBuffer: outBuf, startOffsetFramesFromT1 });
    }
    return { buffer: outBuf, startSec: renderStartFrame / sr };
  } finally {
    if (ownsCache) cache.clear();
  }
}
