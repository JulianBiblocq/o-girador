/**
 * elasticWsolaKernel.ts
 * Noyau WSOLA verrouillé sur cycle à bande morte (Drift-Deadband Cycle-Locked WSOLA) zéro-allocation
 * pour 100 % des changements conjoints de tempo ET de hauteur (`stepSrc = srRatio * pitchRatio`,
 * `Puxador` solo et `Coro` polyphonique) :
 * - Fenêtre Hann 50 % COLA (`W = 40 ms`, `H = 20 ms`, `wA + wB === 1.0`).
 * - Bande morte de dérive `5.5 ms` en temps source : tant que `|driftSrc| <= 5.5 ms`,
 *   `readPosA === readPosB` (1 seul `sampleHermite4`, lecture continue 1:1 sans aucun filtrage).
 * - Corrélation source dimensionnée sur le vrai recouvrement `corrLenSrc = clamp(round(hop * stepSrc), 128, maxCorrLen)`
 *   et borne sûre `maxStart = max(0, pcm.length - ceil(2 * hop * stepSrc) - 4)`.
 */
import { findBestWsolaIncomingPos } from './elasticWsolaSearch';

export interface ElasticWsolaState {
  winSamplesOut: number;
  hopSamplesOut: number;
  posInHop: number;
  readPosA: number;
  readPosB: number;
  initialized: boolean;
  totalHops: number;
  passthroughHops: number;
  lastJumpSrc: number;
  lastPostJumpDriftSrc: number;
}

const WSOLA_WIN_SEC = 0.04;

function clampWsola(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function sampleHermite4Local(buf: Float32Array, pos: number): number {
  const n = buf.length;
  if (n === 0) return 0;
  if (pos <= 1) return buf[Math.max(0, Math.floor(pos))] || 0;
  if (pos >= n - 2) return buf[n - 1] || 0;
  const i = Math.floor(pos);
  const t = pos - i;
  const y0 = buf[i - 1];
  const y1 = buf[i];
  const y2 = buf[i + 1];
  const y3 = buf[i + 2];
  const c1 = 0.5 * (y2 - y0);
  const c2 = y0 - 2.5 * y1 + 2 * y2 - 0.5 * y3;
  const c3 = 0.5 * (y3 - y0) + 1.5 * (y1 - y2);
  return ((c3 * t + c2) * t + c1) * t + y1;
}

/** Crée l'état pré-alloué WSOLA (`W = 40 ms`, `H = 20 ms` à `outputSampleRate`). */
export function createElasticWsolaState(outputSampleRate: number): ElasticWsolaState {
  const sr = outputSampleRate > 0 ? outputSampleRate : 48000;
  const rawHalf = Math.max(64, Math.round(0.5 * WSOLA_WIN_SEC * sr));
  return {
    winSamplesOut: rawHalf * 2,
    hopSamplesOut: rawHalf,
    posInHop: 0,
    readPosA: 0,
    readPosB: 0,
    initialized: false,
    totalHops: 0,
    passthroughHops: 0,
    lastJumpSrc: 0,
    lastPostJumpDriftSrc: 0,
  };
}

/** Ancre immédiatement les deux grains WSOLA en phase exacte sur `srcCursorSample`. */
export function syncWsolaToCursor(state: ElasticWsolaState, srcCursorSample: number): void {
  const pos = Math.max(0, srcCursorSample);
  state.readPosA = pos;
  state.readPosB = pos;
  state.posInHop = 0;
  state.initialized = true;
  state.lastJumpSrc = 0;
  state.lastPostJumpDriftSrc = 0;
}

/**
 * Synthétise un échantillon WSOLA au pas fractionnaire exact `stepSrc = srRatio * pitchRatio` (Verrou A).
 * En bande morte (`readPosA === readPosB`), n'effectue qu'un seul `sampleHermite4` continu 1:1.
 */
export function renderElasticWsolaSample(
  state: ElasticWsolaState,
  pcm: Float32Array,
  assetSampleRate: number,
  srcCursorSample: number,
  stepSrc: number
): number {
  if (!state.initialized) {
    syncWsolaToCursor(state, srcCursorSample);
  }

  const hop = state.hopSamplesOut;
  if (state.posInHop >= hop) {
    const naturalNextPos = state.readPosB + hop * stepSrc;
    const maxCorrLen = Math.max(128, Math.floor((pcm.length - 8) / 2));
    const corrLenSrc = clampWsola(Math.round(hop * stepSrc), 128, maxCorrLen);
    const maxStart = Math.max(0, pcm.length - Math.max(corrLenSrc + 2, Math.ceil(2 * hop * stepSrc) + 4));
    const driftNow = srcCursorSample - naturalNextPos;
    const prevDrift = state.lastPostJumpDriftSrc;
    const isConvergingToTarget =
      driftNow * prevDrift > 0 &&
      Math.abs(driftNow) < Math.abs(prevDrift) - 0.00025 * assetSampleRate;
    const nextPosB = findBestWsolaIncomingPos(
      pcm,
      assetSampleRate,
      naturalNextPos,
      srcCursorSample,
      corrLenSrc,
      maxStart,
      isConvergingToTarget
    );
    state.readPosA = naturalNextPos;
    state.readPosB = nextPosB;
    state.posInHop = 0;
    state.totalHops++;
    const jump = nextPosB - naturalNextPos;
    state.lastJumpSrc = jump;
    state.lastPostJumpDriftSrc = srcCursorSample - nextPosB;
    if (Math.abs(jump) < 1e-6) {
      state.passthroughHops++;
    }
  }

  const posInHop = state.posInHop;
  const offsetSrc = posInHop * stepSrc;
  state.posInHop = posInHop + 1;

  if (Math.abs(state.readPosA - state.readPosB) < 1e-6) {
    return sampleHermite4Local(pcm, state.readPosA + offsetSrc);
  }

  const u = posInHop / hop;
  const wA = 0.5 * (1 + Math.cos(Math.PI * u));
  const sA = sampleHermite4Local(pcm, state.readPosA + offsetSrc);
  const sB = sampleHermite4Local(pcm, state.readPosB + offsetSrc);
  return wA * sA + (1 - wA) * sB;
}
