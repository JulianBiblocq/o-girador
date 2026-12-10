/**
 * Résolveur percussions & Apito pour la partition Solfège / MusicXML 4.0.
 * Réutilise directement les résolveurs SSOT : `resolveActivePattern`, `buildMeasureStepGrid`,
 * `resolvePatternVariation`, `getVariationSculptArrays`, `getRodaMeasureGeometry`,
 * `collectAlfaiaTrackStepsList` et `resolveAlfaiaSecondaryStickFromSteps`.
 */
import { collectAlfaiaTrackStepsList, resolveAlfaiaSecondaryStickFromSteps } from '../../utils/alfaiaEquipmentResolver';
import { getRodaMeasureGeometry } from '../../utils/rodaTimeSigCore';
import { getVariationSculptArrays } from '../../utils/soloVariationMatcher';
import { buildMeasureStepGrid } from '../../workers/compiler/measureStepGridHelper';
import { resolveActivePattern, resolvePatternVariation } from '../../workers/compiler/patternResolver';
import { normalizePercussionInstId, resolvePercussionStrokeSpec } from './scoreNomenclature';
import { buildPercussionIntervalsFromSteps, isEmptyPercussionCell } from './scorePercussionIntervals';
import { quantizeMeasureIntervals, type QuantizableInterval } from './scoreRhythmQuantizer';
import { TICKS_TO_DIV, type ScoreMeasure, type ScoreNoteEvent, type ScoreStrokeSpec } from './scoreTypes';

export function detectPalmasOnlyTimbal(track: any, allTracks: any[], totalMeasures: number, instId: string): boolean {
  if (normalizePercussionInstId(instId) !== 'timbal') return false;
  let hasStroke = false;
  for (let m = 0; m < totalMeasures; m++) {
    const ptn = resolveActivePattern(track, allTracks, m, false, null);
    if (!ptn?.activeSteps) continue;
    for (const cell of ptn.activeSteps) {
      const toks = Array.isArray(cell) ? cell : [cell];
      for (const raw of toks) {
        const s = String(raw ?? '').trim();
        if (!s || s === '0' || s === '.' || s === '-') continue;
        hasStroke = true;
        if (s !== 'C' && s !== 'c') return false;
      }
    }
  }
  return hasStroke;
}

export function detectAlfaiaEquipmentForTrack(track: any, allTracks: any[], instId: string) {
  const norm = normalizePercussionInstId(instId);
  if (norm !== 'marcante' && norm !== 'meiao' && norm !== 'repique') return undefined;
  return resolveAlfaiaSecondaryStickFromSteps(collectAlfaiaTrackStepsList(track, allTracks));
}

function resolveDeterministicPatternAtMeasure(
  track: any,
  allTracks: any[],
  measureIdx: number,
  lastPatternId: number | null
): { pattern: any | null; steps: any[]; volumes?: any[]; beatResolutions?: number[]; nextLastId: number | null } {
  const activePattern = resolveActivePattern(track, allTracks, measureIdx, false, null);
  if (!activePattern) return { pattern: null, steps: [], nextLastId: null };

  const currentPlayCount = lastPatternId !== activePattern.id ? 0 : 1;
  const deterministicVars = (activePattern.variations || []).filter(
    (v: any) => v.playFirstTimeOnly || (v.probability ?? 0) >= 100
  );
  const patForResolve = { ...activePattern, variations: deterministicVars };
  const matchedVar = resolvePatternVariation(patForResolve, false, null, null, currentPlayCount, measureIdx, false, () => 0, allTracks);

  if (matchedVar) {
    const sculpt = getVariationSculptArrays(activePattern, matchedVar);
    return {
      pattern: activePattern,
      steps: sculpt.steps || [],
      volumes: sculpt.volumes,
      beatResolutions: sculpt.beatResolutions,
      nextLastId: activePattern.id,
    };
  }

  return {
    pattern: activePattern,
    steps: activePattern.activeSteps || [],
    volumes: activePattern.volumes,
    beatResolutions: activePattern.beatResolutions,
    nextLastId: activePattern.id,
  };
}

export function resolvePercussionTrackMeasures(params: {
  track: any;
  allTracks: any[];
  instId: string;
  totalMeasures: number;
  measureTimeSigs: string[];
  measureBpms: number[];
  isLeftHanded: boolean;
  isPalmasFallback: boolean;
}): { measures: ScoreMeasure[]; preRollIntervals: QuantizableInterval[]; preRollSteps: number } {
  const { track, allTracks, totalMeasures, measureTimeSigs, measureBpms, isLeftHanded, isPalmasFallback } = params;
  const instId = normalizePercussionInstId(params.instId);
  const measures: ScoreMeasure[] = [];
  let lastPatternId: number | null = null;
  let ongoingSustainSpec: ScoreStrokeSpec | null = null;
  let preRollIntervals: QuantizableInterval[] = [];
  let preRollSteps = 0;

  for (let m = 0; m < totalMeasures; m++) {
    const timeSig = measureTimeSigs[m] || measureTimeSigs[0] || '4/4';
    const geom = getRodaMeasureGeometry(timeSig);
    const capacityDiv = geom.maxTicks * TICKS_TO_DIV;
    const beatDiv = geom.ticksPerBeat * TICKS_TO_DIV;
    const beatBoundariesDiv = Array.from({ length: geom.beatsCount - 1 }, (_, b) => (b + 1) * beatDiv);

    const resolved = resolveDeterministicPatternAtMeasure(track, allTracks, m, lastPatternId);
    lastPatternId = resolved.nextLastId;

    if (!resolved.pattern) {
      ongoingSustainSpec = null;
      measures.push({
        measureIndex: m,
        measureNumber: m + 1,
        isPickup: false,
        timeSig: geom.timeSig,
        capacityDiv,
        bpm: measureBpms[m],
        events: quantizeMeasureIntervals([], capacityDiv, beatBoundariesDiv, isPalmasFallback ? 'up' : 'down'),
      });
      continue;
    }

    const activePattern = resolved.pattern;
    if (m === 0 && Array.isArray(activePattern.preRollActiveSteps) && activePattern.preRollActiveSteps.some((x: any) => !isEmptyPercussionCell(x))) {
      preRollSteps = activePattern.preRollActiveSteps.length;
      preRollIntervals = buildPercussionIntervalsFromSteps({
        steps: activePattern.preRollActiveSteps,
        volumes: activePattern.preRollVolumes,
        instId,
        isLeftHanded,
        isPalmasFallback,
        stepTickMap: Array.from({ length: preRollSteps }, (_, i) => Math.round((i * geom.maxTicks) / Math.max(1, preRollSteps))),
        maxTicks: geom.maxTicks,
        measureIdx: -1,
      }).intervals;
    }

    const grid = buildMeasureStepGrid(
      timeSig,
      { ...activePattern, beatResolutions: resolved.beatResolutions },
      m,
      (idx) => resolveActivePattern(track, allTracks, idx, false, null)?.id === activePattern.id
    );

    const tupletBeats: Array<{ startDiv: number; endDiv: number }> = [];
    for (let b = 0; b < geom.beatsCount; b++) {
      const hasTuplet = grid.stepIsTupletMap.some(
        (t, idx) => t && grid.stepTickMap[idx] >= b * geom.ticksPerBeat && grid.stepTickMap[idx] < (b + 1) * geom.ticksPerBeat
      );
      if (hasTuplet && !geom.isCompound) tupletBeats.push({ startDiv: b * beatDiv, endDiv: (b + 1) * beatDiv });
    }

    const sliceSteps: any[] = [];
    const sliceVols: any[] = [];
    for (let s = 0; s < grid.effectiveStepCount; s++) {
      sliceSteps.push(resolved.steps[grid.stepOffset + s] ?? 0);
      sliceVols.push(resolved.volumes?.[grid.stepOffset + s]);
    }

    const built = buildPercussionIntervalsFromSteps({
      steps: sliceSteps,
      volumes: sliceVols,
      instId,
      isLeftHanded,
      isPalmasFallback,
      stepTickMap: grid.stepTickMap,
      maxTicks: grid.maxTicks,
      measureIdx: m,
      incomingSustain: ongoingSustainSpec,
    });
    ongoingSustainSpec = built.outgoingSustain;

    const defaultStem = resolvePercussionStrokeSpec({ rawStroke: 'E', instId, isLeftHanded, isPalmasFallback }).stemDirection;
    const events: ScoreNoteEvent[] = quantizeMeasureIntervals(built.intervals, capacityDiv, beatBoundariesDiv, defaultStem, tupletBeats);

    measures.push({
      measureIndex: m,
      measureNumber: m + 1,
      isPickup: false,
      timeSig: geom.timeSig,
      capacityDiv,
      bpm: measureBpms[m],
      events,
    });
  }

  return { measures, preRollIntervals, preRollSteps };
}
