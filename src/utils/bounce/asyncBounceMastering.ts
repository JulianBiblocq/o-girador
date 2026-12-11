/**
 * asyncBounceMastering.ts — Master Bus & Normalisation -14 LUFS non-bloquants (< 50 ms par tranche) (< 130 lignes).
 */
import { primeMasterBusBypassMixes } from '../../audio/worklet/master-bus/masterBusBypassRamp';
import { processMasterStage3AdaaAndLimiter } from '../../audio/worklet/master-bus/masterBusAdaaLimiter';
import { processMasterBusDspBlock } from '../../audio/worklet/master-bus/masterBusProcessor';
import {
  MASTER_LOOKAHEAD_SAMPLES,
  MasterBusDspParams,
  createMasterBusDspState,
  updateMasterBusDspParams,
} from '../../audio/worklet/master-bus/masterBusWorkletTypes';
import {
  BOUNCE_CEILING_DBFS,
  BOUNCE_MAX_PEAK_SHAVE_DB,
  BOUNCE_TARGET_LUFS,
  BounceLoudnessCalibrationResult,
  computeKWeightingCoeffs,
} from '../bounceLoudnessCalibrator';
import { throwIfBounceAborted } from '../bounceAbortController';
import { BounceProgressCallback, maybeYieldTimeSlice, nowPerfMs } from './offlineProgressHelper';

export async function processOfflineMasterBusAsync(
  chL: Float32Array, chR: Float32Array, sr: number,
  params?: Partial<MasterBusDspParams>, scL?: Float32Array | null, scR?: Float32Array | null,
  budgetMs = 30,
  signal?: AbortSignal
): Promise<void> {
  throwIfBounceAborted(signal);
  const state = createMasterBusDspState(sr);
  updateMasterBusDspParams(state, { telemetryEnabled: true, ...params });
  primeMasterBusBypassMixes(state);
  const sliceRef = { value: nowPerfMs() };
  let blockCount = 0;

  for (let offset = 0; offset < chL.length; offset += 128) {
    const len = Math.min(128, chL.length - offset);
    const subL = chL.subarray(offset, offset + len), subR = chR.subarray(offset, offset + len);
    const subScL = scL ? scL.subarray(offset, offset + len) : null;
    const subScR = scR ? scR.subarray(offset, offset + len) : null;
    processMasterBusDspBlock(state, subL, subR, subScL, subScR, subL, subR, len);
    if ((++blockCount & 255) === 0) await maybeYieldTimeSlice(sliceRef, budgetMs, signal);
  }
}

export async function calibrateBounceLoudnessAsync(
  left: Float32Array, right: Float32Array, sampleRate: number,
  onProgress?: BounceProgressCallback, budgetMs = 30, signal?: AbortSignal
): Promise<BounceLoudnessCalibrationResult> {
  throwIfBounceAborted(signal);
  const n = Math.min(left.length, right.length);
  if (n === 0) return { integratedLufsBefore: -100, integratedLufsAfter: -100, appliedGainDb: 0, finalPeakDb: -100 };

  const sr = sampleRate > 8000 ? sampleRate : 48000, { shelf: sC, rlb: rC } = computeKWeightingCoeffs(sr);
  const hop = Math.max(1, Math.round(0.1 * sr)), subEnergies: number[] = [];
  let sX1L = 0, sX2L = 0, sY1L = 0, sY2L = 0, rX1L = 0, rX2L = 0, rY1L = 0, rY2L = 0;
  let sX1R = 0, sX2R = 0, sY1R = 0, sY2R = 0, rX1R = 0, rX2R = 0, rY1R = 0, rY2R = 0;
  let peakLin = 0, subSum = 0, subCount = 0;
  const sliceRef = { value: nowPerfMs() }, chunk = 32768;

  for (let start = 0; start < n; start += chunk) {
    const end = Math.min(n, start + chunk);
    for (let i = start; i < end; i++) {
      const xL = left[i], xR = right[i], p = Math.max(Math.abs(xL), Math.abs(xR));
      if (p > peakLin) peakLin = p;
      const uL = sC.b0 * xL + sC.b1 * sX1L + sC.b2 * sX2L - sC.a1 * sY1L - sC.a2 * sY2L;
      sX2L = sX1L; sX1L = xL; sY2L = sY1L; sY1L = uL;
      const yL = rC.b0 * uL + rC.b1 * rX1L + rC.b2 * rX2L - rC.a1 * rY1L - rC.a2 * rY2L;
      rX2L = rX1L; rX1L = uL; rY2L = rY1L; rY1L = yL;
      const uR = sC.b0 * xR + sC.b1 * sX1R + sC.b2 * sX2R - sC.a1 * sY1R - sC.a2 * sY2R;
      sX2R = sX1R; sX1R = xR; sY2R = sY1R; sY1R = uR;
      const yR = rC.b0 * uR + rC.b1 * rX1R + rC.b2 * rX2R - rC.a1 * rY1R - rC.a2 * rY2R;
      rX2R = rX1R; rX1R = uR; rY2R = rY1R; rY1R = yR;
      subSum += yL * yL + yR * yR;
      if (++subCount === hop) { subEnergies.push(subSum / subCount); subSum = 0; subCount = 0; }
    }
    if (end < n) await maybeYieldTimeSlice(sliceRef, budgetMs, signal);
  }
  if (subCount > 0 && subEnergies.length === 0) subEnergies.push(subSum / subCount);
  const peakDb = peakLin > 1e-6 ? 20 * Math.log10(peakLin) : -100;
  if (peakLin <= 1e-6 || subEnergies.length === 0) return { integratedLufsBefore: -100, integratedLufsAfter: -100, appliedGainDb: 0, finalPeakDb: -100 };

  const blocks400: number[] = [];
  if (subEnergies.length < 4) blocks400.push(subEnergies.reduce((a, b) => a + b, 0) / subEnergies.length);
  else for (let j = 0; j <= subEnergies.length - 4; j++) blocks400.push(0.25 * (subEnergies[j] + subEnergies[j + 1] + subEnergies[j + 2] + subEnergies[j + 3]));
  const absGateZ = Math.pow(10, (-70 + 0.691) / 10), activeBlocks = blocks400.filter((z) => z > absGateZ);
  if (activeBlocks.length === 0) return { integratedLufsBefore: -100, integratedLufsAfter: -100, appliedGainDb: 0, finalPeakDb: -100 };
  const meanActiveZ = activeBlocks.reduce((a, b) => a + b, 0) / activeBlocks.length;
  const gated = activeBlocks.filter((z) => z > meanActiveZ * 0.1), finalBlocks = gated.length > 0 ? gated : activeBlocks;
  const integratedLufs = -0.691 + 10 * Math.log10(finalBlocks.reduce((a, b) => a + b, 0) / finalBlocks.length);
  if (!Number.isFinite(integratedLufs) || integratedLufs < -65) return { integratedLufsBefore: -100, integratedLufsAfter: -100, appliedGainDb: 0, finalPeakDb: -100 };

  onProgress?.(75, 'Calibration -14 LUFS & limiteur de crête...', 'Calibrando -14 LUFS e limitador de pico...');
  const desiredGainDb = Math.max(0, Math.min(12.0, BOUNCE_TARGET_LUFS - integratedLufs));
  const maxAllowedGainDb = (BOUNCE_CEILING_DBFS - peakDb) + BOUNCE_MAX_PEAK_SHAVE_DB;
  const appliedGainDb = desiredGainDb > 0 ? Math.max(0, Math.min(desiredGainDb, maxAllowedGainDb)) : (peakDb > BOUNCE_CEILING_DBFS ? BOUNCE_CEILING_DBFS - peakDb : 0);
  const gainLin = Math.pow(10, appliedGainDb / 20), ceilingLin = Math.pow(10, BOUNCE_CEILING_DBFS / 20);
  let postPeak = 0;
  for (let start = 0; start < n; start += 65536) {
    const end = Math.min(n, start + 65536);
    for (let i = start; i < end; i++) {
      const l = left[i] * gainLin, r = right[i] * gainLin;
      left[i] = l; right[i] = r;
      const p = Math.max(Math.abs(l), Math.abs(r));
      if (p > postPeak) postPeak = p;
    }
    if (end < n) await maybeYieldTimeSlice(sliceRef, budgetMs, signal);
  }

  if (postPeak > ceilingLin) {
    const state = createMasterBusDspState(sr);
    updateMasterBusDspParams(state, { softClipEnabled: false, ceilingDb: BOUNCE_CEILING_DBFS, ecoBypassAesthetic: false });
    state.smoothCeilingLin = ceilingLin;
    const bufL = new Float32Array(128), bufR = new Float32Array(128), total = n + MASTER_LOOKAHEAD_SAMPLES;
    postPeak = 0;
    let blk = 0;
    for (let offset = 0; offset < total; offset += 128) {
      const len = Math.min(128, total - offset);
      for (let k = 0; k < len; k++) { const idx = offset + k; bufL[k] = idx < n ? left[idx] : 0; bufR[k] = idx < n ? right[idx] : 0; }
      processMasterStage3AdaaAndLimiter(state, bufL, bufR, len);
      for (let k = 0; k < len; k++) {
        const outIdx = offset + k - MASTER_LOOKAHEAD_SAMPLES;
        if (outIdx >= 0 && outIdx < n) {
          left[outIdx] = bufL[k]; right[outIdx] = bufR[k];
          const p = Math.max(Math.abs(bufL[k]), Math.abs(bufR[k]));
          if (p > postPeak) postPeak = p;
        }
      }
      if ((++blk & 255) === 0) await maybeYieldTimeSlice(sliceRef, budgetMs, signal);
    }
  }
  return { integratedLufsBefore: integratedLufs, integratedLufsAfter: integratedLufs + appliedGainDb, appliedGainDb, finalPeakDb: postPeak > 1e-6 ? 20 * Math.log10(postPeak) : -100 };
}
