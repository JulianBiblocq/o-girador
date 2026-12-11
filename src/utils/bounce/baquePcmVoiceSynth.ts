/**
 * baquePcmVoiceSynth.ts — Synthèse PCM directe des voix actives par blocs 4 096 frames
 * avec éviction immédiate et yields coopératifs (< 95 lignes utiles).
 */
import { computeOnePoleLowPassAlpha } from '../../audio/groove/strokeHumanizationDsp';
import { computeTimbalLpStageAlpha } from '../../audio/worklet/processor/workletVoiceBlockRenderer';
import { throwIfBounceAborted } from '../bounceAbortController';
import { dispatchBarulhoControl, dispatchBarulhoSpawn } from './baquePcmBarulhoOps';
import { applyPcmTrackSkinPhysics } from './baquePcmSkinPhysics';
import type { PcmActiveVoice, PcmHitEvent, PcmTrackEvent } from './baquePcmTypes';
import { advanceAndCompactVoices } from './baquePcmVoiceAdvance';
import { maybeYieldTimeSlice } from './offlineProgressHelper';

const SYNTH_CHUNK_FRAMES = 4096;

function spawnHitVoice(activeVoices: PcmActiveVoice[], evt: PcmHitEvent, sr: number): void {
  const holdFrames = Math.max(0, Math.round(evt.holdSec * sr));
  const endFrames = Math.max(1, Math.round(evt.expectedEndSec * sr));
  let midRelFrames = holdFrames;
  let relEndFrames = holdFrames;
  let linStep1 = 0;
  let expMul = 1;
  let linStep2 = -evt.peakGain / Math.max(1, endFrames - holdFrames);

  if (!evt.isFullBuffer) {
    const relFrames = Math.max(1, Math.round(evt.releaseSec * sr));
    const halfRel = Math.max(1, Math.round(relFrames * 0.5));
    const midGain = Math.max(0.0001, evt.peakGain * 0.35);
    midRelFrames = holdFrames + halfRel;
    relEndFrames = holdFrames + relFrames;
    linStep1 = (midGain - evt.peakGain) / halfRel;
    expMul = Math.pow(0.0001 / midGain, 1 / Math.max(1, relEndFrames - midRelFrames));
    linStep2 = -0.0001 / Math.max(1, endFrames - relEndFrames);
  }

  activeVoices.push({
    trackId: evt.trackId, instId: evt.instId, strokeSymbol: evt.strokeSymbol, playerIdx: evt.playerIdx,
    startFrame: evt.startFrame, isBarulho: false, originCoord: 0,
    sample: evt.sample, readPos: 0, readStep: Math.max(0.25, evt.playbackRate) * (evt.sample.sampleRate / sr),
    loopResume: 0, loopWrap: 0, gainL: evt.gainL, gainR: evt.gainR,
    elapsed: 0, holdFrames, midRelFrames, relEndFrames, endFrames,
    isFullBuffer: evt.isFullBuffer, peakGain: evt.peakGain, gain: evt.peakGain,
    linStep1, expMul, linStep2,
    rampFramesLeft: 0, rampDelta: 0, autoFreeAfterRamp: false,
    choking: false, chokeFramesLeft: 0, chokeMul: 1, chokeDelta: 0,
    duckFramesLeft: 0, duckMul: 1, duckTarget: 1, duckDelta: 0, isDucked: false,
    velAlpha: evt.velocityToneHz > 0 ? computeOnePoleLowPassAlpha(evt.velocityToneHz, sr) : 0,
    velL: 0, velR: 0,
    lpActive: false, lpAlpha: computeTimbalLpStageAlpha(sr), lpMix: 0, lpMixFramesLeft: 0, lpMixDelta: 0,
    lpL1: 0, lpL2: 0, lpR1: 0, lpR2: 0, finished: false,
  });
}

/** Synthétise tous les événements d'une piste dans `(trackL, trackR)` en complexité O(T) coopérative. */
export async function renderPcmTrackVoicesAsync(params: {
  events: readonly PcmTrackEvent[];
  trackL: Float32Array;
  trackR: Float32Array;
  nSamples: number;
  sampleRate: number;
  sliceRef: { value: number };
  signal?: AbortSignal;
  onChunkProgress?: (ratio: number) => void;
}): Promise<void> {
  const { events, trackL, trackR, nSamples, sampleRate, sliceRef, signal, onChunkProgress } = params;
  trackL.fill(0);
  trackR.fill(0);
  if (events.length === 0 || nSamples <= 0) return;

  const activeVoices: PcmActiveVoice[] = [];
  let evtIdx = 0;

  for (let chunkStart = 0; chunkStart < nSamples; chunkStart += SYNTH_CHUNK_FRAMES) {
    throwIfBounceAborted(signal);
    const chunkEnd = Math.min(nSamples, chunkStart + SYNTH_CHUNK_FRAMES);
    let cursor = chunkStart;

    while (evtIdx < events.length && events[evtIdx].startFrame < chunkEnd) {
      const evt = events[evtIdx++];
      const evtFrame = Math.max(cursor, evt.startFrame);
      if (evtFrame > cursor) {
        advanceAndCompactVoices(activeVoices, trackL, trackR, cursor, evtFrame);
        cursor = evtFrame;
      }
      if (evt.kind === 'hit') {
        if (!evt.skipVoiceGuard) {
          applyPcmTrackSkinPhysics(activeVoices, evt.instId, evt.strokeSymbol, evt.playerIdx, evtFrame, sampleRate);
        }
        spawnHitVoice(activeVoices, evt, sampleRate);
      } else if (evt.kind === 'barulho_spawn') {
        if (evt.instId === 'apito' && evt.symbol === 'B') {
          applyPcmTrackSkinPhysics(activeVoices, 'apito', 'L', evt.playerIdx, evtFrame, sampleRate);
        }
        dispatchBarulhoSpawn(activeVoices, evt, sampleRate);
      } else {
        dispatchBarulhoControl(activeVoices, evt, sampleRate);
      }
    }

    if (cursor < chunkEnd) {
      advanceAndCompactVoices(activeVoices, trackL, trackR, cursor, chunkEnd);
    }
    onChunkProgress?.(chunkEnd / nSamples);
    await maybeYieldTimeSlice(sliceRef, 32, signal);
  }
}
