import React from 'react';
import {
  getLockedVisualDelaySec,
  lookaheadTickSubscribers,
  pushVisualTick,
  recordMeasureSpan,
  resolveEffectiveMeasureBpm,
  resolvePredictedNextMeasure,
  sampleVisualAudioClock,
} from '../../audio/visualTickBuffer';
import { useSequencerStore } from '../../stores/useSequencerStore';
import { getBeatsPerMeasure } from '../../utils/measureHelpers';
import { getMeasureDurationSec } from '../../utils/meterTiming';

export interface VisualTickDispatchParams {
  time: number;
  stepIdx: number;
  currentTicks: number;
  currentMeasureIdx: number;
  totalMeasures: number;
  soloPatternPlayId: number | null;
  measureTimeSigs: Record<number, string>;
  measureBpms: number[];
  anchoredMeasureStartSecRef: React.MutableRefObject<number>;
  anchoredMeasureIdxRef: React.MutableRefObject<number>;
  sectionIteration: number;
  loopIteration?: number;
  measureSeqId?: number;
  pendingMeasure?: number | null;
  isDocHidden: boolean;
}

let lastAnchoredSeqId = -1;
let lastAnchoredMeasureDurSec = 0;

export function resetVisualTickDispatcherAnchor(): void {
  lastAnchoredSeqId = -1;
  lastAnchoredMeasureDurSec = 0;
}

export function dispatchVisualTick(params: VisualTickDispatchParams): void {
  const {
    time, stepIdx, currentTicks, currentMeasureIdx, totalMeasures, soloPatternPlayId,
    measureTimeSigs, measureBpms, anchoredMeasureStartSecRef, anchoredMeasureIdxRef,
    sectionIteration, loopIteration = 1, measureSeqId, pendingMeasure, isDocHidden,
  } = params;

  const totalM = Math.max(1, totalMeasures || 1);
  const safeTicks = isNaN(currentTicks) || currentTicks <= 0 ? 96 : currentTicks;
  const stepForUI = isNaN(stepIdx) ? 0 : (stepIdx % safeTicks);
  const measureForUI = isNaN(currentMeasureIdx) || currentMeasureIdx < 0 ? 0 : currentMeasureIdx;
  const ratioVal = stepForUI / safeTicks;

  const st = useSequencerStore.getState();
  const visualDelay = getLockedVisualDelaySec();
  const drawTime = time + visualDelay;

  const mMod = measureForUI % totalM;
  const timeSigOfMeasure = measureTimeSigs[mMod] || st.timeSig || '4/4';
  const beatsInMeasure = getBeatsPerMeasure(timeSigOfMeasure);
  const currentBeatIndex = Math.min(beatsInMeasure - 1, Math.max(0, Math.floor(ratioVal * beatsInMeasure)));
  const currentMeasureBpm = resolveEffectiveMeasureBpm({
    measureIdx: mMod, totalMeasures: totalM, fallbackBpm: st.bpm || 100, measureBpms,
    isSpeedTrainerActive: Boolean(st.isSpeedTrainerActive), speedTrainerBpm: st.speedTrainerCurrentBpm,
  });
  const measureDurationSec = getMeasureDurationSec(timeSigOfMeasure, currentMeasureBpm);

  const effSeqId = measureSeqId ?? 0;
  const didTempoChangeInBar = lastAnchoredMeasureDurSec > 0 && Math.abs(measureDurationSec - lastAnchoredMeasureDurSec) > 1e-6;
  const isNewMeasureSync =
    stepForUI === 0 ||
    measureForUI !== anchoredMeasureIdxRef.current ||
    (effSeqId > 0 && effSeqId !== lastAnchoredSeqId) ||
    anchoredMeasureStartSecRef.current <= 0 ||
    didTempoChangeInBar;

  if (isNewMeasureSync) {
    const startAudioSec = time - ratioVal * measureDurationSec;
    anchoredMeasureStartSecRef.current = drawTime - ratioVal * measureDurationSec;
    anchoredMeasureIdxRef.current = measureForUI;
    lastAnchoredSeqId = effSeqId;
    lastAnchoredMeasureDurSec = measureDurationSec;

    if (!isDocHidden) {
      const clampFloorAudioSec = stepForUI > 0
        ? Math.max(startAudioSec, Math.min(time, sampleVisualAudioClock().audibleSec))
        : time;
      recordMeasureSpan({
        seqId: effSeqId, measureIdx: mMod, nextMeasureIdx: resolvePredictedNextMeasure(mMod, totalM, soloPatternPlayId, st, pendingMeasure),
        startAudioSec, clampFloorAudioSec, totalMeasures: totalM, fallbackBpm: st.bpm || 100,
        measureTimeSigs, measureBpms, measureBpmTransitions: st.measureBpmTransitions,
        isSpeedTrainerActive: Boolean(st.isSpeedTrainerActive), speedTrainerBpm: st.speedTrainerCurrentBpm,
        tracks: st.tracks, soloPatternPlayId, iteration: sectionIteration, loopIteration,
      });
    }
  }

  if (!isDocHidden && lookaheadTickSubscribers.size > 0) {
    pushVisualTick({
      drawTime, step: stepForUI, measure: measureForUI, maxTicks: safeTicks, ratio: ratioVal,
      visualStep16: Math.floor(ratioVal * 16) % 16, visualStep12: Math.floor(ratioVal * 12) % 12,
      time: drawTime, audioTime: time, iteration: sectionIteration, loopIteration,
      measureStartTime: anchoredMeasureStartSecRef.current, measureDuration: measureDurationSec,
      isPreRoll: false, preRollMeasureIndex: 0, preRollTotalMeasures: 1, preRollBeat: currentBeatIndex, measureSeqId: effSeqId,
    });
  }
}
