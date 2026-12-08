/**
 * vocalTempoCompatibility.ts
 * Résolveur pur de compatibilité entre le BPM de référence d'un chant
 * et le BPM effectif d'une mesure de Timeline (seuil strict ±30 %).
 */
import type { Pattern } from '../../types/pattern.types';

export const TEMPO_MISMATCH_THRESHOLD = 0.30;

export interface VocalTempoCompatibility {
  isCompatible: boolean;
  isIncompatible: boolean;
  patternRefBpm: number | null;
  effectiveMeasureBpm: number;
  relativeDiff: number;
}

function toPositiveBpm(raw: unknown): number | null {
  const num = Number(raw);
  return Number.isFinite(num) && num > 0 ? num : null;
}

/**
 * Résout le BPM vocal de référence d'un pattern (sampleBpm / recordedBpm /
 * vocalBaseBpm / packFallbackBpm si audio vocal présent). Retourne `null` pour
 * un pattern purement synthétique sans audio ni BPM vocal de référence.
 */
export function resolveVocalPatternReferenceBpm(
  pattern: Pattern | null | undefined,
  packFallbackBpm?: number | null
): number | null {
  if (!pattern) return null;
  const clip = pattern.vocalClip;
  const explicitBpm =
    toPositiveBpm(clip?.sampleBpm) ??
    toPositiveBpm(clip?.recordedBpm) ??
    toPositiveBpm(clip?.baseBpm) ??
    toPositiveBpm((pattern as any).recordedBpm) ??
    toPositiveBpm(pattern.vocalBaseBpm);
  if (explicitBpm !== null) return explicitBpm;

  const hasAudioVoice = Boolean(
    pattern.hasVocalAudio ||
      pattern.vocalAudioUrl ||
      pattern.vocalMode === 'micro' ||
      pattern.vocalMode === 'recorded' ||
      pattern.vocalMode === 'audio'
  );
  return hasAudioVoice ? toPositiveBpm(packFallbackBpm) : null;
}

/**
 * Résout le BPM effectif d'une mesure `measureIdx` avec repli sur `fallbackBpm`.
 */
export function resolveEffectiveMeasureBpm(
  measureIdx: number,
  measureBpms?: readonly number[] | null,
  fallbackBpm?: number | null
): number {
  const measureVal =
    Array.isArray(measureBpms) && measureIdx >= 0 && measureIdx < measureBpms.length
      ? toPositiveBpm(measureBpms[measureIdx])
      : null;
  return measureVal ?? toPositiveBpm(fallbackBpm) ?? 88;
}

/**
 * Évalue si un pattern vocal est compatible avec le BPM effectif d'une mesure.
 * Écart > 30 % (`Math.abs(eff - ref) / ref > 0.30`) => incompatible.
 */
export function evaluateVocalTempoCompatibility(
  pattern: Pattern | null | undefined,
  effectiveMeasureBpm: number,
  packFallbackBpm?: number | null
): VocalTempoCompatibility {
  const safeMeasureBpm = toPositiveBpm(effectiveMeasureBpm) ?? 88;
  const patternRefBpm = resolveVocalPatternReferenceBpm(pattern, packFallbackBpm);
  if (patternRefBpm === null) {
    return {
      isCompatible: true,
      isIncompatible: false,
      patternRefBpm: null,
      effectiveMeasureBpm: safeMeasureBpm,
      relativeDiff: 0,
    };
  }
  const relativeDiff = Math.abs(safeMeasureBpm - patternRefBpm) / patternRefBpm;
  const isIncompatible = relativeDiff > TEMPO_MISMATCH_THRESHOLD + 1e-9;
  return {
    isCompatible: !isIncompatible,
    isIncompatible,
    patternRefBpm,
    effectiveMeasureBpm: safeMeasureBpm,
    relativeDiff,
  };
}

/**
 * Formate l'info-bulle bilingue FR / PT-BR en cas d'écart de tempo > 30 %.
 */
export function formatVocalTempoMismatchTooltip(
  patternRefBpm: number,
  effectiveMeasureBpm: number,
  lang: string
): string {
  const ref = Math.round(patternRefBpm);
  const meas = Math.round(effectiveMeasureBpm);
  if (lang === 'pt') {
    return `Diferença de tempo > 30 % (canto: ${ref} BPM / compasso: ${meas} BPM)`;
  }
  return `Écart de tempo > 30 % (chant : ${ref} BPM / mesure : ${meas} BPM)`;
}
