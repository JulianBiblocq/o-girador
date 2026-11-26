/**
 * Programmation des rampes d'automation audio Web Audio / Tone.js sans redondance inter-mesures (< 135 L).
 */
import { TrackGroup } from '../../types';
import { channels, busChannels, reverbSends, busReverbSendVca, busDistoSendVca } from './audioEngineNodes';
import { faderPositionToGain } from '../../utils/audioMath';
import { useSequencerStore, getEffectiveMuteState } from '../../stores/useSequencerStore';
import { applyMonoCompatiblePan } from '../../utils/audio/monoCompatiblePan';
import { isAutomationBypassed } from '../../utils/automationBypassHelper';
import { hasActiveTrackAutomation } from '../../utils/automationDetectHelper';
import { resetMasterRampMemory, scheduleMasterVolumeRamp } from './audioSyncMasterRamp';
import {
  computeAuxSendLinearGain, computeChannelEffectiveLinearGain, resolveUnderlyingLinearAudioParam,
} from '../../utils/audio/channelFaderLinearRamp';

interface ScheduleAutomationProps {
  tracks: TrackGroup[];
  currentMeasureIdx: number;
  prevMeasureIdx: number;
  measureDurationSec: number;
  time: number;
}

let lastScheduledParamVal = new WeakMap<object, number>();

export function resetAutomationRampMemory(): void {
  lastScheduledParamVal = new WeakMap<object, number>();
  resetMasterRampMemory();
}

function makeEaseCurve(start: number, end: number, steps = 8): number[] {
  const curve: number[] = [];
  for (let i = 0; i < steps; i++) {
    const t = i / (steps - 1);
    curve.push(start + (end - start) * (t * t * (3 - 2 * t)));
  }
  return curve;
}

function applyParamTransition(
  param: any, start: number, end: number, trans: string, time: number, dur: number
): void {
  if (!param) return;
  const isDynamicRamp = Math.abs(start - end) > 1e-6 && trans !== 'immediate';
  if (!isDynamicRamp && typeof param === 'object') {
    const prevApplied = lastScheduledParamVal.get(param);
    if (prevApplied !== undefined && Math.abs(end - prevApplied) <= 1e-6) return;
  }
  param.cancelScheduledValues(time);
  if (isDynamicRamp) {
    if (trans === 'bezier') {
      try {
        param.setValueCurveAtTime(makeEaseCurve(start, end), time, dur);
        if (typeof param === 'object') lastScheduledParamVal.set(param, end);
        return;
      } catch (_) {}
    }
    param.setValueAtTime(start, time);
    param.linearRampToValueAtTime(end, time + dur);
  } else {
    param.setValueAtTime(end, time);
  }
  if (typeof param === 'object') lastScheduledParamVal.set(param, end);
}

export function scheduleMeasureAutomationRamps({
  tracks, currentMeasureIdx, prevMeasureIdx, measureDurationSec, time,
}: ScheduleAutomationProps): void {
  const state = useSequencerStore.getState();
  const globalBypass = state.globalAutomationBypass;

  scheduleMasterVolumeRamp(state, currentMeasureIdx, prevMeasureIdx, measureDurationSec, time);

  tracks.forEach((t) => {
    const isGroupBus = Boolean(t.isBusFolder || t.isLinkFolder);
    const channel = isGroupBus ? busChannels[t.id] : channels[t.id];
    if (!channel) return;

    if (!isAutomationBypassed(t, 'volume', globalBypass) && hasActiveTrackAutomation(t, 'volume') && t.measureVols?.length && channel.volume) {
      try {
        const defaultVol = t.volumeVal ?? 75;
        const rawTarget = t.measureVols[currentMeasureIdx] !== undefined ? t.measureVols[currentMeasureIdx] : defaultVol;
        const rawPrev = t.measureVols[prevMeasureIdx] !== undefined ? t.measureVols[prevMeasureIdx] : defaultVol;
        const trans = t.measureVolTransitions?.[currentMeasureIdx] || 'immediate';
        const isMuted = getEffectiveMuteState(tracks, t.id);

        const activePanVal = (!isAutomationBypassed(t, 'pan', globalBypass) && hasActiveTrackAutomation(t, 'pan') && t.measurePans?.[currentMeasureIdx] !== undefined)
          ? t.measurePans[currentMeasureIdx]
          : (t.panVal ?? t.pan ?? 0);
        const { panCompensationDb } = isGroupBus ? { panCompensationDb: 0 } : applyMonoCompatiblePan(activePanVal);

        const linearVolParam = resolveUnderlyingLinearAudioParam(channel.volume) || channel.volume;
        applyParamTransition(linearVolParam, computeChannelEffectiveLinearGain(rawPrev, panCompensationDb, isMuted), computeChannelEffectiveLinearGain(rawTarget, panCompensationDb, isMuted), trans, time, measureDurationSec);

        const prevLin = isMuted ? 0 : faderPositionToGain(rawPrev), targetLin = isMuted ? 0 : faderPositionToGain(rawTarget);
        const revVca = resolveUnderlyingLinearAudioParam(busReverbSendVca[t.id]?.gain);
        const distVca = resolveUnderlyingLinearAudioParam(busDistoSendVca[t.id]?.gain);
        if (revVca) applyParamTransition(revVca, prevLin, targetLin, trans, time, measureDurationSec);
        if (distVca) applyParamTransition(distVca, prevLin, targetLin, trans, time, measureDurationSec);
      } catch (_) {}
    }

    if (!isAutomationBypassed(t, 'pan', globalBypass) && hasActiveTrackAutomation(t, 'pan') && t.measurePans?.length && channel.pan) {
      try {
        const dPan = t.panVal ?? t.pan ?? 0;
        const rawTarget = t.measurePans[currentMeasureIdx] !== undefined ? t.measurePans[currentMeasureIdx] : dPan;
        const rawPrev = t.measurePans[prevMeasureIdx] !== undefined ? t.measurePans[prevMeasureIdx] : dPan;
        const trans = t.measurePanTransitions?.[currentMeasureIdx] || 'immediate';
        applyParamTransition(channel.pan, applyMonoCompatiblePan(rawPrev).acousticPan, applyMonoCompatiblePan(rawTarget).acousticPan, trans, time, measureDurationSec);
      } catch (_) {}
    }

    const send = reverbSends[t.id];
    if (!isAutomationBypassed(t, 'reverb', globalBypass) && hasActiveTrackAutomation(t, 'reverb') && t.measureReverbSends?.length && send?.gain) {
      try {
        const dRev = t.fxSends?.reverb ?? t.reverbVal ?? 0;
        const rawTarget = t.measureReverbSends[currentMeasureIdx] !== undefined ? t.measureReverbSends[currentMeasureIdx] : dRev;
        const rawPrev = t.measureReverbSends[prevMeasureIdx] !== undefined ? t.measureReverbSends[prevMeasureIdx] : dRev;
        const trans = t.measureReverbTransitions?.[currentMeasureIdx] || 'immediate';
        const disabled = Boolean(state.ecoConfig?.disableFx) || getEffectiveMuteState(tracks, t.id);
        const linearSendParam = resolveUnderlyingLinearAudioParam(send.gain) || send.gain;
        applyParamTransition(linearSendParam, computeAuxSendLinearGain(rawPrev, disabled), computeAuxSendLinearGain(rawTarget, disabled), trans, time, measureDurationSec);
      } catch (_) {}
    }
  });
}
