import { useEffect } from 'react';
import * as Tone from 'tone';
import { useSequencerStore } from '../../stores/useSequencerStore';
import { useTransportStore } from '../../stores/useTransportStore';
import {
  areAllStudioWindowsHidden, flushVisualBuffers, purgeVisualTickBuffer, reanchorTimelineOnLiveTempoChange,
  resetVisualTickBuffer, resolvePredictedNextMeasure, resolveVisualCursor, sampleVisualAudioClock,
  syncTimelineFromReanchoredHorizon, updateTimelineNextMeasure,
} from '../../audio/visualTickBuffer';
import { rebuildWorkletHorizonFromNow } from '../../audio/worklet/horizon/percussionHorizonPusher';
import { reanchorVocalWorkletHorizonNow } from '../../audio/vocal/vocalWorkletHorizonSync';
import { isBalancoMorphCycleActive, resetLiveBalancoMorphToUnity } from '../../audio/groove/liveBalancoMorph';
import { getRodaMeasureGeometry } from '../../utils/rodaTimeSigGeometry';
import { SATELLITE_VISIBILITY_EVENT } from '../../utils/satelliteWindowWatcher';
import { deactivateMultimediaAudioSession } from '../../audio/iosAudioSessionUnlock';
import {
  busChannels, channels, distortionSends, getAudioEngine, masterVolumeNode, meters, reverbSends, trackInputs,
} from './audioEngineNodes';
import { clearPendingEndStopTimer } from './pendingEndStopTimer';
import { syncTrackChannels } from './syncTrackChannels';

export interface UseAudioSyncSubscriptionsProps {
  isPlaying: boolean; setIsPlaying: (playing: boolean) => void;
  isPlayingRef?: React.MutableRefObject<boolean>; setIsPlayingRef?: React.MutableRefObject<(playing: boolean) => void>;
  bpm?: number; refs: any; onStop: () => void;
  onSeek: (m: number, s?: number, st?: number) => void;
  onNavigate: (m: number, s: number, st?: number, it?: number) => void;
}

export function useAudioSyncSubscriptions({
  isPlaying, setIsPlaying, isPlayingRef, setIsPlayingRef, bpm, refs, onStop, onSeek, onNavigate,
}: UseAudioSyncSubscriptionsProps): void {
  useEffect(() => {
    refs.isPlayingRef.current = isPlaying;
    if (isPlayingRef) isPlayingRef.current = isPlaying;
    if (useSequencerStore.getState().isPlaying !== isPlaying) useSequencerStore.getState().setIsPlaying(isPlaying);
    if (useTransportStore.getState().isPlaying !== isPlaying) useTransportStore.getState().setIsPlaying(isPlaying);
    if (!isPlaying && isBalancoMorphCycleActive()) resetLiveBalancoMorphToUnity();
    if (typeof window !== 'undefined') (window as any).__IS_PLAYING__ = isPlaying;
  }, [isPlaying, isPlayingRef, refs.isPlayingRef]);

  useEffect(() => { if (setIsPlayingRef) setIsPlayingRef.current = setIsPlaying; }, [setIsPlayingRef, setIsPlaying]);
  useEffect(() => { if (bpm) Tone.Transport.bpm.value = bpm; }, [bpm]);

  useEffect(() => {
    return useSequencerStore.subscribe((state, prev) => {
      const practiceMuteChanged =
        state.mobileViewMode !== prev.mobileViewMode || state.isRestOfEnsembleMuted !== prev.isRestOfEnsembleMuted ||
        state.tocarJuntoActive !== prev.tocarJuntoActive || state.tocarJuntoTrackId !== prev.tocarJuntoTrackId ||
        state.tocarJuntoIsMuted !== prev.tocarJuntoIsMuted || state.tocarJuntoMuteScope !== prev.tocarJuntoMuteScope ||
        state.focusTrackId !== prev.focusTrackId || state.referenceTrackId !== prev.referenceTrackId || state.isLetraActive !== prev.isLetraActive;

      if (practiceMuteChanged) {
        refs.familyMuteSetRef.current.clear();
        const eng = getAudioEngine();
        eng?.syncTracksToWorklet(state.tracks);
        if (refs.isAudioInitializedRef?.current) {
          syncTrackChannels({
            tracks: state.tracks, isEcoMode: state.isEcoMode, channels, meters, trackInputs, busChannels,
            reverbSends, distortionSends, lastAppliedTracksParamsRef: refs.lastAppliedTracksParamsRef,
            lastAppliedBussesRef: refs.lastAppliedBussesRef, masterVolumeNode, audioEngine: eng,
          });
        }
      }
      const squadCountChanged = state.tracks !== prev.tracks && state.tracks.some((t, idx) => {
        const prevT = prev.tracks[idx]?.id === t.id ? prev.tracks[idx] : prev.tracks.find((x) => x.id === t.id);
        return (t.sectionPlayers?.length ?? 0) !== (prevT?.sectionPlayers?.length ?? 0);
      });
      const tempoChanged =
        state.bpm !== prev.bpm || state.measureBpms !== prev.measureBpms ||
        state.measureBpmTransitions !== prev.measureBpmTransitions || state.speedTrainerCurrentBpm !== prev.speedTrainerCurrentBpm;
      const routingChanged =
        state.queuedMeasure !== prev.queuedMeasure || state.queuedMeasureSeq !== prev.queuedMeasureSeq ||
        state.isLoopExitRequested !== prev.isLoopExitRequested || state.isLoopRegionActive !== prev.isLoopRegionActive ||
        state.loopStartMeasure !== prev.loopStartMeasure || state.loopEndMeasure !== prev.loopEndMeasure ||
        state.isLooping !== prev.isLooping || state.loopMode !== prev.loopMode || state.isLoopBypassed !== prev.isLoopBypassed;

      if (tempoChanged) {
        refs.measureBpmsRef.current = state.measureBpms;
        if (state.isSpeedTrainerActive && state.speedTrainerCurrentBpm > 0 && refs.speedTrainerCurrentBpmRef) {
          refs.speedTrainerCurrentBpmRef.current = state.speedTrainerCurrentBpm;
        }
      }

      if (refs.isPlayingRef.current && routingChanged) {
        clearPendingEndStopTimer(refs.autoStopTimeoutRef);
        if (refs.isPlaybackEndingRef?.current && state.loopMode !== 1 && state.isLooping !== false) {
          refs.isPlaybackEndingRef.current = false;
          getAudioEngine()?.forceReanchor();
        }
      }

      if (tempoChanged) {
        const rebuilt = rebuildWorkletHorizonFromNow('bpm');
        if (refs.isPlayingRef.current) {
          const nowAud = sampleVisualAudioClock().audibleSec;
          const tempoOverrides = {
            fallbackBpm: state.bpm || 100, measureBpms: state.measureBpms,
            measureBpmTransitions: state.measureBpmTransitions,
            isSpeedTrainerActive: Boolean(state.isSpeedTrainerActive), speedTrainerBpm: state.speedTrainerCurrentBpm,
          };
          if (rebuilt) {
            syncTimelineFromReanchoredHorizon(nowAud, {
              seqId: rebuilt.audibleMeasure.seqId,
              measureIdx: rebuilt.audibleMeasure.measureIdx,
              nextMeasureIdx: rebuilt.nextMeasure ? rebuilt.nextMeasure.measureIdx : null,
              startAudioSec: rebuilt.audibleMeasure.timing.startTimeSec,
              overrides: tempoOverrides,
            });
          } else {
            const cur = resolveVisualCursor(nowAud);
            const totalM = Math.max(1, state.totalMeasures || 1);
            const curM = cur.valid ? cur.measureIdx : ((refs.measureCountRef.current ?? 0) % totalM);
            const nextM = resolvePredictedNextMeasure(curM, totalM, refs.soloPatternPlayIdRef?.current ?? null, state, refs.pendingMeasureRef?.current);
            reanchorTimelineOnLiveTempoChange(nowAud, { nextMeasureIdx: nextM, ...tempoOverrides });
            const eng = getAudioEngine();
            reanchorVocalWorkletHorizonNow(eng ? eng.getCurrentTime() : nowAud, eng?.getSampleRate() ?? 48000);
          }
        }
      } else if (state.ecoConfig?.disableFx !== prev.ecoConfig?.disableFx || squadCountChanged) {
        rebuildWorkletHorizonFromNow('groove');
      } else if (refs.isPlayingRef.current && routingChanged) {
        const nowAud = sampleVisualAudioClock().audibleSec, cur = resolveVisualCursor(nowAud);
        const totalM = Math.max(1, state.totalMeasures || 1);
        const curM = cur.valid ? cur.measureIdx : ((refs.measureCountRef.current ?? 0) % totalM);
        const nextM = resolvePredictedNextMeasure(curM, totalM, refs.soloPatternPlayIdRef?.current ?? null, state, refs.pendingMeasureRef?.current);
        updateTimelineNextMeasure(nowAud, nextM, { measureTimeSigs: state.measureTimeSigs, measureBpms: state.measureBpms, tracks: state.tracks });
        rebuildWorkletHorizonFromNow('queued');
      }
    });
  }, [refs]);

  useEffect(() => {
    const handleVis = () => {
      if (typeof document !== 'undefined' && document.hidden) deactivateMultimediaAudioSession();
      if (areAllStudioWindowsHidden()) {
        deactivateMultimediaAudioSession();
        if (refs.isPlayingRef.current) onStop();
      } else if (!document.hidden) {
        purgeVisualTickBuffer(); resetVisualTickBuffer(); flushVisualBuffers();
        refs.hitTriggersRef.current.clear();
        if (!refs.isPlayingRef.current) getAudioEngine()?.purgeScheduledHits();
      }
    };
    document.addEventListener('visibilitychange', handleVis);
    window.addEventListener(SATELLITE_VISIBILITY_EVENT, handleVis);
    return () => { document.removeEventListener('visibilitychange', handleVis); window.removeEventListener(SATELLITE_VISIBILITY_EVENT, handleVis); };
  }, [onStop, refs]);

  useEffect(() => {
    const handleTimelineNav = (e: Event) => {
      const { mIdx, sIdx, iteration } = (e as CustomEvent<{ mIdx: number; sIdx: number; iteration?: number }>).detail;
      if (sIdx === 0) onSeek(mIdx, 0);
      else {
        const st = useSequencerStore.getState(), mSig = st.measureTimeSigs?.[mIdx] || st.timeSig || '4/4';
        onNavigate(mIdx, sIdx, getRodaMeasureGeometry(mSig).defaultSteps, iteration ?? 1);
      }
    };
    window.addEventListener('o-girador-timeline-nav', handleTimelineNav);
    return () => window.removeEventListener('o-girador-timeline-nav', handleTimelineNav);
  }, [onSeek, onNavigate]);
}
