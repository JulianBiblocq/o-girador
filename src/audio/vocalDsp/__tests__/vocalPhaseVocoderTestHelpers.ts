/**
 * vocalPhaseVocoderTestHelpers.ts
 * Signaux synthétiques et banc de rendu `Signalsmith Stretch WASM` + noyau `elasticTdPsolaKernel`
 * (`pitchRatio = 1.0` sans double-découpage en régime établi) pour `Passe T-A ter`.
 */
import { createElasticPsolaVoiceState, renderElasticTdPsolaFrames } from '../elasticTdPsolaKernel';
import { buildElasticVocalAssetAsync, type ElasticVocalAsset } from '../elasticVocalAssetBuilder';

export {
  measureDftPeakFreqHz,
  measureEnvelopeFlutterDb,
  measureEnvelopeStability,
  measureSpectralCentroidHz,
  measureTransientEnvelopeLagMs,
} from './vocalPhaseVocoderTestProbes';

export async function renderSignalsmithTransposedVoice(params: {
  rawPcm: Float32Array;
  sampleRate: number;
  recordedBpm: number;
  liveBpm: number;
  deltaSemitones: number;
  isPolyphonic?: boolean;
  overrideAsset?: ElasticVocalAsset;
}): Promise<{
  asset: ElasticVocalAsset;
  pcm: Float32Array;
  pitchRatio: number;
  bypassBlendEnd: number;
  totalHops: number;
  passthroughHops: number;
}> {
  const { rawPcm, sampleRate, recordedBpm, liveBpm, deltaSemitones, isPolyphonic, overrideAsset } = params;
  const asset =
    overrideAsset ??
    (await buildElasticVocalAssetAsync({
      assetKey: `signalsmith_${deltaSemitones}_${liveBpm}_${isPolyphonic ? 'poly' : 'solo'}`,
      patternKey: '10_1',
      rawPcm,
      sampleRate,
      deltaSemitones,
      isPolyphonic: Boolean(isPolyphonic),
    }));

  const residualSemitones = deltaSemitones - asset.bakedSemitones;
  const pitchRatio = Math.abs(residualSemitones) < 0.01 ? 1.0 : Math.pow(2, residualSemitones / 12);
  const outDurSec = (rawPcm.length / sampleRate) * (recordedBpm / liveBpm);
  const totalFrames = Math.ceil(outDurSec * sampleRate);
  const out = new Float32Array(totalFrames);
  const voice = createElasticPsolaVoiceState(
    {
      recordedBpm,
      t1OffsetSec: 0,
      trimStartSec: 0,
      trimEndSec: asset.durationSec,
      isPolyphonic: Boolean(isPolyphonic),
      pitchRatio,
    },
    asset,
    sampleRate
  );

  const block = 128;
  const relBeats = new Float64Array(block);
  const liveBpms = new Float32Array(block);
  const scratch = new Float32Array(block);

  for (let pos = 0; pos < totalFrames && !voice.finished; pos += block) {
    const len = Math.min(block, totalFrames - pos);
    for (let i = 0; i < len; i++) {
      relBeats[i] = (((pos + i) / sampleRate) * liveBpm) / 60;
      liveBpms[i] = liveBpm;
    }
    scratch.fill(0);
    renderElasticTdPsolaFrames(voice, asset, scratch, relBeats, liveBpms, len, sampleRate, 1.0);
    out.set(scratch.subarray(0, len), pos);
  }

  return {
    asset,
    pcm: out,
    pitchRatio,
    bypassBlendEnd: voice.bypassBlend,
    totalHops: voice.wsola.totalHops,
    passthroughHops: voice.wsola.passthroughHops,
  };
}

export function makeTransientAndVowelSignal(
  sampleRate: number,
  durSec: number,
  t1Sec: number,
  f0Hz: number
): Float32Array {
  const n = Math.round(sampleRate * durSec);
  const out = new Float32Array(n);
  const t1Idx = Math.round(t1Sec * sampleRate);
  const burstLen = Math.round(0.002 * sampleRate);
  const vowelStartIdx = t1Idx + Math.round(0.03 * sampleRate);
  for (let i = 0; i < n; i++) {
    if (i >= t1Idx && i < t1Idx + burstLen) {
      const env = Math.sin((Math.PI * (i - t1Idx)) / burstLen);
      out[i] += 0.85 * env * Math.sin((2 * Math.PI * 4000 * i) / sampleRate);
    }
    if (i >= vowelStartIdx) {
      const fade = Math.min(1, (i - vowelStartIdx) / (0.008 * sampleRate));
      const t = i / sampleRate;
      out[i] +=
        fade *
        (0.32 * Math.cos(2 * Math.PI * f0Hz * t) +
          0.36 * Math.cos(2 * Math.PI * 2 * f0Hz * t) +
          0.22 * Math.cos(2 * Math.PI * 3 * f0Hz * t) +
          0.12 * Math.cos(2 * Math.PI * 4 * f0Hz * t));
    }
  }
  return out;
}

/** Voix masculine nasale tenue à impulsions glottiques en phase (F1=520, anti=960, F2=1350, F3=2600 Hz). */
export function makeHeldMaleNasalGlottalSignal(
  sampleRate: number,
  durSec: number,
  f0Hz = 150
): Float32Array {
  const n = Math.round(sampleRate * durSec);
  const out = new Float32Array(n);
  const formants = [
    { fc: 520, bw: 95, gain: 1.0 },
    { fc: 1350, bw: 135, gain: 0.72 },
    { fc: 2600, bw: 190, gain: 0.42 },
  ];
  const antiFormant = { fc: 960, bw: 120 };
  const maxHarm = Math.floor(6000 / f0Hz);
  const amps = new Float32Array(maxHarm + 1);

  for (let h = 1; h <= maxHarm; h++) {
    const f = h * f0Hz;
    let resp = 0.04;
    for (const fm of formants) {
      const d = (f - fm.fc) / fm.bw;
      resp += fm.gain / (1 + d * d);
    }
    const dZero = (f - antiFormant.fc) / antiFormant.bw;
    amps[h] = resp * (1 - 0.65 / (1 + dZero * dZero));
  }

  for (let i = 0; i < n; i++) {
    const t = i / sampleRate;
    let v = 0;
    for (let h = 1; h <= maxHarm; h++) {
      v += amps[h] * Math.cos(2 * Math.PI * h * f0Hz * t);
    }
    out[i] = v;
  }
  let peak = 0;
  for (let i = 0; i < n; i++) {
    const a = Math.abs(out[i]);
    if (a > peak) peak = a;
  }
  const scale = peak > 1e-6 ? 0.8 / peak : 1;
  for (let i = 0; i < n; i++) out[i] *= scale;
  return out;
}

export function makeThreeVoiceCoroTriad(
  sampleRate: number,
  durSec: number,
  freqs: [number, number, number]
): Float32Array {
  const n = Math.round(sampleRate * durSec);
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const t = i / sampleRate;
    let s = 0;
    for (let v = 0; v < freqs.length; v++) {
      const f = freqs[v];
      s +=
        0.22 * Math.sin(2 * Math.PI * f * t + v * 0.9) +
        0.11 * Math.sin(2 * Math.PI * 2 * f * t + v * 1.4) +
        0.05 * Math.sin(2 * Math.PI * 3 * f * t + v * 2.1);
    }
    out[i] = s;
  }
  return out;
}

export function makeFakeAudioBuffer(sampleRate = 48000, durationSec = 0.2): AudioBuffer {
  const len = Math.round(sampleRate * durationSec);
  const ch = new Float32Array(len);
  for (let i = 0; i < len; i++) ch[i] = Math.sin((2 * Math.PI * 220 * i) / sampleRate) * 0.3;
  return {
    sampleRate,
    length: len,
    duration: durationSec,
    numberOfChannels: 1,
    getChannelData: () => ch,
    copyFromChannel: (dst: Float32Array, _c: number, start = 0) => dst.set(ch.subarray(start, start + dst.length)),
    copyToChannel: (src: Float32Array, _c: number, start = 0) => ch.set(src, start),
  } as unknown as AudioBuffer;
}
