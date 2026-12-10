/**
 * audioSyncPreRollVocals.ts — Planification vocale (sample + guide synthé MIDI)
 * pendant le précompte initial (`1 - 2 - 3 - 4`), alignée sur le vrai `cellsPerMeasure`.
 */
import * as Tone from 'tone';
import { Track, Pattern } from '../../types';
import { instrumentsConfig } from '../../data';
import { getEffectiveMuteState, getEffectiveVolume } from '../../stores/useSequencerStore';
import { resolveImmediateBusId } from '../../audio/effectsChain';
import { getBeatsPerMeasure } from '../../utils/measureHelpers';
import { getPatternStepsPerMeasure, isPhraseBlockStart } from '../../utils/vocalPhraseBlock';
import { isVocalSamplePattern, isSamplePlaybackAllowed, getVocalBufferForPattern } from './vocalSampleHelpers';
import { vocalEngineService } from '../../audio/vocalEngineService';
import { schedulePreRollSyllables } from './preRollSyllablesHelper';
import { useAudioStore } from '../../stores/useAudioStore';

export interface PreRollVocalsParams {
  startTracks: Track[];
  targetM: number;
  scheduledMusicStartTime: number;
  measureCycleDurationSec: number;
  targetBpm: number;
  soloPatternPlayId: number | null;
  measureTimeSigs: Record<number, string>;
  anticipatedMeasures: Set<string>;
  activeSequencerVocals: Map<string, any>;
  trackInputs: Record<string | number, Tone.Gain>;
  channels: Record<string | number, Tone.Channel>;
  busChannels: Record<string | number, Tone.Channel>;
}

function resolveStartTrackPattern(track: Track, targetM: number, soloPatternPlayId: number | null): Pattern | null {
  if (soloPatternPlayId !== null) {
    return track.patterns.find((pat) => String(pat.id) === String(soloPatternPlayId)) || null;
  }
  const overrideId = track.patternOverrides?.[targetM];
  if (overrideId !== undefined) {
    return overrideId !== null ? (track.patterns.find((pat) => pat.id === overrideId) || null) : null;
  }
  return track.patterns.find((pat) => pat.measureAssignments[targetM]) || null;
}

export function schedulePreRollVocals(p: PreRollVocalsParams): void {
  const {
    startTracks, targetM, scheduledMusicStartTime, measureCycleDurationSec,
    targetBpm, soloPatternPlayId, measureTimeSigs, anticipatedMeasures,
    activeSequencerVocals, trackInputs, channels, busChannels,
  } = p;

  const runwayStartTime = scheduledMusicStartTime - measureCycleDurationSec;
  const targetSig = measureTimeSigs[targetM] || '4/4';
  const targetBeats = getBeatsPerMeasure(targetSig);
  const currentVocalMode = useAudioStore.getState().vocalMode;

  for (let tIdx = 0; tIdx < startTracks.length; tIdx++) {
    const track = startTracks[tIdx];
    const inst = instrumentsConfig[track.instrumentIdx];
    if (!inst || inst.type !== 'voice') continue;

    const activePattern = resolveStartTrackPattern(track, targetM, soloPatternPlayId);
    if (!activePattern) continue;
    if (!isPhraseBlockStart(activePattern, targetM, targetBeats, soloPatternPlayId !== null, targetSig, track.patternOverrides)) continue;

    const isSolo = soloPatternPlayId !== null;
    const canPlay = isSolo
      ? String(activePattern.id) === String(soloPatternPlayId)
      : !getEffectiveMuteState(startTracks, track.id);
    if (!canPlay) continue;

    const cellsPerMeasure = Math.max(
      1,
      activePattern.preRollActiveSteps?.length || getPatternStepsPerMeasure(activePattern, targetBeats, targetSig)
    );
    const runwayStepDurationSec = measureCycleDurationSec / cellsPerMeasure;

    const vocalBuf = getVocalBufferForPattern(track.id, activePattern);
    const allowSamplePlayback = isSamplePlaybackAllowed(currentVocalMode);
    const hasVocalSample = Boolean(vocalBuf && isVocalSamplePattern(activePattern) && allowSamplePlayback);
    const clip = activePattern.vocalClip;
    const isClipAnacrusis = clip?.startOffsetSec !== undefined
      ? (clip.startOffsetSec < -0.02)
      : Boolean(((clip?.anacrusisSec ?? 0) > 0.02) || ((clip?.anacrusisBeats ?? 0) > 0.02));
    const hasSampleAnacrusis = Boolean(hasVocalSample && isClipAnacrusis);

    const outputNode = trackInputs[track.id] || channels[track.id] || Tone.Destination;
    const isCoroTrack = inst.id === 'coro';
    const parentBusId = resolveImmediateBusId(track, startTracks);
    const isConnectedToBus = Boolean(parentBusId !== null && busChannels[parentBusId]);
    const vocalVol = isConnectedToBus ? (track.volumeVal ?? 75) : getEffectiveVolume(startTracks, track.id);

    const preRollKey = `${track.id}_m${targetM}`;
    if (hasSampleAnacrusis && !activeSequencerVocals.has(preRollKey)) {
      let handle: any = null;
      handle = vocalEngineService.playSequencerVocal(
        track.id,
        activePattern.id,
        scheduledMusicStartTime,
        targetBpm,
        outputNode,
        vocalVol,
        isCoroTrack,
        () => {
          if (activeSequencerVocals.get(preRollKey) === handle) activeSequencerVocals.delete(preRollKey);
        },
        false,
        targetM
      );
      if (handle) {
        anticipatedMeasures.add(preRollKey);
        activeSequencerVocals.set(preRollKey, handle);
      }
    }

    schedulePreRollSyllables(
      track,
      activePattern,
      runwayStartTime,
      runwayStepDurationSec,
      vocalVol,
      hasVocalSample,
      channels,
      currentVocalMode
    );
  }
}
