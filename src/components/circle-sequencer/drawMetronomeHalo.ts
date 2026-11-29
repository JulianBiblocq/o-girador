export interface MetronomeHaloState {
  flashStartTime: number;
  flashBeat: number;
  lastBeatKey: string;
}

const HALO_DURATION_MS = 200;

export function createMetronomeHaloState(): MetronomeHaloState {
  return { flashStartTime: 0, flashBeat: 0, lastBeatKey: '' };
}

export function isMetronomeHaloAnimating(haloState: MetronomeHaloState): boolean {
  return haloState.flashStartTime > 0 && (performance.now() - haloState.flashStartTime) < HALO_DURATION_MS;
}
