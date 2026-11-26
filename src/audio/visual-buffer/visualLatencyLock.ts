/**
 * visualLatencyLock.ts — Échantillonnage unique de `outputLatency` sur le vrai `AudioContext` natif (< 45 L).
 */
import * as Tone from 'tone';
import { unwrapNativeAudioContext } from '../../utils/audio/unwrapNativeAudioContext';
import { getBluetoothVisualOffsetSec } from '../../utils/bluetoothLatencyStore';

const FALLBACK_OUTPUT_LATENCY_SEC = 0.04;
const MAX_SANITY_OUTPUT_LATENCY_SEC = 0.25;

let lockedOutputLatencySec = FALLBACK_OUTPUT_LATENCY_SEC;
let hasLockedOnce = false;

export function lockVisualOutputLatency(explicitCtx?: AudioContext | null): number {
  const rawCtx = explicitCtx ?? (Tone.getContext?.()?.rawContext as AudioContext | undefined);
  const nativeCtx = (unwrapNativeAudioContext(rawCtx) ?? rawCtx) as AudioContext | undefined;
  const rawLat = nativeCtx?.outputLatency ?? (nativeCtx as any)?.baseLatency ?? rawCtx?.outputLatency;
  if (typeof rawLat === 'number' && Number.isFinite(rawLat) && rawLat >= 0) {
    lockedOutputLatencySec = Math.min(MAX_SANITY_OUTPUT_LATENCY_SEC, rawLat);
  } else if (!hasLockedOnce) {
    lockedOutputLatencySec = FALLBACK_OUTPUT_LATENCY_SEC;
  }
  hasLockedOnce = true;
  return lockedOutputLatencySec;
}

export function getLockedOutputLatencySec(): number {
  return lockedOutputLatencySec;
}

export function getLockedVisualDelaySec(): number {
  return Math.max(0, lockedOutputLatencySec + getBluetoothVisualOffsetSec());
}
