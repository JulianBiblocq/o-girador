/**
 * audioVsyncPll.ts — Horloge Maîtresse Audio-VSync à Verrouillage de Phase (PLL) (< 130 lignes).
 * - Garde stricte WebKit/Bluetooth sur `getOutputTimestamp()`.
 * - Bascule sans saut sur la PLL d'ordre 1 (`rawCtx.currentTime - lockedOutputLatencySec`) si rejeté.
 */
import { getTone } from '../../ToneLoader';
import { getBluetoothVisualOffsetSec } from '../../utils/bluetoothLatencyStore';
import { recordPerfPllSample } from '../../utils/perfTelemetryHud';
import { getLockedOutputLatencySec, getLockedVisualDelaySec } from '../visual-buffer/visualLatencyLock';

export interface VisualAudioClockSample {
  audibleSec: number;
  visualCtxSec: number;
  rawCtxSec: number;
  mode: 'hw' | 'ema';
  pllErrMs: number;
}

const ALPHA_HW = 0.22;
const ALPHA_EMA = 0.05;
const SNAP_THRESHOLD_SEC = 0.35;
const MONOTONIC_JITTER_GUARD_SEC = 0.08;

let registeredAudioCtx: AudioContext | null = null;
let filteredOffsetSec = 0;
let pllInitialized = false;
let lastAudibleSec = -1;
let lastVisualCtxSec = 0;

function resolveNativeAudioContext(explicitCtx?: AudioContext | null): AudioContext | null {
  if (explicitCtx) return explicitCtx;
  if (registeredAudioCtx) return registeredAudioCtx;
  try {
    const toneInst = getTone();
    const raw = toneInst?.context?.rawContext as AudioContext | undefined;
    return raw ?? null;
  } catch {
    return null;
  }
}

export function setVisualPllAudioContext(ctx: AudioContext | null): void {
  registeredAudioCtx = ctx;
}

export function resetVisualAudioPll(): void {
  pllInitialized = false;
  filteredOffsetSec = 0;
  lastAudibleSec = -1;
}

export function sampleVisualAudioClock(
  rafNowMs?: number,
  explicitCtx?: AudioContext | null,
  enforceMonotonic = true
): VisualAudioClockSample {
  const rawCtx = resolveNativeAudioContext(explicitCtx);
  const nowMs = typeof rafNowMs === 'number' && Number.isFinite(rafNowMs)
    ? rafNowMs
    : (typeof performance !== 'undefined' ? performance.now() : 0);

  if (!rawCtx) {
    return { audibleSec: 0, visualCtxSec: 0, rawCtxSec: 0, mode: 'ema', pllErrMs: 0 };
  }

  const rawCtxTime = rawCtx.currentTime;
  const tSysSec = nowMs * 0.001;
  let dacMeasSec = Math.max(0, rawCtxTime - getLockedOutputLatencySec());
  let mode: 'hw' | 'ema' = 'ema';

  if (typeof rawCtx.getOutputTimestamp === 'function') {
    try {
      const ts = rawCtx.getOutputTimestamp();
      if (
        ts &&
        typeof ts.contextTime === 'number' &&
        typeof ts.performanceTime === 'number' &&
        ts.contextTime > 0 &&
        ts.performanceTime > 0 &&
        Math.abs(nowMs - ts.performanceTime) < 500
      ) {
        const tRaw = ts.contextTime + (nowMs - ts.performanceTime) * 0.001;
        if (Math.abs(tRaw - rawCtxTime) < 1.0) {
          dacMeasSec = Math.max(0, tRaw);
          mode = 'hw';
        }
      }
    } catch {
      // Certains contextes WebKit lèvent ou renvoient un horodatage invalide : repli EMA transparent
    }
  }

  const measOffsetSec = dacMeasSec - tSysSec;
  if (!pllInitialized || Math.abs(measOffsetSec - filteredOffsetSec) > SNAP_THRESHOLD_SEC) {
    filteredOffsetSec = measOffsetSec;
    pllInitialized = true;
  } else {
    const alpha = mode === 'hw' ? ALPHA_HW : ALPHA_EMA;
    filteredOffsetSec += alpha * (measOffsetSec - filteredOffsetSec);
  }

  const dacPllSec = Math.max(0, tSysSec + filteredOffsetSec);
  const pllErrMs = (dacPllSec - dacMeasSec) * 1000;
  recordPerfPllSample(pllErrMs, mode);

  let audibleSec = Math.max(0, dacPllSec - getBluetoothVisualOffsetSec());
  if (
    enforceMonotonic &&
    lastAudibleSec >= 0 &&
    audibleSec < lastAudibleSec &&
    lastAudibleSec - audibleSec < MONOTONIC_JITTER_GUARD_SEC
  ) {
    audibleSec = lastAudibleSec;
  }
  lastAudibleSec = audibleSec;
  const visualCtxSec = audibleSec + getLockedVisualDelaySec();
  lastVisualCtxSec = visualCtxSec;

  return { audibleSec, visualCtxSec, rawCtxSec: rawCtxTime, mode, pllErrMs };
}

export function getVisualContextTimeSec(explicitCtx?: AudioContext | null): number {
  const rawCtx = resolveNativeAudioContext(explicitCtx);
  if (!rawCtx) return lastVisualCtxSec;
  if (pllInitialized && typeof performance !== 'undefined') {
    return sampleVisualAudioClock(performance.now(), rawCtx, false).visualCtxSec;
  }
  return rawCtx.currentTime;
}
