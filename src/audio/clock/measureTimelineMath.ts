/**
 * measureTimelineMath.ts — Calculs purs de BPM effectif, prochain index, grille discrète et rampe (< 100 lignes).
 */
import { getRodaMeasureGeometry, normalizeTimeSig, resolveActiveBeatResolutions } from '../../utils/rodaTimeSigGeometry';
import { resolveActivePattern } from '../../workers/compiler/patternResolver';
import { EffectiveBpmInput, MeasureSpanRecordInput, MeasureSpanSlot } from './measureTimelineTypes';

const gcd = (a: number, b: number): number => (b === 0 ? a : gcd(b, a % b));

export function resolveEffectiveMeasureBpm(p: EffectiveBpmInput): number {
  if (p.isSpeedTrainerActive && p.speedTrainerBpm && p.speedTrainerBpm > 0) return p.speedTrainerBpm;
  const totalM = Math.max(1, p.totalMeasures || 1);
  const mIdx = ((p.measureIdx % totalM) + totalM) % totalM;
  const raw = p.measureBpms?.[mIdx];
  return typeof raw === 'number' && Number.isFinite(raw) && raw > 0 ? raw : Math.max(1, p.fallbackBpm || 100);
}

export function resolvePredictedNextMeasure(
  currM: number,
  totalM: number,
  soloId: number | null | undefined,
  st: any,
  pendingM?: number | null
): number | null {
  const safeTotal = Math.max(1, totalM || 1), lastM = safeTotal - 1;
  const safeCurr = ((currM % safeTotal) + safeTotal) % safeTotal;
  if (soloId !== null && soloId !== undefined) return safeCurr;
  const q = pendingM ?? st?.queuedMeasure;
  if (q !== null && q !== undefined) return Math.max(0, Math.min(lastM, q));
  if (st?.isLoopBypassed) return safeCurr >= lastM ? null : safeCurr + 1;

  const loopMode = st?.loopMode ?? 'infinite', loopIter = st?.currentLoopIteration ?? 1;
  const fixedReached = typeof loopMode === 'number' && loopMode > 0 && loopIter >= loopMode;
  const regionActive = Boolean(st?.isLoopRegionActive && st?.loopStartMeasure !== null && st?.loopEndMeasure !== null);
  if (regionActive) {
    const lStart = Math.max(0, Math.min(lastM, st.loopStartMeasure));
    const lEnd = Math.max(lStart, Math.min(lastM, st.loopEndMeasure));
    if (safeCurr === lEnd) {
      if (st?.isLoopExitRequested) return lEnd >= lastM ? null : lEnd + 1;
      if (fixedReached || st?.isLooping === false) return null;
      return lStart;
    }
    return safeCurr >= lastM ? lStart : safeCurr + 1;
  }
  if (safeCurr >= lastM) {
    const isOneShot = loopMode === 1 || st?.isLooping === false || st?.isLoopExitRequested || fixedReached;
    return isOneShot ? null : 0;
  }
  return safeCurr + 1;
}

export function computeMeasureGridSteps(rawSig: string, tracks?: any[], measureIdx = 0, soloId: number | null = null): number {
  const geom = getRodaMeasureGeometry(rawSig);
  let subLcm = geom.isCompound ? 6 : geom.defaultSubdivisions;
  if (tracks && tracks.length > 0) {
    for (let i = 0; i < tracks.length; i++) {
      const t = tracks[i];
      if (!t || t.isBusFolder || t.isLinkFolder) continue;
      const pat = resolveActivePattern(t, tracks, measureIdx, soloId !== null, soloId);
      if (!pat) continue;
      const res = resolveActiveBeatResolutions(geom.timeSig, pat);
      for (let b = 0; b < res.length; b++) {
        const s = Math.max(1, res[b] || geom.defaultSubdivisions);
        subLcm = Math.min(24, (subLcm * s) / gcd(subLcm, s));
      }
      if (typeof pat.steps === 'number' && pat.steps > geom.beatsCount && pat.steps % geom.beatsCount === 0) {
        const ps = pat.steps / geom.beatsCount;
        subLcm = Math.min(24, (subLcm * ps) / gcd(subLcm, ps));
      }
    }
  }
  return Math.max(geom.defaultSteps, Math.min(geom.maxTicks, geom.beatsCount * subLcm));
}

export function fillMeasureSlotTiming(
  slot: MeasureSpanSlot,
  mIdx: number,
  nextM: number | null,
  startSec: number,
  p: MeasureSpanRecordInput
): void {
  const totalM = Math.max(1, p.totalMeasures || 1);
  const sig = normalizeTimeSig(p.measureTimeSigs?.[mIdx] || '4/4');
  const geom = getRodaMeasureGeometry(sig);
  const b0 = resolveEffectiveMeasureBpm({ ...p, measureIdx: mIdx });
  const trans = p.measureBpmTransitions?.[mIdx] || 'immediate';
  const canRamp = !p.isPreRoll && !p.isSpeedTrainerActive && trans !== 'immediate' && nextM !== null && mIdx < totalM - 1;
  const b1 = canRamp ? resolveEffectiveMeasureBpm({ ...p, measureIdx: nextM! }) : b0;

  slot.currTimeSig = sig;
  slot.maxTicks = geom.maxTicks;
  slot.beatsCount = geom.beatsCount;
  slot.gridSteps = computeMeasureGridSteps(sig, p.tracks, mIdx, p.soloPatternPlayId ?? null);
  slot.startAudioSec = startSec;
  slot.hasRamp = canRamp && Math.abs(b1 - b0) >= 0.05;

  if (p.isPreRoll && p.preRollDurationSec && p.preRollDurationSec > 0) {
    slot.durationSec = p.preRollDurationSec;
  } else if (!slot.hasRamp) {
    slot.durationSec = (geom.maxTicks * 2.5) / b0;
  } else {
    let acc = 0;
    slot.tickOffsetsSec[0] = 0;
    for (let k = 0; k < geom.maxTicks; k++) {
      const r = k / geom.maxTicks, sr = trans === 'bezier' ? r * r * (3 - 2 * r) : r;
      acc += 2.5 / Math.max(1, b0 + (b1 - b0) * sr);
      slot.tickOffsetsSec[k + 1] = acc;
    }
    slot.durationSec = acc;
  }
  slot.endAudioSec = startSec + slot.durationSec;
}
