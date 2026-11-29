/**
 * visualLatencyLock.ts — Échantillonnage de `outputLatency` sur le vrai `AudioContext` natif + re-vérification unique à chaud (`< 65 L`).
 */
import * as Tone from 'tone';
import { unwrapNativeAudioContext } from '../../utils/audio/unwrapNativeAudioContext';
import { getBluetoothVisualOffsetSec } from '../../utils/bluetoothLatencyStore';

const FALLBACK_OUTPUT_LATENCY_SEC = 0.04;
const MAX_SANITY_OUTPUT_LATENCY_SEC = 0.25;

let lockedOutputLatencySec = FALLBACK_OUTPUT_LATENCY_SEC;
let hasLockedOnce = false;
let needsWarmLatencyRecheck = false;

export function lockVisualOutputLatency(explicitCtx?: AudioContext | null): number {
  const rawCtx = explicitCtx ?? (Tone.getContext?.()?.rawContext as AudioContext | undefined);
  const nativeCtx = (unwrapNativeAudioContext(rawCtx) ?? rawCtx) as AudioContext | undefined;
  const rawState = (nativeCtx as any)?.state;
  const isRunning = Boolean(nativeCtx && (rawState === undefined || rawState === 'running'));
  const curSec = nativeCtx?.currentTime ?? 0;
  const rawLat = nativeCtx?.outputLatency ?? (nativeCtx as any)?.baseLatency ?? rawCtx?.outputLatency;

  if (isRunning && typeof rawLat === 'number' && Number.isFinite(rawLat) && rawLat > 0) {
    lockedOutputLatencySec = Math.min(MAX_SANITY_OUTPUT_LATENCY_SEC, rawLat);
    hasLockedOnce = true;
    needsWarmLatencyRecheck = false;
  } else if (isRunning && rawLat === 0 && curSec > 0.05) {
    lockedOutputLatencySec = 0;
    hasLockedOnce = true;
    needsWarmLatencyRecheck = false;
  } else {
    if (typeof rawLat === 'number' && Number.isFinite(rawLat) && rawLat > 0) {
      lockedOutputLatencySec = Math.min(MAX_SANITY_OUTPUT_LATENCY_SEC, rawLat);
    } else if (!hasLockedOnce) {
      lockedOutputLatencySec = FALLBACK_OUTPUT_LATENCY_SEC;
    }
    needsWarmLatencyRecheck = true;
  }
  return lockedOutputLatencySec;
}

export const lockVisualAudioLatency = lockVisualOutputLatency;

export function recheckVisualOutputLatencyIfCold(explicitCtx?: AudioContext | null): boolean {
  if (!needsWarmLatencyRecheck || !explicitCtx) return false;
  const rawState = (explicitCtx as any).state;
  if ((rawState !== undefined && rawState !== 'running') || !(explicitCtx.currentTime > 0.05)) return false;
  needsWarmLatencyRecheck = false;
  const rawLat = explicitCtx.outputLatency ?? (explicitCtx as any).baseLatency;
  if (typeof rawLat === 'number' && Number.isFinite(rawLat) && rawLat >= 0) {
    const next = Math.min(MAX_SANITY_OUTPUT_LATENCY_SEC, rawLat);
    const changed = Math.abs(next - lockedOutputLatencySec) > 1e-6;
    lockedOutputLatencySec = next;
    hasLockedOnce = true;
    return changed;
  }
  return false;
}

export function getLockedOutputLatencySec(): number { return lockedOutputLatencySec; }
export function getLockedVisualDelaySec(): number { return Math.max(0, lockedOutputLatencySec + getBluetoothVisualOffsetSec()); }
