/**
 * vocalTransposeModel.ts
 * Bornes dynamiques haute-fidélité `±2 st` autour des prises vocales `.wav` (`[-12, +12]` en MIDI pur)
 * et extraction de la 1re note chantée projetée (`preRollNotes` anacrouse puis `notes` Puxador / Coro).
 */
import { instrumentsConfig } from '../../data';
import type { Pattern, PresetMetadata, TrackGroup } from '../../types';
import {
  formatVocalNoteDualLabel,
  projectVocalNote,
  resolveEffectiveVocalTransposeDelta,
  SCIENTIFIC_PITCH_RE,
  shouldPreferFlatsForKey,
} from './vocalNoteProjection';

export {
  formatVocalNoteDualLabel,
  projectVocalNote,
  resolveEffectiveVocalTransposeDelta,
  shouldPreferFlatsForKey,
};

export interface VocalTransposeBounds {
  min: number;
  max: number;
  hasVocalAudio: boolean;
  takeOffsets: number[];
  hasMultiTake: boolean;
}

export interface FirstSungVocalNoteInfo {
  rawNote: string;
  projectedNote: string;
  solfegeLabel: string;
  dualLabel: string;
  role: 'puxador' | 'coro';
  isAnacrusis: boolean;
}

const HIGH_FIDELITY_TAKE_RADIUS_ST = 2;

function isVoiceTrack(track: TrackGroup | undefined | null): boolean {
  if (!track || track.isBusFolder || track.isLinkFolder) return false;
  const inst = instrumentsConfig[track.instrumentIdx];
  return inst?.type === 'voice' || inst?.id === 'puxador' || inst?.id === 'coro';
}

function patternHasRecordedVocalAudio(pat: Pattern | undefined | null): boolean {
  if (!pat) return false;
  const clip = pat.vocalClip as Record<string, any> | undefined;
  return Boolean(
    pat.hasVocalAudio ||
      pat.vocalAudioUrl ||
      pat.vocalAudioData ||
      clip?.audioUrl ||
      clip?.audioBase64 ||
      clip?.idbKey ||
      pat.vocalMode === 'micro' ||
      pat.vocalMode === 'recorded' ||
      pat.vocalMode === 'audio'
  );
}

function collectPatternTakeOffsets(pat: Pattern, metadata?: Partial<PresetMetadata> | null): number[] {
  const offsets: number[] = [];
  const baseSt = Math.round(
    Number(
      pat.packTranspositionSemitones ??
        pat.vocalClip?.packTranspositionSemitones ??
        metadata?.packTranspositionSemitones ??
        0
    )
  );
  if (Number.isFinite(baseSt)) offsets.push(baseSt);

  const anyPat = pat as Record<string, any>;
  const variantSources = [anyPat.vocalVariants, anyPat.variants, (pat.vocalClip as any)?.variants];
  for (const src of variantSources) {
    if (!src) continue;
    const list = Array.isArray(src) ? src : Object.values(src);
    for (const v of list) {
      if (v && typeof v === 'object' && v.pitchOffsetSemitones !== undefined && Number.isFinite(Number(v.pitchOffsetSemitones))) {
        offsets.push(Math.round(Number(v.pitchOffsetSemitones)));
      }
    }
  }
  return offsets;
}

/**
 * Résout la plage de transposition autorisée :
 * - `[minTakeOffset - 2, maxTakeOffset + 2]` si au moins un motif vocal porte de l'audio `.wav`.
 * - `[-12, +12]` si la Toada est 100 % Synthé MIDI (aucun `.wav` vocal).
 */
export function resolveAllowedVocalTransposeBounds(
  tracks: readonly TrackGroup[] | undefined | null,
  metadata?: Partial<PresetMetadata> | null
): VocalTransposeBounds {
  const offsetsSet = new Set<number>();
  let hasVocalAudio = false;

  for (const tr of tracks || []) {
    if (!isVoiceTrack(tr)) continue;
    for (const pat of tr.patterns || []) {
      if (!patternHasRecordedVocalAudio(pat)) continue;
      hasVocalAudio = true;
      for (const off of collectPatternTakeOffsets(pat, metadata)) {
        offsetsSet.add(off);
      }
    }
  }

  if (!hasVocalAudio) {
    return { min: -12, max: 12, hasVocalAudio: false, takeOffsets: [], hasMultiTake: false };
  }

  const takeOffsets = Array.from(offsetsSet).sort((a, b) => a - b);
  const minTake = takeOffsets.length > 0 ? takeOffsets[0] : 0;
  const maxTake = takeOffsets.length > 0 ? takeOffsets[takeOffsets.length - 1] : 0;
  return {
    min: Math.max(-12, minTake - HIGH_FIDELITY_TAKE_RADIUS_ST),
    max: Math.min(12, maxTake + HIGH_FIDELITY_TAKE_RADIUS_ST),
    hasVocalAudio: true,
    takeOffsets,
    hasMultiTake: maxTake > minTake,
  };
}

function isStepActiveToken(val: unknown): boolean {
  return val !== undefined && val !== null && val !== 0 && val !== '0' && val !== '' && val !== '-';
}

function findFirstValidPitchInTrack(
  track: TrackGroup,
  role: 'puxador' | 'coro',
  vocalTransposeSteps: number,
  metadata?: Partial<PresetMetadata> | null
): FirstSungVocalNoteInfo | null {
  const patterns = track.patterns || [];
  if (patterns.length === 0) return null;

  const orderedPatterns: Pattern[] = [];
  const seen = new Set<number | string>();
  const maxMeasure = patterns.reduce((mx, p) => Math.max(mx, p.measureAssignments?.length || 0), 0);
  for (let m = 0; m < maxMeasure; m++) {
    const ov = track.patternOverrides?.[m];
    const pat = ov !== undefined
      ? (ov !== null ? patterns.find((p) => String(p.id) === String(ov)) : undefined)
      : patterns.find((p) => p.measureAssignments?.[m]);
    if (pat && !seen.has(pat.id)) {
      seen.add(pat.id);
      orderedPatterns.push(pat);
    }
  }
  for (const pat of patterns) {
    if (!seen.has(pat.id)) {
      seen.add(pat.id);
      orderedPatterns.push(pat);
    }
  }

  for (const pat of orderedPatterns) {
    if (pat.ignoreMelodyPitch || metadata?.ignoreMelodyPitch) continue;
    const zones: Array<{ notes?: string[]; steps?: unknown[]; isAnacrusis: boolean }> = [
      { notes: pat.preRollNotes, steps: pat.preRollActiveSteps, isAnacrusis: true },
      { notes: pat.notes, steps: pat.activeSteps, isAnacrusis: false },
      { notes: pat.tailNotes, steps: pat.tailActiveSteps, isAnacrusis: false },
    ];
    for (const z of zones) {
      if (!Array.isArray(z.notes)) continue;
      for (let i = 0; i < z.notes.length; i++) {
        if (Array.isArray(z.steps) && z.steps.length > i && !isStepActiveToken(z.steps[i])) continue;
        const candidate = typeof z.notes[i] === 'string' ? z.notes[i].trim() : '';
        if (!candidate || !SCIENTIFIC_PITCH_RE.test(candidate)) continue;
        const delta = resolveEffectiveVocalTransposeDelta(pat, track, vocalTransposeSteps, metadata);
        const projectedNote = projectVocalNote(candidate, delta, metadata?.troupeKey);
        const { solfege, dual } = formatVocalNoteDualLabel(projectedNote);
        return { rawNote: candidate, projectedNote, solfegeLabel: solfege, dualLabel: dual, role, isAnacrusis: z.isAnacrusis };
      }
    }
  }
  return null;
}

/** Résout la 1re note chantée projetée du morceau (`preRollNotes` puis `notes` sur `Puxador`, ou `Coro` à défaut). */
export function resolveFirstSungVocalNote(
  tracks: readonly TrackGroup[] | undefined | null,
  vocalTransposeSteps: number,
  metadata?: Partial<PresetMetadata> | null
): FirstSungVocalNoteInfo | null {
  if (!Array.isArray(tracks) || tracks.length === 0) return null;
  const puxTrack = tracks.find((t) => !t.isBusFolder && !t.isLinkFolder && instrumentsConfig[t.instrumentIdx]?.id === 'puxador');
  const coroTrack = tracks.find((t) => !t.isBusFolder && !t.isLinkFolder && instrumentsConfig[t.instrumentIdx]?.id === 'coro');
  if (puxTrack) {
    const found = findFirstValidPitchInTrack(puxTrack, 'puxador', vocalTransposeSteps, metadata);
    if (found) return found;
  }
  if (coroTrack) {
    const found = findFirstValidPitchInTrack(coroTrack, 'coro', vocalTransposeSteps, metadata);
    if (found) return found;
  }
  return null;
}
