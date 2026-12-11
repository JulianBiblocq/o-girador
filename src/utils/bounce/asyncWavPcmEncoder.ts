/**
 * asyncWavPcmEncoder.ts — Encodage PCM 16-bit WAV par tranches (< 50 ms par tranche, zéro gel UI) (< 70 lignes).
 */
import { throwIfBounceAborted } from '../bounceAbortController';
import { maybeYieldTimeSlice, nowPerfMs } from './offlineProgressHelper';

function writeAsciiHeaderString(view: DataView, offset: number, str: string): void {
  for (let i = 0; i < str.length; i++) {
    view.setUint8(offset + i, str.charCodeAt(i));
  }
}

export async function encodeStereoPcmWavAsync(
  left: Float32Array,
  right: Float32Array,
  sampleRate: number,
  budgetMs = 30,
  signal?: AbortSignal
): Promise<Blob> {
  throwIfBounceAborted(signal);
  const length = Math.min(left.length, right.length);
  const numChannels = 2;
  const bytesPerSample = 2;
  const blockAlign = numChannels * bytesPerSample;
  const byteRate = sampleRate * blockAlign;
  const dataSize = length * blockAlign;
  const bufferArray = new ArrayBuffer(44 + dataSize);
  const view = new DataView(bufferArray);

  writeAsciiHeaderString(view, 0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeAsciiHeaderString(view, 8, 'WAVE');
  writeAsciiHeaderString(view, 12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, byteRate, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, 16, true);
  writeAsciiHeaderString(view, 36, 'data');
  view.setUint32(40, dataSize, true);

  const sliceRef = { value: nowPerfMs() };
  const chunkFrames = 32768;
  let byteOffset = 44;

  for (let start = 0; start < length; start += chunkFrames) {
    const end = Math.min(length, start + chunkFrames);
    for (let i = start; i < end; i++) {
      const sL = Math.max(-1, Math.min(1, left[i]));
      const sR = Math.max(-1, Math.min(1, right[i]));
      view.setInt16(byteOffset, sL < 0 ? sL * 0x8000 : sL * 0x7FFF, true);
      view.setInt16(byteOffset + 2, sR < 0 ? sR * 0x8000 : sR * 0x7FFF, true);
      byteOffset += 4;
    }
    if (end < length) {
      await maybeYieldTimeSlice(sliceRef, budgetMs, signal);
    }
  }

  return new Blob([view], { type: 'audio/wav' });
}
