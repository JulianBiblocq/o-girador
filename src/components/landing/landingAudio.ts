import {
  getRawAudioContext,
  safeResumeAudioContext,
  scheduleAudioContextAutoSuspend,
  unlockAudioOnUserGestureSync,
} from '../../audio/audioContextSuspendManager';
import { fetchAndDecodeAudioSample } from '../../audio/engine/sampleFetchUtils';
import { useAudioStore } from '../../stores/useAudioStore';
import { getTone } from '@/src/ToneLoader';
import { audioEngine } from '../../hooks/useAudioSync';
import { BAQUE_INSTRUMENTS_DATA } from './landingInstrumentsData';

export { BAQUE_INSTRUMENTS_DATA } from './landingInstrumentsData';
export type { BaqueInstrumentDef, InstrumentStrokeInfo } from './landingInstrumentsData';

export const ALL_LANDING_SAMPLES = BAQUE_INSTRUMENTS_DATA.flatMap((inst) =>
  inst.strokes.map((s) => ({ id: inst.id, symbol: s.symbol, file: s.file }))
);

export const decodedAudioBuffers = new Map<string, AudioBuffer>();

export function getLandingAudioContext(): AudioContext | null {
  return getRawAudioContext();
}

export function preloadLandingSamples() {
  try {
    const ctx = getLandingAudioContext();
    if (!ctx) return;
    ALL_LANDING_SAMPLES.forEach(async ({ id, symbol, file }) => {
      const bufferKey = `${id}_${symbol}`;
      if (decodedAudioBuffers.has(bufferKey)) return;
      try {
        const audioBuffer = await fetchAndDecodeAudioSample(ctx, file);
        if (!audioBuffer) return;
        decodedAudioBuffers.set(bufferKey, audioBuffer);
        if (!decodedAudioBuffers.has(id)) decodedAudioBuffers.set(id, audioBuffer);
      } catch (_) {}
    });
  } catch (_) {}
}

export async function playLandingInstrumentSample(
  instId: string,
  strokeSymbol: string,
  strokeFile: string,
  strokeGain = 1.0
): Promise<void> {
  unlockAudioOnUserGestureSync();
  try {
    await safeResumeAudioContext();
    const ctx = getLandingAudioContext();
    if (!ctx) return;
    if (ctx.state !== 'running') await ctx.resume();
    try {
      const Tone = getTone();
      if (Tone && Tone.context.state !== 'running') Tone.start().catch(() => {});
    } catch (_) {}
    useAudioStore.getState().unlockAudio();

    const bufferKey = `${instId}_${strokeSymbol}`;
    let buffer = decodedAudioBuffers.get(bufferKey);
    if (!buffer) {
      const fetched = await fetchAndDecodeAudioSample(ctx, strokeFile);
      if (fetched) {
        decodedAudioBuffers.set(bufferKey, fetched);
        buffer = fetched;
      } else {
        buffer = decodedAudioBuffers.get(instId);
      }
    }
    if (buffer) {
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      const gainNode = ctx.createGain();
      gainNode.gain.value = strokeGain;
      source.connect(gainNode);
      gainNode.connect(ctx.destination);
      source.onended = () => { source.disconnect(); gainNode.disconnect(); };
      source.start(0);
      scheduleAudioContextAutoSuspend(500);
    }
  } catch (_) {
    if (audioEngine) audioEngine.playPreview(instId, strokeSymbol, 0, 1.0);
  }
}
