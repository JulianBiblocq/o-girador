/**
 * audioSyncVocalEvaluator.ts — Évaluateur temps-réel des pistes vocales :
 * - Respecte `track.patternOverrides` et les signatures locales (`4/4`, `3/4`, `6/8`, `12/8`).
 * - Résout `nextPattern` (`nextIsBlockStart`) et `prevPattern` (`prevIsBlockEnd`) pour anacrouse `M-1` et chute `+1T`.
 */
import * as Tone from 'tone';
import { Track, Pattern, GlobalSwing } from '../../types';
import { instrumentsConfig } from '../../data';
import { getEffectiveMuteState, useSequencerStore } from '../../stores/useSequencerStore';
import { getBeatsPerMeasure } from '../../utils/measureHelpers';
import { isTrackMutedByPracticeMode } from '../../utils/practiceAudioMuteGuard';
import { resolveVocalPhraseInfo } from '../../utils/vocalPhraseBlock';
import { evaluateIncomingAnacrusis } from './audioSyncVocalAnacrusis';
import { evaluateSilentMeasurePreRollSyllables } from './audioSyncSilentMeasureVocal';
import { evaluateActiveVocalPattern } from './audioSyncActivePatternEvaluator';
import { audioEngine } from './audioEngineNodes';
import { getVocalPsolaWorkletManager } from '../../audio/worklet/VocalPsolaWorkletManager';

export interface VocalEvaluatorParams {
  tracks: Track[];
  stepIdx: number;
  currentTicks: number;
  time: number;
  currentMeasureLocal: number;
  totalMeasures: number;
  soloPatternPlayId: number | null;
  soloPatternVariationId: string | null;
  soloLoopCycle: number;
  soloPhraseMeasure: number;
  isLoopRegionActive: boolean;
  loopStart: number | null;
  loopEnd: number | null;
  measureTimeSigs: Record<number, string>;
  globalSwing: GlobalSwing;
  isDocHidden: boolean;
  mutedVoiceTracks: Set<string | number>;
  anticipatedMeasures: Set<string>;
  activeSequencerVocals: Map<string, any>;
  trackInputs: Record<string | number, Tone.Gain>;
  channels: Record<string | number, Tone.Channel>;
  busChannels: Record<string | number, Tone.Channel>;
  masterVolumeNode: Tone.Volume | null;
}

function resolveTrackPatternAtMeasure(
  track: Track,
  measureIdx: number,
  isSolo: boolean,
  soloPatternPlayId: number | null
): Pattern | null {
  if (isSolo) {
    return track.patterns.find((pt) => String(pt.id) === String(soloPatternPlayId)) || null;
  }
  const overrideId = track.patternOverrides?.[measureIdx];
  if (overrideId !== undefined) {
    return overrideId !== null ? (track.patterns.find((pt) => pt.id === overrideId) || null) : null;
  }
  return track.patterns.find((pt) => pt.measureAssignments?.[measureIdx]) || null;
}

export function evaluateVocalTracks(p: VocalEvaluatorParams): void {
  const {
    tracks, stepIdx, currentTicks, time, currentMeasureLocal, totalMeasures,
    soloPatternPlayId, soloPatternVariationId, soloLoopCycle, soloPhraseMeasure,
    isLoopRegionActive, loopStart, loopEnd, measureTimeSigs, globalSwing,
    isDocHidden, mutedVoiceTracks, anticipatedMeasures, activeSequencerVocals,
    trackInputs, channels, busChannels, masterVolumeNode,
  } = p;

  const isOffVocalGrid = stepIdx > 0 && stepIdx !== 4 && (stepIdx % 6 !== 0) && (stepIdx % 8 !== 0);
  if (isOffVocalGrid && (currentTicks - stepIdx) > 24) return;

  const seqState = useSequencerStore.getState();
  const safeTotalM = Math.max(1, totalMeasures || 1);
  const numTracks = tracks.length;

  for (let trackIdx = 0; trackIdx < numTracks; trackIdx++) {
    const track = tracks[trackIdx];
    const inst = instrumentsConfig[track.instrumentIdx];
    if (!inst || inst.type !== 'voice' || track.isBusFolder || track.id === 999901 || String(track.id) === '999901') continue;

    const patterns = track.patterns;
    const isSolo = soloPatternPlayId !== null;
    const canPlay = isSolo
      ? patterns.some((pat) => String(pat.id) === String(soloPatternPlayId))
      : !getEffectiveMuteState(tracks, track.id) && !isTrackMutedByPracticeMode(track.id, tracks, seqState);

    if (!canPlay) {
      if (!mutedVoiceTracks.has(track.id)) {
        mutedVoiceTracks.add(track.id);
        audioEngine?.releaseVoicesForTrack(track.id);
        getVocalPsolaWorkletManager().stopTrackVoices(Number(track.id));
      }
    } else if (mutedVoiceTracks.size > 0) {
      mutedVoiceTracks.delete(track.id);
    }

    let nextMeasureLocal: number;
    if (isSolo) nextMeasureLocal = 0;
    else if (isLoopRegionActive && loopEnd !== null && currentMeasureLocal === loopEnd) nextMeasureLocal = loopStart !== null ? loopStart : 0;
    else nextMeasureLocal = (currentMeasureLocal + 1) % safeTotalM;

    const nextSig = measureTimeSigs[nextMeasureLocal] || '4/4';
    const rawNextPattern = resolveTrackPatternAtMeasure(track, nextMeasureLocal, isSolo, soloPatternPlayId);
    const nextPhrase = rawNextPattern ? resolveVocalPhraseInfo({
      pattern: rawNextPattern,
      measureIdx: nextMeasureLocal,
      beatsPerMeasure: getBeatsPerMeasure(nextSig),
      isSolo,
      soloMeasureCounter: soloPhraseMeasure + 1,
      timeSig: nextSig,
      patternOverrides: track.patternOverrides,
    }) : null;
    const nextPattern = (rawNextPattern && nextPhrase && nextPhrase.isBlockStart) ? rawNextPattern : null;

    let prevMeasureLocal: number | null = null;
    if (isSolo) {
      prevMeasureLocal = soloPhraseMeasure > 0 || soloLoopCycle > 0 ? 0 : null;
    } else if (isLoopRegionActive && loopStart !== null && currentMeasureLocal === loopStart) {
      prevMeasureLocal = loopEnd !== null ? loopEnd : safeTotalM - 1;
    } else if (currentMeasureLocal > 0) {
      prevMeasureLocal = currentMeasureLocal - 1;
    }

    let prevPattern: Pattern | null = null;
    if (prevMeasureLocal !== null) {
      const prevSig = measureTimeSigs[prevMeasureLocal] || '4/4';
      const rawPrev = resolveTrackPatternAtMeasure(track, prevMeasureLocal, isSolo, soloPatternPlayId);
      if (rawPrev) {
        const prevPhrase = resolveVocalPhraseInfo({
          pattern: rawPrev,
          measureIdx: prevMeasureLocal,
          beatsPerMeasure: getBeatsPerMeasure(prevSig),
          isSolo,
          soloMeasureCounter: Math.max(0, soloPhraseMeasure - 1),
          timeSig: prevSig,
          patternOverrides: track.patternOverrides,
        });
        if (prevPhrase.span <= 1 || prevPhrase.relIdx >= prevPhrase.span - 1) {
          prevPattern = rawPrev;
        }
      }
    }

    if (canPlay) {
      evaluateIncomingAnacrusis({
        track, currentMeasureLocal, nextPattern, nextMeasureLocal, stepIdx, currentTicks,
        time, tracks, totalMeasures: safeTotalM, measureTimeSigs, anticipatedMeasures,
        activeSequencerVocals, trackInputs, channels, busChannels,
        isSolo, soloPatternPlayId, soloPhraseMeasure, isLoopRegionActive, loopStart, loopEnd,
      });
    }

    const activePattern = resolveTrackPatternAtMeasure(track, currentMeasureLocal, isSolo, soloPatternPlayId);

    if (!activePattern) {
      const currentKey = `${track.id}_m${currentMeasureLocal}`;
      if (stepIdx >= 4 && anticipatedMeasures.has(currentKey)) anticipatedMeasures.delete(currentKey);
      if (canPlay && (nextPattern?.preRollActiveSteps || prevPattern?.tailActiveSteps)) {
        evaluateSilentMeasurePreRollSyllables({
          track, nextPattern, nextPhrase, prevPattern, currentMeasureLocal, stepIdx,
          currentTicks, time, tracks, measureTimeSigs, globalSwing,
          isDocHidden, currentMeasureIdx: currentMeasureLocal, busChannels, channels,
        });
      }
      continue;
    }

    evaluateActiveVocalPattern({
      track, activePattern, nextPattern, prevPattern, canPlay, isSolo, soloPatternPlayId,
      soloPatternVariationId, soloLoopCycle, soloPhraseMeasure,
      currentMeasureLocal, stepIdx, currentTicks, time, tracks,
      measureTimeSigs, globalSwing, isDocHidden, anticipatedMeasures,
      activeSequencerVocals, trackInputs, channels, busChannels, masterVolumeNode,
    });
  }
}
