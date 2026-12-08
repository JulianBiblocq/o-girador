/**
 * Résolveur pur et déterministe du BPM officiel d'un morceau Sequenciador (Option A1).
 * Priorité 1 : tempo modal des mesures vocales chantées (Puxador / Coro).
 * Priorité 2 : tempo modal de `measureBpms`, avec repli sur `preset.bpm`.
 * Ne mute jamais `preset` ni `preset.measureBpms`.
 */
import type { Preset } from '../types';

function toPositiveRoundedBpm(raw: unknown): number | null {
  const num = Number(raw);
  if (!Number.isFinite(num) || num <= 0) return null;
  return Math.round(num);
}

function isVocalTrack(track: any): boolean {
  if (!track || track.isBusFolder) return false;
  return (
    track.instrumentIdx === 10 ||
    track.instrumentIdx === 11 ||
    track.role === 'puxador' ||
    track.role === 'coro'
  );
}

function isActiveVocalPattern(pattern: any): boolean {
  if (!pattern || typeof pattern !== 'object') return false;
  if (
    pattern.hasVocalAudio ||
    pattern.vocalAudioUrl ||
    pattern.vocalClip ||
    pattern.vocalMode === 'micro' ||
    pattern.vocalMode === 'recorded' ||
    pattern.vocalMode === 'audio'
  ) {
    return true;
  }
  if (!Array.isArray(pattern.activeSteps)) return false;
  return pattern.activeSteps.some((step: unknown) => Boolean(step) && step !== 0 && step !== '0' && step !== '𝄽');
}

function isMeasureAssigned(measureAssignments: unknown, measureIdx: number): boolean {
  if (Array.isArray(measureAssignments)) return Boolean(measureAssignments[measureIdx]);
  if (measureAssignments && typeof measureAssignments === 'object') {
    return Boolean((measureAssignments as Record<string, unknown>)[String(measureIdx)]);
  }
  return false;
}

function computeModalBpm(
  indices: number[],
  resolveMeasureBpm: (measureIdx: number) => number,
  preferredBpm: number
): number {
  const stats = new Map<number, { count: number; lastIndex: number }>();
  for (const idx of [...indices].sort((a, b) => a - b)) {
    const bpm = resolveMeasureBpm(idx);
    const current = stats.get(bpm);
    if (current) {
      current.count += 1;
      current.lastIndex = idx;
    } else {
      stats.set(bpm, { count: 1, lastIndex: idx });
    }
  }

  let bestBpm = preferredBpm;
  let bestCount = -1;
  let bestLastIndex = -1;
  for (const [bpm, entry] of stats.entries()) {
    const isStrictlyMoreFrequent = entry.count > bestCount;
    const isTieWon =
      entry.count === bestCount &&
      (bpm === preferredBpm || (bestBpm !== preferredBpm && entry.lastIndex > bestLastIndex));
    if (isStrictlyMoreFrequent || isTieWon) {
      bestBpm = bpm;
      bestCount = entry.count;
      bestLastIndex = entry.lastIndex;
    }
  }
  return bestBpm;
}

function resolveTotalMeasuresCount(preset: Partial<Preset> | null | undefined): number {
  const explicitTotal = Number(preset?.totalMeasures);
  if (Number.isFinite(explicitTotal) && explicitTotal > 0) return Math.floor(explicitTotal);
  if (Array.isArray(preset?.measureBpms) && preset.measureBpms.length > 0) {
    return preset.measureBpms.length;
  }
  return 0;
}

/** Indique si `measureBpms` couvre toutes les mesures avec une valeur uniforme. */
export function isMeasureBpmsUniform(preset: Partial<Preset> | null | undefined): boolean {
  const measureBpms = preset?.measureBpms;
  const totalMeasures = resolveTotalMeasuresCount(preset);
  if (!Array.isArray(measureBpms) || totalMeasures <= 0 || measureBpms.length < totalMeasures) {
    return false;
  }
  const firstBpm = toPositiveRoundedBpm(measureBpms[0]);
  if (firstBpm === null) return false;
  for (let m = 1; m < totalMeasures; m++) {
    if (toPositiveRoundedBpm(measureBpms[m]) !== firstBpm) return false;
  }
  return true;
}

/** Résout le BPM officiel d'un preset selon la priorité vocale puis instrumentale. */
export function resolveOfficialPresetBpm(
  preset: Partial<Preset> | null | undefined,
  defaultFallbackBpm = 88
): number {
  const safeDefault = toPositiveRoundedBpm(defaultFallbackBpm) ?? 88;
  const fallbackBpm = toPositiveRoundedBpm(preset?.bpm) ?? safeDefault;
  const totalMeasures = resolveTotalMeasuresCount(preset);
  if (totalMeasures <= 0) return fallbackBpm;

  const measureBpms = Array.isArray(preset?.measureBpms) ? preset.measureBpms : [];
  const resolveMeasureBpm = (m: number): number => toPositiveRoundedBpm(measureBpms[m]) ?? fallbackBpm;
  const vocalMeasureSet = new Set<number>();

  for (const track of Array.isArray(preset?.tracks) ? preset.tracks : []) {
    if (!isVocalTrack(track) || !Array.isArray(track.patterns)) continue;
    for (const pattern of track.patterns) {
      if (!isActiveVocalPattern(pattern)) continue;
      for (let m = 0; m < totalMeasures; m++) {
        if (isMeasureAssigned(pattern.measureAssignments, m)) vocalMeasureSet.add(m);
      }
    }
  }

  if (vocalMeasureSet.size > 0) {
    return computeModalBpm(Array.from(vocalMeasureSet), resolveMeasureBpm, fallbackBpm);
  }
  if (measureBpms.length > 0) {
    return computeModalBpm(Array.from({ length: totalMeasures }, (_, idx) => idx), resolveMeasureBpm, fallbackBpm);
  }
  return fallbackBpm;
}
