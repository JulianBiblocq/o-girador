/**
 * audioSyncFreeStepAnacrusis.ts — Évaluation d'un pas libre sur une mesure vocale active :
 * - Chute `+1T` (`prevPattern.tailActiveSteps` sur `localCell < stepsInFirstBeat` si `prevIsBlockEnd`).
 * - Anacrouse `M-1` (`targetAnacrusisPat.preRollActiveSteps[localCell]` si `nextIsBlockStart`).
 * Indexation stricte par `localCell` (`0..cellsPerMeasure - 1`, jamais `16..31`).
 */
import * as Tone from 'tone';
import { Track, Pattern, GlobalSwing } from '../../types';
import { getEffectiveVolume, useSequencerStore } from '../../stores/useSequencerStore';
import { faderPositionToGain } from '../../utils/audioMath';
import { pushVisualHitTrigger } from '../../audio/visualTickBuffer';
import { getBalancoOffsetSec } from '../../utils/balancoUtils';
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
import { playNativeVoiceSynth } from '../../audio/nativeSynths';
import { resolveEffectiveVocalTransposeDelta } from '../../utils/vocal/vocalNoteProjection';
import { audioEngine } from './audioEngineNodes';

export interface FreeStepAnacrusisParams {
  track: Track;
  targetAnacrusisPat: Pattern | null;
  nextIsBlockStart?: boolean;
  prevTailPat?: Pattern | null;
  prevIsBlockEnd?: boolean;
  stepsInFirstBeat?: number;
  localCell?: number;
  cellIdx: number;
  stepCount: number;
  singleStepSec: number;
  time: number;
  tracks: Track[];
  globalSwing: GlobalSwing;
  currentMeasureBpm: number;
  currentVocalMode: string;
  isDocHidden: boolean;
  isPreRolling: boolean;
  busChannels: Record<string | number, Tone.Channel>;
  channels: Record<string | number, Tone.Channel>;
}

function emitVoiceNote(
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

export function evaluateFreeStepAnacrusis(p: FreeStepAnacrusisParams): void {
  const {
    track, targetAnacrusisPat, nextIsBlockStart = true,
    prevTailPat, prevIsBlockEnd = false, stepsInFirstBeat = 4,
    stepCount, singleStepSec, time, tracks, globalSwing,
    currentMeasureBpm, currentVocalMode, isDocHidden, isPreRolling,
    busChannels, channels,
  } = p;

  const safeStepCount = Math.max(1, stepCount || 16);
  const localCell = p.localCell !== undefined
    ? p.localCell
    : (p.cellIdx >= 0 ? p.cellIdx % safeStepCount : 0);

  const seqState = useSequencerStore.getState();
  const isConnectedToBus = Boolean(track?.busId && busChannels[track.busId]);
  const trackVolPct = track ? (isConnectedToBus ? (track.volumeVal ?? 75) : getEffectiveVolume(tracks, track.id)) : 75;
  const globalIgnorePitch = Boolean(seqState.metadata?.ignoreMelodyPitch);

  // 1. Chute +1T du bloc précédent sur Temps 1 libre
  if (prevIsBlockEnd && prevTailPat?.tailActiveSteps && localCell < stepsInFirstBeat) {
    const tailState = prevTailPat.tailActiveSteps[localCell];
    if (isVocalStepActiveValue(tailState)) {
      if (!isDocHidden && !isPreRolling) {
        const stateCode = typeof tailState === 'number' ? tailState : (typeof tailState === 'string' ? (tailState.charCodeAt(0) || 1) : 1);
        pushVisualHitTrigger(track.id, localCell, stateCode, time);
      }
      const prevBuf = getVocalBufferForPattern(track.id, prevTailPat);
      const prevHasSample = Boolean(prevBuf && isVocalSamplePattern(prevTailPat) && isSamplePlaybackAllowed(currentVocalMode));
      const prevIgnore = Boolean(prevTailPat.ignoreMelodyPitch || globalIgnorePitch);
      if (shouldTriggerVocalMidiSynth(currentVocalMode, prevHasSample, prevIgnore) && trackVolPct > 3) {
        const tailDelta = resolveEffectiveVocalTransposeDelta(prevTailPat, track, seqState.vocalTransposeSteps ?? 0, seqState.metadata);
        const action = resolveVocalMidiStepAction({
          pattern: prevTailPat,
          zone: 'tail',
          index: localCell,
          singleStepSec,
          transposeDelta: tailDelta,
          targetKeyHint: seqState.metadata?.troupeKey,
        });
        if (action.shouldAttack) {
          emitVoiceNote(track.id, action.attackNote, action.durationSec, time, trackVolPct, action.melismaGlides, channels);
        }
      }
      return;
    }
  }

  // 2. Anacrouse M-1 du bloc suivant (indexée sur `localCell`)
  if (!nextIsBlockStart || !targetAnacrusisPat?.preRollActiveSteps) return;
  const preRollState = targetAnacrusisPat.preRollActiveSteps[localCell];
  if (!isVocalStepActiveValue(preRollState)) return;

  const balancoOffsetSec = getBalancoOffsetSec({
    stepIdx: localCell,
    steps: safeStepCount,
    beatResolutions: targetAnacrusisPat.beatResolutions,
    track,
    pattern: targetAnacrusisPat,
    globalSwing,
    bpm: currentMeasureBpm,
    isPreRoll: true,
    baseStepAudioSec: time,
  });
  const preRollMicroVal = targetAnacrusisPat.preRollMicrotimings?.[localCell] ?? targetAnacrusisPat.microtimings?.[localCell] ?? 0;
  const preRollMicroPct = Array.isArray(preRollMicroVal) ? (preRollMicroVal[0] ?? 0) : (typeof preRollMicroVal === 'number' ? preRollMicroVal : 0);
  const triggerTime = time + balancoOffsetSec + (preRollMicroPct / 100) * singleStepSec * 0.5;

  if (!isDocHidden && !isPreRolling) {
    const stateCode = typeof preRollState === 'number' ? preRollState : (typeof preRollState === 'string' ? (preRollState.charCodeAt(0) || 1) : 1);
    pushVisualHitTrigger(track.id, localCell, stateCode, triggerTime);
  }

  const anacrusisVocalBuf = getVocalBufferForPattern(track.id, targetAnacrusisPat);
  const anacrusisHasSample = Boolean(
    anacrusisVocalBuf && isVocalSamplePattern(targetAnacrusisPat) && isSamplePlaybackAllowed(currentVocalMode)
  );
  const isPitchIgnored = Boolean(targetAnacrusisPat.ignoreMelodyPitch || globalIgnorePitch);
  if (!shouldTriggerVocalMidiSynth(currentVocalMode, anacrusisHasSample, isPitchIgnored) || trackVolPct <= 3) return;

  const preDelta = resolveEffectiveVocalTransposeDelta(targetAnacrusisPat, track, seqState.vocalTransposeSteps ?? 0, seqState.metadata);
  const action = resolveVocalMidiStepAction({
    pattern: targetAnacrusisPat,
    zone: 'preRoll',
    index: localCell,
    singleStepSec,
    decayVal: targetAnacrusisPat.preRollDecays?.[localCell] ?? 10,
    transposeDelta: preDelta,
    targetKeyHint: seqState.metadata?.troupeKey,
  });
  if (action.shouldAttack) {
    emitVoiceNote(track.id, action.attackNote, action.durationSec, triggerTime, trackVolPct, action.melismaGlides, channels);
  }
}
