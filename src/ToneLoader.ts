import * as Tone from 'tone';
import { useSequencerStore } from './stores/useSequencerStore';
import { isMobileOrTouchAudioDevice } from './utils/audio/unwrapNativeAudioContext';

let mobileContextApplied = false;

export function ensureOptimalToneAudioContext(): void {
  try {
    const wantMobileBuffer = isMobileOrTouchAudioDevice();
    if (wantMobileBuffer && !mobileContextApplied && typeof Tone.setContext === 'function' && typeof Tone.Context === 'function') {
      mobileContextApplied = true;
      const prevCtx = Tone.getContext?.();
      const nextCtx = new Tone.Context({ latencyHint: 0.04 as any, lookAhead: 0.25 });
      Tone.setContext(nextCtx);
      try {
        if (prevCtx && prevCtx !== nextCtx && typeof (prevCtx as any).dispose === 'function') {
          (prevCtx as any).dispose();
        }
      } catch (_) {}
    } else if (!Tone.context || Tone.getContext().state === 'closed') {
      Tone.setContext(new Tone.Context({ latencyHint: (wantMobileBuffer ? 0.04 : 'interactive') as any, lookAhead: 0.25 }));
    }
    if (Tone.context && Tone.context.lookAhead !== 0.25) Tone.context.lookAhead = 0.25;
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
    if (Tone.context && Tone.context.lookAhead !== 0.25) Tone.context.lookAhead = 0.25;
    if (Tone.Transport && (Tone.Transport as any).scheduleAheadTime !== 0.25) {
      (Tone.Transport as any).scheduleAheadTime = 0.25;
    }
  } catch (_) {}
  return Tone;
};
