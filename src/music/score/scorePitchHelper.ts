/**
 * Utilitaires purs de hauteurs, armures, transposition chromatique et placement sur portée.
 */
import type { ScorePitch } from './scoreTypes';

const LETTER_PC: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const DIATONIC_ORDER: Array<'C' | 'D' | 'E' | 'F' | 'G' | 'A' | 'B'> = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];
const SOLFEGE_TO_LETTER: Record<string, 'C' | 'D' | 'E' | 'F' | 'G' | 'A' | 'B'> = {
  DO: 'C', DÓ: 'C', C: 'C',
  RE: 'D', RÉ: 'D', D: 'D',
  MI: 'E', E: 'E',
  FA: 'F', FÁ: 'F', F: 'F',
  SOL: 'G', G: 'G',
  LA: 'A', LÁ: 'A', A: 'A',
  SI: 'B', B: 'B',
};

const SHARP_SPELLINGS: Array<{ step: 'C' | 'D' | 'E' | 'F' | 'G' | 'A' | 'B'; alter: number }> = [
  { step: 'C', alter: 0 }, { step: 'C', alter: 1 },
  { step: 'D', alter: 0 }, { step: 'D', alter: 1 },
  { step: 'E', alter: 0 },
  { step: 'F', alter: 0 }, { step: 'F', alter: 1 },
  { step: 'G', alter: 0 }, { step: 'G', alter: 1 },
  { step: 'A', alter: 0 }, { step: 'A', alter: 1 },
  { step: 'B', alter: 0 },
];

const FLAT_SPELLINGS: Array<{ step: 'C' | 'D' | 'E' | 'F' | 'G' | 'A' | 'B'; alter: number }> = [
  { step: 'C', alter: 0 }, { step: 'D', alter: -1 },
  { step: 'D', alter: 0 }, { step: 'E', alter: -1 },
  { step: 'E', alter: 0 },
  { step: 'F', alter: 0 }, { step: 'G', alter: -1 },
  { step: 'G', alter: 0 }, { step: 'A', alter: -1 },
  { step: 'A', alter: 0 }, { step: 'B', alter: -1 },
  { step: 'B', alter: 0 },
];

const MAJOR_PC_TO_FIFTHS: Record<number, number> = {
  0: 0, 1: -5, 2: 2, 3: -3, 4: 4, 5: -1, 6: 6, 7: 1, 8: -4, 9: 3, 10: -2, 11: 5,
};

const MINOR_PC_TO_FIFTHS: Record<number, number> = {
  0: -3, 1: 4, 2: -1, 3: -6, 4: 1, 5: -4, 6: 3, 7: -2, 8: 5, 9: 0, 10: -5, 11: 2,
};

const FIFTHS_SHARP_STEPS: Array<'C' | 'D' | 'E' | 'F' | 'G' | 'A' | 'B'> = ['F', 'C', 'G', 'D', 'A', 'E', 'B'];
const FIFTHS_FLAT_STEPS: Array<'C' | 'D' | 'E' | 'F' | 'G' | 'A' | 'B'> = ['B', 'E', 'A', 'D', 'G', 'C', 'F'];

export function parsePitchString(raw: string | undefined | null): ScorePitch | null {
  if (!raw || typeof raw !== 'string') return null;
  const clean = raw.trim().replace(/♭/g, 'b').replace(/♯/g, '#');
  const m = clean.match(/^(D[oóÓ]|R[eéÉ]|Mi|F[aáÁ]|Sol|L[aáÁ]|Si|[A-Ga-g])([#b]?)(-?\d)$/);
  if (!m) return null;
  const step = SOLFEGE_TO_LETTER[m[1].toUpperCase()];
  if (!step) return null;
  const alter = m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0;
  const octave = parseInt(m[3], 10);
  if (!Number.isFinite(octave)) return null;
  return { step, alter, octave };
}

export function pitchToMidi(pitch: ScorePitch): number {
  return (pitch.octave + 1) * 12 + LETTER_PC[pitch.step] + pitch.alter;
}

export function midiToScorePitch(midi: number, preferFlats = false): ScorePitch {
  const clamped = Math.max(0, Math.min(127, Math.round(midi)));
  const octave = Math.floor(clamped / 12) - 1;
  const pc = ((clamped % 12) + 12) % 12;
  const table = preferFlats ? FLAT_SPELLINGS : SHARP_SPELLINGS;
  const spec = table[pc];
  return { step: spec.step, alter: spec.alter, octave };
}

export function transposePitch(pitch: ScorePitch, semitones: number, preferFlats = false): ScorePitch {
  if (!semitones) {
    if (pitch.alter !== 0) {
      const midi = pitchToMidi(pitch);
      const pc = ((midi % 12) + 12) % 12;
      const spec = (preferFlats ? FLAT_SPELLINGS : SHARP_SPELLINGS)[pc];
      return { step: spec.step, alter: spec.alter, octave: pitch.octave };
    }
    return { ...pitch };
  }
  return midiToScorePitch(pitchToMidi(pitch) + semitones, preferFlats);
}

export function getKeyAlterationMap(fifths: number): Record<'C' | 'D' | 'E' | 'F' | 'G' | 'A' | 'B', number> {
  const map: Record<'C' | 'D' | 'E' | 'F' | 'G' | 'A' | 'B', number> = {
    C: 0, D: 0, E: 0, F: 0, G: 0, A: 0, B: 0,
  };
  if (fifths > 0) {
    for (let i = 0; i < Math.min(7, fifths); i++) map[FIFTHS_SHARP_STEPS[i]] = 1;
  } else if (fifths < 0) {
    for (let i = 0; i < Math.min(7, -fifths); i++) map[FIFTHS_FLAT_STEPS[i]] = -1;
  }
  return map;
}

export function resolveKeySignatureFromLabel(
  troupeKey?: string,
  sungKey?: string,
  transposeDeltaIfNoTroupeKey = 0
): { fifths: number; mode: 'major' | 'minor'; label: string } {
  const raw = (troupeKey || sungKey || 'Do Majeur').trim();
  const isMinor = /\b(min|mineur|menor|m)\b/i.test(raw) && !/maj/i.test(raw);
  const m = raw.replace(/♭/g, 'b').replace(/♯/g, '#').match(/^(D[oóÓ]|R[eéÉ]|Mi|F[aáÁ]|Sol|L[aáÁ]|Si|[A-Ga-g])([#b]?)/i);
  const step = m ? SOLFEGE_TO_LETTER[m[1].toUpperCase()] : 'C';
  const alter = m?.[2] === '#' ? 1 : m?.[2] === 'b' ? -1 : 0;
  let pc = ((LETTER_PC[step || 'C'] + alter) % 12 + 12) % 12;
  if (!troupeKey && transposeDeltaIfNoTroupeKey) {
    pc = (((pc + Math.round(transposeDeltaIfNoTroupeKey)) % 12) + 12) % 12;
  }
  const fifths = isMinor ? (MINOR_PC_TO_FIFTHS[pc] ?? 0) : (MAJOR_PC_TO_FIFTHS[pc] ?? 0);
  return { fifths, mode: isMinor ? 'minor' : 'major', label: raw };
}

export function diatonicStepIndex(step: 'C' | 'D' | 'E' | 'F' | 'G' | 'A' | 'B', octave: number): number {
  return octave * 7 + DIATONIC_ORDER.indexOf(step);
}

/**
 * Calcule l'altération accidentelle à afficher dans la mesure courante par rapport à l'armure.
 */
export function resolveMeasureAccidentals(
  pitches: Array<ScorePitch | undefined>,
  fifths: number
): void {
  const keyMap = getKeyAlterationMap(fifths);
  const activeInMeasure = new Map<string, number>();
  for (const p of pitches) {
    if (!p) continue;
    const key = `${p.step}${p.octave}`;
    const expected = activeInMeasure.has(key) ? activeInMeasure.get(key)! : keyMap[p.step];
    if (p.alter !== expected) {
      p.accidental = p.alter === 1 ? 'sharp' : p.alter === -1 ? 'flat' : 'natural';
      activeInMeasure.set(key, p.alter);
    } else {
      p.accidental = undefined;
    }
  }
}
