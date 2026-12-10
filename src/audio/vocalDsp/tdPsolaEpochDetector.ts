/**
 * tdPsolaEpochDetector.ts
 * Étage 2 du moteur DSP Vocal Studio (Sequenciador) :
 * Extraction des Époques Glottiques (GCI) verrouillée en phase directement sur `rawAudio`
 * (méthode Cantador Lot 8d anti-saut d'octave H2 > H1, fenêtre 0.48*T0, passe grossière + fine + parabolique).
 */
import { type VocalFrameClassification, analyzeVocalFrames } from './vocalTransientSeparator';

export interface GlottalEpochAnalysis {
  epochs: Float32Array;
  epochPeriods: Float32Array;
  epochVoiced: Uint8Array;
  framePeriods: Float32Array;
  voicedMask: Uint8Array;
  hopSamples: number;
}

/** Filtre passe-bande zéro-phase (80 Hz - 900 Hz) conservé pour compatibilité diagnostique. */
export function filterZeroPhaseFundamentalBand(rawAudio: Float32Array, sampleRate: number): Float32Array {
  const n = rawAudio.length;
  const buf = new Float32Array(n);
  if (n < 4 || sampleRate <= 0) return new Float32Array(rawAudio);
  const hpA = Math.exp((-2 * Math.PI * 80) / sampleRate);
  const lpA = Math.exp((-2 * Math.PI * 900) / sampleRate);
  let hp = 0;
  let xPrev = rawAudio[0];
  let lp = 0;
  for (let i = 0; i < n; i++) {
    const x = rawAudio[i];
    hp = hpA * (hp + x - xPrev);
    xPrev = x;
    lp = lpA * lp + (1 - lpA) * hp;
    buf[i] = lp;
  }
  hp = 0;
  xPrev = buf[n - 1];
  lp = 0;
  for (let i = n - 1; i >= 0; i--) {
    const x = buf[i];
    hp = hpA * (hp + x - xPrev);
    xPrev = x;
    lp = lpA * lp + (1 - lpA) * hp;
    buf[i] = lp;
  }
  return buf;
}

function refinePeakSubSample(sig: Float32Array, idx: number): number {
  if (idx <= 0 || idx >= sig.length - 1) return idx;
  const ym1 = sig[idx - 1];
  const y0 = sig[idx];
  const yp1 = sig[idx + 1];
  const denom = ym1 - 2 * y0 + yp1;
  if (Math.abs(denom) < 1e-9) return idx;
  const delta = (0.5 * (ym1 - yp1)) / denom;
  return idx + Math.max(-0.5, Math.min(0.5, delta));
}

function refineScoreSubSample(idx: number, sMinus: number, sZero: number, sPlus: number): number {
  if (!Number.isFinite(sMinus) || !Number.isFinite(sZero) || !Number.isFinite(sPlus)) return idx;
  const denom = sMinus - 2 * sZero + sPlus;
  if (denom >= -1e-9) return idx;
  const delta = (0.5 * (sMinus - sPlus)) / denom;
  return idx + Math.max(-0.5, Math.min(0.5, delta));
}

function computeRawNcc(
  rawAudio: Float32Array,
  centerA: number,
  centerB: number,
  halfWin: number,
  step: number
): number {
  let dot = 0;
  let e1 = 0;
  let e2 = 0;
  for (let k = -halfWin; k <= halfWin; k += step) {
    const a = rawAudio[centerA + k];
    const b = rawAudio[centerB + k];
    dot += a * b;
    e1 += a * a;
    e2 += b * b;
  }
  const denom = e1 * e2;
  return denom > 1e-12 ? dot / Math.sqrt(denom) : 0;
}

function resolveAntiOctavePeriod(
  rawAudio: Float32Array,
  centerIdx: number,
  candidateT0: number,
  sampleRate: number
): number {
  const maxPeriod = Math.floor(sampleRate / 70);
  const dblT0 = Math.round(candidateT0 * 2);
  if (dblT0 > maxPeriod) return candidateT0;
  const halfWin = Math.max(8, Math.round(0.48 * candidateT0));
  const roundT0 = Math.round(candidateT0);
  if (centerIdx - halfWin < 0 || centerIdx + dblT0 + halfWin >= rawAudio.length) {
    return candidateT0;
  }
  const step = halfWin > 80 ? 2 : 1;
  const nccSingle = computeRawNcc(rawAudio, centerIdx, centerIdx + roundT0, halfWin, step);
  const nccDouble = computeRawNcc(rawAudio, centerIdx, centerIdx + dblT0, halfWin, step);
  return nccDouble > nccSingle + 0.04 ? dblT0 : candidateT0;
}

function alignEpochPhaseLocked(
  rawAudio: Float32Array,
  prevEpochFloat: number,
  prevEpochInt: number,
  period: number
): number {
  const n = rawAudio.length;
  const expectedFloat = prevEpochFloat + period;
  const s0 = Math.max(1, Math.min(n - 2, Math.round(prevEpochFloat + 0.78 * period)));
  const s1 = Math.max(s0, Math.min(n - 2, Math.round(prevEpochFloat + 1.22 * period)));
  const maxBound = Math.min(prevEpochInt, n - 1 - s1);
  const halfWin = Math.max(4, Math.min(Math.round(0.48 * period), maxBound));
  if (s0 > s1 || maxBound < 4) {
    return Math.min(n - 2, Math.max(1, Math.round(expectedFloat)));
  }

  const tol = Math.max(1, 0.22 * period);
  const scoreAt = (cand: number, step: number): number => {
    const ncc = computeRawNcc(rawAudio, prevEpochInt, cand, halfWin, step);
    const phaseErr = (cand - expectedFloat) / tol;
    return ncc - 0.04 * phaseErr * phaseErr;
  };

  const coarseStep = period > 96 ? 2 : 1;
  const coarseInner = halfWin > 80 ? 2 : 1;
  let bestCoarse = Math.min(s1, Math.max(s0, Math.round(expectedFloat)));
  let bestCoarseScore = -Infinity;
  for (let cand = s0; cand <= s1; cand += coarseStep) {
    const sc = scoreAt(cand, coarseInner);
    if (sc > bestCoarseScore) {
      bestCoarseScore = sc;
      bestCoarse = cand;
    }
  }

  const fineStart = Math.max(s0, bestCoarse - coarseStep - 1);
  const fineEnd = Math.min(s1, bestCoarse + coarseStep + 1);
  let bestFine = bestCoarse;
  let bestFineScore = -Infinity;
  const fineScores = new Map<number, number>();
  for (let cand = fineStart; cand <= fineEnd; cand++) {
    const sc = scoreAt(cand, 1);
    fineScores.set(cand, sc);
    if (sc > bestFineScore) {
      bestFineScore = sc;
      bestFine = cand;
    }
  }

  if (bestFine > s0 && bestFine < s1) {
    const sm = fineScores.get(bestFine - 1) ?? scoreAt(bestFine - 1, 1);
    const sp = fineScores.get(bestFine + 1) ?? scoreAt(bestFine + 1, 1);
    return refineScoreSubSample(bestFine, sm, bestFineScore, sp);
  }
  return bestFine;
}

/**
 * Lisse le masque voisé par époque (Verrou B : hystérésis anti-bagotement WSOLA <-> TD-PSOLA) :
 * - Comble les micro-trous non voisés (< 15 ms, ex. 1–2 périodes rugueuses dans une voyelle).
 * - Supprime les micro-îlots voisés isolés (< 28 ms) sur une attaque ou fin de voyelle soufflée.
 */
function smoothEpochVoicedHysteresis(
  epochs: Float32Array,
  rawVoiced: Uint8Array,
  sampleRate: number
): Uint8Array {
  const count = epochs.length;
  const smoothed = new Uint8Array(rawVoiced);
  if (count < 3 || sampleRate <= 0) return smoothed;

  const minUnvoicedHoleSamples = Math.round(0.015 * sampleRate);
  const minVoicedIslandSamples = Math.round(0.028 * sampleRate);

  const flipShortRuns = (targetVal: 0 | 1, minDurSamples: number): void => {
    let i = 0;
    while (i < count) {
      if (smoothed[i] !== targetVal) {
        i++;
        continue;
      }
      const start = i;
      while (i < count && smoothed[i] === targetVal) i++;
      const end = i;
      const hasLeftNeighbor = start > 0;
      const hasRightNeighbor = end < count;
      if (!hasLeftNeighbor && !hasRightNeighbor) continue;
      const runDur = end < count ? epochs[end] - epochs[start] : epochs[end - 1] - epochs[start];
      const shouldBridge =
        targetVal === 0
          ? hasLeftNeighbor && hasRightNeighbor && runDur < minDurSamples
          : runDur < minDurSamples;
      if (shouldBridge) {
        const replacement = targetVal === 0 ? 1 : 0;
        for (let k = start; k < end; k++) smoothed[k] = replacement;
      }
    }
  };

  flipShortRuns(0, minUnvoicedHoleSamples);
  flipShortRuns(1, minVoicedIslandSamples);
  return smoothed;
}

/**
 * Détecte les époques glottiques (GCI) sur un signal vocal mono avec suivi séquentiel verrouillé en phase.
 */
export function detectGlottalEpochs(
  rawAudio: Float32Array,
  sampleRate: number,
  frames?: VocalFrameClassification[]
): GlottalEpochAnalysis {
  const n = rawAudio.length;
  const resolvedFrames = frames ?? analyzeVocalFrames(rawAudio, sampleRate, 10);
  const hopSamples = Math.max(64, Math.round(0.01 * sampleRate));
  const numFrames = Math.max(1, resolvedFrames.length);
  const framePeriods = new Float32Array(numFrames);
  const voicedMask = new Uint8Array(n);
  const defaultT0 = Math.max(24, Math.round(sampleRate / 180));

  for (let f = 0; f < resolvedFrames.length; f++) {
    const fr = resolvedFrames[f];
    framePeriods[f] = Math.max(16, fr.estimatedPeriodSamples || defaultT0);
    const v = fr.isUnvoicedOrTransient ? 0 : 1;
    for (let i = fr.startSample; i < fr.endSample && i < n; i++) voicedMask[i] = v;
  }

  const epochs: number[] = [];
  const epochPeriods: number[] = [];
  const rawEpochVoiced: number[] = [];
  let cursor = 0;

  while (cursor < n - 2) {
    const fIdx = Math.min(numFrames - 1, Math.floor(cursor / hopSamples));
    let t0 = Math.max(16, framePeriods[fIdx] || defaultT0);
    if (voicedMask[cursor] === 0) {
      epochs.push(cursor);
      epochPeriods.push(t0);
      rawEpochVoiced.push(0);
      cursor += Math.round(t0);
      continue;
    }

    t0 = resolveAntiOctavePeriod(rawAudio, cursor, t0, sampleRate);
    const searchEnd = Math.min(n - 2, Math.round(cursor + t0));
    let seedIdx = Math.max(1, cursor);
    let bestVal = -Infinity;
    for (let s = seedIdx; s <= searchEnd; s++) {
      if (rawAudio[s] > bestVal) {
        bestVal = rawAudio[s];
        seedIdx = s;
      }
    }
    let mk = refinePeakSubSample(rawAudio, seedIdx);
    let trackedPeriod = resolveAntiOctavePeriod(rawAudio, Math.round(mk), t0, sampleRate);
    epochs.push(mk);
    epochPeriods.push(trackedPeriod);
    rawEpochVoiced.push(1);

    while (mk < n - 2) {
      const curInt = Math.min(n - 2, Math.max(1, Math.round(mk)));
      const nextFrameIdx = Math.min(numFrames - 1, Math.floor(curInt / hopSamples));
      let pLocal = Math.max(16, framePeriods[nextFrameIdx] || trackedPeriod);
      if (pLocal < 0.65 * trackedPeriod || pLocal > 1.55 * trackedPeriod) {
        pLocal = trackedPeriod;
      }
      const expected = Math.round(mk + pLocal);
      if (expected >= n - 2 || voicedMask[expected] === 0) {
        cursor = Math.round(mk + pLocal);
        break;
      }
      const nextMk = alignEpochPhaseLocked(rawAudio, mk, curInt, pLocal);
      const actualPeriod = Math.max(16, nextMk - mk);
      epochs.push(nextMk);
      epochPeriods.push(actualPeriod);
      rawEpochVoiced.push(1);
      trackedPeriod = actualPeriod;
      mk = nextMk;
    }
  }

  const epochsArr = Float32Array.from(epochs);
  const epochVoiced = smoothEpochVoicedHysteresis(epochsArr, Uint8Array.from(rawEpochVoiced), sampleRate);

  return {
    epochs: epochsArr,
    epochPeriods: Float32Array.from(epochPeriods),
    epochVoiced,
    framePeriods,
    voicedMask,
    hopSamples,
  };
}
