/**
 * preRollSyllablesHelper.ts — Planification MIDI synthé de l'anacrouse pendant le précompte initial (`1 - 2 - 3 - 4`).
 * Autorise `vocalMode === 'both'` et scanne les liaisons trans-12h via `vocalMidiChainResolver`.
 */
import * as Tone from 'tone';
import { Track, Pattern } from '../../types';
import { faderPositionToGain } from '../../utils/audioMath';
import { pushVisualHitTrigger } from '../../audio/visualTickBuffer';
import { noteToFrequency } from './vocalSampleHelpers';
import {
  isVocalStepActiveValue,
  resolveVocalMidiStepAction,
  shouldTriggerVocalMidiSynth,
} from './vocalMidiChainResolver';
import { playNativeVoiceSynth } from '../../audio/nativeSynths';
import { audioEngine } from './audioEngineNodes';
import { useSequencerStore } from '../../stores/useSequencerStore';
import { useAudioStore } from '../../stores/useAudioStore';
import { resolveEffectiveVocalTransposeDelta } from '../../utils/vocal/vocalNoteProjection';

export function schedulePreRollSyllables(
  track: Track,
  activePattern: Pattern,
  runwayStartTime: number,
  runwayStepDurationSec: number,
  vocalVol: number,
  hasVocalSample: boolean,
  channels: Record<string | number, Tone.Channel>,
  explicitVocalMode?: string
): void {
  if (!activePattern.preRollActiveSteps) return;
  const preRollTotal = activePattern.preRollActiveSteps.length || 16;
  const currentVocalMode = explicitVocalMode ?? useAudioStore.getState().vocalMode;
  const seqState = useSequencerStore.getState();
  const isPitchIgnored = Boolean(
    activePattern.ignoreMelodyPitch || seqState.metadata?.ignoreMelodyPitch
  );
  const allowSynth = shouldTriggerVocalMidiSynth(currentVocalMode, hasVocalSample, isPitchIgnored);
  const transposeDelta = resolveEffectiveVocalTransposeDelta(
    activePattern,
    track,
    seqState.vocalTransposeSteps ?? 0,
    seqState.metadata
  );

  for (let s = 0; s < preRollTotal; s++) {
    const preRollState = activePattern.preRollActiveSteps[s];
    if (!isVocalStepActiveValue(preRollState)) continue;

    const stepTime = runwayStartTime + s * runwayStepDurationSec;
    if (!useSequencerStore.getState().isPreRolling) {
      const stateCode = typeof preRollState === 'number'
        ? preRollState
        : (typeof preRollState === 'string' ? (preRollState.charCodeAt(0) || 1) : 1);
      pushVisualHitTrigger(track.id, s, stateCode, stepTime);
    }

    if (!allowSynth || vocalVol <= 0) continue;

    const action = resolveVocalMidiStepAction({
      pattern: activePattern,
      zone: 'preRoll',
      index: s,
      singleStepSec: runwayStepDurationSec,
      decayVal: activePattern.preRollDecays?.[s] ?? 10,
      transposeDelta,
      targetKeyHint: seqState.metadata?.troupeKey,
    });
    if (!action.shouldAttack) continue;

    const trackVolLinear = faderPositionToGain(vocalVol);
    const velocity = Math.max(0.2, Math.min(1.0, trackVolLinear));
    if (audioEngine) {
      audioEngine.triggerVoiceAttackRelease(
        action.attackNote,
        action.durationSec,
        stepTime,
        velocity,
        track.id,
        action.melismaGlides
      );
    } else {
      playNativeVoiceSynth(
        noteToFrequency(action.attackNote),
        stepTime,
        action.durationSec,
        trackVolLinear,
        channels[track.id],
        action.melismaGlides
      );
    }
  }
}
