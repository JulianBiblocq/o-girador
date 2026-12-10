/**
 * vocalHybridDspKernel.test.ts
 * Suite Vitest acoustique du Lot 1 (Noyau Hybride TD-PSOLA + WSOLA) :
 * 1. Continuité à 12h sur liaison voisée (« Lu-an-da ») à v = 0.88 fixe et rampe 88 -> 99 BPM.
 * 2. Coro polyphonique 2 voix (assetSr = 44100 -> outSr = 48000 Hz, Verrous A & C) : 0 peigne, < 3 cents.
 * 3. Transition lisse WSOLA <-> TD-PSOLA & hystérésis epochVoiced sur Puxador (Verrou B).
 */
// @ts-ignore
import { describe, expect, it } from 'vitest';
import { buildWeldedHorizonSegmentsFromMeasures } from '../../worklet/vocalTempoHorizonMath';
import { buildElasticVocalAsset } from '../elasticVocalAssetBuilder';
import { createElasticPsolaVoiceState, renderElasticTdPsolaFrames } from '../elasticTdPsolaKernel';
import {
  createLoadedWorkletProcessor,
  estimateF0ByAutocorrelation,
  makeH2DominantVowelSignal,
  renderElasticKernelConstantBpm,
} from './elasticVocalTestSignals';
import {
  makeMaleBaritoneNasalVoiceSignal,
  measureSubBandToFundamentalRatio,
  renderElasticKernelWithTelemetry,
} from './vocalDeadbandTestHelpers';

function makeTwoVoiceCoroChord(sampleRate: number, durationSec: number, f1 = 220, f2 = 330): Float32Array {
  const len = Math.round(sampleRate * durationSec);
  const out = new Float32Array(len);
  const w1 = (2 * Math.PI * f1) / sampleRate;
  const w2 = (2 * Math.PI * f2) / sampleRate;
  for (let i = 0; i < len; i++) {
    out[i] =
      0.34 * Math.sin(w1 * i) +
      0.16 * Math.sin(2 * w1 * i + 0.4) +
      0.32 * Math.sin(w2 * i + 0.9) +
      0.14 * Math.sin(2 * w2 * i + 1.3);
  }
  return out;
}

function measureDftPeakFreqHz(
  pcm: Float32Array,
  sampleRate: number,
  startSec: number,
  endSec: number,
  targetHz: number,
  spanHz = 12
): number {
  const s0 = Math.max(0, Math.round(startSec * sampleRate));
  const s1 = Math.min(pcm.length, Math.round(endSec * sampleRate));
  const n = s1 - s0;
  let bestFreq = targetHz;
  let bestMag = -1;
  for (let f = targetHz - spanHz; f <= targetHz + spanHz; f += 0.25) {
    let re = 0;
    let im = 0;
    const w = (2 * Math.PI * f) / sampleRate;
    for (let i = 0; i < n; i++) {
      const win = 0.5 * (1 - Math.cos((2 * Math.PI * i) / Math.max(1, n - 1)));
      const v = pcm[s0 + i] * win;
      re += v * Math.cos(w * i);
      im -= v * Math.sin(w * i);
    }
    const mag = Math.hypot(re, im);
    if (mag > bestMag) {
      bestMag = mag;
      bestFreq = f;
    }
  }
  return bestFreq;
}

function measureEnvelopeStability(pcm: Float32Array, sampleRate: number, startSec: number, endSec: number): number {
  const win = Math.round(0.01 * sampleRate);
  const s0 = Math.round(startSec * sampleRate);
  const s1 = Math.min(pcm.length - win, Math.round(endSec * sampleRate));
  let minRms = Infinity;
  let maxRms = 0;
  for (let p = s0; p <= s1; p += win) {
    let sumSq = 0;
    for (let k = 0; k < win; k++) sumSq += pcm[p + k] * pcm[p + k];
    const rms = Math.sqrt(sumSq / win);
    if (rms < minRms) minRms = rms;
    if (rms > maxRms) maxRms = rms;
  }
  return maxRms > 1e-6 ? minRms / maxRms : 0;
}

describe('Lot 1 — Noyau DSP Vocal Hybride (TD-PSOLA + WSOLA)', () => {
  it('assure une continuité parfaite à 12h sur liaison voisée (« Lu-an-da ») à v=0.88 fixe et rampe 88->99 BPM', () => {
    const sr = 48000;
    const raw = makeH2DominantVowelSignal(sr, 2.4, 220);
    const asset = buildElasticVocalAsset({
      assetKey: 'luanda_pux',
      patternKey: '10_1',
      rawPcm: raw,
      sampleRate: sr,
      deltaSemitones: 0,
      recordedBpm: 100,
      vocalSyllableAnchors: [{ stepIndex: 0, audioStartSec: 0.56, pCenterSec: 0.6, consonantHeadRatio: 0.35 }],
    });
    expect(asset.protectedSpans.length).toBe(0);

    for (const curve of ['immediate', 'ramp'] as const) {
      const m0EndBpm = curve === 'ramp' ? 99 : 88;
      const horizon = buildWeldedHorizonSegmentsFromMeasures(
        [
          { measureIdx: 0, seqId: 1, startFrame: 0, beatsSpan: 4, startBpm: 88, endBpm: m0EndBpm, curve },
          { measureIdx: 1, seqId: 2, startFrame: 0, beatsSpan: 4, startBpm: m0EndBpm, endBpm: m0EndBpm, curve: 'immediate' },
        ],
        0,
        sr
      );
      const t1Frame = horizon[1].startFrame;
      const proc = createLoadedWorkletProcessor(asset, sr, horizon);
      proc.handleMessage(
        {
          type: 'TRIGGER_VOICE',
          voiceId: 1,
          trackId: 10,
          outputBusIndex: 0,
          assetKey: asset.assetKey,
          targetT1AbsBeats: 4,
          recordedBpm: 100,
          t1OffsetSec: 0.6,
          trimStartSec: 0,
          trimEndSec: 2.4,
          gainLinear: 1.0,
        },
        sr
      );

      const renderEnd = t1Frame + Math.round(0.8 * sr);
      const out = new Float32Array(renderEnd);
      const o0 = [new Float32Array(128)];
      const o1 = [new Float32Array(128)];
      for (let f = 0; f < renderEnd; f += 128) {
        proc.renderBlock([o0, o1], f, sr);
        out.set(o0[0].subarray(0, Math.min(128, renderEnd - f)), f);
      }

      let maxJump = 0;
      const w0 = Math.max(1, t1Frame - Math.round(0.04 * sr));
      const w1 = Math.min(renderEnd - 1, t1Frame + Math.round(0.04 * sr));
      for (let i = w0; i <= w1; i++) {
        const d = Math.abs(out[i] - out[i - 1]);
        if (d > maxJump) maxJump = d;
      }
      expect(maxJump).toBeLessThan(0.12);
      expect(measureEnvelopeStability(out, sr, (t1Frame / sr) - 0.12, (t1Frame / sr) + 0.25)).toBeGreaterThan(0.85);
      const f0 = estimateF0ByAutocorrelation(out, sr, (t1Frame / sr) + 0.05, (t1Frame / sr) + 0.55, 100, 400);
      expect(Math.abs(1200 * Math.log2(f0 / 220))).toBeLessThan(8);
    }
  });

  it('rend un Coro polyphonique 2 voix (assetSr=44100 -> outSr=48000, Verrous A & C) sans peigne et à < 3 cents', () => {
    const assetSr = 44100;
    const outSr = 48000;
    const chord = makeTwoVoiceCoroChord(assetSr, 1.8, 220, 330);
    const asset = buildElasticVocalAsset({
      assetKey: 'coro_poly_44k',
      patternKey: '20_1',
      rawPcm: chord,
      sampleRate: assetSr,
      deltaSemitones: 0,
      recordedBpm: 100,
      isPolyphonic: true,
    });
    expect(asset.isPolyphonic).toBe(true);
    expect(asset.protectedSpans.length).toBe(0);

    for (const liveBpm of [88, 100, 115]) {
      const durSec = (1.6 * 100) / liveBpm;
      const totalFrames = Math.ceil(durSec * outSr);
      const out = new Float32Array(totalFrames);
      const voice = createElasticPsolaVoiceState(
        { recordedBpm: 100, t1OffsetSec: 0, trimStartSec: 0, trimEndSec: asset.durationSec, isPolyphonic: true },
        asset,
        outSr
      );
      const block = 128;
      const relBeats = new Float64Array(block);
      const liveBpms = new Float32Array(block);
      const scratch = new Float32Array(block);
      for (let pos = 0; pos < totalFrames && !voice.finished; pos += block) {
        const len = Math.min(block, totalFrames - pos);
        for (let i = 0; i < len; i++) {
          relBeats[i] = (((pos + i) / outSr) * liveBpm) / 60;
          liveBpms[i] = liveBpm;
        }
        scratch.fill(0);
        renderElasticTdPsolaFrames(voice, asset, scratch, relBeats, liveBpms, len, outSr, 1.0);
        out.set(scratch.subarray(0, len), pos);
      }

      const f1 = measureDftPeakFreqHz(out, outSr, 0.2, 0.9, 220);
      const f2 = measureDftPeakFreqHz(out, outSr, 0.2, 0.9, 330);
      expect(Math.abs(1200 * Math.log2(f1 / 220))).toBeLessThan(3);
      expect(Math.abs(1200 * Math.log2(f2 / 330))).toBeLessThan(3);
      expect(measureEnvelopeStability(out, outSr, 0.15, 0.95)).toBeGreaterThan(0.8);
    }
  });

  it('applique l’hystérésis epochVoiced et un fondu WSOLA <-> TD-PSOLA sans clic sur Puxador (Verrou B)', () => {
    const sr = 48000;
    const len = Math.round(1.5 * sr);
    const pcm = new Float32Array(len);
    let seed = 1337;
    const nextNoise = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed / 1073741823.5) - 1;
    };
    const vStart = Math.round(0.35 * sr);
    const vEnd = Math.round(1.1 * sr);
    for (let i = 0; i < len; i++) {
      if (i >= vStart && i < vEnd) {
        pcm[i] = 0.2 * Math.sin((2 * Math.PI * 220 * i) / sr) + 0.5 * Math.sin((2 * Math.PI * 440 * i) / sr);
      } else {
        pcm[i] = 0.12 * nextNoise();
      }
    }
    const asset = buildElasticVocalAsset({
      assetKey: 'pux_mixed',
      patternKey: '10_2',
      rawPcm: pcm,
      sampleRate: sr,
      deltaSemitones: 0,
      recordedBpm: 100,
    });

    let transitions = 0;
    for (let i = 1; i < asset.epochVoiced.length; i++) {
      if (asset.epochVoiced[i] !== asset.epochVoiced[i - 1]) transitions++;
    }
    expect(transitions).toBeLessThanOrEqual(4);

    const rendered = renderElasticKernelConstantBpm(asset, sr, 100, 88, 1.5 * (100 / 88));
    let maxStepJump = 0;
    for (let i = 1; i < rendered.length; i++) {
      const d = Math.abs(rendered[i] - rendered[i - 1]);
      if (d > maxStepJump) maxStepJump = d;
    }
    expect(maxStepJump).toBeLessThan(0.25);
    const f0 = estimateF0ByAutocorrelation(rendered, sr, 0.55, 1.05, 100, 400);
    expect(Math.abs(1200 * Math.log2(f0 / 220))).toBeLessThan(10);
  });

  it('Lot 1-bis : voix masculine grave (105 Hz, H2/H3>H1, souffle, plosive) à 88->90/94/100/84 BPM sans effet 60 Hz & TD-PSOLA non divergent', () => {
    const sr = 48000;
    const f0Hz = 105;
    const periodSamples = sr / f0Hz;
    const minJump = Math.round(0.0022 * sr);
    const raw = makeMaleBaritoneNasalVoiceSignal(sr, 2.2, f0Hz);
    const asset = buildElasticVocalAsset({
      assetKey: 'pux_baritone_105',
      patternKey: '10_3',
      rawPcm: raw,
      sampleRate: sr,
      deltaSemitones: 0,
      recordedBpm: 88,
    });

    for (const liveBpm of [90, 94, 100, 84]) {
      const durSec = (2.0 * 88) / liveBpm;
      const res = renderElasticKernelWithTelemetry(asset, sr, 88, liveBpm, durSec, 1.0);
      if (liveBpm === 90) {
        expect(res.totalHops).toBeGreaterThan(20);
        expect(res.passthroughHops / res.totalHops).toBeGreaterThan(0.8);
      }
      expect(res.jumpsSrc.length).toBeGreaterThan(0);
      for (const jump of res.jumpsSrc) {
        const absJump = Math.abs(jump);
        expect(absJump).toBeGreaterThan(minJump + 6);
        const mult = Math.max(1, Math.round(absJump / periodSamples));
        expect(Math.abs(absJump - mult * periodSamples) / periodSamples).toBeLessThan(0.05);
      }
      const subRatio = measureSubBandToFundamentalRatio(res.pcm, sr, 0.85, 1.65, 48, 64, f0Hz);
      expect(subRatio).toBeLessThan(0.06);
      expect(measureEnvelopeStability(res.pcm, sr, 0.85, 1.65)).toBeGreaterThan(0.82);
      const measuredF0 = estimateF0ByAutocorrelation(res.pcm, sr, 0.85, 1.65, 80, 260);
      expect(Math.abs(1200 * Math.log2(measuredF0 / f0Hz))).toBeLessThan(6);
    }

    // Non-divergence de renderZeroLagPsolaSample lorsque pitchRatio !== 1.0 (+2 demi-tons)
    const pitchRatio = Math.pow(2, 2 / 12);
    const psolaAsset = buildElasticVocalAsset({
      assetKey: 'pux_psola_pitch',
      patternKey: '10_4',
      rawPcm: makeH2DominantVowelSignal(sr, 2.0, 150),
      sampleRate: sr,
      deltaSemitones: 0,
      recordedBpm: 88,
    });
    const expectedHopOut = sr / 150 / pitchRatio;
    for (const liveBpm of [90, 94, 100]) {
      const res = renderElasticKernelWithTelemetry(psolaAsset, sr, 88, liveBpm, (1.8 * 88) / liveBpm, pitchRatio);
      expect(res.maxGrainHopOut).toBeLessThan(expectedHopOut * 1.25);
      const measuredF0 = estimateF0ByAutocorrelation(res.pcm, sr, 0.25, 1.2, 100, 320);
      expect(Math.abs(1200 * Math.log2(measuredF0 / (150 * pitchRatio)))).toBeLessThan(12);
    }
  });
});
