/**
 * Gestionnaire d'auto-suspension (strictement réservé à l'arrière-plan) et de réveil synchrone universel (< 130 L).
 */
import * as Tone from 'tone';
import { useSequencerStore } from '../stores/useSequencerStore';
import { useAudioStore } from '../stores/useAudioStore';
import { useTransportStore } from '../stores/useTransportStore';
import {
  activateMultimediaAudioSession,
  deactivateMultimediaAudioSession,
  primeNativeAudioContextHardwareSync,
} from './iosAudioSessionUnlock';
import { unwrapNativeAudioContext } from './worklet/percussionWorkletSlotRouter';

const PREVIEW_IDLE_SUSPEND_MS = 15000;
const RESUME_GUARD_TIMEOUT_MS = 150;
let autoSuspendTimer: ReturnType<typeof setTimeout> | null = null;
let bgListenersBound = false;

const isDocBg = (): boolean =>
  typeof document !== 'undefined' && Boolean(document.hidden || document.visibilityState === 'hidden');

function isTransportOrRecordingActive(): boolean {
  return Boolean(
    useSequencerStore.getState().isPlaying ||
    useAudioStore.getState().recordingStatus === 'recording' ||
    useTransportStore.getState().soloPatternPlayId !== null
  );
}

export function getRawAudioContext(): AudioContext | null {
  try { return (Tone.getContext().rawContext || Tone.context) as AudioContext; } catch { return null; }
}

export function clearSacStuckSuspendedFlag(rawCtx: unknown, nativeCtx?: AudioContext | null): void {
  const r = rawCtx as any;
  if (!r) return;
  const n = nativeCtx ?? unwrapNativeAudioContext(rawCtx) ?? r._nativeAudioContext ?? r._nativeContext;
  if (n && n !== r && String((n as any).state) === 'running' && r._state === 'suspended') r._state = null;
}

export function cancelAudioContextAutoSuspend(): void {
  if (autoSuspendTimer !== null) { clearTimeout(autoSuspendTimer); autoSuspendTimer = null; }
}

function executeBackgroundSuspendNow(ignoreTransport = false): void {
  cancelAudioContextAutoSuspend();
  if (!ignoreTransport && isTransportOrRecordingActive()) return;
  deactivateMultimediaAudioSession();
  const rawCtx = getRawAudioContext();
  clearSacStuckSuspendedFlag(rawCtx);
  if (rawCtx && rawCtx.state === 'running') rawCtx.suspend().catch(() => {});
}

if (!bgListenersBound && typeof window !== 'undefined' && typeof document !== 'undefined') {
  bgListenersBound = true;
  document.addEventListener('visibilitychange', () => {
    if (isDocBg()) executeBackgroundSuspendNow(false); else cancelAudioContextAutoSuspend();
  });
  window.addEventListener('pagehide', () => executeBackgroundSuspendNow(true));
}

export function scheduleAudioContextAutoSuspend(delayMs = 500): void {
  cancelAudioContextAutoSuspend();
  if (typeof document !== 'undefined' && !isDocBg()) return;
  autoSuspendTimer = setTimeout(() => {
    autoSuspendTimer = null;
    if (!isTransportOrRecordingActive() && (typeof document === 'undefined' || isDocBg())) {
      executeBackgroundSuspendNow(false);
    }
  }, delayMs);
}

export function unlockAudioOnUserGestureSync(explicitCtx?: AudioContext | null): boolean {
  activateMultimediaAudioSession();
  cancelAudioContextAutoSuspend();
  const rawCtx = explicitCtx || getRawAudioContext();
  const nativeCtx = unwrapNativeAudioContext(rawCtx) || rawCtx;
  clearSacStuckSuspendedFlag(rawCtx, nativeCtx);
  const wasNativeWoken = primeNativeAudioContextHardwareSync(nativeCtx);
  const wasRawNotRunning = Boolean(rawCtx && String((rawCtx as any).state) !== 'running');
  if (wasRawNotRunning && rawCtx !== nativeCtx) {
    try { rawCtx!.resume?.()?.catch?.(() => {}); } catch {}
  }
  if (Tone.context && String((Tone.context as any).state) !== 'running') {
    try { (Tone.context as any).resume?.()?.catch?.(() => {}); (Tone as any).start?.()?.catch?.(() => {}); } catch {}
  }
  if (!useAudioStore.getState().isAudioUnlocked) useAudioStore.getState().unlockAudio();
  return wasNativeWoken || wasRawNotRunning;
}

export function wakeAudioContextForNotePreview(ctx?: AudioContext | null, idleSuspendDelayMs = PREVIEW_IDLE_SUSPEND_MS): boolean {
  const wasNotRunning = unlockAudioOnUserGestureSync(ctx);
  if (!isTransportOrRecordingActive()) scheduleAudioContextAutoSuspend(idleSuspendDelayMs);
  return wasNotRunning;
}

export async function safeResumeAudioContext(): Promise<void> {
  activateMultimediaAudioSession();
  cancelAudioContextAutoSuspend();
  const pending: Promise<unknown>[] = [];
  const track = (p: unknown) => {
    if (p && typeof (p as Promise<unknown>).catch === 'function') pending.push((p as Promise<unknown>).catch(() => {}));
  };
  const rawCtx = getRawAudioContext(), nativeCtx = unwrapNativeAudioContext(rawCtx);
  clearSacStuckSuspendedFlag(rawCtx, nativeCtx);
  if (nativeCtx && String((nativeCtx as any).state) !== 'running') { try { track(nativeCtx.resume?.()); } catch (_) {} }
  if (rawCtx && rawCtx !== nativeCtx && String((rawCtx as any).state) !== 'running') { try { track(rawCtx.resume?.()); } catch (_) {} }
  if (Tone.context && String((Tone.context as any).state) !== 'running') {
    try { track((Tone.context as any).resume?.()); track((Tone as any).start?.()); } catch (_) {}
  }
  if (pending.length > 0) {
    let timer: ReturnType<typeof setTimeout> | null = null;
    await Promise.race([Promise.allSettled(pending), new Promise<void>((r) => { timer = setTimeout(r, RESUME_GUARD_TIMEOUT_MS); })]);
    if (timer !== null) clearTimeout(timer);
    clearSacStuckSuspendedFlag(rawCtx, nativeCtx);
  }
}

export async function safeSuspendAudioContext(): Promise<void> {
  cancelAudioContextAutoSuspend();
  if (isTransportOrRecordingActive() || (typeof document !== 'undefined' && !isDocBg())) return;
  deactivateMultimediaAudioSession();
  const rawCtx = getRawAudioContext();
  if (rawCtx && rawCtx.state === 'running') { try { await rawCtx.suspend(); } catch (_) {} }
}
