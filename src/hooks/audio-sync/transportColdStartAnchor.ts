/**
 * transportColdStartAnchor.ts — Ensemencement synchrone du `MeasureSpan #0` au 1er Play (`!isPaused`)
 * et synchronisation atomique de `isPlaying` (`useTransportStore` + `useSequencerStore`) (< 65 lignes).
 */
import { Track } from '../../types';
import { useSequencerStore } from '../../stores/useSequencerStore';
import { useTransportStore } from '../../stores/useTransportStore';
import {
  getLockedVisualDelaySec,
  recordMeasureSpan,
  resolvePredictedNextMeasure,
  startVisualLoop,
  wakeVisualLoop,
} from '../../audio/visualTickBuffer';

export function syncTransportStoresPlayingState(isPlaying: boolean, rawCtx?: AudioContext | null): void {
  if (useSequencerStore.getState().isPlaying !== isPlaying) useSequencerStore.getState().setIsPlaying(isPlaying);
  if (useTransportStore.getState().isPlaying !== isPlaying) useTransportStore.getState().setIsPlaying(isPlaying);
  if (isPlaying) {
    if (rawCtx && typeof rawCtx.currentTime === 'number') startVisualLoop(rawCtx);
    else wakeVisualLoop();
  }
}

export interface SeedFirstPlaySpanInput {
  targetM: number;
  scheduledStartSec: number;
  totalMeasures: number;
  startTracks: Track[];
  measureTimeSigs: Record<number, string>;
  measureBpms: number[];
  soloPatternPlayId: number | null;
  pendingMeasure?: number | null;
  anchoredMeasureStartSecRef?: { current: number };
  anchoredMeasureIdxRef?: { current: number };
}

export function seedFirstPlayMeasureSpan(p: SeedFirstPlaySpanInput): void {
  const seqStore = useSequencerStore.getState();
  const totalM = Math.max(1, p.totalMeasures || seqStore.totalMeasures || 1);
  const nextM = resolvePredictedNextMeasure(p.targetM, totalM, p.soloPatternPlayId, seqStore, p.pendingMeasure);
  recordMeasureSpan({
    seqId: 0,
    measureIdx: p.targetM,
    nextMeasureIdx: nextM,
    startAudioSec: p.scheduledStartSec,
    clampFloorAudioSec: p.scheduledStartSec,
    totalMeasures: totalM,
    fallbackBpm: seqStore.bpm || 100,
    measureTimeSigs: p.measureTimeSigs,
    measureBpms: p.measureBpms,
    measureBpmTransitions: seqStore.measureBpmTransitions,
    isSpeedTrainerActive: Boolean(seqStore.isSpeedTrainerActive),
    speedTrainerBpm: seqStore.speedTrainerCurrentBpm,
    tracks: p.startTracks,
    soloPatternPlayId: p.soloPatternPlayId,
    iteration: 1,
    loopIteration: 1,
  });
  if (p.anchoredMeasureStartSecRef) p.anchoredMeasureStartSecRef.current = p.scheduledStartSec + getLockedVisualDelaySec();
  if (p.anchoredMeasureIdxRef) p.anchoredMeasureIdxRef.current = p.targetM;
}
