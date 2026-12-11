/**
 * offlineAuxSendsHelper.ts — Prises de départ Aux hors-ligne des Bus (Réverbe & Saturation) (< 35 lignes utiles).
 */
import { computePostBusCascadeLinearGain } from '../../audio/effects/postBusSendRouter';
import { percentToDb } from '../../hooks/audio-sync/audioParamsCache';
import { faderPositionToGain } from '../audioMath';

export function sendPctToLinear(pct: number | undefined): number {
  const db = percentToDb(pct ?? 0);
  return !Number.isFinite(db) || db <= -99 ? 0 : Math.pow(10, db / 20);
}

export function accumulateBusAuxSendsIntoBuffers(
  busL: Float32Array, busR: Float32Array, bus: any, allTracks: any[],
  revL: Float32Array, revR: Float32Array, distL: Float32Array, distR: Float32Array, disableFx: boolean
): void {
  if (disableFx || !bus) return;
  const vca = faderPositionToGain(bus.volumeVal ?? 75) * computePostBusCascadeLinearGain(allTracks, bus.id);
  if (vca <= 1e-6) return;
  const revG = vca * sendPctToLinear(bus.fxSends?.reverb ?? bus.reverbVal ?? 0);
  const distG = vca * sendPctToLinear(bus.fxSends?.distortion ?? 0);
  if (revG <= 1e-6 && distG <= 1e-6) return;
  const n = Math.min(busL.length, revL.length);
  for (let i = 0; i < n; i++) {
    if (revG > 1e-6) { revL[i] += busL[i] * revG; revR[i] += busR[i] * revG; }
    if (distG > 1e-6) { distL[i] += busL[i] * distG; distR[i] += busR[i] * distG; }
  }
}
