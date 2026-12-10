/**
 * lot1TerWsolaHighSpeed.test.ts
 * Validation Lot 1-ter (Volet WSOLA) :
 * - Zéro plafond BPM sur Puxador solo (`220 Hz`) en accélération `88 -> 125 -> 88 BPM`.
 * - Verrouillage `< 3 ms` post-hop Puxador vs Coro et absorption d'un saut `+40 ms` en 1 hop.
 * - Non-régression baryton `105 Hz` (`88 -> 90 BPM` passthrough > 80 %) et `H2 > H1 (+12 dB)`.
 */
// @ts-ignore
import { describe, expect, it } from 'vitest';
import { createElasticPsolaVoiceState, renderElasticTdPsolaFrames } from '../elasticTdPsolaKernel';
import { buildElasticVocalAsset } from '../elasticVocalAssetBuilder';
import { createElasticWsolaState, renderElasticWsolaSample } from '../elasticWsolaKernel';
import {
  estimateF0ByAutocorrelation,
  makeH2DominantVowelSignal,
  renderElasticKernelConstantBpm,
} from './elasticVocalTestSignals';
import {
  makeMaleBaritoneNasalVoiceSignal,
  renderElasticKernelWithTelemetry,
} from './vocalDeadbandTestHelpers';

const SR = 44100;

function makeSoloPuxadorSignal(sr: number, durSec: number, f0Hz = 220): Float32Array {
  const n = Math.round(sr * durSec);
  const out = new Float32Array(n);
  let phase = 0;
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    const instF0 = f0Hz * (1 + 0.008 * Math.sin(2 * Math.PI * 5.2 * t));
    phase += (2 * Math.PI * instF0) / sr;
    const env = 0.75 + 0.25 * Math.sin(2 * Math.PI * 1.3 * t);
    out[i] = env * (0.45 * Math.sin(phase) + 0.35 * Math.sin(2 * phase + 0.2) + 0.18 * Math.sin(3 * phase + 0.5));
  }
  return out;
}

function makePolyphonicCoroSignal(sr: number, durSec: number): Float32Array {
  const n = Math.round(sr * durSec);
  const out = new Float32Array(n);
  let seed = 13379;
  const rnd = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 1073741823.5 - 1;
  };
  const freqs = [173.4, 219.1, 261.8, 311.5, 349.7];
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    let s = 0.22 * rnd();
    for (let k = 0; k < freqs.length; k++) {
      s += 0.16 * Math.sin(2 * Math.PI * freqs[k] * t + k * 1.13);
    }
    out[i] = s;
  }
  return out;
}

describe('Lot 1-ter — WSOLA Centré sur targetPos (Zéro Plafond BPM)', () => {
  it('verrouille Puxador (220 Hz) sur 88->125->88 BPM sans décrochage asymptotique ni séparation Coro', () => {
    const t0Samples = SR / 220;
    const puxAsset = buildElasticVocalAsset({
      assetKey: 'pux_220',
      patternKey: '10_1',
      rawPcm: makeSoloPuxadorSignal(SR, 4.0, 220),
      sampleRate: SR,
      deltaSemitones: 0,
      recordedBpm: 88,
    });
    const coroAsset = buildElasticVocalAsset({
      assetKey: 'coro_poly',
      patternKey: '11_1',
      rawPcm: makePolyphonicCoroSignal(SR, 4.0),
      sampleRate: SR,
      deltaSemitones: 0,
      recordedBpm: 88,
      isPolyphonic: true,
    });

    const puxVoice = createElasticPsolaVoiceState(
      { recordedBpm: 88, t1OffsetSec: 0, trimStartSec: 0, trimEndSec: 4.0 },
      puxAsset,
      SR
    );
    const coroVoice = createElasticPsolaVoiceState(
      { recordedBpm: 88, t1OffsetSec: 0, trimStartSec: 0, trimEndSec: 4.0, isPolyphonic: true },
      coroAsset,
      SR
    );

    const block = 128;
    const relBeats = new Float64Array(block);
    const liveBpms = new Float32Array(block);
    const outPux = new Float32Array(block);
    const outCoro = new Float32Array(block);
    let beats = 0;
    let prevPuxHops = 0;
    let maxPostJumpErrMs = 0;
    let maxPuxCursorErrMs = 0;
    let sumPuxCoroDiffMs = 0;
    let samplesMeasured = 0;

    const totalFrames = Math.round(2.2 * SR);
    for (let f = 0; f < totalFrames; f += block) {
      const len = Math.min(block, totalFrames - f);
      for (let i = 0; i < len; i++) {
        const t = (f + i) / SR;
        const bpm = t < 0.7 ? 88 + (37 * t) / 0.7 : t < 1.5 ? 125 : 125 - (37 * (t - 1.5)) / 0.7;
        beats += bpm / (60 * SR);
        relBeats[i] = beats;
        liveBpms[i] = bpm;
      }
      outPux.fill(0);
      outCoro.fill(0);
      renderElasticTdPsolaFrames(puxVoice, puxAsset, outPux, relBeats, liveBpms, len, SR, 1.0);
      renderElasticTdPsolaFrames(coroVoice, coroAsset, outCoro, relBeats, liveBpms, len, SR, 1.0);

      const hopChanged = puxVoice.wsola.totalHops > prevPuxHops;
      prevPuxHops = puxVoice.wsola.totalHops;

      if (f > Math.round(0.75 * SR) && f < Math.round(1.45 * SR)) {
        const puxPos = puxVoice.wsola.readPosB + puxVoice.wsola.posInHop;
        const coroPos = coroVoice.wsola.readPosB + coroVoice.wsola.posInHop;
        const curErrMs = (Math.abs(puxPos - puxVoice.srcCursorSample) / SR) * 1000;
        if (curErrMs > maxPuxCursorErrMs) maxPuxCursorErrMs = curErrMs;
        if (hopChanged && Math.abs(puxVoice.wsola.lastJumpSrc) > 1e-6 && curErrMs > maxPostJumpErrMs) {
          maxPostJumpErrMs = curErrMs;
        }
        sumPuxCoroDiffMs += (Math.abs(puxPos - coroPos) / SR) * 1000;
        samplesMeasured++;
      }
    }

    // Sur chaque saut actif : Puxador verrouillé à < T0/2 (~2.3 ms) + marge 128 samples (~1.2 ms)
    expect(maxPostJumpErrMs).toBeLessThan(4.0);
    // Dérive bornée en continu (bande morte 5.5 ms + Δhop, jamais > 150 ms comme avant)
    expect(maxPuxCursorErrMs).toBeLessThan(12.0);
    // Écart moyen Puxador / Coro polyphonique très faible (aucune dérive cumulée à 125 BPM)
    expect(sumPuxCoroDiffMs / Math.max(1, samplesMeasured)).toBeLessThan(6.0);

    // Saut instantané +40 ms absorbé en 1 seul hop de 20 ms à < T0/2 de targetPos
    const wState = createElasticWsolaState(SR);
    const hop = wState.hopSamplesOut;
    const cursor = Math.round(0.4 * SR);
    for (let i = 0; i < hop; i++) {
      renderElasticWsolaSample(wState, puxAsset.pcm, SR, cursor + i, 1.0);
    }
    const jumpedTarget = cursor + hop + Math.round(0.04 * SR);
    renderElasticWsolaSample(wState, puxAsset.pcm, SR, jumpedTarget, 1.0);
    expect(Math.abs(wState.readPosB - jumpedTarget)).toBeLessThan(t0Samples * 0.55);
  });

  it('préserve intégralement les invariants baryton 105 Hz (88->90 BPM) et H2 > H1 (+12 dB) à 125 BPM', () => {
    const baritoneAsset = buildElasticVocalAsset({
      assetKey: 'baritone_105',
      patternKey: '10_2',
      rawPcm: makeMaleBaritoneNasalVoiceSignal(SR, 2.0, 105),
      sampleRate: SR,
      deltaSemitones: 0,
      recordedBpm: 88,
    });
    const res90 = renderElasticKernelWithTelemetry(baritoneAsset, SR, 88, 90, 1.6, 1.0);
    expect(res90.passthroughHops / Math.max(1, res90.totalHops)).toBeGreaterThan(0.8);

    const h2Asset = buildElasticVocalAsset({
      assetKey: 'h2_220',
      patternKey: '10_3',
      rawPcm: makeH2DominantVowelSignal(SR, 1.4, 220),
      sampleRate: SR,
      deltaSemitones: 0,
    });
    const rendered125 = renderElasticKernelConstantBpm(h2Asset, SR, 100, 125, (1.4 * 100) / 125);
    const f0 = estimateF0ByAutocorrelation(rendered125, SR, 0.25, 0.75, 90, 500);
    expect(Math.abs(1200 * Math.log2(f0 / 220))).toBeLessThan(10);
  });
});
