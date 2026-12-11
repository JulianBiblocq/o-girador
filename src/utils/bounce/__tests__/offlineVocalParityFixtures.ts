import type { BaqueCycleTimingResult } from '../../baqueBounceTiming';

export const SR = 44100;

export function makeFakeAudioBuffer(pcm: Float32Array, sr = SR): AudioBuffer {
  return {
    sampleRate: sr,
    length: pcm.length,
    duration: pcm.length / sr,
    numberOfChannels: 1,
    getChannelData: () => pcm,
    copyFromChannel: (dst: Float32Array, _ch: number, start = 0) => dst.set(pcm.subarray(start, start + dst.length)),
    copyToChannel: (src: Float32Array, _ch: number, start = 0) => pcm.set(src, start),
  } as unknown as AudioBuffer;
}

export function makeFakeBaseCtx(sr = SR): BaseAudioContext {
  return {
    sampleRate: sr,
    createBuffer: (ch: number, len: number, bufSr: number) => {
      const channels = Array.from({ length: ch }, () => new Float32Array(len));
      return {
        sampleRate: bufSr,
        length: len,
        duration: len / bufSr,
        numberOfChannels: ch,
        getChannelData: (c: number) => channels[c],
        copyFromChannel: (dst: Float32Array, c: number, start = 0) =>
          dst.set(channels[c].subarray(start, start + dst.length)),
        copyToChannel: (src: Float32Array, c: number, start = 0) => channels[c].set(src, start),
      } as unknown as AudioBuffer;
    },
  } as unknown as BaseAudioContext;
}

export function buildDeterministicVocalSignal(durationSec = 30, sr = SR): Float32Array {
  const n = Math.round(durationSec * sr);
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    const f0 = 155 + 22 * Math.sin(2 * Math.PI * 1.4 * t);
    const voiced =
      0.42 * Math.sin(2 * Math.PI * f0 * t) +
      0.26 * Math.sin(2 * Math.PI * 2 * f0 * t) +
      0.14 * Math.sin(2 * Math.PI * 3 * f0 * t);
    const syllEnv = 0.55 + 0.45 * Math.sin(2 * Math.PI * 2.5 * t);
    const burstPhase = (t * 4) % 1;
    const consonant = burstPhase < 0.08 ? 0.18 * Math.sin(2 * Math.PI * 3200 * t + i * 0.13) : 0;
    out[i] = Math.max(-0.95, Math.min(0.95, voiced * syllEnv + consonant));
  }
  return out;
}

export function buildUniformTiming(totalMeasures: number, bpm: number, sr = SR): {
  timing: BaqueCycleTimingResult;
  unrolledBpms: number[];
} {
  const measDur = (4 * 60) / bpm;
  const measureStartsSec: number[] = [];
  const measureDurationsSec: number[] = [];
  const measureTicks: number[] = [];
  const measureTimeSigs: string[] = [];
  const unrolledBpms: number[] = [];
  for (let m = 0; m < totalMeasures; m++) {
    measureStartsSec.push(m * measDur);
    measureDurationsSec.push(measDur);
    measureTicks.push(96);
    measureTimeSigs.push('4/4');
    unrolledBpms.push(bpm);
  }
  const totalDurationSec = totalMeasures * measDur;
  return {
    timing: {
      totalMeasures,
      bpm,
      sampleRate: sr,
      totalDurationSec,
      exactTotalSamples: Math.ceil(totalDurationSec * sr),
      measureStartsSec,
      measureDurationsSec,
      measureTicks,
      measureTimeSigs,
      measureBpms: unrolledBpms,
    },
    unrolledBpms,
  };
}

export function computeRmsEnvelope(pcm: Float32Array, win = 1024, hop = 256): Float64Array {
  const frames = Math.max(0, Math.floor((pcm.length - win) / hop));
  const env = new Float64Array(frames);
  for (let f = 0; f < frames; f++) {
    let sum = 0;
    const offset = f * hop;
    for (let k = 0; k < win; k++) {
      const v = pcm[offset + k];
      sum += v * v;
    }
    env[f] = Math.sqrt(sum / win);
  }
  return env;
}

export function computeSequenceNcc(a: Float64Array, b: Float64Array, lag: number): number {
  const n = Math.min(a.length, b.length);
  let num = 0;
  let denA = 0;
  let denB = 0;
  for (let i = 0; i < n; i++) {
    const j = i + lag;
    if (j < 0 || j >= n) continue;
    num += a[i] * b[j];
    denA += a[i] * a[i];
    denB += b[j] * b[j];
  }
  return denA > 0 && denB > 0 ? num / Math.sqrt(denA * denB) : 0;
}

export function computeMagnitudeSpectrumNcc(
  a: Float32Array,
  b: Float32Array,
  fftSize = 2048,
  hop = 2048,
  maxBin = 200
): number {
  const frames = Math.max(0, Math.floor((Math.min(a.length, b.length) - fftSize) / hop));
  let num = 0;
  let denA = 0;
  let denB = 0;
  for (let f = 0; f < frames; f++) {
    const offset = f * hop;
    for (let bin = 1; bin <= maxBin; bin++) {
      let reA = 0;
      let imA = 0;
      let reB = 0;
      let imB = 0;
      const wStep = (2 * Math.PI * bin) / fftSize;
      for (let n = 0; n < fftSize; n++) {
        const w = 0.5 * (1 - Math.cos((2 * Math.PI * n) / (fftSize - 1)));
        const va = a[offset + n] * w;
        const vb = b[offset + n] * w;
        const c = Math.cos(wStep * n);
        const s = Math.sin(wStep * n);
        reA += va * c;
        imA -= va * s;
        reB += vb * c;
        imB -= vb * s;
      }
      const magA = Math.hypot(reA, imA);
      const magB = Math.hypot(reB, imB);
      num += magA * magB;
      denA += magA * magA;
      denB += magB * magB;
    }
  }
  return denA > 0 && denB > 0 ? num / Math.sqrt(denA * denB) : 0;
}
