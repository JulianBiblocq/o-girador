/**
 * Résolveur vocal autonome (Puxador / Coro / Toada) pour la partition Solfège / MusicXML 4.0 :
 * - Delta de transposition globale vs packTranspositionSemitones
 * - Mode rythme vocal seul (losanges sur 1 ligne, zéro C4 inventé)
 * - Anacrouse M0, fusion des pré-rolls internes sur m-1 et chute `tailActiveSteps` sur m+1
 * - Liaisons `───` (`<tie>`) & mélismes `_` (`<slur>`) et syllabation.
 */
import { getRodaMeasureGeometry } from '../../utils/rodaTimeSigCore';
import { getPhraseBlockInfo } from '../../utils/vocal/vocalPhraseCore';
import { buildMeasureStepGrid } from '../../workers/compiler/measureStepGridHelper';
import { quantizeMeasureIntervals, type QuantizableInterval } from './scoreRhythmQuantizer';
import { TICKS_TO_DIV, type ScoreMeasure, type ScorePitch } from './scoreTypes';
import {
  buildVocalIntervalsFromSlice,
  computeVocalTranspositionDelta,
  isVocalStepActive,
  trackHasValidVocalPitch,
} from './scoreVocalStepsHelper';

function resolveVocalPatternAtMeasure(track: any, m: number): any | null {
  const ov = track?.patternOverrides?.[m];
  if (ov === null) return null;
  if (typeof ov === 'number') return track?.patterns?.find((p: any) => String(p.id) === String(ov)) || null;
  return track?.patterns?.find((p: any) => p.measureAssignments?.[m]) || null;
}

function hasAnyActiveSteps(steps: any[] | undefined, notes?: string[], lyrics?: string[]): boolean {
  if (!Array.isArray(steps)) return false;
  return steps.some((st, i) => isVocalStepActive(st, notes?.[i], lyrics?.[i]));
}

export function resolveVocalTrackMeasures(params: {
  track: any;
  totalMeasures: number;
  measureTimeSigs: string[];
  measureBpms: number[];
  vocalTransposeSteps: number;
  metadata?: any;
  keyFifths: number;
  keyMode: 'major' | 'minor';
}): {
  measures: ScoreMeasure[];
  isRhythmOnlyVocal: boolean;
  preRollIntervals: QuantizableInterval[];
  preRollSteps: number;
} {
  const { track, totalMeasures, measureTimeSigs, measureBpms, vocalTransposeSteps, metadata, keyFifths, keyMode } = params;
  const anyPitch = trackHasValidVocalPitch(track);
  const globalIgnore = Boolean(metadata?.ignoreMelodyPitch);
  const assignedPats = Array.from({ length: totalMeasures }, (_, m) => resolveVocalPatternAtMeasure(track, m)).filter(Boolean);
  const allAssignedIgnorePitch = assignedPats.length > 0 && assignedPats.every((p) => Boolean(p.ignoreMelodyPitch));
  const isRhythmOnlyVocal = globalIgnore || !anyPitch || allAssignedIgnorePitch;

  const intervalsByMeasure: QuantizableInterval[][] = Array.from({ length: totalMeasures }, () => []);
  const beatBoundsByMeasure: number[][] = [];
  const tupletBeatsByMeasure: Array<Array<{ startDiv: number; endDiv: number }>> = [];
  const capByMeasure: number[] = [];
  const geomByMeasure: ReturnType<typeof getRodaMeasureGeometry>[] = [];

  let inWord = false;
  let tiePitch: ScorePitch | undefined;
  let preRollIntervals: QuantizableInterval[] = [];
  let preRollSteps = 0;

  let pendingTail: {
    steps: any[];
    notes: string[];
    lyrics: string[];
    delta: number;
    isRhythmOnly: boolean;
  } | null = null;

  for (let m = 0; m < totalMeasures; m++) {
    const timeSig = measureTimeSigs[m] || measureTimeSigs[0] || '4/4';
    const geom = getRodaMeasureGeometry(timeSig);
    const capacityDiv = geom.maxTicks * TICKS_TO_DIV;
    const beatDiv = geom.ticksPerBeat * TICKS_TO_DIV;
    geomByMeasure.push(geom);
    capByMeasure.push(capacityDiv);
    beatBoundsByMeasure.push(Array.from({ length: geom.beatsCount - 1 }, (_, b) => (b + 1) * beatDiv));

    const pat = resolveVocalPatternAtMeasure(track, m);
    if (!pat) {
      tupletBeatsByMeasure.push([]);
      tiePitch = undefined;
      inWord = false;
      if (pendingTail) {
        const tailLen = Math.min(pendingTail.steps.length, geom.defaultSubdivisions);
        const tailRes = buildVocalIntervalsFromSlice({
          activeSteps: pendingTail.steps.slice(0, tailLen),
          notes: pendingTail.notes.slice(0, tailLen),
          lyrics: pendingTail.lyrics.slice(0, tailLen),
          stepTickMap: Array.from({ length: tailLen }, (_, i) => i * (geom.ticksPerBeat / geom.defaultSubdivisions)),
          maxTicks: geom.maxTicks,
          measureIdx: m,
          transposeDelta: pendingTail.delta,
          keyFifths,
          isRhythmOnly: pendingTail.isRhythmOnly,
          inWordStart: false,
        });
        intervalsByMeasure[m].push(...tailRes.intervals);
        pendingTail = null;
      }
      continue;
    }

    const patIgnore = Boolean(isRhythmOnlyVocal || pat.ignoreMelodyPitch);
    const delta = computeVocalTranspositionDelta(pat, track, vocalTransposeSteps, metadata);
    const phrase = getPhraseBlockInfo(pat, m, geom.beatsCount);
    const grid = buildMeasureStepGrid(timeSig, pat, m, (idx) => resolveVocalPatternAtMeasure(track, idx)?.id === pat.id);
    const tupletBeats: Array<{ startDiv: number; endDiv: number }> = [];
    for (let b = 0; b < geom.beatsCount; b++) {
      const hasTuplet = grid.stepIsTupletMap.some(
        (t, idx) => t && grid.stepTickMap[idx] >= b * geom.ticksPerBeat && grid.stepTickMap[idx] < (b + 1) * geom.ticksPerBeat
      );
      if (hasTuplet && !geom.isCompound) tupletBeats.push({ startDiv: b * beatDiv, endDiv: (b + 1) * beatDiv });
    }
    tupletBeatsByMeasure.push(tupletBeats);
    const offset = phrase.isBlockStart ? 0 : grid.stepOffset;

    if (phrase.isBlockStart && hasAnyActiveSteps(pat.preRollActiveSteps, pat.preRollNotes, pat.preRollLyrics)) {
      const preLen = pat.preRollActiveSteps.length;
      const preRes = buildVocalIntervalsFromSlice({
        activeSteps: pat.preRollActiveSteps,
        notes: pat.preRollNotes || [],
        lyrics: pat.preRollLyrics || [],
        stepTickMap: Array.from({ length: preLen }, (_, i) => Math.round((i * geom.maxTicks) / Math.max(1, preLen))),
        maxTicks: geom.maxTicks,
        measureIdx: m - 1,
        transposeDelta: delta,
        keyFifths,
        isRhythmOnly: patIgnore,
        inWordStart: false,
      });

      if (m === 0) {
        preRollSteps = preLen;
        preRollIntervals = preRes.intervals;
      } else {
        const prevCap = capByMeasure[m - 1];
        const prevLastEnd = intervalsByMeasure[m - 1].reduce((mx, iv) => Math.max(mx, iv.endDiv), 0);
        const preCap = geom.maxTicks * TICKS_TO_DIV;
        const shiftDiv = prevCap - preCap;
        for (const iv of preRes.intervals) {
          const sDiv = iv.startDiv + shiftDiv;
          const eDiv = iv.endDiv + shiftDiv;
          if (sDiv >= prevLastEnd && eDiv <= prevCap) {
            intervalsByMeasure[m - 1].push({ ...iv, startDiv: sDiv, endDiv: eDiv });
          }
        }
        inWord = preRes.inWordEnd;
        tiePitch = preRes.outgoingTiePitch;
      }
    }

    const sliceSteps = (pat.activeSteps || []).slice(offset, offset + grid.effectiveStepCount);
    const sliceNotes = (pat.notes || []).slice(offset, offset + grid.effectiveStepCount);
    const sliceLyrics = (pat.lyrics || []).slice(offset, offset + grid.effectiveStepCount);

    const res = buildVocalIntervalsFromSlice({
      activeSteps: sliceSteps,
      notes: sliceNotes,
      lyrics: sliceLyrics,
      stepTickMap: grid.stepTickMap,
      maxTicks: grid.maxTicks,
      measureIdx: m,
      transposeDelta: delta,
      keyFifths,
      isRhythmOnly: patIgnore,
      inWordStart: inWord,
      incomingTiePitch: tiePitch,
    });

    if (pendingTail) {
      const firstBeatFree = !res.intervals.some((iv) => iv.startDiv < beatDiv);
      if (firstBeatFree) {
        const tailLen = Math.min(pendingTail.steps.length, geom.defaultSubdivisions);
        const tailRes = buildVocalIntervalsFromSlice({
          activeSteps: pendingTail.steps.slice(0, tailLen),
          notes: pendingTail.notes.slice(0, tailLen),
          lyrics: pendingTail.lyrics.slice(0, tailLen),
          stepTickMap: Array.from({ length: tailLen }, (_, i) => i * (geom.ticksPerBeat / geom.defaultSubdivisions)),
          maxTicks: geom.maxTicks,
          measureIdx: m,
          transposeDelta: pendingTail.delta,
          keyFifths,
          isRhythmOnly: pendingTail.isRhythmOnly,
          inWordStart: false,
        });
        intervalsByMeasure[m].push(...tailRes.intervals);
      }
      pendingTail = null;
    }

    intervalsByMeasure[m].push(...res.intervals);
    inWord = res.inWordEnd;
    tiePitch = res.outgoingTiePitch;

    if (phrase.relIdx === phrase.span - 1 && (pat.hasTailBeat || hasAnyActiveSteps(pat.tailActiveSteps, pat.tailNotes, pat.tailLyrics))) {
      pendingTail = {
        steps: pat.tailActiveSteps || [],
        notes: pat.tailNotes || [],
        lyrics: pat.tailLyrics || [],
        delta,
        isRhythmOnly: patIgnore,
      };
    }
  }

  // Rétro-lier les fins de mesures lorsque la mesure suivante commence par une tenue tieStop
  for (let m = 0; m < totalMeasures - 1; m++) {
    const nextFirst = intervalsByMeasure[m + 1][0];
    const curLast = intervalsByMeasure[m][intervalsByMeasure[m].length - 1];
    if (nextFirst?.tieStop && curLast && curLast.endDiv === capByMeasure[m]) {
      curLast.tieStart = true;
    }
  }

  const measures: ScoreMeasure[] = intervalsByMeasure.map((ivs, m) => ({
    measureIndex: m,
    measureNumber: m + 1,
    isPickup: false,
    timeSig: geomByMeasure[m].timeSig,
    capacityDiv: capByMeasure[m],
    bpm: measureBpms[m],
    keyFifths: isRhythmOnlyVocal ? undefined : keyFifths,
    keyMode: isRhythmOnlyVocal ? undefined : keyMode,
    events: quantizeMeasureIntervals(
      ivs,
      capByMeasure[m],
      beatBoundsByMeasure[m],
      isRhythmOnlyVocal ? 'up' : 'auto',
      tupletBeatsByMeasure[m]
    ),
  }));

  return { measures, isRhythmOnlyVocal, preRollIntervals, preRollSteps };
}
