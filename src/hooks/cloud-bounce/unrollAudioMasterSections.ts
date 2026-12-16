/**
 * Projection des sections et marqueurs musicaux du séquenceur vers la
 * timeline linéaire déroulée de `audio_masters` (< 90 L utiles).
 */
import type { SongMarker, SongSection } from '../../types';
import { filterTopLevelSections } from '../../utils/sections/resolveTopLevelSectionForMeasure';

export interface AudioMasterUnrolledSection {
  id: string;
  name: string;
  startMeasure: number;
  endMeasure: number;
  dureeMesures: number;
  color?: string;
}

export interface AudioMasterUnrolledMarker {
  id: string;
  name: string;
  measure: number;
  color?: string;
}

export function unrollSongSectionsForAudioMaster(
  rawSections: SongSection[] | undefined,
  expandedMeasures: Array<{ baseMeasure: number; iteration: number }>
): AudioMasterUnrolledSection[] {
  if (!Array.isArray(rawSections) || rawSections.length === 0) return [];
  if (!Array.isArray(expandedMeasures) || expandedMeasures.length === 0) return [];

  const valid = rawSections.filter(
    (s) => s && Number.isFinite(s.startMeasure) && Number.isFinite(s.endMeasure) && s.endMeasure >= s.startMeasure && typeof s.name === 'string' && s.name.trim().length > 0
  );
  if (valid.length === 0) return [];

  const levelZero = valid.filter((s) => (s.level ?? 0) === 0);
  const topSections = filterTopLevelSections(levelZero.length > 0 ? levelZero : valid);
  if (topSections.length === 0) return [];

  const result: AudioMasterUnrolledSection[] = [];
  const counts = new Map<string, number>();
  let current: (AudioMasterUnrolledSection & { sourceId: string; lastIteration: number; lastBaseMeasure: number }) | null = null;

  const flush = () => {
    if (!current) return;
    const { sourceId: _s, lastIteration: _i, lastBaseMeasure: _b, ...item } = current;
    result.push(item);
    current = null;
  };

  for (let absIdx = 0; absIdx < expandedMeasures.length; absIdx++) {
    const entry = expandedMeasures[absIdx];
    const sec = topSections.find((s) => entry.baseMeasure >= s.startMeasure && entry.baseMeasure <= s.endMeasure);
    if (!sec) {
      flush();
      continue;
    }

    if (
      current &&
      current.sourceId === sec.id &&
      current.endMeasure === absIdx - 1 &&
      entry.iteration === current.lastIteration &&
      entry.baseMeasure > current.lastBaseMeasure
    ) {
      current.endMeasure = absIdx;
      current.dureeMesures = current.endMeasure - current.startMeasure + 1;
      current.lastBaseMeasure = entry.baseMeasure;
      continue;
    }

    flush();
    const nextCount = (counts.get(sec.id) ?? 0) + 1;
    counts.set(sec.id, nextCount);
    const trimmedColor = typeof sec.color === 'string' ? sec.color.trim() : '';
    current = {
      sourceId: sec.id,
      id: nextCount === 1 ? sec.id : `${sec.id}_${nextCount}`,
      name: sec.name.trim(),
      startMeasure: absIdx,
      endMeasure: absIdx,
      dureeMesures: 1,
      ...(trimmedColor ? { color: trimmedColor } : {}),
      lastIteration: entry.iteration,
      lastBaseMeasure: entry.baseMeasure,
    };
  }

  flush();
  return result;
}

export function unrollSongMarkersForAudioMaster(
  rawMarkers: SongMarker[] | undefined,
  expandedMeasures: Array<{ baseMeasure: number; iteration: number }>
): AudioMasterUnrolledMarker[] {
  if (!Array.isArray(rawMarkers) || rawMarkers.length === 0) return [];
  if (!Array.isArray(expandedMeasures) || expandedMeasures.length === 0) return [];

  const valid = rawMarkers.filter(
    (m) => m && Number.isFinite(m.measure) && typeof m.name === 'string' && m.name.trim().length > 0
  );
  if (valid.length === 0) return [];

  const result: AudioMasterUnrolledMarker[] = [];
  const counts = new Map<string, number>();

  for (let absIdx = 0; absIdx < expandedMeasures.length; absIdx++) {
    const baseMeasure = expandedMeasures[absIdx].baseMeasure;
    for (const marker of valid) {
      if (marker.measure !== baseMeasure) continue;
      const nextCount = (counts.get(marker.id) ?? 0) + 1;
      counts.set(marker.id, nextCount);
      const trimmedColor = typeof marker.color === 'string' ? marker.color.trim() : '';
      result.push({
        id: nextCount === 1 ? marker.id : `${marker.id}_${nextCount}`,
        name: marker.name.trim(),
        measure: absIdx,
        ...(trimmedColor ? { color: trimmedColor } : {}),
      });
    }
  }

  return result;
}
