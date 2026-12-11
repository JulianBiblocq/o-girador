/**
 * baquePcmTrackStripDsp.ts — Tranche de console PCM par piste (Polarité Ø, départs Aux pré-EQ,
 * Coupe-Bas + EQ 3 bandes avec `eqLow` en série, Panoramique W3C & Fader) et Sous-Bus Spectral (< 140 lignes utiles).
 */
import { BUTTERWORTH_Q, resolveLowCutTargetHz } from '../../audio/effects/lowCutTarget';
import { computeEffectiveAuxSendLinearGain, computePostBusCascadeLinearGain } from '../../audio/effects/postBusSendRouter';
import type { SpectralBiquadSpec } from '../../audio/effects/rodaSpectralBreathingSolver';
import { isNeutralDefaultSectionPlayers, isSectionEnsembleEligible } from '../../constants/sectionEnsembleLimits';
import { instrumentsConfig } from '../../data';
import { applyMonoCompatiblePan } from '../audio/monoCompatiblePan';
import { CONSOLE_HEADROOM_GAIN, faderPositionToDb, faderPositionToGain } from '../audioMath';
import { isAutomationBypassed } from '../automationBypassHelper';
import { hasActiveTrackAutomation } from '../automationDetectHelper';
import { computeWebAudioBiquad, processBiquadInPlace } from '../baqueBounceBusInsertDsp';
import type { OfflineTrackRouting } from '../baqueBounceBusStems';
import type { BaqueCycleTimingResult } from '../baqueBounceTiming';
import { sendPctToLinear } from './offlineAuxSendsHelper';

function computeTrackLinearGain(allTracks: any[], track: any, posOverride?: number, panValOverride?: number): number {
  const rawDb = faderPositionToDb(posOverride !== undefined ? posOverride : (track.volumeVal ?? 75));
  if (!Number.isFinite(rawDb) || rawDb <= -90) return 0;
  const { panCompensationDb } = applyMonoCompatiblePan(panValOverride ?? track.panVal ?? track.pan ?? 0);
  return Math.pow(10, Math.min(12, rawDb + panCompensationDb) / 20);
}

function accumulateAuxSends(params: {
  trackL: Float32Array; trackR: Float32Array; revSendL: Float32Array; revSendR: Float32Array;
  distSendL: Float32Array; distSendR: Float32Array; track: any; allTracks: any[];
  timing: BaqueCycleTimingResult; sr: number; nSamples: number; disableFx: boolean; globalBypass: any;
}): void {
  const { trackL, trackR, revSendL, revSendR, distSendL, distSendR, track, allTracks, timing, sr, nSamples, disableFx, globalBypass } = params;
  if (disableFx) return;

  const hasRevAuto = !isAutomationBypassed(track, 'reverb', globalBypass) &&
    hasActiveTrackAutomation(track, 'reverb') && Boolean(track.measureReverbSends?.length);
  const revBase = computeEffectiveAuxSendLinearGain(allTracks, track.id, 'reverb', false);
  const distBase = computeEffectiveAuxSendLinearGain(allTracks, track.id, 'distortion', false);

  if (hasRevAuto) {
    const cascade = faderPositionToGain(track.volumeVal ?? 75) * computePostBusCascadeLinearGain(allTracks, track.id);
    for (let m = 0; m < timing.totalMeasures; m++) {
      const f0 = m === 0 ? 0 : Math.min(nSamples, Math.round(timing.measureStartsSec[m] * sr));
      const f1 = m + 1 < timing.totalMeasures ? Math.min(nSamples, Math.round(timing.measureStartsSec[m + 1] * sr)) : nSamples;
      const g = cascade * sendPctToLinear(track.measureReverbSends[m] ?? (track.fxSends?.reverb ?? track.reverbVal ?? 0));
      if (g > 1e-6) {
        for (let i = f0; i < f1; i++) { revSendL[i] += trackL[i] * g; revSendR[i] += trackR[i] * g; }
      }
    }
  } else if (revBase > 1e-6) {
    for (let i = 0; i < nSamples; i++) { revSendL[i] += trackL[i] * revBase; revSendR[i] += trackR[i] * revBase; }
  }

  if (distBase > 1e-6) {
    for (let i = 0; i < nSamples; i++) { distSendL[i] += trackL[i] * distBase; distSendR[i] += trackR[i] * distBase; }
  }
}

/** Applique la tranche complète de la piste sur `(trackL, trackR)` et somme dans `(subBusL, subBusR)`. */
export function processPcmTrackStripIntoSubBus(params: {
  trackL: Float32Array;
  trackR: Float32Array;
  subBusL: Float32Array;
  subBusR: Float32Array;
  revSendL: Float32Array;
  revSendR: Float32Array;
  distSendL: Float32Array;
  distSendR: Float32Array;
  track: any;
  allTracks: any[];
  route: OfflineTrackRouting;
  timing: BaqueCycleTimingResult;
  sr: number;
  nSamples: number;
  disableEq: boolean;
  disableFx: boolean;
  globalBypass: any;
  effectiveVolumePos: number;
}): void {
  const { trackL, trackR, subBusL, subBusR, track, allTracks, route, timing, sr, nSamples, disableEq, globalBypass, effectiveVolumePos } = params;
  const inGain = CONSOLE_HEADROOM_GAIN * route.sign;
  for (let i = 0; i < nSamples; i++) {
    trackL[i] *= inGain;
    trackR[i] *= inGain;
  }

  accumulateAuxSends({ ...params, trackL, trackR });

  // Insert EQ piste en série : lowCut -> eqLow -> eqMid -> eqHigh
  const lowCutHz = resolveLowCutTargetHz(track, disableEq);
  const lowCutC = computeWebAudioBiquad('highpass', lowCutHz, BUTTERWORTH_Q, 0, sr);
  processBiquadInPlace(trackL, lowCutC);
  processBiquadInPlace(trackR, lowCutC);

  const eq = track.eqBands;
  if (!disableEq && eq) {
    if (Math.abs(eq.low?.g ?? 0) > 0.01) {
      const c = computeWebAudioBiquad('lowshelf', eq.low?.f ?? 100, 1, eq.low?.g ?? 0, sr);
      processBiquadInPlace(trackL, c);
      processBiquadInPlace(trackR, c);
    }
    if (Math.abs(eq.mid?.g ?? 0) > 0.01) {
      const q = eq.mid?.q === 'narrow' ? 2.5 : BUTTERWORTH_Q;
      const c = computeWebAudioBiquad('peaking', eq.mid?.f ?? 1000, q, eq.mid?.g ?? 0, sr);
      processBiquadInPlace(trackL, c);
      processBiquadInPlace(trackR, c);
    }
    if (Math.abs(eq.high?.g ?? 0) > 0.01) {
      const c = computeWebAudioBiquad('highshelf', eq.high?.f ?? 8000, 1, eq.high?.g ?? 0, sr);
      processBiquadInPlace(trackL, c);
      processBiquadInPlace(trackR, c);
    }
  }

  const inst = instrumentsConfig[track.instrumentIdx];
  const hasPanAuto = !isAutomationBypassed(track, 'pan', globalBypass) && hasActiveTrackAutomation(track, 'pan') && Boolean(track.measurePans?.length);
  const hasVolAuto = !isAutomationBypassed(track, 'volume', globalBypass) && hasActiveTrackAutomation(track, 'volume') && Boolean(track.measureVols?.length);
  const hasSectionSpatial = !isNeutralDefaultSectionPlayers(track.sectionPlayers) && isSectionEnsembleEligible(inst?.id ?? '', inst?.type);
  const effPanVal = hasSectionSpatial && !hasPanAuto ? 0 : (track.panVal ?? track.pan ?? 0);
  const basePan = track.panVal ?? track.pan ?? 0;
  const parentScale = (track.volumeVal ?? 75) > 0
    ? faderPositionToGain(effectiveVolumePos) / Math.max(0.0001, faderPositionToGain(track.volumeVal ?? 75))
    : 1;

  if (!hasPanAuto && !hasVolAuto) {
    const faderGain = computeTrackLinearGain(allTracks, { ...track, volumeVal: effectiveVolumePos }, undefined, effPanVal) * route.stemScale;
    sumStereoPanRange(trackL, trackR, subBusL, subBusR, 0, nSamples, effPanVal, faderGain);
    return;
  }

  for (let m = 0; m < timing.totalMeasures; m++) {
    const f0 = m === 0 ? 0 : Math.min(nSamples, Math.round(timing.measureStartsSec[m] * sr));
    const f1 = m + 1 < timing.totalMeasures ? Math.min(nSamples, Math.round(timing.measureStartsSec[m + 1] * sr)) : nSamples;
    const panVal = hasPanAuto ? (track.measurePans[m] ?? basePan) : effPanVal;
    const faderGain = hasVolAuto
      ? computeTrackLinearGain(allTracks, track, track.measureVols[m] ?? (track.volumeVal ?? 75), effPanVal) * parentScale * route.stemScale
      : computeTrackLinearGain(allTracks, { ...track, volumeVal: effectiveVolumePos }, undefined, effPanVal) * route.stemScale;
    sumStereoPanRange(trackL, trackR, subBusL, subBusR, f0, f1, panVal, faderGain);
  }
}

function sumStereoPanRange(
  srcL: Float32Array, srcR: Float32Array, dstL: Float32Array, dstR: Float32Array,
  from: number, to: number, rawPan: number, gain: number
): void {
  if (gain <= 1e-7) return;
  const p = Math.max(-1, Math.min(1, applyMonoCompatiblePan(rawPan).acousticPan));
  const x = p <= 0 ? p + 1 : p;
  const gL = Math.cos((x * Math.PI) / 2);
  const gR = Math.sin((x * Math.PI) / 2);
  if (p <= 0) {
    for (let i = from; i < to; i++) {
      dstL[i] += (srcL[i] + srcR[i] * gL) * gain;
      dstR[i] += srcR[i] * gR * gain;
    }
  } else {
    for (let i = from; i < to; i++) {
      dstL[i] += srcL[i] * gL * gain;
      dstR[i] += (srcR[i] + srcL[i] * gR) * gain;
    }
  }
}

/** Applique en place les filtres Biquad W3C du sous-bus spectral Roda sur `(subBusL, subBusR)`. */
export function applyRodaSpectralSubBusInPlace(
  subBusL: Float32Array,
  subBusR: Float32Array,
  sr: number,
  specs: readonly SpectralBiquadSpec[] | undefined
): void {
  if (!specs || specs.length === 0) return;
  for (let i = 0; i < specs.length; i++) {
    const sp = specs[i];
    if (Math.abs(sp.gainDb) <= 1e-4) continue;
    const c = computeWebAudioBiquad(sp.type, sp.frequencyHz, sp.q, sp.gainDb, sr);
    processBiquadInPlace(subBusL, c);
    processBiquadInPlace(subBusR, c);
  }
}
