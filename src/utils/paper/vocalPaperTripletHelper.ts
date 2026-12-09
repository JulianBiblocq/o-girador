/**
 * vocalPaperTripletHelper.ts
 * Décodage et préservation des temps en triolet (`tripletSlot: 1 | 2 | 3 | 'unused'`)
 * pour l'import photo vocal-paper dans Sequenciador (CHANT-TAB-4E, CHANT-NOTES, CHANT-RYTHME).
 */
import { parseWeldedDurationTokens } from '../vocalDurationWeldParser';

const TRIPLET_MARKER_RE = /\(\s*3\s*\)|┌\s*3\s*┐|³|\btriolet\b|\btercina\b/i;

export function isTripletBeatMarkerText(val: unknown): boolean {
  return val !== null && val !== undefined && TRIPLET_MARKER_RE.test(String(val));
}

export function parseVocalBeatDigit(val: unknown): number | null {
  if (val === null || val === undefined) return null;
  const cleaned = String(val).replace(/\(\s*3\s*\)|┌\s*3\s*┐|³/g, '').trim();
  const m = cleaned.match(/[1-4]/);
  return m ? Number(m[0]) : null;
}

export function isBinaryTimeSignature(sig?: string): boolean {
  const [numStr, denStr] = String(sig || '4/4').trim().split('/');
  const num = parseInt(numStr, 10) || 4;
  const den = parseInt(denStr, 10) || 4;
  return !(den === 8 && num >= 6 && num % 3 === 0);
}

export function collectTripletBeatIndices(
  cells: any[] = [],
  explicitBeats?: number[],
  beatNumbers?: any[]
): Set<number> {
  const set = new Set<number>();
  if (Array.isArray(explicitBeats)) {
    for (const b of explicitBeats) if (Number.isInteger(b) && b >= 0) set.add(b);
  }
  if (Array.isArray(beatNumbers)) {
    beatNumbers.forEach((raw, col) => { if (isTripletBeatMarkerText(raw)) set.add(col); });
  }
  for (const c of cells) {
    if (c && typeof c.stepIndex === 'number' && c.stepIndex >= 0 && (c.isTriplet || c.tripletSlot !== undefined)) {
      set.add(Math.floor(c.stepIndex / 4));
    }
  }
  return set;
}

function remapRawSubOffsets(subs: number[]): number[] {
  if (subs.length >= 3) return subs.map((_, idx) => Math.min(2, idx));
  if (subs.length === 2) {
    const [a, b] = subs;
    if (a === 0 && b === 3) return [0, 2];
    if (a >= 1 && b === 3) return [1, 2];
    return [Math.min(2, a), Math.min(2, b)];
  }
  return subs.length === 1 ? [subs[0] >= 3 ? 2 : subs[0]] : [];
}

export function expandCellsToStepMapWithTriplets(
  cells: any[] = [],
  totalSteps: number,
  tripletBeats: Set<number>
): Map<number, any> {
  const normalized: any[] = [];
  const byTripletBeat = new Map<number, any[]>();

  for (const raw of cells) {
    if (!raw || typeof raw.stepIndex !== 'number' || raw.stepIndex < 0 || raw.stepIndex >= totalSteps) continue;
    const beatIdx = Math.floor(raw.stepIndex / 4);
    if (!tripletBeats.has(beatIdx)) { normalized.push({ ...raw }); continue; }
    if (raw.tripletSlot === 'unused') continue;
    const list = byTripletBeat.get(beatIdx) || [];
    list.push({ ...raw });
    byTripletBeat.set(beatIdx, list);
  }

  for (const [beatIdx, list] of byTripletBeat.entries()) {
    const base = beatIdx * 4;
    const hasExplicit = list.some((c) => c.tripletSlot === 1 || c.tripletSlot === 2 || c.tripletSlot === 3);
    if (hasExplicit) {
      for (const c of list) {
        const sub = c.tripletSlot === 1 ? 0 : c.tripletSlot === 2 ? 1 : c.tripletSlot === 3 ? 2 : Math.min(2, c.stepIndex - base);
        normalized.push({ ...c, stepIndex: base + sub, isTriplet: true, tripletSlot: sub + 1 });
      }
      continue;
    }
    const sorted = [...list].sort((a, b) => a.stepIndex - b.stepIndex);
    const hasSub3 = sorted.some((c) => c.stepIndex - base >= 3);
    const mapped = hasSub3
      ? remapRawSubOffsets(sorted.map((c) => Math.max(0, Math.min(3, c.stepIndex - base))))
      : sorted.map((c) => Math.max(0, Math.min(2, c.stepIndex - base)));
    sorted.forEach((c, idx) => {
      const sub = mapped[idx] ?? Math.min(2, idx);
      normalized.push({ ...c, stepIndex: base + sub, isTriplet: true, tripletSlot: sub + 1 });
    });
  }

  const map = new Map<number, any>();
  for (const c of normalized) map.set(c.stepIndex, c);
  for (const c of normalized) {
    const dur = Math.round(Number(c.durationSteps || 1));
    if (dur <= 1) continue;
    let rem = dur - 1;
    let cur = c.stepIndex + 1;
    while (rem > 0 && cur < totalSteps) {
      const cb = Math.floor(cur / 4);
      const cs = cur % 4;
      if (tripletBeats.has(cb) && cs === 3) { cur++; continue; }
      if (!map.has(cur)) {
        map.set(cur, {
          stepIndex: cur, durationSteps: 1, isTie: true, syllable: '───',
          ...(tripletBeats.has(cb) ? { isTriplet: true, tripletSlot: cs + 1 } : {}),
        });
      }
      rem--;
      cur++;
    }
  }
  for (const b of tripletBeats) {
    const base = b * 4;
    if (base + 3 >= totalSteps) continue;
    for (let k = 0; k < 3; k++) {
      const ex = map.get(base + k);
      map.set(base + k, ex ? { ...ex, isTriplet: true, tripletSlot: k + 1 } : { stepIndex: base + k, durationSteps: 0, syllable: '', isTie: false, isTriplet: true, tripletSlot: k + 1 });
    }
    map.set(base + 3, { stepIndex: base + 3, durationSteps: 0, syllable: '', isTie: false, isTriplet: true, tripletSlot: 'unused' });
  }
  return map;
}

function parsePitchWithOctave(raw?: string): { pitchKey?: string; octaveShift: number } {
  const clean = String(raw || '').trim().replace(/\u266F/g, '#').replace(/\u266D/g, 'b');
  const m = clean.match(/^([A-Ga-g])([#b])?(-?\d)?$/);
  if (!m) return { pitchKey: clean || undefined, octaveShift: 0 };
  const base = m[1].toUpperCase();
  const acc = m[2] ? (m[2] === 'b' ? 'B' : '#') : '';
  const explicitOct = m[3] !== undefined ? parseInt(m[3], 10) : 4;
  const isLowAtoB = (base === 'A' && acc !== 'B') || base === 'B';
  return { pitchKey: `${base}${acc}`, octaveShift: isLowAtoB ? explicitOct - 3 : explicitOct - 4 };
}

export function decodeTab4EBlockForSequenciador(block: any, timeSignature = '4/4'): any {
  const hasBeats = Array.isArray(block?.beats) && block.beats.length > 0;
  const isTab4E = block?.sheetCode === 'CHANT-TAB-4E' || hasBeats || Boolean(block?.subdivisionLine || block?.notesLine || block?.syllablesLine);
  if (!isTab4E) return block;
  if (!hasBeats && Array.isArray(block?.cells) && block.cells.length > 0 && !block.subdivisionLine) return block;

  const isBinary = isBinaryTimeSignature(timeSignature || block.timeSignature);
  const explicitSet = new Set<number>(Array.isArray(block.tripletBeats) ? block.tripletBeats : []);
  (block.beatNumbers || []).forEach((v: any, idx: number) => { if (isTripletBeatMarkerText(v)) explicitSet.add(idx); });
  const rawBeats: any[] = hasBeats
    ? block.beats
    : [{ beatNumber: block.beatNumbers?.[0] ?? 1, isTriplet: explicitSet.has(0), subdivisions: [block.subdivisionLine || ''], notes: String(block.notesLine || '').trim().split(/\s+/).filter(Boolean), syllables: String(block.syllablesLine || '').trim().split(/\s+/).filter(Boolean) }];

  const cells: any[] = [];
  const tripletBeats: number[] = [];
  rawBeats.slice(0, 8).forEach((bt, bIdx) => {
    const subStr = Array.isArray(bt.subdivisions) ? bt.subdivisions.map(String).join(' ') : String(bt.subdivisions || '');
    const evs = parseWeldedDurationTokens(subStr.replace(/\+/g, ' '), false);
    const notes = Array.isArray(bt.notes) ? bt.notes.map(String) : [];
    const syls = Array.isArray(bt.syllables) ? bt.syllables.map(String) : [];
    const sum = evs.reduce((acc, e) => acc + Math.max(1, Math.round(e.totalSubdivisions)), 0);
    const isTriplet = Boolean(bt.isTriplet) || isTripletBeatMarkerText(bt.beatNumber) || explicitSet.has(bIdx) || (isBinary && sum === 3);
    const maxSlots = isTriplet ? 3 : 4;
    if (isTriplet) tripletBeats.push(bIdx);
    let slot = 0;
    evs.forEach((ev, eIdx) => {
      const dur = Math.max(1, Math.round(ev.totalSubdivisions));
      const rawNote = notes[eIdx] ?? '';
      const rawSyl = syls[eIdx] ?? '';
      const isRest = rawNote === '0' || rawNote === '𝄽' || rawSyl === '0' || rawSyl === '𝄽';
      for (let k = 0; k < dur && slot < maxSlots; k++) {
        const idx = bIdx * 4 + slot;
        const tMeta = isTriplet ? { isTriplet: true, tripletSlot: slot + 1 } : {};
        if (isRest) {
          if (isTriplet) cells.push({ stepIndex: idx, durationSteps: 0, syllable: '', isTie: false, ...tMeta });
        } else {
          const isTie = k > 0 || rawSyl === '───' || (rawSyl === '_' && !rawNote);
          const parsedPitch = isTie ? { pitchKey: undefined, octaveShift: 0 } : parsePitchWithOctave(rawNote);
          cells.push({ stepIndex: idx, durationSteps: 1, pitchKey: parsedPitch.pitchKey, octaveShift: parsedPitch.octaveShift, syllable: isTie ? '───' : (rawSyl || 'LA'), isTie, ...tMeta });
        }
        slot++;
      }
    });
    if (isTriplet) {
      while (slot < 3) { cells.push({ stepIndex: bIdx * 4 + slot, durationSteps: 0, syllable: '', isTie: false, isTriplet: true, tripletSlot: slot + 1 }); slot++; }
      cells.push({ stepIndex: bIdx * 4 + 3, durationSteps: 0, syllable: '', isTie: false, isTriplet: true, tripletSlot: 'unused' });
    }
  });
  return { ...block, beatNumbers: block.beatNumbers || [1, 2, 3, 4, 1, 2, 3, 4], tripletBeats, cells };
}
