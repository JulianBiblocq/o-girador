import type { PcmHitEvent, PcmSampleView } from '../baquePcmTypes';

export function makeToneSample(freqHz: number, durSec: number, sr: number, amp = 0.8): PcmSampleView {
  const len = Math.round(durSec * sr);
  const ch0 = new Float32Array(len);
  for (let i = 0; i < len; i++) ch0[i] = amp * Math.sin((2 * Math.PI * freqHz * i) / sr);
  return { ch0, ch1: null, sampleRate: sr, length: len };
}

export function goertzelMag(buf: Float32Array, from: number, to: number, freqHz: number, sr: number): number {
  const n = to - from;
  if (n <= 0) return 0;
  const w = (2 * Math.PI * freqHz) / sr;
  const coeff = 2 * Math.cos(w);
  let q1 = 0, q2 = 0;
  for (let i = from; i < to; i++) {
    const q0 = coeff * q1 - q2 + buf[i];
    q2 = q1; q1 = q0;
  }
  return Math.sqrt(Math.max(0, q1 * q1 + q2 * q2 - q1 * q2 * coeff)) / (n * 0.5);
}

export function findPeakFreqHz(buf: Float32Array, from: number, to: number, minHz: number, maxHz: number, sr: number): number {
  let bestF = minHz, bestM = -1;
  for (let f = minHz; f <= maxHz; f += 0.1) {
    const m = goertzelMag(buf, from, to, f, sr);
    if (m > bestM) { bestM = m; bestF = f; }
  }
  return bestF;
}

export function makeHit(
  seq: number,
  startFrame: number,
  instId: string,
  sym: string,
  sample: PcmSampleView,
  playbackRate = 1
): PcmHitEvent {
  return {
    kind: 'hit', seq, startFrame, trackId: 1, instId, strokeSymbol: sym, playerIdx: 0, sample, playbackRate,
    peakGain: 0.9, gainL: 1, gainR: 1, holdSec: sample.length / sample.sampleRate / playbackRate,
    releaseSec: 0.02, isFullBuffer: true, expectedEndSec: sample.length / sample.sampleRate / playbackRate, velocityToneHz: 0,
  };
}
