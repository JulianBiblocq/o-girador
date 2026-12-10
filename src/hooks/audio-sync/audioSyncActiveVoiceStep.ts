/**
 * audioSyncActiveVoiceStep.ts — Exécution d'un pas vocal actif sur la piste Puxador/Coro
 * via `vocalMidiChainResolver` (ré-attaque notes répétées, liaisons trans-12h et +1T, longues tenues).
 */
import * as Tone from 'tone';
import { Track, Pattern, GlobalSwing } from '../../types';
import { getEffectiveVolume, useSequencerStore } from '../../stores/useSequencerStore';
import { faderPositionToGain } from '../../utils/audioMath';
import { pushVisualHitTrigger } from '../../audio/visualTickBuffer';
import { getBalancoOffsetSec } from '../../utils/balancoUtils';
import { noteToFrequency } from './vocalSampleHelpers';
import { resolveEffectiveVocalTransposeDelta } from '../../utils/vocal/vocalNoteProjection';
import {
  resolveVocalMidiStepAction,
  shouldTriggerVocalMidiSynth,
} from './vocalMidiChainResolver';
import { playNativeVoiceSynth } from '../../audio/nativeSynths';
import { audioEngine } from './audioEngineNodes';

export interface ActiveVoiceStepParams {
  track: Track;
  effectivePattern: Pattern;
  cellIdx: number;
  localCell: number;
  singleStepSec: number;
  phrase: any;
  time: number;
  tracks: Track[];
  soloPatternPlayId: number | null;
  globalSwing: GlobalSwing;
  currentMeasureBpm: number;
  currentVocalMode: string;
  hasVocalSample: boolean;
  isDocHidden: boolean;
  busChannels: Record<string | number, Tone.Channel>;
  channels: Record<string | number, Tone.Channel>;
}

export function playActiveVoiceStep(p: ActiveVoiceStepParams): void {
  const {
    track, effectivePattern, cellIdx, localCell, singleStepSec,
    phrase, time, tracks, soloPatternPlayId, globalSwing,
    currentMeasureBpm, currentVocalMode, hasVocalSample,
    isDocHidden, busChannels, channels,
  } = p;

  const state = effectivePattern.activeSteps[cellIdx];
  const balancoOffsetSec = localCell === 0 ? 0 : getBalancoOffsetSec({
    stepIdx: localCell,
    steps: phrase.cellsPerMeasure,
    beatResolutions: effectivePattern.beatResolutions,
    track,
    pattern: effectivePattern,
    globalSwing,
    bpm: currentMeasureBpm,
    isPreRoll: false,
    baseStepAudioSec: time,
  });

  const microVal = effectivePattern.microtimings?.[cellIdx] ?? 0;
  const microPct = Array.isArray(microVal) ? (microVal[0] ?? 0) : (typeof microVal === 'number' ? microVal : 0);
  const microOffsetSec = (microPct / 100) * singleStepSec * 0.5;
  const triggerTime = time + balancoOffsetSec + microOffsetSec;

  const isSoloTrack = (soloPatternPlayId !== null) && track.patterns.some((pat) => String(pat.id) === String(soloPatternPlayId));
  const isConnectedToBus = Boolean(track?.busId && busChannels[track.busId]);
  let trackVolPct = track ? (isConnectedToBus ? (track.volumeVal ?? 75) : getEffectiveVolume(tracks, track.id)) : 75;
  if (isSoloTrack && trackVolPct <= 3) trackVolPct = 75;

  const seqState = useSequencerStore.getState();
  const isPitchIgnored = Boolean(effectivePattern.ignoreMelodyPitch || seqState.metadata?.ignoreMelodyPitch);
  const allowSynthPlayback = shouldTriggerVocalMidiSynth(currentVocalMode, hasVocalSample, isPitchIgnored);

  if (allowSynthPlayback && trackVolPct > 3) {
    const transposeDelta = resolveEffectiveVocalTransposeDelta(
      effectivePattern,
      track,
      seqState.vocalTransposeSteps ?? 0,
      seqState.metadata
    );
    const action = resolveVocalMidiStepAction({
      pattern: effectivePattern,
      zone: 'main',
      index: cellIdx,
      singleStepSec,
      decayVal: effectivePattern.decays?.[cellIdx] ?? 10,
      transposeDelta,
      targetKeyHint: seqState.metadata?.troupeKey,
    });
    if (action.shouldAttack) {
      const trackVolLinear = faderPositionToGain(trackVolPct);
      const velocity = Math.max(0.2, Math.min(1.0, trackVolLinear));
      if (audioEngine) {
        audioEngine.triggerVoiceAttackRelease(
          action.attackNote,
          action.durationSec,
          triggerTime,
          velocity,
          track.id,
          action.melismaGlides
        );
      } else {
        const noteFreq = noteToFrequency(action.attackNote);
        playNativeVoiceSynth(
          noteFreq,
          triggerTime,
          action.durationSec,
          trackVolLinear,
          channels[track.id],
          action.melismaGlides
        );
      }
    }
  }

  if (!isDocHidden) {
    const stateCode = typeof state === 'number'
      ? state
      : (typeof state === 'string' ? (state.charCodeAt(0) || 1) : (state[0] ? (state[0].charCodeAt(0) || 1) : 1));
    pushVisualHitTrigger(track.id, cellIdx, stateCode, triggerTime);
  }
}
