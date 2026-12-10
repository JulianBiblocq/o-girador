/**
 * audioSyncSilentMeasureVocal.ts — Synthé MIDI vocal sur mesure sans motif actif (Baque) :
 * - Chute `+1T` (`prevPattern.tailActiveSteps` sur Temps 1 si `prevIsBlockEnd`).
 * - Anacrouse `M-1` (`nextPattern.preRollActiveSteps` si `nextIsBlockStart`) en mode `'synth'` et `'both'`.
 */
import * as Tone from 'tone';
import { Track, Pattern, GlobalSwing } from '../../types';
import { getEffectiveVolume, useSequencerStore } from '../../stores/useSequencerStore';
import { useAudioStore } from '../../stores/useAudioStore';
import { faderPositionToGain } from '../../utils/audioMath';
import { getBeatsPerMeasure } from '../../utils/measureHelpers';
import { resolveActiveBeatResolutions } from '../../utils/rodaTimeSigGeometry';
import { matchVocalStepAtTick } from '../../utils/vocalTimingUtils';
import { getBalancoOffsetSec } from '../../utils/balancoUtils';
import { pushVisualHitTrigger } from '../../audio/visualTickBuffer';
import { playNativeVoiceSynth } from '../../audio/nativeSynths';
import { resolveEffectiveVocalTransposeDelta } from '../../utils/vocal/vocalNoteProjection';
import {
  getVocalBufferForPattern,
  isSamplePlaybackAllowed,
  isVocalSamplePattern,
  noteToFrequency,
} from './vocalSampleHelpers';
import {
  isVocalStepActiveValue,
  resolveVocalMidiStepAction,
  shouldTriggerVocalMidiSynth,
} from './vocalMidiChainResolver';
import { audioEngine } from './audioEngineNodes';

export interface SilentMeasureVocalParams {
  track: Track;
  nextPattern: Pattern | null;
  nextPhrase: any;
  prevPattern?: Pattern | null;
  currentMeasureLocal: number;
  stepIdx: number;
  currentTicks: number;
  time: number;
  tracks: Track[];
  measureTimeSigs: Record<number, string>;
  globalSwing: GlobalSwing;
  isDocHidden: boolean;
  currentMeasureIdx: number;
  busChannels: Record<string | number, Tone.Channel>;
  channels: Record<string | number, Tone.Channel>;
}

function triggerVocalNoteOutput(
  trackId: string | number,
  noteVal: string,
  durationSec: number,
  triggerTime: number,
  trackVolPct: number,
  melismaGlides: any[],
  channels: Record<string | number, Tone.Channel>
): void {
  const trackVolLinear = faderPositionToGain(trackVolPct);
  const velocity = Math.max(0.2, Math.min(1.0, trackVolLinear));
  if (audioEngine) {
    audioEngine.triggerVoiceAttackRelease(noteVal, durationSec, triggerTime, velocity, trackId, melismaGlides);
  } else {
    playNativeVoiceSynth(noteToFrequency(noteVal), triggerTime, durationSec, trackVolLinear, channels[trackId], melismaGlides);
  }
}

export function evaluateSilentMeasurePreRollSyllables(p: SilentMeasureVocalParams): void {
  const {
    track, nextPattern, nextPhrase, prevPattern, currentMeasureLocal, stepIdx,
    currentTicks, time, tracks, measureTimeSigs, globalSwing,
    isDocHidden, currentMeasureIdx, busChannels, channels,
  } = p;

  const seqState = useSequencerStore.getState();
  const localSig = measureTimeSigs[currentMeasureLocal] || '4/4';
  const preBeats = getBeatsPerMeasure(localSig);
  const currentMeasureBpm = seqState.measureBpms[currentMeasureLocal] || seqState.bpm;
  const currentVocalMode = useAudioStore.getState().vocalMode;
  const isConnectedToBus = Boolean(track?.busId && busChannels[track.busId]);
  const trackVolPct = track ? (isConnectedToBus ? (track.volumeVal ?? 75) : getEffectiveVolume(tracks, track.id)) : 75;
  const isPreRolling = seqState.isPreRolling || currentMeasureIdx < 0;

  // 1. Chute +1T du bloc précédent sur le 1er temps d'une mesure de Baque
  if (prevPattern?.tailActiveSteps) {
    const tailMatch = matchVocalStepAtTick(stepIdx, prevPattern.beatResolutions, preBeats, currentTicks, currentMeasureBpm);
    if (tailMatch !== null) {
      const stepsInFirstBeat = resolveActiveBeatResolutions(localSig, prevPattern)[0] || 4;
      const localCell = tailMatch.localCell;
      if (localCell < stepsInFirstBeat && isVocalStepActiveValue(prevPattern.tailActiveSteps[localCell])) {
        const tailState = prevPattern.tailActiveSteps[localCell];
        if (!isDocHidden && !isPreRolling) {
          const stateCode = typeof tailState === 'number' ? tailState : (typeof tailState === 'string' ? (tailState.charCodeAt(0) || 1) : 1);
          pushVisualHitTrigger(track.id, localCell, stateCode, time);
        }
        const prevBuf = getVocalBufferForPattern(track.id, prevPattern);
        const prevHasSample = Boolean(prevBuf && isVocalSamplePattern(prevPattern) && isSamplePlaybackAllowed(currentVocalMode));
        const prevPitchIgnored = Boolean(prevPattern.ignoreMelodyPitch || seqState.metadata?.ignoreMelodyPitch);
        if (shouldTriggerVocalMidiSynth(currentVocalMode, prevHasSample, prevPitchIgnored) && trackVolPct > 3) {
          const tailDelta = resolveEffectiveVocalTransposeDelta(prevPattern, track, seqState.vocalTransposeSteps ?? 0, seqState.metadata);
          const action = resolveVocalMidiStepAction({
            pattern: prevPattern,
            zone: 'tail',
            index: localCell,
            singleStepSec: tailMatch.singleStepSec,
            transposeDelta: tailDelta,
            targetKeyHint: seqState.metadata?.troupeKey,
          });
          if (action.shouldAttack) {
            triggerVocalNoteOutput(track.id, action.attackNote, action.durationSec, time, trackVolPct, action.melismaGlides, channels);
          }
        }
        return;
      }
    }
  }

  // 2. Anacrouse M-1 du bloc suivant (uniquement si nextIsBlockStart)
  if (!nextPattern?.preRollActiveSteps) return;
  if (nextPhrase && !nextPhrase.isBlockStart) return;

  const preStepMatch = matchVocalStepAtTick(stepIdx, nextPattern.beatResolutions, preBeats, currentTicks, currentMeasureBpm);
  if (preStepMatch === null) return;

  const localCell = preStepMatch.localCell;
  const preRollState = nextPattern.preRollActiveSteps[localCell];
  if (!isVocalStepActiveValue(preRollState)) return;

  const balancoOffsetSec = getBalancoOffsetSec({
    stepIdx: localCell,
    steps: nextPhrase ? nextPhrase.cellsPerMeasure : (nextPattern.steps || 16),
    beatResolutions: nextPattern.beatResolutions,
    track,
    pattern: nextPattern,
    globalSwing,
    bpm: currentMeasureBpm,
    isPreRoll: true,
    baseStepAudioSec: time,
  });
  const preRollMicroVal = nextPattern.preRollMicrotimings?.[localCell] ?? nextPattern.microtimings?.[localCell] ?? 0;
  const preRollMicroPct = Array.isArray(preRollMicroVal) ? (preRollMicroVal[0] ?? 0) : (typeof preRollMicroVal === 'number' ? preRollMicroVal : 0);
  const triggerTime = time + balancoOffsetSec + (preRollMicroPct / 100) * preStepMatch.singleStepSec * 0.5;

  if (!isDocHidden && !isPreRolling) {
    const stateCode = typeof preRollState === 'number' ? preRollState : (typeof preRollState === 'string' ? (preRollState.charCodeAt(0) || 1) : 1);
    pushVisualHitTrigger(track.id, localCell, stateCode, triggerTime);
  }

  const anacrusisVocalBuf = getVocalBufferForPattern(track.id, nextPattern);
  const anacrusisHasSample = Boolean(
    anacrusisVocalBuf && isVocalSamplePattern(nextPattern) && isSamplePlaybackAllowed(currentVocalMode)
  );
  const isPitchIgnored = Boolean(nextPattern.ignoreMelodyPitch || seqState.metadata?.ignoreMelodyPitch);
  if (!shouldTriggerVocalMidiSynth(currentVocalMode, anacrusisHasSample, isPitchIgnored) || trackVolPct <= 3) return;

  const preDelta = resolveEffectiveVocalTransposeDelta(nextPattern, track, seqState.vocalTransposeSteps ?? 0, seqState.metadata);
  const action = resolveVocalMidiStepAction({
    pattern: nextPattern,
    zone: 'preRoll',
    index: localCell,
    singleStepSec: preStepMatch.singleStepSec,
    decayVal: nextPattern.preRollDecays?.[localCell] ?? 10,
    transposeDelta: preDelta,
    targetKeyHint: seqState.metadata?.troupeKey,
  });
  if (action.shouldAttack) {
    triggerVocalNoteOutput(track.id, action.attackNote, action.durationSec, triggerTime, trackVolPct, action.melismaGlides, channels);
  }
}
