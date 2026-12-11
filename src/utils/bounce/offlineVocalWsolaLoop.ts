/**
 * offlineVocalWsolaLoop.ts — Boucle de synthèse WSOLA par blocs de 128 frames
 * sur tampon unique pré-alloué à croissance géométrique ×2 (< 80 lignes utiles).
 */
import {
  type ElasticPsolaVoiceState,
  type ElasticVocalKernelAsset,
  renderElasticTdPsolaFrames,
} from '../../audio/vocalDsp/elasticTdPsolaKernel';
import {
  type CompiledVocalHorizonSegment,
  evaluateTempoHorizonInto,
} from '../../audio/worklet/vocalTempoHorizonMath';
import { throwIfBounceAborted } from '../bounceAbortController';
import { maybeYieldTimeSlice, nowPerfMs } from './offlineProgressHelper';

export const OFFLINE_BLOCK_FRAMES = 128;

/**
 * Synthétise une phrase vocale WSOLA dans un tampon unique sans fragmentation de chunks.
 */
export async function synthesizeElasticWsolaPcm(params: {
  voice: ElasticPsolaVoiceState;
  asset: ElasticVocalKernelAsset;
  compiledHorizon: readonly CompiledVocalHorizonSegment[];
  renderStartFrame: number;
  shiftFrames: number;
  targetT1AbsBeats: number;
  sr: number;
  recBpm: number;
  startBpmAtMeasure: number;
  localTrimDurationSec: number;
  maxFrames: number;
  signal?: AbortSignal;
}): Promise<Float32Array | null> {
  const {
    voice,
    asset,
    compiledHorizon,
    renderStartFrame,
    shiftFrames,
    targetT1AbsBeats,
    sr,
    recBpm,
    startBpmAtMeasure,
    localTrimDurationSec,
    maxFrames,
    signal,
  } = params;

  const maxAlignedFrames = Math.ceil(maxFrames / OFFLINE_BLOCK_FRAMES) * OFFLINE_BLOCK_FRAMES;
  const estSamples = Math.ceil(
    (Math.max(0.5, localTrimDurationSec) * (recBpm / Math.max(20, startBpmAtMeasure)) + 0.5) * sr
  );
  const initBlocks = Math.max(8, Math.ceil(estSamples / OFFLINE_BLOCK_FRAMES));
  let outPcm = new Float32Array(Math.min(maxAlignedFrames, initBlocks * OFFLINE_BLOCK_FRAMES));

  const relBeats = new Float64Array(OFFLINE_BLOCK_FRAMES);
  const liveBpms = new Float32Array(OFFLINE_BLOCK_FRAMES);
  const horizonScratch = { absBeats: 0, liveBpm: recBpm };
  const sliceRef = { value: nowPerfMs() };
  let totalFrames = 0;
  let blockIdx = 0;

  for (let offset = 0; offset < maxFrames && !voice.finished; offset += OFFLINE_BLOCK_FRAMES) {
    if (totalFrames + OFFLINE_BLOCK_FRAMES > outPcm.length) {
      const nextLen = Math.min(maxAlignedFrames, Math.max(totalFrames + OFFLINE_BLOCK_FRAMES, outPcm.length * 2));
      const grown = new Float32Array(nextLen);
      grown.set(outPcm.subarray(0, totalFrames));
      outPcm = grown;
    }
    const blockStart = renderStartFrame + offset;
    for (let i = 0; i < OFFLINE_BLOCK_FRAMES; i++) {
      evaluateTempoHorizonInto(compiledHorizon, blockStart + i - shiftFrames, sr, horizonScratch);
      relBeats[i] = horizonScratch.absBeats - targetT1AbsBeats;
      liveBpms[i] = horizonScratch.liveBpm;
    }
    const blockOut = outPcm.subarray(totalFrames, totalFrames + OFFLINE_BLOCK_FRAMES);
    renderElasticTdPsolaFrames(voice, asset, blockOut, relBeats, liveBpms, OFFLINE_BLOCK_FRAMES, sr, 1.0);
    totalFrames += OFFLINE_BLOCK_FRAMES;
    if ((++blockIdx & 31) === 0) {
      await maybeYieldTimeSlice(sliceRef, 32, signal);
    }
  }

  throwIfBounceAborted(signal);
  return totalFrames === 0 ? null : outPcm.subarray(0, totalFrames);
}
