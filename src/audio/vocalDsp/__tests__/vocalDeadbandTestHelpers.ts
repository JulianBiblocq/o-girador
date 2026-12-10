/**
 * vocalDeadbandTestHelpers.ts
 * Signaux vocaux réalistes (baryton 105 Hz nasal H2/H3 > H1 + souffle + plosive)
 * et sonde de télémétrie pour la validation acoustique du Lot 1-bis (WSOLA bande morte & TD-PSOLA).
 */
import assert from 'node:assert/strict';
import { createElasticPsolaVoiceState, renderElasticTdPsolaFrames } from '../elasticTdPsolaKernel';
import type { ElasticVocalAsset } from '../elasticVocalAssetBuilder';
import { estimateF0ByAutocorrelation, measureHighFreqConsonantSpanSec } from './elasticVocalTestSignals';

/**
 * Génère une voix masculine grave réaliste (`105 Hz`) avec formants nasaux (`H2/H3 > H1`),
 * souffle léger et consonne plosive non voisée (`22 ms` à `0.58 s`).
 */
export function makeMaleBaritoneNasalVoiceSignal(
  sampleRate: number,
  durationSec = 2.2,
  f0Hz = 105
): Float32Array {
  const len = Math.max(1, Math.round(sampleRate * durationSec));
  const out = new Float32Array(len);
  const plosiveStart = Math.round(0.58 * sampleRate);
  const plosiveEnd = Math.round(0.602 * sampleRate);
  let seed = 42421;
  const nextNoise = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 1073741823.5 - 1;
  };
  const w1 = (2 * Math.PI * f0Hz) / sampleRate;
  for (let i = 0; i < len; i++) {
    if (i >= plosiveStart && i < plosiveEnd) {
      const env = Math.sin((Math.PI * (i - plosiveStart)) / Math.max(1, plosiveEnd - plosiveStart));
      out[i] = 0.28 * env * (0.65 * nextNoise() + 0.35 * Math.sin((2 * Math.PI * 3800 * i) / sampleRate));
    } else {
      const harmonic =
        0.16 * Math.sin(w1 * i) +
        0.38 * Math.sin(2 * w1 * i + 0.35) +
        0.32 * Math.sin(3 * w1 * i + 0.8) +
        0.18 * Math.sin(4 * w1 * i + 1.1) +
        0.11 * Math.sin(5 * w1 * i + 1.5);
      out[i] = harmonic + 0.015 * nextNoise();
    }
  }
  return out;
}

/** Mesure le pic spectral parasite dans `[minHz, maxHz]` rapporté au pic fondamental `refHz`. */
export function measureSubBandToFundamentalRatio(
  pcm: Float32Array,
  sampleRate: number,
  startSec: number,
  endSec: number,
  minHz: number,
  maxHz: number,
  refHz: number
): number {
  const s0 = Math.max(0, Math.round(startSec * sampleRate));
  const s1 = Math.min(pcm.length, Math.round(endSec * sampleRate));
  const n = Math.max(1, s1 - s0);
  const dftMag = (freq: number): number => {
    let re = 0;
    let im = 0;
    const w = (2 * Math.PI * freq) / sampleRate;
    for (let i = 0; i < n; i++) {
      const win = 0.5 * (1 - Math.cos((2 * Math.PI * i) / Math.max(1, n - 1)));
      const v = pcm[s0 + i] * win;
      re += v * Math.cos(w * i);
      im -= v * Math.sin(w * i);
    }
    return Math.hypot(re, im);
  };
  let peakSub = 0;
  for (let f = minHz; f <= maxHz; f += 1) {
    const m = dftMag(f);
    if (m > peakSub) peakSub = m;
  }
  const refMag = Math.max(1e-9, dftMag(refHz));
  return peakSub / refMag;
}

export function renderElasticKernelWithTelemetry(
  asset: ElasticVocalAsset,
  sampleRate: number,
  recordedBpm: number,
  liveBpm: number,
  durationSec: number,
  pitchRatio = 1.0
): {
  pcm: Float32Array;
  totalHops: number;
  passthroughHops: number;
  jumpsSrc: number[];
  maxGrainHopOut: number;
} {
  const totalFrames = Math.ceil(durationSec * sampleRate);
  const out = new Float32Array(totalFrames);
  const voice = createElasticPsolaVoiceState(
    { recordedBpm, t1OffsetSec: 0, trimStartSec: 0, trimEndSec: asset.durationSec, pitchRatio },
    asset,
    sampleRate
  );
  const block = 128;
  const relBeats = new Float64Array(block);
  const liveBpms = new Float32Array(block);
  const scratch = new Float32Array(block);
  const jumpsSrc: number[] = [];
  let prevTotalHops = 0;
  let maxGrainHopOut = 0;

  for (let pos = 0; pos < totalFrames && !voice.finished; pos += block) {
    const len = Math.min(block, totalFrames - pos);
    for (let i = 0; i < len; i++) {
      relBeats[i] = (((pos + i) / sampleRate) * liveBpm) / 60;
      liveBpms[i] = liveBpm;
    }
    scratch.fill(0);
    renderElasticTdPsolaFrames(voice, asset, scratch, relBeats, liveBpms, len, sampleRate, 1.0);
    out.set(scratch.subarray(0, len), pos);
    if (voice.grainHopOut > maxGrainHopOut) maxGrainHopOut = voice.grainHopOut;
    if (voice.wsola.totalHops > prevTotalHops) {
      prevTotalHops = voice.wsola.totalHops;
      if (Math.abs(voice.wsola.lastJumpSrc) > 1e-6) {
        jumpsSrc.push(voice.wsola.lastJumpSrc);
      }
    }
  }
  return {
    pcm: out,
    totalHops: voice.wsola.totalHops,
    passthroughHops: voice.wsola.passthroughHops,
    jumpsSrc,
    maxGrainHopOut,
  };
}

/** Valide la stabilité WSOLA résiduelle sur `pitchRatio !== 1` (justesse + préservation consonantique). */
export function assertWsolaResidualPitchShift(
  asset: ElasticVocalAsset,
  sampleRate: number,
  pitchRatio: number
): void {
  const res = renderElasticKernelWithTelemetry(asset, sampleRate, 100, 112, (1.1 * 100) / 112, pitchRatio);
  assert.ok(res.totalHops > 0);
  const shiftedF0 = estimateF0ByAutocorrelation(res.pcm, sampleRate, 0.35, 0.85, 120, 500);
  const centsErr = Math.abs(1200 * Math.log2(shiftedF0 / (220 * pitchRatio)));
  assert.ok(centsErr < 15, `Dérive WSOLA résiduel +2 st trop élevée : ${centsErr.toFixed(2)} cents`);
  const span = measureHighFreqConsonantSpanSec(res.pcm, sampleRate, 1);
  assert.ok(span.endSec - span.startSec > 0.05);
}
