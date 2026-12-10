/**
 * elasticWsolaSearch.ts
 * Recherche NCC zéro-allocation à deux passes pour `elasticWsolaKernel.ts` :
 * - Bande morte `5.5 ms`, rayon cible `±11 ms` et saut minimal `2.2 ms` en temps source (`assetSampleRate`).
 * - Départage des harmoniques `>= max(0.52, 0.88 * fineMaxNcc)` par proximité à `targetInt`.
 * - Repli constructif polyphonique (`Coro`) : au-delà de `13 ms` de dérive, aligne sur `bestFineCand`
 *   dès que `bestFineNcc > 0.20` (réservant le saut direct `targetPos` au bruit non corrélé `<= 0.20`).
 */

const WSOLA_DRIFT_DEADBAND_SEC = 0.0055;
const WSOLA_MIN_JUMP_SEC = 0.0022;
const WSOLA_TARGET_RADIUS_SEC = 0.0125;
const WSOLA_TRANSIENT_HOLD_SEC = 0.013;
const WSOLA_MIN_PEAK_NCC = 0.52;
const WSOLA_POLY_FALLBACK_NCC = 0.20;
const WSOLA_COARSE_PEAK_REL_THRESH = 0.84;
const WSOLA_FINE_PEAK_REL_THRESH = 0.88;
const WSOLA_MAX_PEAKS = 16;
const WSOLA_COARSE_LAG_STRIDE = 2;
const WSOLA_COARSE_INNER_STRIDE = 4;
const WSOLA_FINE_RADIUS = 3;
const WSOLA_FINE_INNER_STRIDE = 2;
const WSOLA_SILENCE_MEAN_SQ_FLOOR = 1e-6; // -60 dBFS (silence pur hors voix utile)

const coarsePeakCand = new Int32Array(WSOLA_MAX_PEAKS);
const coarsePeakNcc = new Float32Array(WSOLA_MAX_PEAKS);
const finePeakCand = new Int32Array(WSOLA_MAX_PEAKS);
const finePeakNcc = new Float32Array(WSOLA_MAX_PEAKS);
const fineRefineScratch = { cand: -1, ncc: -Infinity };

function clampSearch(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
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
 * Recherche NCC centrée sur `targetInt` (`±11 ms` en temps source) avec repli constructif `Coro`.
 */
export function findBestWsolaIncomingPos(
  pcm: Float32Array,
  assetSampleRate: number,
  naturalPos: number,
  targetPos: number,
  corrLenSrc: number,
  maxStart: number,
  isConvergingToTarget = false
): number {
  const n = pcm.length;
  if (maxStart <= 0 || corrLenSrc < 16) {
    return clampSearch(targetPos, 0, Math.max(0, n - 1));
  }

  const refInt = clampSearch(Math.round(naturalPos), 0, maxStart);
  let refEnergy = 0;
  let refCount = 0;
  for (let k = 0; k < corrLenSrc; k += WSOLA_COARSE_INNER_STRIDE) {
    const v = pcm[refInt + k];
    refEnergy += v * v;
    refCount++;
  }
  if (refCount > 0 && refEnergy / refCount < WSOLA_SILENCE_MEAN_SQ_FLOOR) {
    return clampSearch(targetPos, 0, maxStart);
  }

  const driftSrc = targetPos - naturalPos;
  const absDrift = Math.abs(driftSrc);
  const deadbandSrc = WSOLA_DRIFT_DEADBAND_SEC * assetSampleRate;
  const transientHoldSrc = Math.round(WSOLA_TRANSIENT_HOLD_SEC * assetSampleRate);
  if (absDrift <= deadbandSrc || (isConvergingToTarget && absDrift <= transientHoldSrc)) {
    return clampSearch(naturalPos, 0, maxStart);
  }

  const targetInt = clampSearch(Math.round(targetPos), 0, maxStart);
  const sign = driftSrc > 0 ? 1 : -1;
  const minJump = Math.max(8, Math.round(WSOLA_MIN_JUMP_SEC * assetSampleRate));
  const radius = Math.max(minJump, Math.round(WSOLA_TARGET_RADIUS_SEC * assetSampleRate));

  const loCand = Math.max(0, targetInt - radius, sign > 0 ? refInt + minJump : 0);
  const hiCand = Math.min(maxStart, targetInt + radius, sign < 0 ? refInt - minJump : maxStart);
  if (hiCand < loCand + WSOLA_COARSE_LAG_STRIDE * 2) {
    return absDrift > transientHoldSrc
      ? clampSearch(targetPos, 0, maxStart)
      : clampSearch(naturalPos, 0, maxStart);
  }

  // Passe 1 (grossière) : lagStride = 2, k += 4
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
      ? clampSearch(naturalPos, 0, maxStart)
      : clampSearch(targetPos, 0, maxStart);
  }

  // Passe 2 (fine) : lagStride = 1 sur ±3 échantillons autour des pics significatifs
  const coarseAcceptThresh = Math.min(
    WSOLA_MIN_PEAK_NCC * 0.85,
    Math.max(0.16, coarseMaxNcc * WSOLA_COARSE_PEAK_REL_THRESH)
  );
  let fineCount = 0;
  let fineMaxNcc = -Infinity;
  let bestFineCand = -1;
  for (let i = 0; i < coarseCount; i++) {
    if (coarsePeakNcc[i] < coarseAcceptThresh) continue;
    refineCandidateAroundIntoScratch(pcm, refInt, coarsePeakCand[i], loCand, hiCand, corrLenSrc);
    finePeakCand[fineCount] = fineRefineScratch.cand;
    finePeakNcc[fineCount] = fineRefineScratch.ncc;
    if (fineRefineScratch.ncc > fineMaxNcc) {
      fineMaxNcc = fineRefineScratch.ncc;
      bestFineCand = fineRefineScratch.cand;
    }
    fineCount++;
  }

  if (fineCount === 0 || fineMaxNcc < WSOLA_MIN_PEAK_NCC) {
    if (absDrift <= transientHoldSrc) {
      return clampSearch(naturalPos, 0, maxStart);
    }
    if (bestFineCand >= 0 && fineMaxNcc > WSOLA_POLY_FALLBACK_NCC) {
      return clampSearch(naturalPos + (bestFineCand - refInt), 0, maxStart);
    }
    return clampSearch(targetPos, 0, maxStart);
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
    if (absDrift <= transientHoldSrc) return clampSearch(naturalPos, 0, maxStart);
    if (bestFineCand >= 0 && fineMaxNcc > WSOLA_POLY_FALLBACK_NCC) {
      return clampSearch(naturalPos + (bestFineCand - refInt), 0, maxStart);
    }
    return clampSearch(targetPos, 0, maxStart);
  }

  // Garde anti-ping-pong sur voix graves (F0 < 91 Hz)
  if (bestDist >= absDrift && absDrift <= transientHoldSrc) {
    return clampSearch(naturalPos, 0, maxStart);
  }

  return clampSearch(naturalPos + (bestCand - refInt), 0, maxStart);
}
