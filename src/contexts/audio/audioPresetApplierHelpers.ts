/**
 * Assistants purs de préparation des tableaux de mesures et de l'ordre Roda
 * lors de l'application atomique d'un preset (`executeApplyPreset`).
 */

import type { TrackGroup } from '../../types';
import { recordMeasureSpan, resolveVisualCursor, sampleVisualAudioClock } from '../../audio/visualTickBuffer';
import { getExpandedMeasures } from '../../utils/measureHelpers';

function resizeMeasureArray<T>(source: T[], targetLength: number, fillValue: T): T[] {
  const arr = source.slice(0, targetLength);
  while (arr.length < targetLength) arr.push(fillValue);
  return arr;
}

export function resolveAppliedRodaOrder(rawRodaOrder: unknown, loadedTracks: TrackGroup[]): number[] {
  const loadedTrackIds = new Set(loadedTracks.map((t) => t.id));
  const validExisting = Array.isArray(rawRodaOrder)
    ? rawRodaOrder.filter((id): id is number => typeof id === 'number' && loadedTrackIds.has(id))
    : [];
  const missing = loadedTracks.map((t) => t.id).filter((id) => !validExisting.includes(id));
  return [...validExisting, ...missing];
}

export function normalizeAppliedMeasureArrays(p: any, loadedMeasures: number) {
  const defaultBpm = Math.round(p.bpm || 90);
  const defaultTimeSig = p.timeSig || '4/4';
  const loadedBpms = resizeMeasureArray(
    p.measureBpms && Array.isArray(p.measureBpms)
      ? p.measureBpms.map((b: number) => Math.round(b))
      : Array(loadedMeasures).fill(defaultBpm),
    loadedMeasures,
    defaultBpm
  );
  const loadedTimeSigs = resizeMeasureArray(
    p.measureTimeSigs && Array.isArray(p.measureTimeSigs)
      ? [...p.measureTimeSigs]
      : Array(loadedMeasures).fill(defaultTimeSig),
    loadedMeasures,
    defaultTimeSig
  );
  const loadedBpmTransitions = resizeMeasureArray(
    p.measureBpmTransitions && Array.isArray(p.measureBpmTransitions)
      ? [...p.measureBpmTransitions]
      : Array(loadedMeasures).fill('immediate'),
    loadedMeasures,
    'immediate'
  );
  let rawMeasureVols =
    p.measureVols && Array.isArray(p.measureVols)
      ? p.measureVols.map((v: number) =>
          Number.isFinite(Number(v)) ? Math.max(0, Math.min(100, Math.round(Number(v)))) : 100
        )
      : Array(loadedMeasures).fill(100);
  if (rawMeasureVols.length > 0 && rawMeasureVols.every((v: number) => v === 75)) {
    rawMeasureVols = Array(loadedMeasures).fill(100);
  }
  const normalizedMeasureVols = resizeMeasureArray(rawMeasureVols, loadedMeasures, 100);
  const loadedVolTransitions = resizeMeasureArray(
    p.measureVolTransitions && Array.isArray(p.measureVolTransitions)
      ? [...p.measureVolTransitions]
      : Array(loadedMeasures).fill('immediate'),
    loadedMeasures,
    'immediate'
  );

  const loadedSections =
    p.songSections && Array.isArray(p.songSections) ? JSON.parse(JSON.stringify(p.songSections)) : [];
  const rawMarkers = p.songMarkers || p.markers;
  const loadedMarkers =
    rawMarkers && Array.isArray(rawMarkers)
      ? JSON.parse(JSON.stringify(rawMarkers)).map((mk: any, idx: number) =>
          mk && typeof mk === 'object' && !mk.id ? { ...mk, id: `mk-${Date.now()}-${idx}` } : mk
        )
      : [];
  const rawSignals: (string | null)[] =
    p.measureSignals && Array.isArray(p.measureSignals)
      ? JSON.parse(JSON.stringify(p.measureSignals))
      : Array(loadedMeasures).fill(null);
  const expandedMeasures = getExpandedMeasures(loadedMeasures, loadedSections);
  const loadedSignals: (string | null)[] =
    rawSignals.length === expandedMeasures.length
      ? rawSignals
      : expandedMeasures.map((item) =>
          item.iteration === 1 && item.baseMeasure < rawSignals.length ? rawSignals[item.baseMeasure] : null
        );
  const loadedMestreSignals =
    p.mestreSignals && Array.isArray(p.mestreSignals)
      ? JSON.parse(JSON.stringify(p.mestreSignals))
      : [];

  return {
    defaultBpm,
    defaultTimeSig,
    loadedBpms,
    loadedTimeSigs,
    loadedBpmTransitions,
    loadedVols: normalizedMeasureVols,
    loadedVolTransitions,
    loadedSections,
    loadedMarkers,
    loadedSignals,
    loadedMestreSignals,
    expandedMeasures,
  };
}

export function syncAppliedTimelineAndSwing(params: {
  p: any;
  isPlaying: boolean;
  loadedMeasures: number;
  defaultBpm: number;
  loadedTimeSigs: any[];
  loadedBpms: number[];
  loadedBpmTransitions: any[];
  loadedTracks: TrackGroup[];
  audioSync: any;
}): void {
  const { p, isPlaying, loadedMeasures, defaultBpm, loadedTimeSigs, loadedBpms, loadedBpmTransitions, loadedTracks, audioSync } = params;
  if (!isPlaying) {
    if (typeof window !== 'undefined' && typeof CustomEvent !== 'undefined') {
      window.dispatchEvent(new CustomEvent('o-girador-timeline-nav', { detail: { mIdx: 0, sIdx: 0 } }));
    }
  } else {
    const nowAud = sampleVisualAudioClock().audibleSec;
    if (!resolveVisualCursor(nowAud).valid) {
      recordMeasureSpan({
        seqId: 0, measureIdx: 0, nextMeasureIdx: loadedMeasures > 1 ? 1 : 0, startAudioSec: nowAud,
        clampFloorAudioSec: nowAud, totalMeasures: loadedMeasures, fallbackBpm: defaultBpm,
        measureTimeSigs: loadedTimeSigs, measureBpms: loadedBpms, measureBpmTransitions: loadedBpmTransitions, tracks: loadedTracks,
      });
    }
  }

  if (p.globalSwing) audioSync.setGlobalSwing(p.globalSwing);
  else if (p.isSwingOn !== undefined) audioSync.setGlobalSwing(p.isSwingOn ? { mode: 'maracatu', customOffsets: [0, 8, -29, -58] } : { mode: 'off', customOffsets: [0, 8, -29, -58] });
  else audioSync.setGlobalSwing({ mode: 'maracatu', customOffsets: [0, 8, -29, -58] });
}

export function syncAppliedSequencerRefs(
  sequencer: any,
  data: {
    loadedMeasures: number;
    loadedBpms: number[];
    loadedTimeSigs: any[];
    loadedBpmTransitions: any[];
    loadedVols: number[];
    loadedVolTransitions: any[];
    loadedSections: any[];
    loadedMarkers: any[];
    loadedSignals: (string | null)[];
    expandedMeasures: { baseMeasure: number; iteration: number }[];
    finalTracks: TrackGroup[];
  }
): void {
  if (sequencer.songSectionsRef) sequencer.songSectionsRef.current = data.loadedSections;
  if (sequencer.songMarkersRef) sequencer.songMarkersRef.current = data.loadedMarkers;
  if (sequencer.measureSignalsRef) sequencer.measureSignalsRef.current = data.loadedSignals;
  if (sequencer.lastExpandedRef) sequencer.lastExpandedRef.current = data.expandedMeasures;
  sequencer.totalMeasuresRef.current = data.loadedMeasures;
  sequencer.measureBpmsRef.current = data.loadedBpms;
  sequencer.measureTimeSigsRef.current = data.loadedTimeSigs;
  sequencer.measureBpmTransitionsRef.current = data.loadedBpmTransitions;
  sequencer.measureVolsRef.current = data.loadedVols;
  sequencer.measureVolTransitionsRef.current = data.loadedVolTransitions;
  sequencer.measureCountRef.current = 0;
  sequencer.tracksRef.current = data.finalTracks;
}
