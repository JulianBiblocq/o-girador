/**
 * vocalNoteProjection.ts
 * Projection enharmonique pure du Modèle-1 non-destructif :
 * - Formule canonique unique `resolveEffectiveVocalTransposeDelta`.
 * - Orthographe bémols/dièses selon la tonalité cible (`troupeKey`).
 * - Projection `projectVocalNote` (préserve `''`, `'0'`, `'𝄽'`, `'───'`, `'-'`, `'_'`).
 * - Libellé bilingue solfège + international (`formatVocalNoteDualLabel`).
 */
import type { Pattern, PresetMetadata, TrackGroup } from '../../types';

const SHARP_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const FLAT_NAMES = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
const SOLFEGE_SHARP = ['Do', 'Do#', 'Ré', 'Ré#', 'Mi', 'Fa', 'Fa#', 'Sol', 'Sol#', 'La', 'La#', 'Si'];
const SOLFEGE_FLAT = ['Do', 'Réb', 'Ré', 'Mib', 'Mi', 'Fa', 'Solb', 'Sol', 'Lab', 'La', 'Sib', 'Si'];
const LETTER_TO_PC: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
export const SCIENTIFIC_PITCH_RE = /^([A-Ga-g])([#b♯♭]?)(-?\d)$/;
const NON_PITCH_TOKENS = new Set(['', '0', '𝄽', '───', '-', '_', '—', '~']);

const KEY_ROOT_TO_PC: Record<string, number> = {
  DO: 0, 'DÓ': 0, C: 0, 'DO#': 1, 'DÓ#': 1, 'C#': 1, REB: 1, 'RÉB': 1, DB: 1,
  RE: 2, 'RÉ': 2, D: 2, 'RE#': 3, 'RÉ#': 3, 'D#': 3, MIB: 3, EB: 3, MI: 4, E: 4,
  FA: 5, 'FÁ': 5, F: 5, 'FA#': 6, 'FÁ#': 6, 'F#': 6, SOLB: 6, GB: 6,
  SOL: 7, G: 7, 'SOL#': 8, 'G#': 8, LAB: 8, AB: 8, LA: 9, 'LÁ': 9, A: 9,
  'LA#': 10, 'LÁ#': 10, 'A#': 10, SIB: 10, BB: 10, SI: 11, B: 11,
};
const FLAT_MAJOR_PCS = new Set([5, 10, 3, 8, 1, 6]); // F, Bb, Eb, Ab, Db, Gb
const FLAT_MINOR_PCS = new Set([2, 7, 0, 5, 10, 3, 8]); // Dm, Gm, Cm, Fm, Bbm, Ebm, Abm

/**
 * Formule canonique unique Modèle-1 du delta de transposition entre les données de base du motif
 * et la tonalité de sortie (`Audio .wav`, `Synthé MIDI`, `Grille`, `Roda`, `Letra`, `Partition`).
 */
export function resolveEffectiveVocalTransposeDelta(
  pattern: Partial<Pattern> | undefined | null,
  track?: Partial<TrackGroup> | undefined | null,
  storeVocalTransposeSteps = 0,
  metadata?: Partial<PresetMetadata> | null
): number {
  const trackTuningSt = Math.round(Number(track?.tuning ?? 0));
  const globalSteps = Math.round(Number(storeVocalTransposeSteps ?? 0));
  const localTransposed = (pattern as any)?.notesTransposedSemitones;
  const bakedSt = localTransposed !== undefined
    ? Number(localTransposed)
    : Number(
        pattern?.packTranspositionSemitones ??
          pattern?.vocalClip?.packTranspositionSemitones ??
          metadata?.packTranspositionSemitones ??
          0
      );
  return Math.max(-12, Math.min(12, globalSteps + trackTuningSt - Math.round(bakedSt)));
}

/** Détermine si la tonalité cible préfère l'orthographe en bémols (`Dm`, `Gm`, `F`, `Bb`, `Mib`, etc.). */
export function shouldPreferFlatsForKey(targetKeyHint?: string | null): boolean {
  if (!targetKeyHint || typeof targetKeyHint !== 'string') return false;
  const raw = targetKeyHint.trim();
  if (!raw) return false;

  const compact = raw.replace(/♭/g, 'b').replace(/♯/g, '#');
  const isMinor =
    /(?:^|\s)(?:m|min|mineur|menor|minor)(?:\s|$)/i.test(compact) || /^[A-G][#b]?m$/i.test(compact);
  const rootMatch = compact.match(
    /^(Do#|Dó#|Do|Dó|Réb|Reb|Ré#|Re#|Ré|Re|Mib|Mi|Fá#|Fa#|Fá|Fa|Solb|Sol#|Sol|Lab|Lá#|La#|Lá|La|Sib|Si|[A-G][#b]?)/i
  );
  if (!rootMatch) return false;
  const rootToken = rootMatch[1].toUpperCase();
  if (rootToken.endsWith('B') && rootToken.length > 1) return true;
  if (rootToken.endsWith('#')) return false;
  const pc = KEY_ROOT_TO_PC[rootToken];
  if (pc === undefined) return false;
  return isMinor ? FLAT_MINOR_PCS.has(pc) : FLAT_MAJOR_PCS.has(pc);
}

/**
 * Projette une note vocale (`'C4'`, `'Bb3'`, etc.) de `deltaSemitones` demi-tons en respectant
 * l'orthographe enharmonique de `targetKeyHint`, sans altérer les cellules vides ni les tenues.
 */
export function projectVocalNote(
  rawNote: string | undefined | null,
  deltaSemitones: number,
  targetKeyHint?: string | null
): string {
  if (!rawNote) return '';
  const trimmed = rawNote.trim();
  if (NON_PITCH_TOKENS.has(trimmed)) return rawNote;
  const shift = Math.round(Number(deltaSemitones) || 0);
  if (shift === 0) return trimmed;

  const match = trimmed.match(SCIENTIFIC_PITCH_RE);
  if (!match) return rawNote;
  const letter = match[1].toUpperCase();
  const acc = match[2] === '♯' ? '#' : match[2] === '♭' ? 'b' : match[2];
  const octave = parseInt(match[3], 10);
  const basePc = LETTER_TO_PC[letter];
  if (basePc === undefined || !Number.isFinite(octave)) return rawNote;

  const accOffset = acc === '#' ? 1 : acc === 'b' ? -1 : 0;
  const midi = Math.max(12, Math.min(119, (octave + 1) * 12 + basePc + accOffset + shift));
  const nextPc = ((midi % 12) + 12) % 12;
  const nextOct = Math.floor(midi / 12) - 1;
  const preferFlats = targetKeyHint ? shouldPreferFlatsForKey(targetKeyHint) : acc === 'b';
  return `${(preferFlats ? FLAT_NAMES : SHARP_NAMES)[nextPc]}${nextOct}`;
}

/** Formate une note scientifique (`'D4'`, `'Bb3'`) en libellé bilingue solfège + international (`'Ré4 (D4)'`). */
export function formatVocalNoteDualLabel(noteStr: string | undefined | null): { solfege: string; dual: string } {
  const trimmed = (noteStr || '').trim();
  const match = trimmed.match(SCIENTIFIC_PITCH_RE);
  if (!match) return { solfege: trimmed, dual: trimmed };
  const letter = match[1].toUpperCase();
  const acc = match[2] === '♯' ? '#' : match[2] === '♭' ? 'b' : match[2];
  const octave = parseInt(match[3], 10);
  const pc = (((LETTER_TO_PC[letter] ?? 0) + (acc === '#' ? 1 : acc === 'b' ? -1 : 0)) % 12 + 12) % 12;
  const solfName = (acc === 'b' ? SOLFEGE_FLAT : SOLFEGE_SHARP)[pc];
  const solfege = `${solfName}${octave}`;
  return { solfege, dual: `${solfege} (${letter}${acc}${octave})` };
}
