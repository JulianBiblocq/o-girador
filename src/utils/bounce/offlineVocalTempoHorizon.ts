/**
 * offlineVocalTempoHorizon.ts — Compilation de l'horizon temporel BPM / courbes
 * pour le rendu hors-ligne des phrases vocales élastiques.
 */
import type { VocalTempoCurveType, VocalTempoHorizonSegment } from '../../audio/worklet/vocalPsolaWorkletTypes';
import { type CompiledVocalHorizonSegment, compileTempoHorizonSegments } from '../../audio/worklet/vocalTempoHorizonMath';
import type { BaqueCycleTimingResult } from '../baqueBounceTiming';

/** Construit et compile la table d'horizon temporel complète pour le rendu offline. */
export function buildOfflineVocalTempoHorizon(
  timing: BaqueCycleTimingResult,
  unrolledBpms: readonly number[],
  unrolledBpmTransitions: readonly string[] | undefined,
  sampleRate: number
): CompiledVocalHorizonSegment[] {
  const sr = Math.max(8000, sampleRate);
  const segs: VocalTempoHorizonSegment[] = [];
  let absBeats = 0;

  for (let m = 0; m < timing.totalMeasures; m++) {
    const startSec = timing.measureStartsSec[m] ?? 0;
    const durSec = Math.max(0.05, timing.measureDurationsSec[m] ?? 2);
    const startFrame = Math.round(startSec * sr);
    const endFrame = Math.max(startFrame + 1, Math.round((startSec + durSec) * sr));
    const beatsSpan = Math.max(1, (timing.measureTicks[m] || 96) / 24);
    const startBpm = Math.max(20, Number(unrolledBpms[m] ?? timing.bpm ?? 88));
    const rawTr = unrolledBpmTransitions?.[m];
    const curve: VocalTempoCurveType =
      (rawTr === 'ramp' || rawTr === 'bezier') && m + 1 < timing.totalMeasures ? rawTr : 'immediate';
    const endBpm =
      curve !== 'immediate'
        ? Math.max(20, Number(unrolledBpms[m + 1] ?? startBpm))
        : startBpm;

    segs.push({
      startFrame,
      endFrame,
      startAbsBeats: absBeats,
      beatsSpan,
      startBpm,
      endBpm,
      curve,
      curveStartRatio: 0,
      measureIdx: m,
      seqId: m,
    });
    absBeats += beatsSpan;
  }

  return compileTempoHorizonSegments(segs);
}
