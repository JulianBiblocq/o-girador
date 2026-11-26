/**
 * vuMeterTicker.ts — Ticker rAF centralisé des VU-mètres & Porte Zéro-IPC des AudioWorklets (< 115 L).
 * Coupe l'émission `port.postMessage` 30 Hz de `MasterBusWorklet` et `BusCompressorWorklet`
 * tant qu'aucun composant Mixeur / Studio Rack / Bus Dynamics n'est affiché à l'écran.
 */
import { masterBusWorkletManager } from '../../audio/effects/effectsChainNodes';
import { getBusCompManager } from '../../audio/worklet/bus-compressor/BusCompressorWorkletManager';
import { useSequencerStore } from '../../stores/useSequencerStore';
import { useDesktopWorkspaceStore } from '../../stores/useDesktopWorkspaceStore';

export function isDetailEditorOpen(): boolean {
  const ws = useDesktopWorkspaceStore.getState();
  if (ws.isSatelliteOpen && ws.satelliteMode === 'editor') return false;
  return useSequencerStore.getState().editingTrackId !== null;
}

export function isVuMeterSuspended(): boolean {
  const state = useSequencerStore.getState();
  const isSatelliteOpen = useDesktopWorkspaceStore.getState().isSatelliteOpen;
  return Boolean(state.isEcoMode) || (state.editingTrackId !== null && !isSatelliteOpen);
}

const subscribers = new Map<() => void, (() => void) | undefined>();
let rafId: number | null = null;
let wasSuspended = false;
let storeListenersAttached = false;
let lastWorkletTelemetryState = false;

function syncWorkletTelemetryGate(): void {
  const shouldEmit = subscribers.size > 0 && !isVuMeterSuspended();
  if (shouldEmit === lastWorkletTelemetryState) return;
  lastWorkletTelemetryState = shouldEmit;
  masterBusWorkletManager?.updateParams({ telemetryEnabled: shouldEmit });
  getBusCompManager().setTelemetryEnabled(shouldEmit);
}

function flushSuspendCallbacksOnce(): void {
  if (wasSuspended) return;
  wasSuspended = true;
  syncWorkletTelemetryGate();
  subscribers.forEach((onSuspend) => {
    try { onSuspend?.(); } catch (err) { console.error('[VuMeterTicker] reset failed:', err); }
  });
}

function stopRafLoop(): void {
  if (rafId !== null && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(rafId);
  rafId = null;
}

function scheduleRafLoop(): void {
  if (rafId !== null || subscribers.size === 0) return;
  if (typeof requestAnimationFrame === 'function') rafId = requestAnimationFrame(tick);
}

function handleSuspensionStateChange(): void {
  if (subscribers.size === 0) { syncWorkletTelemetryGate(); return; }
  if (isVuMeterSuspended()) {
    flushSuspendCallbacksOnce();
    stopRafLoop();
  } else if (wasSuspended) {
    wasSuspended = false;
    syncWorkletTelemetryGate();
    scheduleRafLoop();
  }
}

function ensureStoreSubscription(): void {
  if (storeListenersAttached) return;
  storeListenersAttached = true;
  useSequencerStore.subscribe(handleSuspensionStateChange);
  useDesktopWorkspaceStore.subscribe(handleSuspensionStateChange);
}

function tick(): void {
  rafId = null;
  if (subscribers.size === 0) { syncWorkletTelemetryGate(); return; }
  if (isVuMeterSuspended()) { flushSuspendCallbacksOnce(); return; }

  wasSuspended = false;
  syncWorkletTelemetryGate();
  subscribers.forEach((_, cb) => {
    try { cb(); } catch (err) { console.error('[VuMeterTicker] update failed:', err); }
  });
  scheduleRafLoop();
}

export function subscribeVuMeter(callback: () => void, onSuspend?: () => void): () => void {
  ensureStoreSubscription();
  subscribers.set(callback, onSuspend);
  syncWorkletTelemetryGate();

  if (isVuMeterSuspended()) {
    wasSuspended = true;
    try { onSuspend?.(); } catch (err) { console.error('[VuMeterTicker] initial reset failed:', err); }
    stopRafLoop();
  } else {
    wasSuspended = false;
    scheduleRafLoop();
  }

  return () => {
    subscribers.delete(callback);
    syncWorkletTelemetryGate();
    if (subscribers.size === 0) { stopRafLoop(); wasSuspended = false; }
  };
}

export function getVuMeterTickerDebugState(): { subscriberCount: number; isRafRunning: boolean; wasSuspended: boolean } {
  return { subscriberCount: subscribers.size, isRafRunning: rafId !== null, wasSuspended };
}
