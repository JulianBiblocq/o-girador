/**
 * timelineVocalMismatchHelper.ts
 * Résout l'alerte de tempo (> 30 %) pour le rendu et le hit-testing Canvas Timeline.
 */
import type { Pattern } from '../../../types/pattern.types';
import { evaluateVocalTempoCompatibility } from '../../../utils/vocal/vocalTempoCompatibility';

export interface CellTempoMismatchInfo {
  patternRefBpm: number;
  effectiveMeasureBpm: number;
  relativeDiff: number;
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
    const res = evaluateVocalTempoCompatibility(pat, params.effectiveMeasureBpm, params.packFallbackBpm);
    if (res.isIncompatible && res.patternRefBpm !== null) {
      if (!worst || res.relativeDiff > worst.relativeDiff) {
        worst = {
          patternRefBpm: res.patternRefBpm,
          effectiveMeasureBpm: res.effectiveMeasureBpm,
          relativeDiff: res.relativeDiff,
        };
      }
    }
  }
  return worst;
}
