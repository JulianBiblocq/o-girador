/**
 * toadaReimportMatcher.ts
 * Appariement non destructif lors du ré-import du même pack vocal Cantador
 * en mode banque : préserve Pattern.id, measureAssignments et vocalClip.nudgeMs.
 */
import type { Pattern, TrackGroup, VocalSyllableAnchor } from '../../types/store.types';
import { isBlankPattern } from './toadaImportHelpers';
import {
  sanitizeVocalSyllableAnchors,
  syncPatternVocalSyllableAnchors,
} from './vocalSyllableAnchorSanitizer';

function normalizePatternLabel(name: unknown): string {
  return String(name ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase().replace(/\s+/g, ' ');
}

function hasAnyAssignedMeasure(pat?: Pattern | null): boolean {
  return Boolean(pat && Array.isArray(pat.measureAssignments) && pat.measureAssignments.some(Boolean));
}

/**
 * Vérifie l'éligibilité au ré-import non destructif :
 * même `toadaPackId`, mode banque (`deployStartMeasureIdx === null`) et
 * au moins un pattern déjà placé sur Puxador ou Coro.
 */
export function shouldUseNonDestructiveToadaReimport(params: {
  existingPackId?: string | null;
  incomingPackId?: string | null;
  deployStartMeasureIdx?: number | null;
  puxTrack?: TrackGroup | null;
  coroTrack?: TrackGroup | null;
}): boolean {
  const { existingPackId, incomingPackId, deployStartMeasureIdx, puxTrack, coroTrack } = params;
  if (!existingPackId || !incomingPackId || String(existingPackId) !== String(incomingPackId)) return false;
  if (deployStartMeasureIdx !== null && deployStartMeasureIdx !== undefined) return false;
  return [...(puxTrack?.patterns || []), ...(coroTrack?.patterns || [])].some(hasAnyAssignedMeasure);
}

/**
 * Ajuste un tableau `measureAssignments` existant à `totalMeasures` (complété par `false`).
 */
export function resizePreservedMeasureAssignments(
  existing: readonly boolean[] | undefined,
  totalMeasures: number
): boolean[] {
  const targetLen = Math.max(1, Math.floor(Number(totalMeasures) || 1));
  const out = Array<boolean>(targetLen).fill(false);
  if (!Array.isArray(existing)) return out;
  for (let i = 0; i < Math.min(existing.length, targetLen); i++) {
    out[i] = Boolean(existing[i]);
  }
  return out;
}

function matchRolePatterns(
  roleItems: Array<{ raw: any; packIdx: number }>,
  existingPatterns: readonly Pattern[],
  matchedByPackIdx: Map<number, Pattern>
): void {
  const candidates = existingPatterns.filter((ep) => !isBlankPattern(ep) || hasAnyAssignedMeasure(ep));
  if (roleItems.length === 0 || candidates.length === 0) return;

  const usedExistingIds = new Set<number>();
  const claim = (packIdx: number, hit: Pattern | undefined) => {
    if (!hit || usedExistingIds.has(hit.id)) return;
    matchedByPackIdx.set(packIdx, hit);
    usedExistingIds.add(hit.id);
  };

  // Priorité 1 : ep.cantadorPatternId === String(p.id)
  for (const item of roleItems) {
    if (item.raw?.id === undefined || item.raw?.id === null) continue;
    const incomingId = String(item.raw.id);
    claim(item.packIdx, candidates.find((ep) => !usedExistingIds.has(ep.id) && ep.cantadorPatternId === incomingId));
  }

  // Priorité 2 : nom normalisé identique
  for (const item of roleItems) {
    if (matchedByPackIdx.has(item.packIdx)) continue;
    const targetLabel = normalizePatternLabel(item.raw?.name);
    if (!targetLabel) continue;
    claim(
      item.packIdx,
      candidates.find((ep) => !usedExistingIds.has(ep.id) && normalizePatternLabel(ep.name) === targetLabel)
    );
  }

  // Priorité 3 : même index au sein du rôle si cardinalités égales
  if (roleItems.length === candidates.length) {
    roleItems.forEach((item, rIdx) => {
      if (!matchedByPackIdx.has(item.packIdx)) claim(item.packIdx, candidates[rIdx]);
    });
    const remaining = candidates.filter((ep) => !usedExistingIds.has(ep.id));
    let remIdx = 0;
    for (const item of roleItems) {
      if (!matchedByPackIdx.has(item.packIdx)) claim(item.packIdx, remaining[remIdx++]);
    }
  }
}

/**
 * Apparie chaque pattern entrant (par index dans le pack) à son homologue existant du même rôle.
 */
export function matchIncomingToadaPatternsToExisting(
  rawPatterns: readonly any[],
  existingPuxPatterns: readonly Pattern[],
  existingCoroPatterns: readonly Pattern[]
): Map<number, Pattern> {
  const matchedByPackIdx = new Map<number, Pattern>();
  const puxItems: Array<{ raw: any; packIdx: number }> = [];
  const coroItems: Array<{ raw: any; packIdx: number }> = [];
  rawPatterns.forEach((raw, packIdx) => {
    (raw?.role === 'coro' ? coroItems : puxItems).push({ raw, packIdx });
  });
  matchRolePatterns(puxItems, existingPuxPatterns, matchedByPackIdx);
  matchRolePatterns(coroItems, existingCoroPatterns, matchedByPackIdx);
  return matchedByPackIdx;
}

/**
 * Résout les ancres syllabiques lors d'un ré-import :
 * assainit les ancres entrantes, ou se replie sur l'existant uniquement si le même audio est conservé.
 */
export function resolveReimportedVocalSyllableAnchors(params: {
  incomingAnchors?: unknown;
  matchedExisting?: Pattern | null;
  sameAudioPreserved: boolean;
}): VocalSyllableAnchor[] | undefined {
  const incoming = sanitizeVocalSyllableAnchors(params.incomingAnchors);
  if (incoming) return incoming;
  if (!params.sameAudioPreserved || !params.matchedExisting) return undefined;
  return sanitizeVocalSyllableAnchors(
    params.matchedExisting.vocalSyllableAnchors ?? params.matchedExisting.vocalClip?.vocalSyllableAnchors
  );
}

/**
 * Fusionne les patterns entrants dans la piste cible sans créer de doublon en ré-import non destructif.
 */
export function mergeReimportedTrackPatterns(
  existingPatterns: readonly Pattern[],
  incomingPatterns: readonly Pattern[],
  isNonDestructiveReimport: boolean
): Pattern[] {
  if (!isNonDestructiveReimport) {
    return existingPatterns.length === 1 && isBlankPattern(existingPatterns[0])
      ? [...incomingPatterns]
      : [...existingPatterns, ...incomingPatterns];
  }

  const incomingById = new Map<number, Pattern>(incomingPatterns.map((p) => [p.id, p]));
  const consumedIds = new Set<number>();
  const updatedExisting: Pattern[] = [];
  for (const ep of existingPatterns) {
    const replacement = incomingById.get(ep.id);
    if (replacement) {
      const sameAudioPreserved = Boolean(
        replacement.hasVocalAudio &&
          ep.hasVocalAudio &&
          replacement.vocalClip?.updatedAt !== undefined &&
          replacement.vocalClip.updatedAt === ep.vocalClip?.updatedAt
      );
      if (sameAudioPreserved && !replacement.vocalSyllableAnchors && !replacement.vocalClip?.vocalSyllableAnchors) {
        const preservedAnchors = resolveReimportedVocalSyllableAnchors({
          matchedExisting: ep,
          sameAudioPreserved: true,
        });
        if (preservedAnchors) {
          syncPatternVocalSyllableAnchors(replacement, preservedAnchors);
        }
      }
      updatedExisting.push(replacement);
      consumedIds.add(ep.id);
    } else if (!isBlankPattern(ep) || hasAnyAssignedMeasure(ep)) {
      updatedExisting.push(ep);
    }
  }
  return [...updatedExisting, ...incomingPatterns.filter((p) => !consumedIds.has(p.id))];
}
