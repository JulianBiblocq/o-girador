/**
 * audioVsyncPll.ts — Horloge Affine Verrouillée sur Quartz + Calibration à Chaud & Garde Anti-Gel `180 ms` (`< 130 L`).
 */
import { getTone } from '../../ToneLoader';
import { unwrapNativeAudioContext } from '../../utils/audio/unwrapNativeAudioContext';
import { getBluetoothVisualOffsetSec } from '../../utils/bluetoothLatencyStore';
import { recordPerfAudioGlitches, recordPerfPllSample } from '../../utils/perfTelemetryHud';
import { getLockedOutputLatencySec, getLockedVisualDelaySec, recheckVisualOutputLatencyIfCold } from '../visual-buffer/visualLatencyLock';

export interface VisualAudioClockSample {
  audibleSec: number; visualCtxSec: number; rawCtxSec: number;
  mode: 'hw' | 'qtz' | 'ema'; pllErrMs: number; isAudioAdvancing: boolean;
}

const CLEAN_FRAME_MAX_LAG_MS = 6.0, SNAP_THRESHOLD_SEC = 0.25, MAX_DRIFT_RATE_PPM = 0.0005;
const MONOTONIC_JITTER_GUARD_SEC = 0.08, AUDIO_STALL_TIMEOUT_MS = 180.0, STARTUP_GRACE_MS = 220.0;

let registeredAudioCtx: AudioContext | null = null;
let anchorInitialized = false, anchorAudioSec = 0, anchorPerfMs = 0;
let lastSeenRawCtxSec = -1, lastAudibleSec = -1, lastVisualCtxSec = 0, calibratedHwLagSec = -1;
let lastObservedRawSec = -1, lastRawAdvancePerfMs = -1, pllResetPerfMs = -1, lastIsAdvancing = false;
let lastMode: 'hw' | 'qtz' | 'ema' = 'qtz', lastPllErrMs = 0, baselineGlitches = -1;

function resolveTrueNativeContext(explicitCtx?: AudioContext | null): AudioContext | null {
  const cand = explicitCtx ?? registeredAudioCtx ?? (() => {
    try { return getTone()?.context?.rawContext as AudioContext | undefined; } catch { return undefined; }
  })();
  return cand ? (unwrapNativeAudioContext(cand) ?? cand) : null;
}

const readPlayoutGlitches = (ctx: AudioContext): number => {
  const ev = (ctx as any)?.playoutStats?.fallbackFramesEvents;
  return typeof ev === 'number' && Number.isFinite(ev) ? ev : 0;
};

export function setVisualPllAudioContext(ctx: AudioContext | null): void { registeredAudioCtx = ctx; }
export function isVisualClockAnchored(): boolean { return anchorInitialized; }
export function isVisualClockAdvancing(): boolean { return lastIsAdvancing; }

export function resetVisualAudioPll(): void {
  anchorInitialized = false; anchorAudioSec = 0; anchorPerfMs = 0; calibratedHwLagSec = -1;
  lastSeenRawCtxSec = -1; lastAudibleSec = -1; lastPllErrMs = 0;
  lastObservedRawSec = -1; lastRawAdvancePerfMs = -1; pllResetPerfMs = -1; lastIsAdvancing = false;
  const nCtx = resolveTrueNativeContext();
  baselineGlitches = nCtx ? readPlayoutGlitches(nCtx) : -1;
}

export function audioSecToPerfMs(targetAudibleSec: number): number {
  if (!anchorInitialized) return typeof performance !== 'undefined' ? performance.now() : 0;
  return anchorPerfMs + (targetAudibleSec + getBluetoothVisualOffsetSec() - anchorAudioSec) * 1000;
}

export function sampleVisualAudioClock(
  rafNowMs?: number, explicitCtx?: AudioContext | null, enforceMonotonic = true, execNowMs?: number
): VisualAudioClockSample {
  const nativeCtx = resolveTrueNativeContext(explicitCtx);
  const nowMs = typeof rafNowMs === 'number' && Number.isFinite(rafNowMs) ? rafNowMs : (typeof performance !== 'undefined' ? performance.now() : 0);
  if (!nativeCtx) { lastIsAdvancing = false; return { audibleSec: 0, visualCtxSec: 0, rawCtxSec: 0, mode: 'qtz', pllErrMs: 0, isAudioAdvancing: false }; }

  const samplePerfMs = typeof execNowMs === 'number' && Number.isFinite(execNowMs) ? execNowMs : nowMs;
  const rawCtxTime = nativeCtx.currentTime, totalG = readPlayoutGlitches(nativeCtx);
  if (baselineGlitches < 0) baselineGlitches = totalG;
  recordPerfAudioGlitches(Math.max(0, totalG - baselineGlitches));

  const rawState = (nativeCtx as any).state;
  if ((rawState !== undefined && rawState !== 'running') || !(rawCtxTime > 0)) {
    lastIsAdvancing = false; lastPllErrMs = 0; recordPerfPllSample(0, lastMode);
    const frozen = anchorInitialized && lastAudibleSec >= 0 ? lastAudibleSec : 0;
    if (anchorInitialized) { anchorAudioSec = frozen + getBluetoothVisualOffsetSec(); anchorPerfMs = nowMs; lastAudibleSec = frozen; }
    lastVisualCtxSec = frozen + getLockedVisualDelaySec();
    return { audibleSec: frozen, visualCtxSec: lastVisualCtxSec, rawCtxSec: Math.max(0, rawCtxTime), mode: lastMode, pllErrMs: 0, isAudioAdvancing: false };
  }

  const latChanged = recheckVisualOutputLatencyIfCold(nativeCtx);
  if (pllResetPerfMs < 0 || samplePerfMs < pllResetPerfMs) pllResetPerfMs = samplePerfMs;
  const rawAdvancedNow = lastObservedRawSec < 0 || Math.abs(rawCtxTime - lastObservedRawSec) > 1e-6;
  if (rawAdvancedNow) { lastObservedRawSec = rawCtxTime; lastRawAdvancePerfMs = samplePerfMs; }

  const isAudioAdvancing = Boolean(samplePerfMs - lastRawAdvancePerfMs <= AUDIO_STALL_TIMEOUT_MS || samplePerfMs - pllResetPerfMs <= STARTUP_GRACE_MS);
  lastIsAdvancing = isAudioAdvancing;

  if (!isAudioAdvancing) {
    lastPllErrMs = 0; recordPerfPllSample(0, lastMode);
    const btOff = getBluetoothVisualOffsetSec(), fbLat = calibratedHwLagSec >= 0 ? calibratedHwLagSec : getLockedOutputLatencySec();
    const frozenAudible = lastAudibleSec >= 0 ? lastAudibleSec : Math.max(0, rawCtxTime - fbLat - btOff);
    anchorAudioSec = frozenAudible + btOff; anchorPerfMs = nowMs;
    lastAudibleSec = frozenAudible; lastVisualCtxSec = frozenAudible + getLockedVisualDelaySec();
    return { audibleSec: frozenAudible, visualCtxSec: lastVisualCtxSec, rawCtxSec: rawCtxTime, mode: lastMode, pllErrMs: 0, isAudioAdvancing: false };
  }

  const wasHwUncalibrated = calibratedHwLagSec < 0;
  if ((!anchorInitialized || latChanged || rawAdvancedNow) && (!anchorInitialized || latChanged || Math.max(0, samplePerfMs - nowMs) < CLEAN_FRAME_MAX_LAG_MS)) {
    let measSec = -1, detected: 'hw' | 'qtz' | 'ema' = 'qtz';
    if (typeof nativeCtx.getOutputTimestamp === 'function') {
      try {
        const ts = nativeCtx.getOutputTimestamp(), cTime = ts?.contextTime, pTime = ts?.performanceTime;
        if (typeof cTime === 'number' && typeof pTime === 'number' && cTime > 0 && pTime > 0 && Math.abs(samplePerfMs - pTime) < 500) {
          const tHw = cTime + (samplePerfMs - pTime) * 0.001, maxHwDiff = rawCtxTime <= 0.05 ? 0.25 : 1.0;
          if (Math.abs(tHw - rawCtxTime) < maxHwDiff) {
            measSec = Math.max(0, tHw); detected = 'hw';
            if (rawCtxTime > 0.05) calibratedHwLagSec = Math.max(0, rawCtxTime - measSec);
          }
        }
      } catch {}
    }
    if (measSec < 0 && (!anchorInitialized || latChanged || rawCtxTime > lastSeenRawCtxSec + 1e-6 || rawCtxTime < lastSeenRawCtxSec - 0.05)) {
      measSec = Math.max(0, rawCtxTime - (calibratedHwLagSec >= 0 ? calibratedHwLagSec : getLockedOutputLatencySec()));
      detected = explicitCtx ? 'ema' : 'qtz';
    }
    lastSeenRawCtxSec = rawCtxTime;
    if (measSec >= 0) {
      lastMode = detected;
      const pred = anchorAudioSec + (samplePerfMs - anchorPerfMs) * 0.001, err = measSec - pred;
      const forceWarmSnap = latChanged || (wasHwUncalibrated && calibratedHwLagSec >= 0 && Math.abs(err) > 0.015);
      if (!anchorInitialized || forceWarmSnap || Math.abs(err) > SNAP_THRESHOLD_SEC) {
        anchorAudioSec = measSec; anchorPerfMs = samplePerfMs; anchorInitialized = true; lastPllErrMs = 0;
      } else {
        const maxC = MAX_DRIFT_RATE_PPM * Math.max(0.001, (samplePerfMs - anchorPerfMs) * 0.001);
        anchorAudioSec = pred + Math.max(-maxC, Math.min(maxC, err * 0.25));
        anchorPerfMs = samplePerfMs; lastPllErrMs = (anchorAudioSec - measSec) * 1000;
      }
    }
  }

  recordPerfPllSample(lastPllErrMs, lastMode);
  let audibleSec = Math.max(0, anchorAudioSec + (nowMs - anchorPerfMs) * 0.001 - getBluetoothVisualOffsetSec());
  if (enforceMonotonic && lastAudibleSec >= 0 && audibleSec < lastAudibleSec && lastAudibleSec - audibleSec < MONOTONIC_JITTER_GUARD_SEC) audibleSec = lastAudibleSec;
  lastAudibleSec = audibleSec; lastVisualCtxSec = audibleSec + getLockedVisualDelaySec();
  return { audibleSec, visualCtxSec: lastVisualCtxSec, rawCtxSec: rawCtxTime, mode: lastMode, pllErrMs: lastPllErrMs, isAudioAdvancing: true };
}

export function getVisualContextTimeSec(explicitCtx?: AudioContext | null): number {
  const nativeCtx = resolveTrueNativeContext(explicitCtx);
  if (!nativeCtx) return lastVisualCtxSec;
  return anchorInitialized && typeof performance !== 'undefined' ? sampleVisualAudioClock(performance.now(), nativeCtx, false).visualCtxSec : nativeCtx.currentTime;
}
