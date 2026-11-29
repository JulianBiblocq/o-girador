/**
 * perfTelemetryHud.ts — Sonde `?perf=1` zéro-GC (`[PERF]`, `pointer-events: none`, `0` DOM / `0` timer hors `?perf=1`, < 135 L).
 */

const SAMPLE_WINDOW = 240;
const PERF_SESSION_KEY = 'ogirador_perf_hud';
const dtRing = new Float64Array(SAMPLE_WINDOW), jsRing = new Float64Array(SAMPLE_WINDOW), sortScratch = new Float64Array(SAMPLE_WINDOW);

function resolveInitialHudEnabled(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const p = new URLSearchParams(window.location?.search || '').get('perf');
    if (p === '1') { try { sessionStorage.setItem(PERF_SESSION_KEY, '1'); } catch {} return true; }
    if (p === '0') { try { sessionStorage.removeItem(PERF_SESSION_KEY); } catch {} return false; }
    try { return sessionStorage.getItem(PERF_SESSION_KEY) === '1'; } catch { return false; }
  } catch { return false; }
}

let hudTag = '[PERF]', hudEnabled = resolveInitialHudEnabled();
let hudEl: HTMLDivElement | null = null, idleTimer: ReturnType<typeof setInterval> | null = null;
let writeCursor = 0, sampleCount = 0, lastRafMs = 0, frameEntryPerfMs = 0, lastHudFlushMs = 0;
let jankOver20Count = 0, audioGlitchCount = 0, lastPllErrMs = 0;
let lastPllMode: 'hw' | 'qtz' | 'ema' = 'qtz', lastRotorDeltaDeg = 0;
let curFrameDraws = 0, curFrameDomWrites = 0, shownDraws = 0, shownDomWrites = 0;
let lastWorkletHits = 0, lastAoVivoHits = 0;

export function setPerfHudPhaseTag(tag: string): void { hudTag = tag; }
export function isPerfHudEnabled(): boolean { return hudEnabled; }
export function recordPerfWorkletHits(count: number): void { if (hudEnabled) lastWorkletHits = Math.max(0, count | 0); }
export function recordPerfAoVivoHits(count: number): void { if (hudEnabled) lastAoVivoHits = Math.max(0, count | 0); }

function readVitalDiagText(): string {
  const w: any = typeof window !== 'undefined' ? window : null;
  const eng = w?.__AUDIO_ENGINE__, tone = w?.Tone, st = w?.useSequencerStore?.getState?.();
  const raw = eng?.getAudioContext?.() || tone?.getContext?.()?.rawContext || tone?.context;
  const nat = raw?._nativeAudioContext || raw?._nativeContext || raw?.rawContext || raw;
  const ctxRun = String(nat?.state || raw?.state || '') === 'running';
  const aoVivoOn = st?.activeAoVivoTrackId !== null && st?.activeAoVivoTrackId !== undefined;
  const hits = aoVivoOn && lastAoVivoHits > 0 ? lastAoVivoHits : Math.max(lastAoVivoHits, lastWorkletHits);
  return `ctx:${ctxRun ? 'run' : 'susp'} | wklt:${eng?.workletReady ? 'ok' : 'wait'} | eco:${st?.isEcoMode ? 1 : 0} | hits:${hits}`;
}

function ensureHudElement(): HTMLDivElement | null {
  if (hudEl && hudEl.isConnected) return hudEl;
  if (typeof document === 'undefined' || !document.body) return null;
  const el = document.createElement('div');
  el.setAttribute('data-testid', 'perf-telemetry-hud');
  el.style.cssText =
    'position:fixed;top:4px;left:4px;right:4px;width:fit-content;max-width:calc(100vw - 8px);margin:0 auto;' +
    'z-index:9999;pointer-events:none;user-select:none;padding:3px 7px;font:700 9.5px/1.35 ui-monospace,monospace;' +
    'white-space:normal;text-align:center;border-radius:3px;' +
    'background:var(--cordel-surface);color:var(--cordel-text);border:1px solid var(--cordel-border);opacity:0.94;';
  el.style.pointerEvents = 'none';
  document.body.appendChild(el);
  hudEl = el;
  return el;
}

export function flushIdlePerfHudNow(): void {
  if (!hudEnabled) return;
  const el = ensureHudElement();
  if (el) el.textContent = `${hudTag} FPS:0/60Hz | ${readVitalDiagText()} | Glitch:${audioGlitchCount}`;
}

function ensureIdleMonitor(): void {
  if (!hudEnabled || typeof window === 'undefined') return;
  if (typeof document !== 'undefined' && !document.body) document.addEventListener('DOMContentLoaded', () => flushIdlePerfHudNow(), { once: true });
  else flushIdlePerfHudNow();
  if (idleTimer === null) {
    idleTimer = setInterval(() => {
      const now = typeof performance !== 'undefined' ? performance.now() : 0;
      if (lastRafMs === 0 || now - lastRafMs > 550) flushIdlePerfHudNow();
    }, 600);
    (idleTimer as any)?.unref?.();
  }
}
ensureIdleMonitor();

export function notifyPerfLoopIdle(): void { lastRafMs = 0; flushIdlePerfHudNow(); }

export function setPerfHudEnabledForTest(enabled: boolean): void {
  hudEnabled = enabled;
  if (enabled) { ensureIdleMonitor(); flushIdlePerfHudNow(); }
  else { if (idleTimer !== null) { clearInterval(idleTimer); idleTimer = null; } if (hudEl) { hudEl.remove(); hudEl = null; } }
}

export function resetPerfJankCounter(): void {
  if (!hudEnabled && sampleCount === 0) return;
  jankOver20Count = 0; audioGlitchCount = 0; sampleCount = 0; writeCursor = 0; lastRafMs = 0; lastHudFlushMs = 0;
  dtRing.fill(0); jsRing.fill(0);
}

const estimateVsyncHz = (m: number): number => (m <= 9.8 ? 120 : m <= 12.8 ? 90 : m <= 22.0 ? 60 : 30);

export function beginPerfFrame(rafNowMs: number): void {
  if (!hudEnabled) return;
  curFrameDraws = 0; curFrameDomWrites = 0;
  frameEntryPerfMs = typeof performance !== 'undefined' ? performance.now() : rafNowMs;
  if (lastRafMs > 0) {
    const dt = rafNowMs - lastRafMs;
    if (dt > 0 && dt < 250) { dtRing[writeCursor] = dt; if (dt > 20.0) jankOver20Count++; } else dtRing[writeCursor] = 16.7;
  } else dtRing[writeCursor] = 16.7;
  lastRafMs = rafNowMs;
}

export function recordPerfPllSample(errMs: number, mode: 'hw' | 'qtz' | 'ema'): void { if (hudEnabled) { lastPllErrMs = errMs; lastPllMode = mode; } }
export function recordPerfAudioGlitches(count: number): void { if (hudEnabled) audioGlitchCount = count; }
export function recordPerfCanvasDraw(count = 1): void { if (hudEnabled) curFrameDraws += count; }
export function recordPerfDomWrite(count = 1): void { if (hudEnabled) curFrameDomWrites += count; }
export function recordPerfRotorAngles(nDeg: number, bDeg: number, vis: boolean): void {
  if (hudEnabled) lastRotorDeltaDeg = vis ? Math.abs(((bDeg - nDeg) % 360 + 540) % 360 - 180) : 0;
}

export function endPerfFrame(): void {
  if (!hudEnabled) return;
  const nowPerf = typeof performance !== 'undefined' ? performance.now() : frameEntryPerfMs;
  jsRing[writeCursor] = Math.max(0, nowPerf - frameEntryPerfMs);
  writeCursor = (writeCursor + 1) % SAMPLE_WINDOW;
  if (sampleCount < SAMPLE_WINDOW) sampleCount++;
  shownDraws = curFrameDraws; shownDomWrites = curFrameDomWrites;
  if (sampleCount > 1 && lastRafMs - lastHudFlushMs < 480) return;
  lastHudFlushMs = lastRafMs;

  for (let i = 0; i < sampleCount; i++) sortScratch[i] = dtRing[i];
  const subDt = sortScratch.subarray(0, sampleCount); subDt.sort();
  const p50 = subDt[Math.floor(sampleCount * 0.5)] || 16.7, p95 = subDt[Math.min(sampleCount - 1, Math.floor(sampleCount * 0.95))] || p50;
  for (let i = 0; i < sampleCount; i++) sortScratch[i] = jsRing[i];
  const subJs = sortScratch.subarray(0, sampleCount); subJs.sort();
  const js95 = subJs[Math.min(sampleCount - 1, Math.floor(sampleCount * 0.95))] || 0, jsMax = subJs[sampleCount - 1] || js95;
  const fps = Math.round(1000 / Math.max(1, p50)), hz = estimateVsyncHz(p50), el = ensureHudElement();
  if (el) {
    el.textContent = `${hudTag} FPS:${fps}/${hz}Hz | js:${js95.toFixed(1)}/${jsMax.toFixed(1)}ms | raf:${p50.toFixed(1)}/${p95.toFixed(1)}ms` +
      ` | Jank>20:${jankOver20Count} Glitch:${audioGlitchCount} | PLL(${lastPllMode}):${lastPllErrMs >= 0 ? '+' : ''}${lastPllErrMs.toFixed(1)}ms` +
      ` | ${readVitalDiagText()} | Δθ:${lastRotorDeltaDeg.toFixed(3)}° | Draws/f:${shownDraws} DOM:${shownDomWrites}`;
  }
}
