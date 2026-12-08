/**
 * vocalTempoCompatibility.ts
 * Résolveur pur de compatibilité entre le BPM de référence d'un chant,
 * le BPM effectif d'une mesure et les sauts de tempo intra-bloc (> 30 %).
 */
import type { Pattern } from '../../types/pattern.types';

export const TEMPO_MISMATCH_THRESHOLD = 0.30;

export interface VocalTempoSpanContext {
  startMeasureIdx: number;
  measureBpms?: readonly number[] | null;
  fallbackBpm?: number | null;
  spanMeasures?: number;
}

export interface VocalTempoCompatibility {
  isCompatible: boolean;
  isIncompatible: boolean;
  patternRefBpm: number | null;
  effectiveMeasureBpm: number;
  relativeDiff: number;
  hasIntraBlockTempoJump?: boolean;
  intraBlockStartBpm?: number | null;
  offendingMeasureIdx?: number | null;
}

function toPositiveBpm(raw: unknown): number | null {
  const num = Number(raw);
  return Number.isFinite(num) && num > 0 ? num : null;
}

/**
 * Calcule l'empan en mesures d'un pattern vocal (>= 1).
 */
export function resolvePatternSpanMeasures(pattern: Pattern | null | undefined): number {
  if (!pattern) return 1;
  return Math.max(1, Math.round((pattern.steps || 16) / 16));
}

/**
 * Détermine la mesure de départ (`startM`) du bloc multi-mesures contenant `measureIdx`.
 */
export function resolvePatternBlockStartMeasure(
  pattern: Pattern | null | undefined,
  measureIdx: number
): number {
  const safeIdx = Math.max(0, Math.floor(measureIdx));
  const span = resolvePatternSpanMeasures(pattern);
  if (!pattern || span <= 1 || safeIdx === 0) return safeIdx;
  let runStart = safeIdx;
  while (runStart > 0 && pattern.measureAssignments?.[runStart - 1] === true) {
    runStart--;
  }
  const relativeIdx = (safeIdx - runStart) % span;
  return safeIdx - relativeIdx;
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
 * Évalue si un pattern vocal est compatible avec le BPM effectif d'une mesure
 * ainsi que, pour un pattern multi-mesures (`spanMeasures > 1`), sur toute la plage
 * `[startM .. startM + spanMeasures - 1]` (y compris saut de tempo intra-bloc > 30 %).
 */
export function evaluateVocalTempoCompatibility(
  pattern: Pattern | null | undefined,
  effectiveMeasureBpm: number,
  packFallbackBpm?: number | null,
  spanContext?: VocalTempoSpanContext
): VocalTempoCompatibility {
  const safeMeasureBpm = toPositiveBpm(effectiveMeasureBpm) ?? 88;
  const patternRefBpm = resolveVocalPatternReferenceBpm(pattern, packFallbackBpm);

  let worstDiff = patternRefBpm !== null ? Math.abs(safeMeasureBpm - patternRefBpm) / patternRefBpm : 0;
  let worstMeasureBpm = safeMeasureBpm;
  let isIncompatible = patternRefBpm !== null && worstDiff > TEMPO_MISMATCH_THRESHOLD + 1e-9;
  let hasIntraBlockTempoJump = false;
  let intraBlockStartBpm: number | null = null;
  let offendingMeasureIdx: number | null = isIncompatible ? (spanContext?.startMeasureIdx ?? null) : null;

  if (spanContext) {
    const spanMeasures = Math.max(
      1,
      Math.round(spanContext.spanMeasures ?? resolvePatternSpanMeasures(pattern))
    );
    if (spanMeasures > 1) {
      const startM = Math.max(0, Math.floor(spanContext.startMeasureIdx));
      const lastMeasureBpm =
        Array.isArray(spanContext.measureBpms) && spanContext.measureBpms.length > 0
          ? toPositiveBpm(spanContext.measureBpms[spanContext.measureBpms.length - 1])
          : null;
      const spanFallback = toPositiveBpm(spanContext.fallbackBpm) ?? lastMeasureBpm ?? safeMeasureBpm;
      const blockBpms: number[] = [];
      for (let offset = 0; offset < spanMeasures; offset++) {
        blockBpms.push(resolveEffectiveMeasureBpm(startM + offset, spanContext.measureBpms, spanFallback));
      }

      if (patternRefBpm !== null) {
        for (let offset = 0; offset < blockBpms.length; offset++) {
          const mBpm = blockBpms[offset];
          const diff = Math.abs(mBpm - patternRefBpm) / patternRefBpm;
          if (diff > worstDiff) {
            worstDiff = diff;
            worstMeasureBpm = mBpm;
          }
          if (diff > TEMPO_MISMATCH_THRESHOLD + 1e-9) {
            isIncompatible = true;
            if (diff >= worstDiff - 1e-9) {
              worstMeasureBpm = mBpm;
              offendingMeasureIdx = startM + offset;
            }
          }
        }
      }

      const startBpm = blockBpms[0];
      for (let offset = 1; offset < blockBpms.length; offset++) {
        const mBpm = blockBpms[offset];
        const prevBpm = blockBpms[offset - 1];
        const diffFromStart = Math.abs(mBpm - startBpm) / startBpm;
        const diffFromPrev = Math.abs(mBpm - prevBpm) / prevBpm;
        const jumpDiff = Math.max(diffFromStart, diffFromPrev);
        const jumpRefBpm = diffFromStart >= diffFromPrev ? startBpm : prevBpm;
        if (jumpDiff > TEMPO_MISMATCH_THRESHOLD + 1e-9) {
          hasIntraBlockTempoJump = true;
          if (!isIncompatible || jumpDiff > worstDiff) {
            isIncompatible = true;
            worstDiff = Math.max(worstDiff, jumpDiff);
            worstMeasureBpm = mBpm;
            intraBlockStartBpm = jumpRefBpm;
            offendingMeasureIdx = startM + offset;
          } else if (intraBlockStartBpm === null) {
            intraBlockStartBpm = jumpRefBpm;
          }
        }
      }
    }
  }

  return {
    isCompatible: !isIncompatible,
    isIncompatible,
    patternRefBpm,
    effectiveMeasureBpm: worstMeasureBpm,
    relativeDiff: worstDiff,
    hasIntraBlockTempoJump,
    intraBlockStartBpm,
    offendingMeasureIdx,
  };
}

/**
 * Évalue la compatibilité d'un pattern vocal sur l'ensemble du bloc `[startM .. startM + span - 1]`.
 */
export function evaluateVocalSpanTempoCompatibility(
  pattern: Pattern | null | undefined,
  startMeasureIdx: number,
  measureBpms?: readonly number[] | null,
  fallbackBpm?: number | null,
  packFallbackBpm?: number | null,
  spanMeasures?: number
): VocalTempoCompatibility {
  const effBpm = resolveEffectiveMeasureBpm(startMeasureIdx, measureBpms, fallbackBpm);
  return evaluateVocalTempoCompatibility(pattern, effBpm, packFallbackBpm, {
    startMeasureIdx,
    measureBpms,
    fallbackBpm,
    spanMeasures,
  });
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

/**
 * Formate l'info-bulle bilingue FR / PT-BR à partir d'un résultat de compatibilité complet
 * (écart chant/mesure OU saut de tempo intra-bloc > 30 % sur motif multi-mesures).
 */
export function formatVocalTempoCompatibilityTooltip(
  info: {
    patternRefBpm: number | null;
    effectiveMeasureBpm: number;
    hasIntraBlockTempoJump?: boolean;
    intraBlockStartBpm?: number | null;
  },
  lang: string
): string {
  const isDirectMismatch =
    info.patternRefBpm !== null &&
    Math.abs(info.effectiveMeasureBpm - info.patternRefBpm) / info.patternRefBpm >
      TEMPO_MISMATCH_THRESHOLD + 1e-9;
  if (info.patternRefBpm !== null && isDirectMismatch) {
    return formatVocalTempoMismatchTooltip(info.patternRefBpm, info.effectiveMeasureBpm, lang);
  }
  if (info.hasIntraBlockTempoJump) {
    const start = Math.round(info.intraBlockStartBpm ?? info.patternRefBpm ?? info.effectiveMeasureBpm);
    const target = Math.round(info.effectiveMeasureBpm);
    if (lang === 'pt') {
      return `Salto de andamento intra-bloco > 30 % (${start} BPM -> ${target} BPM)`;
    }
    return `Saut de tempo intra-bloc > 30 % (${start} BPM -> ${target} BPM)`;
  }
  return formatVocalTempoMismatchTooltip(
    info.patternRefBpm ?? info.effectiveMeasureBpm,
    info.effectiveMeasureBpm,
    lang
  );
}
