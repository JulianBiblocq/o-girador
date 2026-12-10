/**
 * elasticWsolaKernel.ts
 * Noyau WSOLA verrouillé sur cycle à bande morte (Drift-Deadband Cycle-Locked WSOLA) zéro-allocation
 * pour 100 % des changements de tempo sans transposition (`Puxador` et `Coro`) :
 * - Fenêtre Hann 50 % COLA (`W = 40 ms`, `H = 20 ms`, `wA + wB === 1.0`).
 * - Bande morte de dérive `5.5 ms` : tant que `|driftSrc| <= 5.5 ms`, `readPosA === readPosB`
 *   (1 seul appel `sampleHermite4`, lecture 1:1 bit-exacte sans aucun filtrage).
 * - Verrou 1 (Zéro plafond BPM) : fenêtre `±11 ms` centrée directement sur `targetInt` avec
 *   masquage directionnel `minJump = 2.2 ms` autour de `refInt`, départage des harmoniques
 *   `>= 0.88 * maxNcc` par distance minimale `|cand - targetInt|`, garde anti-ping-pong basses
 *   (`F0 < 91 Hz`) et report 1:1 sur plosives / polyphonie (`<= 13 ms`).
 * - Verrou 2 : NCC 100 % entière et décimée (passe grossière `stride 2 / k+=4` collectant
 *   tous les pics locaux dans un buffer statique pré-alloué + passe fine `±3` `stride 1 / k+=2`),
 *   zéro allocation dans `process()`.
 */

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
}

const WSOLA_WIN_SEC = 0.04;
const WSOLA_DRIFT_DEADBAND_SEC = 0.0055;
const WSOLA_MIN_JUMP_SEC = 0.0022;
const WSOLA_TARGET_RADIUS_SEC = 0.011;
const WSOLA_TRANSIENT_HOLD_SEC = 0.013;
const WSOLA_MIN_PEAK_NCC = 0.52;
const WSOLA_COARSE_PEAK_REL_THRESH = 0.84;
const WSOLA_FINE_PEAK_REL_THRESH = 0.88;
const WSOLA_MAX_PEAKS = 16;
const WSOLA_COARSE_LAG_STRIDE = 2;
const WSOLA_COARSE_INNER_STRIDE = 4;
const WSOLA_FINE_RADIUS = 3;
const WSOLA_FINE_INNER_STRIDE = 2;
const WSOLA_SILENCE_ENERGY_FLOOR = 1e-7;

const coarsePeakCand = new Int32Array(WSOLA_MAX_PEAKS);
const coarsePeakNcc = new Float32Array(WSOLA_MAX_PEAKS);
const finePeakCand = new Int32Array(WSOLA_MAX_PEAKS);
const finePeakNcc = new Float32Array(WSOLA_MAX_PEAKS);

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
}

function computeOverlapNccScore(
  pcm: Float32Array,
  refStart: number,
  candStart: number,
  overlapLen: number,
  stride: number
): number {
  let dot = 0;
  let e1 = 0;
  let e2 = 0;
  for (let k = 0; k < overlapLen; k += stride) {
    const a = pcm[refStart + k];
    const b = pcm[candStart + k];
    dot += a * b;
    e1 += a * a;
    e2 += b * b;
  }
  const denom = e1 * e2;
  return denom > 1e-12 ? dot / Math.sqrt(denom) : 0;
}

const fineRefineScratch = { cand: -1, ncc: -Infinity };

function recordCoarsePeak(cand: number, ncc: number, count: number, minPeakSep: number): number {
  if (count > 0 && Math.abs(cand - coarsePeakCand[count - 1]) < minPeakSep) {
    if (ncc > coarsePeakNcc[count - 1]) {
      coarsePeakCand[count - 1] = cand;
      coarsePeakNcc[count - 1] = ncc;
    }
    return count;
  }
  if (count < WSOLA_MAX_PEAKS) {
    coarsePeakCand[count] = cand;
    coarsePeakNcc[count] = ncc;
    return count + 1;
  }
  let minIdx = 0;
  for (let i = 1; i < WSOLA_MAX_PEAKS; i++) {
    if (coarsePeakNcc[i] < coarsePeakNcc[minIdx]) minIdx = i;
  }
  if (ncc > coarsePeakNcc[minIdx]) {
    coarsePeakCand[minIdx] = cand;
    coarsePeakNcc[minIdx] = ncc;
  }
  return count;
}

function refineCandidateAroundIntoScratch(
  pcm: Float32Array,
  refInt: number,
  centerCand: number,
  loCand: number,
  hiCand: number,
  corrLenSrc: number
): void {
  let bestCand = centerCand;
  let bestNcc = -Infinity;
  const startCand = Math.max(loCand, centerCand - WSOLA_FINE_RADIUS);
  const endCand = Math.min(hiCand, centerCand + WSOLA_FINE_RADIUS);
  for (let cand = startCand; cand <= endCand; cand++) {
    const ncc = computeOverlapNccScore(pcm, refInt, cand, corrLenSrc, WSOLA_FINE_INNER_STRIDE);
    if (ncc > bestNcc) {
      bestNcc = ncc;
      bestCand = cand;
    }
  }
  fineRefineScratch.cand = bestCand;
  fineRefineScratch.ncc = bestNcc;
}

/**
 * Recherche NCC centrée directement sur `targetInt` (`±11 ms`) sans plafond de vitesse :
 * - Bande morte `5.5 ms` : maintient `naturalPos` (lecture 1:1 continue).
 * - Hors bande morte : explore `[targetInt - 11 ms, targetInt + 11 ms]` avec masquage
 *   directionnel `minJump = 2.2 ms` autour de `refInt`, collecte 0-alloc de tous les maxima
 *   locaux intérieurs, raffine les pics `>= 0.84 * coarseMaxNcc`, départage les harmoniques
 *   `>= max(0.52, 0.88 * fineMaxNcc)` par distance minimale `|cand - targetInt|`, protège les
 *   voix graves `< 91 Hz` contre le ping-pong et préserve les plosives jusqu'à `13 ms`.
 */
function findBestWsolaIncomingPos(
  pcm: Float32Array,
  assetSampleRate: number,
  naturalPos: number,
  targetPos: number,
  corrLenSrc: number
): number {
  const n = pcm.length;
  const maxStart = Math.max(0, n - corrLenSrc - 2);
  if (maxStart <= 0 || corrLenSrc < 16) {
    return clampWsola(targetPos, 0, Math.max(0, n - 1));
  }

  const driftSrc = targetPos - naturalPos;
  const absDrift = Math.abs(driftSrc);
  const deadbandSrc = WSOLA_DRIFT_DEADBAND_SEC * assetSampleRate;
  if (absDrift <= deadbandSrc) {
    return clampWsola(naturalPos, 0, maxStart);
  }

  const refInt = clampWsola(Math.round(naturalPos), 0, maxStart);
  let refEnergy = 0;
  for (let k = 0; k < corrLenSrc; k += WSOLA_COARSE_INNER_STRIDE) {
    const v = pcm[refInt + k];
    refEnergy += v * v;
  }
  if (refEnergy < WSOLA_SILENCE_ENERGY_FLOOR) {
    return clampWsola(targetPos, 0, maxStart);
  }

  const targetInt = clampWsola(Math.round(targetPos), 0, maxStart);
  const sign = driftSrc > 0 ? 1 : -1;
  const minJump = Math.max(8, Math.round(WSOLA_MIN_JUMP_SEC * assetSampleRate));
  const radius = Math.max(minJump, Math.round(WSOLA_TARGET_RADIUS_SEC * assetSampleRate));
  const transientHoldSrc = Math.round(WSOLA_TRANSIENT_HOLD_SEC * assetSampleRate);

  const loCand = Math.max(0, targetInt - radius, sign > 0 ? refInt + minJump : 0);
  const hiCand = Math.min(maxStart, targetInt + radius, sign < 0 ? refInt - minJump : maxStart);
  if (hiCand < loCand + WSOLA_COARSE_LAG_STRIDE * 2) {
    return absDrift > transientHoldSrc
      ? clampWsola(targetPos, 0, maxStart)
      : clampWsola(naturalPos, 0, maxStart);
  }

  // Passe 1 (grossière) : lagStride = 2, k += 4, collecte 0-alloc de tous les maxima locaux intérieurs
  let prevCand = loCand;
  let prevVal = computeOverlapNccScore(pcm, refInt, loCand, corrLenSrc, WSOLA_COARSE_INNER_STRIDE);
  let rising = false;
  let coarseCount = 0;
  let coarseMaxNcc = -Infinity;
  const minPeakSep = WSOLA_FINE_RADIUS * 2 + 1;

  for (let cand = loCand + WSOLA_COARSE_LAG_STRIDE; cand <= hiCand; cand += WSOLA_COARSE_LAG_STRIDE) {
    const val = computeOverlapNccScore(pcm, refInt, cand, corrLenSrc, WSOLA_COARSE_INNER_STRIDE);
    if (val > prevVal) {
      rising = true;
    } else if (rising && val < prevVal) {
      if (prevVal > coarseMaxNcc) coarseMaxNcc = prevVal;
      coarseCount = recordCoarsePeak(prevCand, prevVal, coarseCount, minPeakSep);
      rising = false;
    }
    prevCand = cand;
    prevVal = val;
  }

  if (coarseCount === 0 || coarseMaxNcc <= 0) {
    return absDrift <= transientHoldSrc
      ? clampWsola(naturalPos, 0, maxStart)
      : clampWsola(targetPos, 0, maxStart);
  }

  // Passe 2 (fine) : lagStride = 1 sur ±3 échantillons autour de chaque pic >= 0.84 * coarseMaxNcc
  const coarseAcceptThresh = Math.max(WSOLA_MIN_PEAK_NCC * 0.85, coarseMaxNcc * WSOLA_COARSE_PEAK_REL_THRESH);
  let fineCount = 0;
  let fineMaxNcc = -Infinity;
  for (let i = 0; i < coarseCount; i++) {
    if (coarsePeakNcc[i] < coarseAcceptThresh) continue;
    refineCandidateAroundIntoScratch(pcm, refInt, coarsePeakCand[i], loCand, hiCand, corrLenSrc);
    finePeakCand[fineCount] = fineRefineScratch.cand;
    finePeakNcc[fineCount] = fineRefineScratch.ncc;
    if (fineRefineScratch.ncc > fineMaxNcc) fineMaxNcc = fineRefineScratch.ncc;
    fineCount++;
  }

  if (fineCount === 0 || fineMaxNcc < WSOLA_MIN_PEAK_NCC) {
    return absDrift <= transientHoldSrc
      ? clampWsola(naturalPos, 0, maxStart)
      : clampWsola(targetPos, 0, maxStart);
  }

  // Départage des harmoniques >= max(0.52, 0.88 * fineMaxNcc) par proximité minimale à targetInt
  const fineAcceptThresh = Math.max(WSOLA_MIN_PEAK_NCC, fineMaxNcc * WSOLA_FINE_PEAK_REL_THRESH);
  let bestCand = -1;
  let bestDist = Infinity;
  let bestNcc = -Infinity;
  for (let i = 0; i < fineCount; i++) {
    const ncc = finePeakNcc[i];
    if (ncc < fineAcceptThresh) continue;
    const cand = finePeakCand[i];
    const dist = Math.abs(cand - targetInt);
    if (dist < bestDist || (dist === bestDist && ncc > bestNcc)) {
      bestDist = dist;
      bestCand = cand;
      bestNcc = ncc;
    }
  }

  if (bestCand < 0) {
    return absDrift <= transientHoldSrc
      ? clampWsola(naturalPos, 0, maxStart)
      : clampWsola(targetPos, 0, maxStart);
  }

  // Garde anti-ping-pong sur voix graves (F0 < 91 Hz) : diffère 1-2 hops si le saut ne réduit pas |drift|
  if (bestDist >= absDrift && absDrift <= transientHoldSrc) {
    return clampWsola(naturalPos, 0, maxStart);
  }

  // Restitution de la phase fractionnaire exacte `naturalPos + (bestCand - refInt)`
  return clampWsola(naturalPos + (bestCand - refInt), 0, maxStart);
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
    const corrLenSrc = Math.max(16, Math.round(hop * stepSrc));
    const nextPosB = findBestWsolaIncomingPos(pcm, assetSampleRate, naturalNextPos, srcCursorSample, corrLenSrc);
    state.readPosA = naturalNextPos;
    state.readPosB = nextPosB;
    state.posInHop = 0;
    state.totalHops++;
    const jump = nextPosB - naturalNextPos;
    state.lastJumpSrc = jump;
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
