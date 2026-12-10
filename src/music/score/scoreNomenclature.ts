/**
 * Table canonique de nomenclature solfégique définitive (SVG A4 & MusicXML 4.0) :
 * Zéro parenthèse (), sur-accent > uniquement si volume > 85, ghost notes via cue / 55%,
 * mapping MS-Agbê 3, Mineiro, Apito, Caixa/Tarol, Alfaias, Gonguê et Timbal (□ / •).
 */
import { getVisualStrokeSymbol } from '../../universes/maracatu/strokes/visualStrokeSymbol';
import { DRY_STROKE_MAX_DIV, type ScoreNoteheadType, type ScoreStrokeSpec, type ScoreXmlNoteheadType } from './scoreTypes';

type StepName = 'C' | 'D' | 'E' | 'F' | 'G' | 'A' | 'B';

interface RawSpecEntry {
  step: StepName;
  oct: number;
  head: ScoreNoteheadType;
  filled?: boolean;
  xmlStep?: StepName;
  xmlOct?: number;
  xmlHead?: ScoreXmlNoteheadType;
  xmlFilled?: boolean;
  cue?: boolean;
  xmlCue?: boolean;
  tremolo?: 3;
  graceSlash?: boolean;
  dryCap?: boolean;
  roundCueByVol?: boolean;
}

const ALFAIA_FAMILY = new Set(['marcante', 'meiao', 'repique', 'alfaia', 'alfaia_grave', 'alfaia_medio', 'alfaia_agudo']);
const DOWN_STEM_INSTS = new Set(['marcante', 'meiao', 'repique', 'alfaia', 'alfaia_grave', 'alfaia_medio', 'alfaia_agudo', 'caixa', 'tarol']);

export function normalizePercussionInstId(rawInstId: string): string {
  const s = (rawInstId || '').trim().toLowerCase();
  if (s === 'alfaia_grave' || s === 'alfaia') return 'marcante';
  if (s === 'alfaia_medio') return 'meiao';
  if (s === 'alfaia_agudo') return 'repique';
  return s;
}

export function getStaffStemDirection(instId: string): 'up' | 'down' {
  return DOWN_STEM_INSTS.has(normalizePercussionInstId(instId)) ? 'down' : 'up';
}

function lookupAlfaia(sym: string): RawSpecEntry {
  if (sym === 'D' || sym === 'd') return { step: 'F', oct: 4, head: 'normal', cue: sym === 'd', roundCueByVol: true };
  if (sym === 'E' || sym === 'e') return { step: 'D', oct: 4, head: 'normal', cue: sym === 'e', roundCueByVol: true };
  if (sym === 'A' || sym === 'a') return { step: 'D', oct: 4, head: 'slash' };
  if (sym === 'I' || sym === 'i') return { step: 'D', oct: 4, head: 'slashed' };
  if (sym === 'X' || sym === 'x') return { step: 'E', oct: 4, head: 'x' };
  if (sym === 'C' || sym === 'c') return { step: 'F', oct: 4, head: 'circle-x' };
  if (sym === 'B' || sym === 'b' || sym === '/') return { step: 'E', oct: 4, head: 'normal', tremolo: 3 };
  return { step: 'E', oct: 4, head: 'normal', roundCueByVol: true };
}

function lookupCaixaTarol(sym: string): RawSpecEntry {
  const isRight = sym === sym.toUpperCase();
  const handStep: StepName = isRight ? 'F' : 'D';
  if (sym === 'D' || sym === 'd') return { step: 'F', oct: 4, head: 'normal', cue: sym === 'd', roundCueByVol: true };
  if (sym === 'E' || sym === 'e') return { step: 'D', oct: 4, head: 'normal', cue: sym === 'e', roundCueByVol: true };
  if (sym === 'R' || sym === 'r') return { step: handStep, oct: 4, head: 'normal', tremolo: 3, cue: false };
  if (sym === 'F' || sym === 'f') return { step: handStep, oct: 4, head: 'normal', graceSlash: true, cue: false };
  if (sym === 'A' || sym === 'a') return { step: handStep, oct: 4, head: 'slashed', cue: false };
  if (sym === 'X' || sym === 'x') return { step: 'E', oct: 4, head: 'x' };
  if (sym === 'C' || sym === 'c') return { step: 'F', oct: 4, head: 'circle-x' };
  if (sym === 'B' || sym === 'b' || sym === '/') return { step: 'E', oct: 4, head: 'normal', tremolo: 3 };
  return { step: 'E', oct: 4, head: 'normal', roundCueByVol: true };
}

function lookupGongue(sym: string): RawSpecEntry {
  if (sym === 'G' || sym === 'g') return { step: 'D', oct: 4, head: 'normal', cue: sym === 'g', roundCueByVol: true };
  if (sym === 'A' || sym === 'a') return { step: 'F', oct: 4, head: 'normal', cue: sym === 'a', roundCueByVol: true };
  if (sym === 'X' || sym === 'x') return { step: 'E', oct: 4, head: 'slash' };
  if (sym === 'B' || sym === 'b' || sym === '/') return { step: 'E', oct: 4, head: 'normal', tremolo: 3 };
  return { step: 'E', oct: 4, head: 'normal', roundCueByVol: true };
}

function lookupAgbe(sym: string): RawSpecEntry {
  if (sym === 'E' || sym === 'e') {
    return {
      step: 'E', oct: 4, head: 'arrow-left', filled: sym === 'E',
      xmlStep: 'D', xmlOct: 4, xmlHead: 'normal', xmlFilled: true, xmlCue: sym === 'e', dryCap: true,
    };
  }
  if (sym === 'D' || sym === 'd') {
    return {
      step: 'E', oct: 4, head: 'arrow-right', filled: sym === 'D',
      xmlStep: 'F', xmlOct: 4, xmlHead: 'normal', xmlFilled: true, xmlCue: sym === 'd', dryCap: true,
    };
  }
  if (sym === 'S' || sym === 's') return { step: 'F', oct: 4, head: 'triangle', filled: true, dryCap: true };
  if (sym === 'V' || sym === 'v') return { step: 'D', oct: 4, head: 'inverted triangle', filled: true, dryCap: true };
  if (sym === 'B' || sym === 'b' || sym === '/') return { step: 'E', oct: 4, head: 'normal', tremolo: 3 };
  return { step: 'E', oct: 4, head: 'normal', dryCap: true };
}

function lookupMineiro(sym: string): RawSpecEntry {
  if (sym === 'P' || sym === 'p') return { step: 'F', oct: 4, head: 'triangle', filled: sym === 'P', dryCap: true };
  if (sym === 'T' || sym === 't') return { step: 'D', oct: 4, head: 'inverted triangle', filled: sym === 'T', dryCap: true };
  if (sym === 'L' || sym === 'l') {
    return { step: 'E', oct: 4, head: 'arrow-left', filled: true, xmlHead: 'diamond', xmlFilled: true, dryCap: true };
  }
  if (sym === 'B' || sym === 'b' || sym === '/') return { step: 'E', oct: 4, head: 'normal', tremolo: 3 };
  return { step: 'E', oct: 4, head: 'normal', dryCap: true };
}

function lookupApito(sym: string): RawSpecEntry {
  if (sym === 'L' || sym === 'W' || sym === 'l' || sym === '/') return { step: 'E', oct: 4, head: 'normal' };
  return { step: 'E', oct: 4, head: 'normal', dryCap: true, roundCueByVol: true };
}

function lookupTimbal(sym: string): RawSpecEntry {
  if (sym === 'G' || sym === 'g') return { step: 'F', oct: 4, head: 'normal', roundCueByVol: true };
  if (sym === 'D' || sym === 'd') return { step: 'A', oct: 4, head: 'normal', cue: true };
  if (sym === 'P' || sym === 'p') return { step: 'B', oct: 4, head: 'slash' };
  if (sym === 'A' || sym === 'a') return { step: 'B', oct: 4, head: 'normal', roundCueByVol: true };
  if (sym === 'F' || sym === 'f') return { step: 'B', oct: 4, head: 'normal', graceSlash: true };
  if (sym === 'S' || sym === 's') return { step: 'F', oct: 5, head: 'diamond', filled: true };
  if (sym === 'T' || sym === 't') return { step: 'F', oct: 5, head: 'slashed' };
  if (sym === 'V' || sym === 'v') return { step: 'F', oct: 5, head: 'normal', graceSlash: true };
  if (sym === 'C' || sym === 'c') return { step: 'G', oct: 5, head: 'circle-x' };
  if (sym === 'B' || sym === 'b' || sym === '/') return { step: 'B', oct: 4, head: 'normal', tremolo: 3 };
  return { step: 'B', oct: 4, head: 'normal', roundCueByVol: true };
}

function resolveTimbalHandMarker(sym: string, isLeftHanded: boolean): '□' | '•' | undefined {
  if (sym === 'C' || sym === 'c' || sym === 'B' || sym === 'b' || sym === '/') return undefined;
  const isUpper = sym >= 'A' && sym <= 'Z';
  if (isLeftHanded) return isUpper ? '•' : '□';
  return isUpper ? '□' : '•';
}

export function resolvePercussionStrokeSpec(params: {
  rawStroke: string;
  instId: string;
  volume?: number;
  isLeftHanded?: boolean;
  isPalmasFallback?: boolean;
}): ScoreStrokeSpec {
  const { rawStroke, volume = 70, isLeftHanded = false, isPalmasFallback = false } = params;
  const instId = normalizePercussionInstId(params.instId);
  const visualSymbol = String(getVisualStrokeSymbol(rawStroke, isLeftHanded, instId));

  let entry: RawSpecEntry;
  let stemDirection: 'up' | 'down' | 'auto' = getStaffStemDirection(instId);
  let timbalHand: '□' | '•' | undefined;

  if (isPalmasFallback) {
    entry = { step: 'F', oct: 4, head: 'circle-x' };
    stemDirection = 'up';
  } else if (ALFAIA_FAMILY.has(instId)) {
    entry = lookupAlfaia(visualSymbol);
  } else if (instId === 'caixa' || instId === 'tarol') {
    entry = lookupCaixaTarol(visualSymbol);
  } else if (instId === 'gongue') {
    entry = lookupGongue(visualSymbol);
  } else if (instId === 'agbe') {
    entry = lookupAgbe(visualSymbol);
  } else if (instId === 'mineiro') {
    entry = lookupMineiro(visualSymbol);
  } else if (instId === 'apito') {
    entry = lookupApito(visualSymbol);
  } else if (instId === 'timbal') {
    entry = lookupTimbal(visualSymbol);
    stemDirection = 'auto';
    timbalHand = resolveTimbalHandMarker(visualSymbol, isLeftHanded);
  } else {
    entry = { step: 'E', oct: 4, head: 'normal', roundCueByVol: true };
  }

  const volLowCue = Boolean(entry.roundCueByVol && volume < 50 && entry.head === 'normal' && !entry.tremolo && !entry.graceSlash);
  const svgCue = Boolean(entry.cue || volLowCue);
  const xmlCue = entry.xmlCue !== undefined ? entry.xmlCue : svgCue;
  const xmlHead: ScoreXmlNoteheadType =
    entry.xmlHead ?? (entry.head === 'arrow-left' || entry.head === 'arrow-right' ? 'normal' : entry.head);

  return {
    rawSymbol: rawStroke,
    visualSymbol,
    instId: isPalmasFallback ? 'palmas' : instId,
    displayStep: entry.step,
    displayOctave: entry.oct,
    svgNotehead: entry.head,
    svgFilled: entry.filled ?? true,
    xmlDisplayStep: entry.xmlStep ?? entry.step,
    xmlDisplayOctave: entry.xmlOct ?? entry.oct,
    xmlNotehead: xmlHead,
    xmlFilled: entry.xmlFilled ?? (entry.filled ?? true),
    cue: xmlCue,
    accent: volume > 85,
    stemDirection,
    tremolo: entry.tremolo,
    graceSlash: entry.graceSlash,
    timbalHand,
    maxDurationDiv: entry.dryCap ? DRY_STROKE_MAX_DIV : undefined,
  };
}
