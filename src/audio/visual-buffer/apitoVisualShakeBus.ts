/**
 * apitoVisualShakeBus.ts — Bus VSync Zéro-GC des secousses d'Apito sur `#center-afficheur` (PC uniquement, < 115 L).
 * - Exclut 100 % des smartphones/tablettes tout en supportant les PC portables hybrides Windows (`any-hover` + `any-pointer`).
 * - Synchronise impacts (`C`/`L`/`l`) et coupures anticipées (`.`/`/`) sur `clock.audibleSec` sans `Tone.Draw`.
 */
import { useSequencerStore } from '../../stores/useSequencerStore';
import { useTransportStore } from '../../stores/useTransportStore';
import { areAllStudioWindowsHidden } from '../../utils/detachedWindowManager';

export const DESKTOP_APITO_SHAKE_MEDIA_QUERY = '(min-width: 1024px) and (any-hover: hover) and (any-pointer: fine)';
export type ApitoShakeKind = 'stop' | 'short' | 'long' | 'soft';
export type ApitoShakeSubscriber = (kind: ApitoShakeKind, durationMs: number) => void;

const QUEUE_CAPACITY = 32, STRIDE = 3;
const KIND_STOP = 0, KIND_SHORT = 1, KIND_LONG = 2, KIND_SOFT = 3;
const VSYNC_ANTICIPATION_SEC = 0.004, MAX_STALE_EVENT_SEC = 0.200;

const queueBuffer = new Float64Array(QUEUE_CAPACITY * STRIDE);
let queueCount = 0;
let previewRafId: number | null = null;
const subscribers = new Set<ApitoShakeSubscriber>();

const encodeKind = (k: ApitoShakeKind): number => (k === 'short' ? KIND_SHORT : k === 'long' ? KIND_LONG : k === 'soft' ? KIND_SOFT : KIND_STOP);
const decodeKind = (c: number): ApitoShakeKind => (c === KIND_SHORT ? 'short' : c === KIND_LONG ? 'long' : c === KIND_SOFT ? 'soft' : 'stop');

export function matchesDesktopApitoMediaQuery(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  try { return window.matchMedia(DESKTOP_APITO_SHAKE_MEDIA_QUERY).matches; } catch { return false; }
}

export function isDesktopApitoShakeAllowed(isMobile = false): boolean {
  if (isMobile || !matchesDesktopApitoMediaQuery()) return false;
  return !Boolean(useSequencerStore.getState().ecoConfig?.disableAnimations);
}

export function resolveApitoShakeDurationMs(kind: ApitoShakeKind, holdDurSec = 0): number {
  if (kind === 'stop') return 0;
  if (kind === 'short') return 240;
  if (kind === 'soft') return holdDurSec > 0 ? Math.round(Math.max(240, Math.min(900, holdDurSec * 1000))) : 340;
  return holdDurSec > 0 ? Math.round(Math.max(300, Math.min(1400, holdDurSec * 1000))) : 520;
}

function emitShakeEvent(kind: ApitoShakeKind, durationMs: number): void {
  subscribers.forEach((cb) => { try { cb(kind, durationMs); } catch {} });
}

export function subscribeApitoVisualShake(cb: ApitoShakeSubscriber): () => void {
  subscribers.add(cb);
  return () => { subscribers.delete(cb); };
}

export function getApitoVisualShakeSubscriberCount(): number {
  return subscribers.size;
}

export function scheduleApitoVisualShake(triggerAudioSec: number, kind: ApitoShakeKind, holdDurSec = 0): void {
  if (subscribers.size === 0 || areAllStudioWindowsHidden()) return;
  const seqSt = useSequencerStore.getState();
  if (seqSt.isPreRolling || !isDesktopApitoShakeAllowed(false)) return;

  const durationMs = resolveApitoShakeDurationMs(kind, holdDurSec);
  const isPlayingNow = Boolean(useTransportStore.getState().isPlaying || seqSt.isPlaying);

  if (!isPlayingNow) {
    if (previewRafId !== null && typeof cancelAnimationFrame === 'function') { cancelAnimationFrame(previewRafId); previewRafId = null; }
    if (typeof requestAnimationFrame === 'function') {
      previewRafId = requestAnimationFrame(() => { previewRafId = null; if (isDesktopApitoShakeAllowed(false)) emitShakeEvent(kind, durationMs); });
    } else {
      emitShakeEvent(kind, durationMs);
    }
    return;
  }

  if (queueCount >= QUEUE_CAPACITY) {
    queueBuffer.copyWithin(0, STRIDE, queueCount * STRIDE);
    queueCount = QUEUE_CAPACITY - 1;
  }
  let insertIdx = queueCount;
  while (insertIdx > 0 && queueBuffer[(insertIdx - 1) * STRIDE] > triggerAudioSec) {
    const src = (insertIdx - 1) * STRIDE, dst = insertIdx * STRIDE;
    queueBuffer[dst] = queueBuffer[src]; queueBuffer[dst + 1] = queueBuffer[src + 1]; queueBuffer[dst + 2] = queueBuffer[src + 2];
    insertIdx--;
  }
  const base = insertIdx * STRIDE;
  queueBuffer[base] = triggerAudioSec; queueBuffer[base + 1] = encodeKind(kind); queueBuffer[base + 2] = durationMs;
  queueCount++;
}

export function drainApitoVisualShakes(audibleSec: number): void {
  if (queueCount === 0) return;
  let consumed = 0;
  const horizonSec = audibleSec + VSYNC_ANTICIPATION_SEC;
  while (consumed < queueCount) {
    const base = consumed * STRIDE, evtSec = queueBuffer[base];
    if (evtSec > horizonSec) break;
    const kind = decodeKind(queueBuffer[base + 1]), durMs = queueBuffer[base + 2];
    if (kind === 'stop' || (audibleSec - evtSec <= MAX_STALE_EVENT_SEC && isDesktopApitoShakeAllowed(false))) {
      emitShakeEvent(kind, durMs);
    }
    consumed++;
  }
  if (consumed > 0) {
    if (consumed < queueCount) queueBuffer.copyWithin(0, consumed * STRIDE, queueCount * STRIDE);
    queueCount -= consumed;
  }
}

export function purgeApitoVisualShakes(): void {
  queueCount = 0;
  if (previewRafId !== null && typeof cancelAnimationFrame === 'function') { cancelAnimationFrame(previewRafId); previewRafId = null; }
  if (subscribers.size > 0) emitShakeEvent('stop', 0);
}
