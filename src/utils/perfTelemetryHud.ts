/**
 * perfTelemetryHud.ts — Sonde `?perf=1` zéro-GC distinguant `jsMs` (coût CPU réel) vs `rafDt` (VSync/LTPO)
 * + compteur d'underruns audio matériels `Glitch` (`playoutStats.fallbackFramesEvents`, < 125 L).
 */

const SAMPLE_WINDOW = 240;
const dtRing = new Float64Array(SAMPLE_WINDOW);
const jsRing = new Float64Array(SAMPLE_WINDOW);
const sortScratch = new Float64Array(SAMPLE_WINDOW);

let hudTag = '[LOT3-AOVIVO]';
let hudEnabled =
  typeof window !== 'undefined' &&
  typeof window.location?.search === 'string' &&
  new URLSearchParams(window.location.search).get('perf') === '1';

let hudEl: HTMLDivElement | null = null;
let writeCursor = 0, sampleCount = 0, lastRafMs = 0, frameEntryPerfMs = 0, lastHudFlushMs = 0;
let jankOver20Count = 0, audioGlitchCount = 0, lastPllErrMs = 0;
let lastPllMode: 'hw' | 'qtz' | 'ema' = 'qtz', lastRotorDeltaDeg = 0;
let curFrameDraws = 0, curFrameDomWrites = 0, shownDraws = 0, shownDomWrites = 0;

export function setPerfHudPhaseTag(tag: string): void { hudTag = tag; }
export function isPerfHudEnabled(): boolean { return hudEnabled; }
export function notifyPerfLoopIdle(): void { lastRafMs = 0; }

export function setPerfHudEnabledForTest(enabled: boolean): void {
  hudEnabled = enabled;
  if (!enabled && hudEl) { hudEl.remove(); hudEl = null; }
}

export function resetPerfJankCounter(): void {
  jankOver20Count = 0; audioGlitchCount = 0; sampleCount = 0; writeCursor = 0; lastRafMs = 0;
  dtRing.fill(0); jsRing.fill(0);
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

const estimateVsyncHz = (m: number): number => (m <= 9.8 ? 120 : m <= 12.8 ? 90 : m <= 22.0 ? 60 : 30);

export function beginPerfFrame(rafNowMs: number): void {
  if (!hudEnabled) return;
  curFrameDraws = 0; curFrameDomWrites = 0;
  frameEntryPerfMs = typeof performance !== 'undefined' ? performance.now() : rafNowMs;
  if (lastRafMs > 0) {
    const dt = rafNowMs - lastRafMs;
    if (dt > 0 && dt < 250) {
      dtRing[writeCursor] = dt;
      if (dt > 20.0) jankOver20Count++;
    } else dtRing[writeCursor] = 16.7;
  } else dtRing[writeCursor] = 16.7;
  lastRafMs = rafNowMs;
}

export function recordPerfPllSample(errMs: number, mode: 'hw' | 'qtz' | 'ema'): void {
  if (hudEnabled) { lastPllErrMs = errMs; lastPllMode = mode; }
}
export function recordPerfAudioGlitches(count: number): void { if (hudEnabled) audioGlitchCount = count; }
export function recordPerfCanvasDraw(count = 1): void { if (hudEnabled) curFrameDraws += count; }
export function recordPerfDomWrite(count = 1): void { if (hudEnabled) curFrameDomWrites += count; }

export function recordPerfRotorAngles(needleTransformDeg: number, broomTransformDeg: number, broomVisible: boolean): void {
  if (!hudEnabled) return;
  if (!broomVisible) { lastRotorDeltaDeg = 0; return; }
  lastRotorDeltaDeg = Math.abs(((broomTransformDeg - needleTransformDeg) % 360 + 540) % 360 - 180);
}

export function endPerfFrame(): void {
  if (!hudEnabled) return;
  const nowPerf = typeof performance !== 'undefined' ? performance.now() : frameEntryPerfMs;
  jsRing[writeCursor] = Math.max(0, nowPerf - frameEntryPerfMs);
  writeCursor = (writeCursor + 1) % SAMPLE_WINDOW;
  if (sampleCount < SAMPLE_WINDOW) sampleCount++;
  if (sampleCount < 4) return;

  shownDraws = curFrameDraws; shownDomWrites = curFrameDomWrites;
  if (lastRafMs - lastHudFlushMs < 480) return;
  lastHudFlushMs = lastRafMs;

  for (let i = 0; i < sampleCount; i++) sortScratch[i] = dtRing[i];
  const subDt = sortScratch.subarray(0, sampleCount); subDt.sort();
  const p50 = subDt[Math.floor(sampleCount * 0.5)] || 16.7;
  const p95 = subDt[Math.min(sampleCount - 1, Math.floor(sampleCount * 0.95))] || p50;

  for (let i = 0; i < sampleCount; i++) sortScratch[i] = jsRing[i];
  const subJs = sortScratch.subarray(0, sampleCount); subJs.sort();
  const js95 = subJs[Math.min(sampleCount - 1, Math.floor(sampleCount * 0.95))] || 0;
  const jsMax = subJs[sampleCount - 1] || js95;

  const fps = Math.round(1000 / Math.max(1, p50)), hz = estimateVsyncHz(p50);
  const el = ensureHudElement();
  if (el) {
    el.textContent =
      `${hudTag} FPS:${fps}/${hz}Hz | js:${js95.toFixed(1)}/${jsMax.toFixed(1)}ms | raf:${p50.toFixed(1)}/${p95.toFixed(1)}ms` +
      ` | Jank>20:${jankOver20Count} Glitch:${audioGlitchCount} | PLL(${lastPllMode}):${lastPllErrMs >= 0 ? '+' : ''}${lastPllErrMs.toFixed(1)}ms` +
      ` | Δθ:${lastRotorDeltaDeg.toFixed(3)}° | Draws/f:${shownDraws} DOM:${shownDomWrites}`;
  }
}
