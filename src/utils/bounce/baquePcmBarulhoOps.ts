/**
 * baquePcmBarulhoOps.ts — Interpolation cubique Hermite 4 points (avec repli linéaire aux bords)
 * et machine à états Barulho sans couture (`B` / `b` / `/` / `.`) en PCM pur (< 120 lignes utiles).
 */
import {
  APITO_NATURAL_STOP_FADE_SEC,
  APITO_SAFETY_CHOKE_SEC,
} from '../../audio/barulho/apitoBreathCutPlanner';
import {
  BARULHO_LEGATO_VEL_RAMP_SEC,
  BARULHO_RETRIGGER_CHOKE_SEC,
} from '../../audio/barulho/barulhoRampPlanner';
import {
  BARULHO_PARTNER_ATTACK_RAMP_SEC,
  computeBarulhoDecorrelatedReadFrame,
} from '../../audio/spatial/sectionBarulhoPhaseHelper';
import { computeBarulhoSoftEntryFrame } from '../../audio/worklet/processor/workletEventFlags';
import { computeTimbalLpStageAlpha } from '../../audio/worklet/processor/workletVoiceBlockRenderer';
import { isInterMeasureSustainedBarulhoCoord } from '../baqueBounceBarulhoHelpers';
import { chokePcmVoice } from './baquePcmSkinPhysics';
import type {
  PcmActiveVoice,
  PcmBarulhoControlEvent,
  PcmBarulhoSpawnEvent,
} from './baquePcmTypes';

/** Interpolation cubique Hermite 4 points avec bouclage C1 et repli linéaire aux bornes. */
export function sampleHermite4(
  pcm: Float32Array,
  pos: number,
  loopResume: number,
  loopWrap: number
): number {
  const len = pcm.length;
  if (len === 0) return 0;
  if (pos <= 0) return pcm[0];
  if (pos >= len - 1) return pcm[len - 1];

  const i = pos | 0;
  const t = pos - i;
  if (i >= 1 && i + 2 < len) {
    const y0 = pcm[i - 1];
    const y1 = pcm[i];
    const y2 = pcm[i + 1];
    const y3 = pcm[i + 2];
    const c1 = 0.5 * (y2 - y0);
    const c2 = y0 - 2.5 * y1 + 2 * y2 - 0.5 * y3;
    const c3 = 0.5 * (y3 - y0) + 1.5 * (y1 - y2);
    return ((c3 * t + c2) * t + c1) * t + y1;
  }

  if (loopWrap > loopResume && i >= loopResume && i < loopWrap) {
    const span = loopWrap - loopResume;
    const idx0 = i > loopResume ? i - 1 : loopWrap - 1;
    const idx2 = i + 1 < loopWrap ? i + 1 : loopResume;
    const idx3 = loopResume + ((i + 2 - loopResume) % span);
    const y0 = pcm[idx0];
    const y1 = pcm[i];
    const y2 = pcm[idx2];
    const y3 = pcm[idx3];
    const c1 = 0.5 * (y2 - y0);
    const c2 = y0 - 2.5 * y1 + 2 * y2 - 0.5 * y3;
    const c3 = 0.5 * (y3 - y0) + 1.5 * (y1 - y2);
    return ((c3 * t + c2) * t + c1) * t + y1;
  }

  return pcm[i] + t * (pcm[i + 1] - pcm[i]);
}

/** Déclenche ou prolonge en legato une voix Barulho (`B` ou `b`). */
export function dispatchBarulhoSpawn(
  activeVoices: PcmActiveVoice[],
  evt: PcmBarulhoSpawnEvent,
  sr: number
): void {
  const existing = activeVoices.find(
    (v) => !v.finished && v.isBarulho && !v.choking && v.playerIdx === evt.playerIdx
  );
  const reg = evt.baked.region;
  const sample = evt.baked.sample;
  const hasLoop = reg.loopWrapFrame > reg.loopResumeFrame;

  if (evt.symbol === 'b') {
    if (existing) {
      const rampFrames = Math.max(1, Math.round(evt.rampSec * sr));
      existing.autoFreeAfterRamp = false;
      existing.rampFramesLeft = rampFrames;
      existing.rampDelta = (evt.targetGain - existing.gain) / rampFrames;
      return;
    }
    const entryFrame = evt.playerIdx > 0 && hasLoop
      ? computeBarulhoDecorrelatedReadFrame(evt.playerIdx, reg.loopResumeFrame, reg.loopWrapFrame, sample.sampleRate)
      : computeBarulhoSoftEntryFrame(evt.trackId, reg.bodyStartFrame, reg.loopResumeFrame, reg.loopWrapFrame, reg.softEntryFrame);
    const rampFrames = Math.max(1, Math.round(evt.rampSec * sr));
    activeVoices.push(createBarulhoVoice(evt, entryFrame, 0, rampFrames, evt.targetGain / rampFrames, sr));
    return;
  }

  if (existing && !existing.autoFreeAfterRamp && isInterMeasureSustainedBarulhoCoord(existing.originCoord, evt.originCoord)) {
    existing.originCoord = evt.originCoord;
    const rampFrames = Math.max(1, Math.round(BARULHO_LEGATO_VEL_RAMP_SEC * sr));
    existing.rampFramesLeft = rampFrames;
    existing.rampDelta = (evt.targetGain - existing.gain) / rampFrames;
    return;
  }
  if (existing) {
    const chokeSec = evt.instId === 'apito' ? APITO_SAFETY_CHOKE_SEC : BARULHO_RETRIGGER_CHOKE_SEC;
    chokePcmVoice(existing, Math.round(chokeSec * sr));
  }

  const decorrelIdx = evt.playerIdx > 0 ? evt.playerIdx : evt.partnerRank;
  if (decorrelIdx > 0 && hasLoop) {
    const entryFrame = computeBarulhoDecorrelatedReadFrame(decorrelIdx, reg.loopResumeFrame, reg.loopWrapFrame, sample.sampleRate);
    const rampFrames = Math.max(1, Math.round(BARULHO_PARTNER_ATTACK_RAMP_SEC * sr));
    activeVoices.push(createBarulhoVoice(evt, entryFrame, 0, rampFrames, evt.targetGain / rampFrames, sr));
  } else {
    activeVoices.push(createBarulhoVoice(evt, 0, evt.targetGain, 0, 0, sr));
  }
}

/** Applique les symboles de contrôle Barulho (`/` fade-out ou `.` arrêt franc). */
export function dispatchBarulhoControl(
  activeVoices: PcmActiveVoice[],
  evt: PcmBarulhoControlEvent,
  sr: number
): void {
  for (let i = 0; i < activeVoices.length; i++) {
    const v = activeVoices[i];
    if (v.finished || !v.isBarulho || v.choking) continue;
    if (evt.symbol === '.') {
      const stopSec = v.autoFreeAfterRamp && v.gain <= 0.0005
        ? 0.002
        : (v.instId === 'apito' ? APITO_NATURAL_STOP_FADE_SEC : evt.rampSec);
      chokePcmVoice(v, Math.round(stopSec * sr));
    } else {
      v.originCoord = 0;
      const rampFrames = Math.max(1, Math.round(evt.rampSec * sr));
      v.autoFreeAfterRamp = true;
      v.rampFramesLeft = rampFrames;
      v.rampDelta = -v.gain / rampFrames;
    }
  }
}

function createBarulhoVoice(
  evt: PcmBarulhoSpawnEvent,
  entryFrame: number,
  initialGain: number,
  rampFramesLeft: number,
  rampDelta: number,
  sr: number
): PcmActiveVoice {
  const reg = evt.baked.region;
  const sample = evt.baked.sample;
  return {
    trackId: evt.trackId, instId: evt.instId, strokeSymbol: evt.symbol, playerIdx: evt.playerIdx,
    startFrame: evt.startFrame, isBarulho: true, originCoord: evt.originCoord,
    sample, readPos: entryFrame, readStep: Math.max(0.25, evt.playbackRate) * (sample.sampleRate / sr),
    loopResume: reg.loopResumeFrame, loopWrap: reg.loopWrapFrame,
    gainL: evt.gainL, gainR: evt.gainR,
    elapsed: 0, holdFrames: 0, midRelFrames: 0, relEndFrames: 0, endFrames: 0,
    isFullBuffer: false, peakGain: evt.targetGain, gain: initialGain,
    linStep1: 0, expMul: 1, linStep2: 0,
    rampFramesLeft, rampDelta, autoFreeAfterRamp: false,
    choking: false, chokeFramesLeft: 0, chokeMul: 1, chokeDelta: 0,
    duckFramesLeft: 0, duckMul: 1, duckTarget: 1, duckDelta: 0, isDucked: false,
    velAlpha: 0, velL: 0, velR: 0,
    lpActive: false, lpAlpha: computeTimbalLpStageAlpha(sr), lpMix: 0, lpMixFramesLeft: 0, lpMixDelta: 0,
    lpL1: 0, lpL2: 0, lpR1: 0, lpR2: 0, finished: false,
  };
}
