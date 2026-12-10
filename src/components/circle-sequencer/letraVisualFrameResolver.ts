/**
 * letraVisualFrameResolver.ts — Résolution continue du curseur Letra (`VisualTimelineCursor` / `audibleSec`)
 * partagée par `useRightSidebarKaraoke` et `MobileLetraDrawer` (zéro `setState` React en `rAF`).
 */
import type { VisualTimelineCursor } from '../../audio/clock/measureTimeline';
import { getLastAudibleTick, getLockedVisualDelaySec } from '../../audio/visualTickBuffer';
import { frozenPlaybackState } from '../../hooks/audio-sync/frozenPlaybackState';
import { useSequencerStore } from '../../stores/useSequencerStore';
import { useTransportStore } from '../../stores/useTransportStore';
import { resolveActiveVoiceState, type ActiveVoiceState } from './resolveActiveVoiceState';
import { computePreRollVoiceRatio } from './rodaToadaPreRollHelpers';

export interface LetraVisualFrameSnapshot {
  isCurrentlyPlaying: boolean;
  isPlayheadActive: boolean;
  isPreRollNow: boolean;
  measureIdx: number;
  voiceState: ActiveVoiceState;
  discreteKey: string;
}

export function resolveLetraVoiceStateAtVisualFrame(
  ctxTimeSec: number,
  cursor?: VisualTimelineCursor | null
): LetraVisualFrameSnapshot {
  const st = useSequencerStore.getState();
  const tr = useTransportStore.getState();
  const lastTick = getLastAudibleTick();

  const isCurrentlyPlaying = Boolean(tr.isPlaying || st.isPlaying || st.isPreRolling);
  const isPreRollNow = Boolean(
    isCurrentlyPlaying && (cursor?.isPreRoll || st.isPreRolling || lastTick?.isPreRoll)
  );
  const useCursor = Boolean(isCurrentlyPlaying && !isPreRollNow && cursor?.valid);
  const isPlayingGrid = Boolean(
    useCursor || (isCurrentlyPlaying && !isPreRollNow && lastTick && lastTick.step >= 0)
  );
  const isFrozen = !isPlayingGrid && frozenPlaybackState.active;
  const isPlayheadActive = isPlayingGrid || isFrozen || isPreRollNow;

  const totalM = Math.max(1, st.totalMeasures || 1);
  const rawMeasure = isFrozen
    ? frozenPlaybackState.measure
    : useCursor
      ? cursor!.measureIdx
      : isPlayingGrid && lastTick
        ? lastTick.measure
        : isPreRollNow && cursor?.valid
          ? cursor.measureIdx
          : st.currentMeasure;
  const measureIdx = Math.max(0, Math.min(rawMeasure || 0, totalM - 1));

  const localTimeSig = useCursor
    ? cursor!.currTimeSig
    : (st.measureTimeSigs?.[measureIdx] || st.timeSig || '4/4');
  const audibleSec = Math.max(0, ctxTimeSec - getLockedVisualDelaySec());
  const preRollBpm = st.measureBpms?.[measureIdx] || st.bpm || 100;
  const preRollInfo = computePreRollVoiceRatio({
    isPreRollNow,
    cursor,
    live: lastTick as any,
    audibleSec,
    timeSig: localTimeSig,
    bpm: preRollBpm,
  });

  const playheadRatio = isFrozen
    ? frozenPlaybackState.progress
    : useCursor
      ? cursor!.progressRatio
      : isPlayingGrid && lastTick
        ? (typeof lastTick.ratio === 'number' ? lastTick.ratio : 0)
        : -1;

  const voiceState = resolveActiveVoiceState(
    {
      measureIdx,
      playheadRatio,
      preRollVoiceRatio: preRollInfo.isLastPreRollBar ? preRollInfo.ratio : -1,
      isPreRollNow,
      isPlayheadActive,
    },
    st.tracks,
    totalM,
    st.isLoopRegionActive,
    st.loopStartMeasure,
    st.loopEndMeasure,
    tr.soloPatternPlayId,
    st.timeSig,
    st.measureTimeSigs
  );

  const puxKey = voiceState.puxador
    ? `${voiceState.puxador.pattern.id}:${voiceState.puxador.source}:${voiceState.puxador.globalStep}:${voiceState.puxador.isActiveNow ? 1 : 0}`
    : '0';
  const coroKey = voiceState.coro
    ? `${voiceState.coro.pattern.id}:${voiceState.coro.source}:${voiceState.coro.globalStep}:${voiceState.coro.isActiveNow ? 1 : 0}`
    : '0';
  const discreteKey = `${isPlayheadActive ? 1 : 0}|${measureIdx}|${voiceState.activeRole}|${puxKey}|${coroKey}`;

  return {
    isCurrentlyPlaying,
    isPlayheadActive,
    isPreRollNow,
    measureIdx,
    voiceState,
    discreteKey,
  };
}
