/**
 * audioVsyncPll.ts — Horloge Affine Verrouillée sur Quartz (`Linear Drift-Locked Clock`, < 130 L).
 * - Déballe le vrai `window.AudioContext` natif sous `standardized-audio-context` (`mode: 'hw'` actif sur Android).
 * - Échantillonne uniquement sur trame propre (`execNowMs - rafNowMs < 6 ms`) et borne la dérive à `±0.5 ms/s` (`500 ppm`).
 */
import { getTone } from '../../ToneLoader';
import { unwrapNativeAudioContext } from '../../utils/audio/unwrapNativeAudioContext';
import { getBluetoothVisualOffsetSec } from '../../utils/bluetoothLatencyStore';
import { recordPerfAudioGlitches, recordPerfPllSample } from '../../utils/perfTelemetryHud';
import { getLockedOutputLatencySec, getLockedVisualDelaySec } from '../visual-buffer/visualLatencyLock';

export interface VisualAudioClockSample {
  audibleSec: number;
  visualCtxSec: number;
  rawCtxSec: number;
  mode: 'hw' | 'qtz' | 'ema';
  pllErrMs: number;
}

const CLEAN_FRAME_MAX_LAG_MS = 6.0;
const SNAP_THRESHOLD_SEC = 0.25;
const MAX_DRIFT_RATE_PPM = 0.0005; // ±0.5 ms/s max
const MONOTONIC_JITTER_GUARD_SEC = 0.08;

let registeredAudioCtx: AudioContext | null = null;
let anchorInitialized = false, anchorAudioSec = 0, anchorPerfMs = 0;
let lastSeenRawCtxSec = -1, lastAudibleSec = -1, lastVisualCtxSec = 0, calibratedHwLagSec = -1;
let lastMode: 'hw' | 'qtz' | 'ema' = 'qtz', lastPllErrMs = 0, baselineGlitches = -1;

function resolveTrueNativeContext(explicitCtx?: AudioContext | null): AudioContext | null {
  const cand = explicitCtx ?? registeredAudioCtx ?? (() => {
    try { return getTone()?.context?.rawContext as AudioContext | undefined; } catch { return undefined; }
  })();
  return cand ? (unwrapNativeAudioContext(cand) ?? cand) : null;
}

function readPlayoutGlitches(ctx: AudioContext): number {
  const ev = (ctx as any)?.playoutStats?.fallbackFramesEvents;
  return typeof ev === 'number' && Number.isFinite(ev) ? ev : 0;
}

export function setVisualPllAudioContext(ctx: AudioContext | null): void { registeredAudioCtx = ctx; }
export function isVisualClockAnchored(): boolean { return anchorInitialized; }

export function resetVisualAudioPll(): void {
  anchorInitialized = false; anchorAudioSec = 0; anchorPerfMs = 0; calibratedHwLagSec = -1;
  lastSeenRawCtxSec = -1; lastAudibleSec = -1; lastPllErrMs = 0;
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
  const nowMs = typeof rafNowMs === 'number' && Number.isFinite(rafNowMs)
    ? rafNowMs : (typeof performance !== 'undefined' ? performance.now() : 0);
  if (!nativeCtx) return { audibleSec: 0, visualCtxSec: 0, rawCtxSec: 0, mode: 'qtz', pllErrMs: 0 };

  const samplePerfMs = typeof execNowMs === 'number' && Number.isFinite(execNowMs) ? execNowMs : nowMs;
  const rawCtxTime = nativeCtx.currentTime, totalG = readPlayoutGlitches(nativeCtx);
  if (baselineGlitches < 0) baselineGlitches = totalG;
  recordPerfAudioGlitches(Math.max(0, totalG - baselineGlitches));

  if (!anchorInitialized || Math.max(0, samplePerfMs - nowMs) < CLEAN_FRAME_MAX_LAG_MS) {
    let measSec = -1, detected: 'hw' | 'qtz' | 'ema' = 'qtz';
    if (typeof nativeCtx.getOutputTimestamp === 'function') {
      try {
        const ts = nativeCtx.getOutputTimestamp();
        const cTime = ts?.contextTime, pTime = ts?.performanceTime;
        if (typeof cTime === 'number' && typeof pTime === 'number' && cTime > 0 && pTime > 0 && Math.abs(samplePerfMs - pTime) < 500) {
          const tHw = cTime + (samplePerfMs - pTime) * 0.001;
          if (Math.abs(tHw - rawCtxTime) < 1.0) { measSec = Math.max(0, tHw); detected = 'hw'; calibratedHwLagSec = Math.max(0, rawCtxTime - measSec); }
        }
      } catch {}
    }
    if (measSec < 0) {
      if (!anchorInitialized || rawCtxTime > lastSeenRawCtxSec + 1e-6 || rawCtxTime < lastSeenRawCtxSec - 0.05) {
        lastSeenRawCtxSec = rawCtxTime;
        const fbLat = calibratedHwLagSec >= 0 ? calibratedHwLagSec : getLockedOutputLatencySec();
        measSec = Math.max(0, rawCtxTime - fbLat);
        detected = explicitCtx ? 'ema' : 'qtz';
      }
    } else lastSeenRawCtxSec = rawCtxTime;

    if (measSec >= 0) {
      lastMode = detected;
      const pred = anchorAudioSec + (samplePerfMs - anchorPerfMs) * 0.001, err = measSec - pred;
      if (!anchorInitialized || Math.abs(err) > SNAP_THRESHOLD_SEC) {
        anchorAudioSec = measSec; anchorPerfMs = samplePerfMs; anchorInitialized = true; lastPllErrMs = 0;
      } else {
        const maxC = MAX_DRIFT_RATE_PPM * Math.max(0.001, (samplePerfMs - anchorPerfMs) * 0.001);
        anchorAudioSec = pred + Math.max(-maxC, Math.min(maxC, err * 0.25));
        anchorPerfMs = samplePerfMs;
        lastPllErrMs = (anchorAudioSec - measSec) * 1000;
      }
    }
  }

  recordPerfPllSample(lastPllErrMs, lastMode);
  let audibleSec = Math.max(0, anchorAudioSec + (nowMs - anchorPerfMs) * 0.001 - getBluetoothVisualOffsetSec());
  if (enforceMonotonic && lastAudibleSec >= 0 && audibleSec < lastAudibleSec && lastAudibleSec - audibleSec < MONOTONIC_JITTER_GUARD_SEC) {
    audibleSec = lastAudibleSec;
  }
  lastAudibleSec = audibleSec;
  lastVisualCtxSec = audibleSec + getLockedVisualDelaySec();
  return { audibleSec, visualCtxSec: lastVisualCtxSec, rawCtxSec: rawCtxTime, mode: lastMode, pllErrMs: lastPllErrMs };
}

export function getVisualContextTimeSec(explicitCtx?: AudioContext | null): number {
  const nativeCtx = resolveTrueNativeContext(explicitCtx);
  if (!nativeCtx) return lastVisualCtxSec;
  if (anchorInitialized && typeof performance !== 'undefined') return sampleVisualAudioClock(performance.now(), nativeCtx, false).visualCtxSec;
  return nativeCtx.currentTime;
}
