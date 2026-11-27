import * as Tone from 'tone';
import { useSequencerStore } from './stores/useSequencerStore';
import { isMobileOrTouchAudioDevice } from './utils/audio/unwrapNativeAudioContext';

let contextInitialized = false;

export function ensureOptimalToneAudioContext(): void {
  try {
    const hasNativeCtor =
      typeof window !== 'undefined' && Boolean(window.AudioContext || (window as any).webkitAudioContext);
    if (!hasNativeCtor) return;

    if (!contextInitialized && typeof Tone.setContext === 'function' && typeof Tone.Context === 'function') {
      contextInitialized = true;
      const hint = isMobileOrTouchAudioDevice() ? 0.04 : 'interactive';
      Tone.setContext(new Tone.Context({ latencyHint: hint as any, lookAhead: 0.25 }), true);
    } else if (contextInitialized && Tone.getContext?.().state === 'closed') {
      const hint = isMobileOrTouchAudioDevice() ? 0.04 : 'interactive';
      Tone.setContext(new Tone.Context({ latencyHint: hint as any, lookAhead: 0.25 }), true);
    }

    const ctx = Tone.getContext?.();
    if (ctx && ctx.lookAhead !== 0.25) ctx.lookAhead = 0.25;
    if (Tone.Transport && (Tone.Transport as any).scheduleAheadTime !== 0.25) {
      (Tone.Transport as any).scheduleAheadTime = 0.25;
    }
  } catch (_) {}
}

if (typeof window !== 'undefined') {
  (window as any).Tone = Tone;
  (window as any).useSequencerStore = useSequencerStore;
  ensureOptimalToneAudioContext();
}

export const loadTone = async () => {
  ensureOptimalToneAudioContext();
  return Tone;
};

export const getTone = () => {
  try {
    const ctx = Tone.getContext?.();
    if (ctx && ctx.lookAhead !== 0.25) ctx.lookAhead = 0.25;
    if (Tone.Transport && (Tone.Transport as any).scheduleAheadTime !== 0.25) {
      (Tone.Transport as any).scheduleAheadTime = 0.25;
    }
  } catch (_) {}
  return Tone;
};
