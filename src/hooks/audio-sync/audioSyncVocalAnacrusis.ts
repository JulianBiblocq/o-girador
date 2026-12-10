import * as Tone from 'tone';
import { Track, Pattern } from '../../types';
import { instrumentsConfig } from '../../data';
import { getEffectiveVolume, useSequencerStore } from '../../stores/useSequencerStore';
import { getBeatsPerMeasure } from '../../utils/measureHelpers';
import { resolveVocalPhraseInfo } from '../../utils/vocalPhraseBlock';
import { resolveEffectiveMeasureBpm } from '../../utils/vocal/vocalTempoCompatibility';
import { resolvePredictedNextMeasure } from '../../audio/clock/measureTimelineMath';
import {
  computeMeasureSegmentDurationSec,
  planInterBpmAnacrusisSchedule,
} from '../../audio/vocal/vocalAnacrusisPlanner';
import { isVocalSamplePattern, isSamplePlaybackAllowed, getVocalBufferForPattern } from './vocalSampleHelpers';
import { vocalEngineService } from '../../audio/vocalEngineService';
import { useAudioStore } from '../../stores/useAudioStore';

export interface VocalAnacrusisParams {
  track: Track;
  currentMeasureLocal?: number;
  nextPattern: Pattern | null;
  nextMeasureLocal: number;
  stepIdx: number;
  currentTicks: number;
  time: number;
  tracks: Track[];
  totalMeasures: number;
  measureTimeSigs: Record<number, string>;
  anticipatedMeasures: Set<string>;
  activeSequencerVocals: Map<string, any>;
  trackInputs: Record<string | number, Tone.Gain>;
  channels: Record<string | number, Tone.Channel>;
  busChannels: Record<string | number, Tone.Channel>;
  isSolo?: boolean;
  soloPatternPlayId?: number | null;
  soloPhraseMeasure?: number;
  isLoopRegionActive?: boolean;
  loopStart?: number | null;
  loopEnd?: number | null;
}

const MAX_ANACRUSIS_HORIZON_MEASURES = 4;
const MAX_ANACRUSIS_HORIZON_SEC = 10;

export function evaluateIncomingAnacrusis(p: VocalAnacrusisParams): void {
  const {
    track, nextPattern, nextMeasureLocal, stepIdx, time, tracks,
    totalMeasures, measureTimeSigs, anticipatedMeasures, activeSequencerVocals,
    trackInputs, channels, busChannels,
  } = p;

  const seqState = useSequencerStore.getState();
  const totalM = Math.max(1, totalMeasures || 1);
  const isSolo = Boolean(p.isSolo || (p.soloPatternPlayId !== null && p.soloPatternPlayId !== undefined));
  const currentM = p.currentMeasureLocal !== undefined
    ? p.currentMeasureLocal
    : ((nextMeasureLocal - 1 + totalM) % totalM);

  const currentVocalMode = useAudioStore.getState().vocalMode;
  if (!isSamplePlaybackAllowed(currentVocalMode)) return;

  const isSpeedTrainer = Boolean(seqState.isSpeedTrainerActive);
  const speedTrainerBpm = seqState.speedTrainerCurrentBpm;
  const fallbackBpm = seqState.bpm || 88;
  const currentBpm = isSpeedTrainer && speedTrainerBpm > 0
    ? speedTrainerBpm
    : resolveEffectiveMeasureBpm(currentM, seqState.measureBpms, fallbackBpm);
  const lookaheadWindowSec = Math.max(0.35, (6 * 2.5) / Math.max(30, currentBpm) + 0.10);

  const predState = {
    ...seqState,
    queuedMeasure: null,
    isLoopRegionActive: p.isLoopRegionActive ?? seqState.isLoopRegionActive,
    loopStartMeasure: p.loopStart ?? seqState.loopStartMeasure,
    loopEndMeasure: p.loopEnd ?? seqState.loopEndMeasure,
  };
  const resolveNext = (mIdx: number, stepOffset: number): number | null => {
    if (isSolo) return stepOffset === 0 ? nextMeasureLocal : null;
    if (stepOffset === 0 && nextMeasureLocal !== undefined) return nextMeasureLocal;
    return resolvePredictedNextMeasure(mIdx, totalM, p.soloPatternPlayId, predState);
  };

  let cursorM: number | null = currentM;
  let cursorT1Sec = time;
  const maxScan = isSolo ? 1 : MAX_ANACRUSIS_HORIZON_MEASURES;

  for (let ahead = 0; ahead < maxScan && cursorM !== null; ahead++) {
    const targetM = resolveNext(cursorM, ahead);
    if (targetM === null || (ahead > 0 && targetM === currentM)) break;

    cursorT1Sec += computeMeasureSegmentDurationSec({
      measureIdx: cursorM,
      fromTick: ahead === 0 ? stepIdx : 0,
      totalMeasures: totalM,
      measureBpms: seqState.measureBpms,
      measureTimeSigs,
      measureBpmTransitions: seqState.measureBpmTransitions,
      fallbackBpm,
      nextMeasureIdx: targetM,
      isSpeedTrainerActive: isSpeedTrainer,
      speedTrainerBpm,
    });

    if (cursorT1Sec - time > MAX_ANACRUSIS_HORIZON_SEC) break;

    const targetKey = `${track.id}_m${targetM}`;
    if (!anticipatedMeasures.has(targetKey)) {
      let targetPattern: Pattern | null = null;
      if (ahead === 0) {
        targetPattern = nextPattern;
      } else {
        const overrideId = track.patternOverrides?.[targetM];
        const rawPat = overrideId !== undefined
          ? (overrideId !== null ? (track.patterns.find((pt) => pt.id === overrideId) || null) : null)
          : (track.patterns.find((pt) => pt.measureAssignments?.[targetM]) || null);
        if (rawPat) {
          const targetSig = measureTimeSigs[targetM] || '4/4';
          const phrase = resolveVocalPhraseInfo({
            pattern: rawPat,
            measureIdx: targetM,
            beatsPerMeasure: getBeatsPerMeasure(targetSig),
            isSolo: false,
            soloMeasureCounter: (p.soloPhraseMeasure ?? 0) + ahead + 1,
            timeSig: targetSig,
            patternOverrides: track.patternOverrides,
          });
          if (phrase.isBlockStart) targetPattern = rawPat;
        }
      }

      if (targetPattern) {
        const nextVocalBuf = getVocalBufferForPattern(track.id, targetPattern);
        if (nextVocalBuf && isVocalSamplePattern(targetPattern)) {
          const targetBpm = isSpeedTrainer && speedTrainerBpm > 0
            ? speedTrainerBpm
            : resolveEffectiveMeasureBpm(targetM, seqState.measureBpms, fallbackBpm);
          const plan = planInterBpmAnacrusisSchedule({
            targetMeasureIdx: targetM,
            targetMeasureT1Time: cursorT1Sec,
            targetMeasureBpm: targetBpm,
            clip: targetPattern.vocalClip,
            pattern: targetPattern,
            stepTimeSec: time,
            lookaheadWindowSec,
            minScheduleTime: 0,
          });

          if (plan.shouldSchedule) {
            const outputNode = trackInputs[track.id] || channels[track.id] || Tone.Destination;
            const voiceInst = instrumentsConfig[track.instrumentIdx];
            const isCoroTrack = voiceInst?.id === 'coro';
            const isConnectedToBus = Boolean(track.busId && busChannels[track.busId]);
            const vocalVol = isConnectedToBus ? (track.volumeVal ?? 75) : getEffectiveVolume(tracks, track.id);

            let handle: any = null;
            handle = vocalEngineService.playSequencerVocal(
              track.id,
              targetPattern.id,
              cursorT1Sec,
              targetBpm,
              outputNode,
              vocalVol,
              isCoroTrack,
              () => {
                if (activeSequencerVocals.get(targetKey) === handle) activeSequencerVocals.delete(targetKey);
              },
              false,
              targetM
            );
            if (handle) {
              anticipatedMeasures.add(targetKey);
              activeSequencerVocals.set(targetKey, handle);
            }
          }
        }
      }
    }

    cursorM = targetM;
  }
}
