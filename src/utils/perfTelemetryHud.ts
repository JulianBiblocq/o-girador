/**
 * perfTelemetryHud.ts — Sonde de télémétrie objective `?perf=1` zéro-GC (< 130 lignes).
 * Mesure en direct : FPS, VSync Hz, Frame Time p50/p95/max (ms), Jank > 20ms, PLL err, Δθ Rotor, Draws & DOM/frame.
 */

const SAMPLE_WINDOW = 240;
const dtRing = new Float64Array(SAMPLE_WINDOW);
const sortScratch = new Float64Array(SAMPLE_WINDOW);

let hudEnabled =
  typeof window !== 'undefined' &&
  typeof window.location?.search === 'string' &&
  new URLSearchParams(window.location.search).get('perf') === '1';

let hudEl: HTMLDivElement | null = null;
let writeCursor = 0;
let sampleCount = 0;
let lastRafMs = 0;
let lastHudFlushMs = 0;
let jankOver20Count = 0;
let lastPllErrMs = 0;
let lastPllMode: 'hw' | 'ema' = 'ema';
let lastRotorDeltaDeg = 0;
let curFrameDraws = 0;
let curFrameDomWrites = 0;
let shownDraws = 0;
let shownDomWrites = 0;

export function isPerfHudEnabled(): boolean {
  return hudEnabled;
}

export function setPerfHudEnabledForTest(enabled: boolean): void {
  hudEnabled = enabled;
  if (!enabled && hudEl) {
    hudEl.remove();
    hudEl = null;
  }
}

export function resetPerfJankCounter(): void {
  jankOver20Count = 0;
  sampleCount = 0;
  writeCursor = 0;
  lastRafMs = 0;
}

function ensureHudElement(): HTMLDivElement | null {
  if (hudEl && hudEl.isConnected) return hudEl;
  if (typeof document === 'undefined' || !document.body) return null;
  const el = document.createElement('div');
  el.setAttribute('data-testid', 'perf-telemetry-hud');
  el.style.cssText =
    'position:fixed;top:4px;left:4px;right:4px;width:fit-content;max-width:calc(100vw - 8px);margin:0 auto;' +
    'z-index:9999;pointer-events:none;padding:3px 7px;font:700 9.5px/1.35 ui-monospace,monospace;' +
    'white-space:normal;text-align:center;border-radius:3px;' +
    'background:var(--cordel-surface);color:var(--cordel-text);border:1px solid var(--cordel-border);opacity:0.94;';
  document.body.appendChild(el);
  hudEl = el;
  return el;
}

function estimateVsyncHz(medianMs: number): number {
  if (medianMs <= 9.8) return 120;
  if (medianMs <= 12.8) return 90;
  if (medianMs <= 22.0) return 60;
  return 30;
}

export function beginPerfFrame(rafNowMs: number): void {
  if (!hudEnabled) return;
  curFrameDraws = 0;
  curFrameDomWrites = 0;
  if (lastRafMs > 0) {
    const dt = rafNowMs - lastRafMs;
    if (dt > 0 && dt < 250) {
      dtRing[writeCursor] = dt;
      writeCursor = (writeCursor + 1) % SAMPLE_WINDOW;
      if (sampleCount < SAMPLE_WINDOW) sampleCount++;
      if (dt > 20.0) jankOver20Count++;
    }
  }
  lastRafMs = rafNowMs;
}

export function recordPerfPllSample(errMs: number, mode: 'hw' | 'ema'): void {
  if (!hudEnabled) return;
  lastPllErrMs = errMs;
  lastPllMode = mode;
}

export function recordPerfRotorAngles(needleTransformDeg: number, broomTransformDeg: number, broomVisible: boolean): void {
  if (!hudEnabled) return;
  if (!broomVisible) {
    lastRotorDeltaDeg = 0;
    return;
  }
  const rawDiff = ((broomTransformDeg - needleTransformDeg) % 360 + 540) % 360 - 180;
  lastRotorDeltaDeg = Math.abs(rawDiff);
}

export function recordPerfCanvasDraw(count = 1): void {
  if (hudEnabled) curFrameDraws += count;
}

export function recordPerfDomWrite(count = 1): void {
  if (hudEnabled) curFrameDomWrites += count;
}

export function endPerfFrame(): void {
  if (!hudEnabled || sampleCount < 4) return;
  shownDraws = curFrameDraws;
  shownDomWrites = curFrameDomWrites;
  if (lastRafMs - lastHudFlushMs < 480) return;
  lastHudFlushMs = lastRafMs;

  for (let i = 0; i < sampleCount; i++) sortScratch[i] = dtRing[i];
  const sub = sortScratch.subarray(0, sampleCount);
  sub.sort();
  const p50 = sub[Math.floor(sampleCount * 0.5)] || 16.7;
  const p95 = sub[Math.min(sampleCount - 1, Math.floor(sampleCount * 0.95))] || p50;
  const maxMs = sub[sampleCount - 1] || p95;
  const fps = Math.round(1000 / Math.max(1, p50));
  const hz = estimateVsyncHz(p50);
  const el = ensureHudElement();
  if (el) {
    el.textContent =
      `[LOT2-ATLAS] FPS:${fps}/${hz}Hz | p50/p95/max:${p50.toFixed(1)}/${p95.toFixed(1)}/${maxMs.toFixed(1)}ms` +
      ` | Jank>20:${jankOver20Count} | PLL(${lastPllMode}):${lastPllErrMs >= 0 ? '+' : ''}${lastPllErrMs.toFixed(1)}ms` +
      ` | Δθ:${lastRotorDeltaDeg.toFixed(3)}° | Draws/f:${shownDraws} DOM:${shownDomWrites}`;
  }
}
