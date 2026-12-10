/**
 * rodaToadaPreRollHelpers.ts — Détection pure d'anacrouse vocale sur `targetMeasure`
 * et calcul du ratio temporel du dernier cycle de précompte pour la couronne `Toada`.
 */
import type { VisualTimelineCursor } from '../../audio/clock/measureTimeline';
import { instrumentsConfig } from '../../data';
import { isToadaBus } from '../../stores/useSequencerStore';
import type { InstrumentConfig, TrackGroup } from '../../types';
import { getMeasureDurationSec } from '../../utils/meterTiming';
import { resolveActiveBeatResolutions } from '../../utils/rodaTimeSigGeometry';
import type { LivePlaybackState } from './circleSequencerTypes';
import { resolvePatternForMeasure } from './measurePatternHelpers';
import { computeVoicePatternStepOffset } from './voiceMultiMeasureHelpers';

function isPreRollValActive(val: unknown): boolean {
  return val !== 0 && val !== '0' && val !== '' && val !== undefined && val !== null && val !== '-';
}

function hasAnacrusisStepsAfterBeatOne(
  preRollActiveSteps: readonly unknown[] | undefined,
  stepsInFirstBeat: number
): boolean {
  if (!Array.isArray(preRollActiveSteps) || preRollActiveSteps.length === 0) return false;
  const startIdx = Math.max(1, stepsInFirstBeat);
  for (let i = startIdx; i < preRollActiveSteps.length; i++) {
    if (isPreRollValActive(preRollActiveSteps[i])) return true;
  }
  return false;
}

export function resolveVocalTrackPair(
  track: TrackGroup,
  inst: InstrumentConfig,
  rawTracks: TrackGroup[]
): { pux: TrackGroup | undefined; coro: TrackGroup | undefined } {
  const isToada = isToadaBus(track);
  return {
    pux: isToada
      ? rawTracks.find((t) => instrumentsConfig[t.instrumentIdx]?.id === 'puxador')
      : (inst.id !== 'coro' ? track : undefined),
    coro: isToada
      ? rawTracks.find((t) => instrumentsConfig[t.instrumentIdx]?.id === 'coro')
      : (inst.id === 'coro' ? track : undefined),
  };
}

export function hasTargetMeasureVocalAnacrusis(params: {
  track: TrackGroup;
  inst: InstrumentConfig;
  rawTracks: TrackGroup[];
  targetMeasureIdx: number;
  timeSig: string;
  soloId: number | null;
}): boolean {
  const { track, inst, rawTracks, targetMeasureIdx, timeSig, soloId } = params;
  if (targetMeasureIdx < 0) return false;

  const { pux, coro } = resolveVocalTrackPair(track, inst, rawTracks);
  const puxPat = resolvePatternForMeasure(pux, targetMeasureIdx, soloId);
  const coroPat = resolvePatternForMeasure(coro, targetMeasureIdx, soloId);
  if (!puxPat && !coroPat) return false;

  const beatRes = resolveActiveBeatResolutions(timeSig, puxPat || coroPat);
  const stepCount = beatRes.reduce((acc, v) => acc + v, 0);
  const stepsInFirstBeat = beatRes[0] || 4;

  const puxOffset = computeVoicePatternStepOffset(pux, puxPat, targetMeasureIdx, stepCount, soloId);
  const coroOffset = computeVoicePatternStepOffset(coro, coroPat, targetMeasureIdx, stepCount, soloId);

  const puxHasAnac = Boolean(
    puxPat && puxOffset === 0 && hasAnacrusisStepsAfterBeatOne(puxPat.preRollActiveSteps, stepsInFirstBeat)
  );
  const coroHasAnac = Boolean(
    coroPat && coroOffset === 0 && hasAnacrusisStepsAfterBeatOne(coroPat.preRollActiveSteps, stepsInFirstBeat)
  );
  return puxHasAnac || coroHasAnac;
}

export function hasAnyVisibleVocalAnacrusis(
  visibleTracks: TrackGroup[],
  rawTracks: TrackGroup[],
  targetMeasureIdx: number,
  timeSig: string,
  soloId: number | null
): boolean {
  for (let i = 0; i < visibleTracks.length; i++) {
    const track = visibleTracks[i];
    const inst = instrumentsConfig[track.instrumentIdx];
    if (!inst || (!isToadaBus(track) && inst.type !== 'voice')) continue;
    if (hasTargetMeasureVocalAnacrusis({ track, inst, rawTracks, targetMeasureIdx, timeSig, soloId })) {
      return true;
    }
  }
  return false;
}

export function computePreRollVoiceRatio(params: {
  isPreRollNow: boolean;
  cursor: VisualTimelineCursor | null | undefined;
  live: LivePlaybackState | null | undefined;
  audibleSec: number;
  timeSig: string;
  bpm: number;
}): { isLastPreRollBar: boolean; ratio: number } {
  const { isPreRollNow, cursor, live, audibleSec, timeSig, bpm } = params;
  if (!isPreRollNow) return { isLastPreRollBar: false, ratio: -1 };

  if (
    cursor?.valid &&
    cursor.isPreRoll &&
    typeof cursor.endAudioSec === 'number' &&
    typeof cursor.startAudioSec === 'number' &&
    cursor.endAudioSec > cursor.startAudioSec
  ) {
    const barDurSec = Math.max(0.05, getMeasureDurationSec(timeSig || '4/4', bpm || 100));
    const remainingSec = cursor.endAudioSec - audibleSec;
    if (remainingSec > barDurSec + 1e-3) {
      return { isLastPreRollBar: false, ratio: -1 };
    }
    const ratio = Math.max(0, Math.min(0.999999, 1 - remainingSec / barDurSec));
    return { isLastPreRollBar: true, ratio };
  }

  if (live?.isPreRoll) {
    const totalBars = Math.max(1, Number((live as any).preRollTotalMeasures) || 1);
    const curBar = Math.max(0, Number((live as any).preRollMeasureIndex) || 0);
    if (curBar < totalBars - 1) return { isLastPreRollBar: false, ratio: -1 };
    const ratio = typeof live.ratio === 'number' && Number.isFinite(live.ratio)
      ? Math.max(0, Math.min(0.999999, live.ratio))
      : 0;
    return { isLastPreRollBar: true, ratio };
  }

  return { isLastPreRollBar: false, ratio: -1 };
}
