/**
 * vocalFolhetoBuilder.ts — Constructeur chronologique pur du Folheto Cordel :
 * - Reconstruit chaque motif en phrase continue en vrais mots (anacrouse + corps + chute `+1T`).
 * - Parcours chronologique de la Timeline (`0..totalMeasures-1`) pour `Puxador` et `Coro`.
 */
import { instrumentsConfig } from '../data';
import type { Pattern, TrackGroup } from '../types';
import {
  computeMeasurePatternStepOffset,
  getNominalPatternBarSteps,
} from './multiMeasureStepOffsetHelper';
import { resolveActiveBeatResolutions } from './rodaTimeSigGeometry';
import {
  groupConsecutiveFolhetoEntries,
  matchFolhetoLineForMeasure,
  mergeUniqueSortedNumbers,
  type FolhetoLineEntry,
  type FolhetoRole,
  type FolhetoStanzaGroup,
  type RawFolhetoEntry,
} from './vocalFolhetoGrouper';
import { buildUnifiedPatternLetraWords } from './vocalLetraWordBuilder';
import { sanitizeAssignedLyricsText } from './vocalLexicalWordReconciler';

export type { FolhetoLineEntry, FolhetoRole, FolhetoStanzaGroup };
export { matchFolhetoLineForMeasure };

function resolveTrackPatternAt(track: TrackGroup | undefined, mIdx: number): Pattern | null {
  if (!track) return null;
  const overrideId = track.patternOverrides?.[mIdx];
  if (overrideId !== undefined) {
    return overrideId !== null ? (track.patterns.find((p) => p.id === overrideId) || null) : null;
  }
  return track.patterns.find((p) => p.measureAssignments?.[mIdx]) || null;
}

function computeBarOffset(
  track: TrackGroup | undefined,
  pattern: Pattern | null,
  measureIdx: number,
  cellsPerMeasure: number
): number {
  if (!track || !pattern || measureIdx < 0) return 0;
  const samePred = (m: number) => resolveTrackPatternAt(track, m)?.id === pattern.id;
  return computeMeasurePatternStepOffset(pattern, cellsPerMeasure, measureIdx, samePred);
}

function collectBlockMeasures(
  track: TrackGroup,
  pattern: Pattern,
  startMeasure: number,
  totalMeasures: number,
  cellsPerMeasure: number
): number[] {
  const { spanMeasures } = getNominalPatternBarSteps(pattern, cellsPerMeasure);
  const out: number[] = [];
  for (let k = 0; k < spanMeasures && startMeasure + k < totalMeasures; k++) {
    const m = startMeasure + k;
    if (resolveTrackPatternAt(track, m)?.id !== pattern.id) break;
    out.push(m);
  }
  return out.length > 0 ? out : [startMeasure];
}

/**
 * Reconstruit un motif vocal en phrase naturelle continue (mots soudés sur `preRoll -> main -> tail`).
 */
export function buildContinuousPatternPhrase(
  pattern: Pattern | undefined | null,
  defaultSteps = 16,
  referenceText?: string
): string {
  if (!pattern) return '';
  const cleanAssigned = sanitizeAssignedLyricsText(pattern.assignedLyricsText);
  if (cleanAssigned) return cleanAssigned;
  const words = buildUnifiedPatternLetraWords(
    pattern,
    defaultSteps,
    referenceText ? { referenceText } : undefined
  );
  if (words.length === 0) return '';
  return words
    .map((w) => w.fullWord)
    .join(' ')
    .replace(/\s+([,.;:!?])/g, '$1')
    .trim();
}

function findUnmutedVoiceTracks(tracks: TrackGroup[]): {
  puxTrack?: TrackGroup;
  coroTrack?: TrackGroup;
} {
  const unmutedVoice = tracks.filter(
    (t) => instrumentsConfig[t.instrumentIdx]?.type === 'voice' && !t.isMute
  );
  let puxTrack = unmutedVoice.find((t) => instrumentsConfig[t.instrumentIdx]?.id === 'puxador');
  const coroTrack = unmutedVoice.find((t) => instrumentsConfig[t.instrumentIdx]?.id === 'coro');
  if (!puxTrack && !coroTrack && unmutedVoice.length > 0) {
    puxTrack = unmutedVoice[0];
  }
  return { puxTrack, coroTrack };
}

function buildFallbackPatternEntries(
  puxTrack: TrackGroup | undefined,
  coroTrack: TrackGroup | undefined,
  referenceText?: string
): RawFolhetoEntry[] {
  const raw: RawFolhetoEntry[] = [];
  const pushTrack = (track: TrackGroup | undefined, role: 'puxador' | 'coro') => {
    if (!track) return;
    track.patterns.forEach((ptn) => {
      const text = buildContinuousPatternPhrase(ptn, 16, referenceText);
      if (!text) return;
      raw.push({
        sig: `${role}|${ptn.id}|${text}`,
        role,
        text,
        measures: [],
        patternIds: [ptn.id],
      });
    });
  };
  pushTrack(puxTrack, 'puxador');
  pushTrack(coroTrack, 'coro');
  return raw;
}

export function buildChronologicalFolheto(params: {
  tracks: TrackGroup[];
  totalMeasures: number;
  timeSig?: string;
  measureTimeSigs?: Record<number, string> | string[];
  referenceText?: string;
}): FolhetoStanzaGroup[] {
  const { tracks, totalMeasures, timeSig = '4/4', measureTimeSigs, referenceText } = params;
  const { puxTrack, coroTrack } = findUnmutedVoiceTracks(tracks);
  if (!puxTrack && !coroTrack) return [];

  const safeTotal = Math.max(1, totalMeasures || 1);
  const raw: RawFolhetoEntry[] = [];

  for (let m = 0; m < safeTotal; m++) {
    const localSig =
      (measureTimeSigs && (Array.isArray(measureTimeSigs) ? measureTimeSigs[m] : measureTimeSigs[m])) ||
      timeSig ||
      '4/4';
    const puxPat = resolveTrackPatternAt(puxTrack, m);
    const coroPat = resolveTrackPatternAt(coroTrack, m);

    const puxCells = resolveActiveBeatResolutions(localSig, puxPat).reduce((a, b) => a + b, 0);
    const coroCells = resolveActiveBeatResolutions(localSig, coroPat).reduce((a, b) => a + b, 0);

    const puxStarts = Boolean(puxTrack && puxPat && computeBarOffset(puxTrack, puxPat, m, puxCells) === 0);
    const coroStarts = Boolean(coroTrack && coroPat && computeBarOffset(coroTrack, coroPat, m, coroCells) === 0);

    const puxText = puxStarts ? buildContinuousPatternPhrase(puxPat, puxCells, referenceText) : '';
    const coroText = coroStarts ? buildContinuousPatternPhrase(coroPat, coroCells, referenceText) : '';

    if (puxText && coroText && puxTrack && coroTrack && puxPat && coroPat) {
      const puxMeasures = collectBlockMeasures(puxTrack, puxPat, m, safeTotal, puxCells);
      const coroMeasures = collectBlockMeasures(coroTrack, coroPat, m, safeTotal, coroCells);
      const sameText = puxText.toLowerCase() === coroText.toLowerCase();
      raw.push({
        sig: `both|${puxPat.id}|${coroPat.id}|${puxText}|${sameText ? '' : coroText}`,
        role: 'both',
        text: puxText,
        secondaryText: sameText ? undefined : coroText,
        measures: mergeUniqueSortedNumbers(puxMeasures, coroMeasures),
        patternIds: mergeUniqueSortedNumbers([puxPat.id], [coroPat.id]),
      });
    } else if (puxText && puxTrack && puxPat) {
      raw.push({
        sig: `puxador|${puxPat.id}|${puxText}`,
        role: 'puxador',
        text: puxText,
        measures: collectBlockMeasures(puxTrack, puxPat, m, safeTotal, puxCells),
        patternIds: [puxPat.id],
      });
    } else if (coroText && coroTrack && coroPat) {
      raw.push({
        sig: `coro|${coroPat.id}|${coroText}`,
        role: 'coro',
        text: coroText,
        measures: collectBlockMeasures(coroTrack, coroPat, m, safeTotal, coroCells),
        patternIds: [coroPat.id],
      });
    }
  }

  return groupConsecutiveFolhetoEntries(
    raw.length > 0 ? raw : buildFallbackPatternEntries(puxTrack, coroTrack, referenceText)
  );
}
