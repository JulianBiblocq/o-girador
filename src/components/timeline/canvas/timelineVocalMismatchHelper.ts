/**
 * timelineVocalMismatchHelper.ts
 * Résout l'alerte de tempo (> 30 % ou saut intra-bloc multi-mesures) pour le rendu et le hit-testing Canvas Timeline.
 */
import type { Pattern } from '../../../types/pattern.types';
import {
  evaluateVocalTempoCompatibility,
  resolvePatternBlockStartMeasure,
} from '../../../utils/vocal/vocalTempoCompatibility';

export interface CellTempoMismatchInfo {
  patternRefBpm: number | null;
  effectiveMeasureBpm: number;
  relativeDiff: number;
  hasIntraBlockTempoJump?: boolean;
  intraBlockStartBpm?: number | null;
}

/**
 * Résout l'éventuelle alerte tempo (> 30 %) d'une cellule vocale Puxador, Coro ou bus Toada.
 */
export function resolveCellTempoMismatch(params: {
  isToada: boolean;
  instId?: string;
  instType?: string;
  activePattern?: Pattern | null;
  puxTrack?: { patterns?: Pattern[] } | null;
  coroTrack?: { patterns?: Pattern[] } | null;
  measureIdx: number;
  effectiveMeasureBpm: number;
  measureBpms?: readonly number[] | null;
  fallbackBpm?: number | null;
  packFallbackBpm?: number | null;
}): CellTempoMismatchInfo | null {
  const candidates: Pattern[] = [];
  if (params.isToada) {
    const pPat = params.puxTrack?.patterns?.find((p) => Boolean(p.measureAssignments?.[params.measureIdx]));
    const cPat = params.coroTrack?.patterns?.find((p) => Boolean(p.measureAssignments?.[params.measureIdx]));
    if (pPat) candidates.push(pPat);
    if (cPat) candidates.push(cPat);
  } else if (
    params.activePattern &&
    (params.instType === 'voice' || params.instId === 'puxador' || params.instId === 'coro')
  ) {
    candidates.push(params.activePattern);
  }

  let worst: CellTempoMismatchInfo | null = null;
  for (const pat of candidates) {
    const startMeasureIdx = resolvePatternBlockStartMeasure(pat, params.measureIdx);
    const res = evaluateVocalTempoCompatibility(pat, params.effectiveMeasureBpm, params.packFallbackBpm, {
      startMeasureIdx,
      measureBpms: params.measureBpms,
      fallbackBpm: params.fallbackBpm ?? params.effectiveMeasureBpm,
    });
    if (res.isIncompatible) {
      if (!worst || res.relativeDiff > worst.relativeDiff) {
        worst = {
          patternRefBpm: res.patternRefBpm,
          effectiveMeasureBpm: res.effectiveMeasureBpm,
          relativeDiff: res.relativeDiff,
          hasIntraBlockTempoJump: res.hasIntraBlockTempoJump,
          intraBlockStartBpm: res.intraBlockStartBpm,
        };
      }
    }
  }
  return worst;
}
