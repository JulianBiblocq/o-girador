/**
 * Quantificateur rythmique exact en divisions (`SCORE_DIVISIONS = 144` par noire).
 * Garantit l'invariant strict `sum(event.durationDiv) === measureCapacityDiv`
 * sur les mesures binaires, composées, tuplages `beatResolutions`, pas scindés et anacrouses M0.
 */
import type { ScoreLyricEvent, ScoreNoteEvent, ScorePitch, ScoreRhythmicType, ScoreNoteheadType, ScoreXmlNoteheadType } from './scoreTypes';

export interface QuantizableInterval {
  id: string;
  startDiv: number;
  endDiv: number;
  isRest: boolean;
  graceSlash?: boolean;
  tuplet?: { actualNotes: number; normalNotes: number; start?: boolean; stop?: boolean };
  pitch?: ScorePitch;
  displayStep?: 'C' | 'D' | 'E' | 'F' | 'G' | 'A' | 'B';
  displayOctave?: number;
  svgNotehead: ScoreNoteheadType;
  svgFilled: boolean;
  xmlDisplayStep?: 'C' | 'D' | 'E' | 'F' | 'G' | 'A' | 'B';
  xmlDisplayOctave?: number;
  xmlNotehead: ScoreXmlNoteheadType;
  xmlFilled: boolean;
  cue: boolean;
  accent: boolean;
  stemDirection: 'up' | 'down' | 'auto';
  tremolo?: 3;
  tieStart?: boolean;
  tieStop?: boolean;
  slurStart?: boolean;
  slurStop?: boolean;
  wedge?: 'crescendo' | 'diminuendo' | 'stop';
  lyric?: ScoreLyricEvent;
  timbalHand?: '□' | '•';
}

interface DurationChunkSpec {
  div: number;
  type: ScoreRhythmicType;
  dots: 0 | 1 | 2;
  tuplet?: { actualNotes: number; normalNotes: number };
}

const STANDARD_CHUNKS: DurationChunkSpec[] = [
  { div: 576, type: 'whole', dots: 0 },
  { div: 432, type: 'half', dots: 1 },
  { div: 288, type: 'half', dots: 0 },
  { div: 216, type: 'quarter', dots: 1 },
  { div: 144, type: 'quarter', dots: 0 },
  { div: 108, type: 'eighth', dots: 1 },
  { div: 72, type: 'eighth', dots: 0 },
  { div: 54, type: '16th', dots: 1 },
  { div: 36, type: '16th', dots: 0 },
  { div: 27, type: '32nd', dots: 1 },
  { div: 18, type: '32nd', dots: 0 },
  { div: 9, type: '32nd', dots: 0 },
];

const TRIPLET_CHUNKS: DurationChunkSpec[] = [
  { div: 96, type: 'quarter', dots: 0, tuplet: { actualNotes: 3, normalNotes: 2 } },
  { div: 48, type: 'eighth', dots: 0, tuplet: { actualNotes: 3, normalNotes: 2 } },
  { div: 24, type: '16th', dots: 0, tuplet: { actualNotes: 3, normalNotes: 2 } },
  { div: 12, type: '32nd', dots: 0, tuplet: { actualNotes: 3, normalNotes: 2 } },
];

export function decomposeDivDuration(
  totalDiv: number,
  preferTriplet: boolean,
  isRest: boolean
): DurationChunkSpec[] {
  const out: DurationChunkSpec[] = [];
  let rem = Math.max(0, Math.round(totalDiv));
  if (rem === 0) return out;

  const primary = preferTriplet ? [...TRIPLET_CHUNKS, ...STANDARD_CHUNKS] : STANDARD_CHUNKS;
  while (rem > 0) {
    let picked: DurationChunkSpec | undefined;
    for (const c of primary) {
      if (c.div <= rem) {
        if (isRest && c.dots > 0 && rem !== c.div && c.div >= 108) continue;
        picked = c;
        break;
      }
    }
    if (!picked) {
      picked = { div: rem, type: '32nd', dots: 0 };
    }
    out.push(picked);
    rem -= picked.div;
  }
  return out;
}

function buildRestInterval(id: string, startDiv: number, endDiv: number, stem: 'up' | 'down' | 'auto'): QuantizableInterval {
  return {
    id,
    startDiv,
    endDiv,
    isRest: true,
    svgNotehead: 'normal',
    svgFilled: true,
    xmlNotehead: 'normal',
    xmlFilled: true,
    cue: false,
    accent: false,
    stemDirection: stem,
  };
}

/**
 * Remplit les trous entre intervalles avec des silences exacts, découpe aux frontières de temps
 * uniquement quand nécessaire, et génère la séquence continue `ScoreNoteEvent[]`.
 */
export function quantizeMeasureIntervals(
  rawIntervals: QuantizableInterval[],
  capacityDiv: number,
  beatBoundariesDiv: number[],
  stemDirection: 'up' | 'down' | 'auto',
  tupletBeats?: Array<{ startDiv: number; endDiv: number }>
): ScoreNoteEvent[] {
  const sorted = [...rawIntervals]
    .map((iv) => ({
      ...iv,
      startDiv: Math.max(0, Math.min(capacityDiv, Math.round(iv.startDiv))),
      endDiv: Math.max(0, Math.min(capacityDiv, Math.round(iv.endDiv))),
    }))
    .filter((iv) => iv.endDiv > iv.startDiv)
    .sort((a, b) => a.startDiv - b.startDiv);

  const continuous: QuantizableInterval[] = [];
  let cursor = 0;
  let restIdx = 0;

  for (const iv of sorted) {
    const start = Math.max(cursor, iv.startDiv);
    if (start > cursor) {
      continuous.push(buildRestInterval(`r-${restIdx++}`, cursor, start, stemDirection));
    }
    if (iv.endDiv > start) {
      continuous.push({ ...iv, startDiv: start });
      cursor = iv.endDiv;
    }
  }
  if (cursor < capacityDiv) {
    continuous.push(buildRestInterval(`r-${restIdx++}`, cursor, capacityDiv, stemDirection));
  }

  const events: ScoreNoteEvent[] = [];
  for (const iv of continuous) {
    const segSplits = [iv.startDiv];
    for (const b of beatBoundariesDiv) {
      if (b > iv.startDiv && b < iv.endDiv) {
        const insideTuplet = tupletBeats?.some((tb) => b > tb.startDiv && b < tb.endDiv);
        if (!insideTuplet && iv.isRest) segSplits.push(b);
      }
    }
    segSplits.push(iv.endDiv);

    const isTripletSpan = Boolean(
      iv.tuplet || tupletBeats?.some((tb) => iv.startDiv >= tb.startDiv && iv.endDiv <= tb.endDiv)
    );
    const subChunks: DurationChunkSpec[] = [];
    for (let s = 0; s < segSplits.length - 1; s++) {
      const len = segSplits[s + 1] - segSplits[s];
      subChunks.push(...decomposeDivDuration(len, isTripletSpan, iv.isRest));
    }

    let localOffset = iv.startDiv;
    for (let c = 0; c < subChunks.length; c++) {
      const ch = subChunks[c];
      const isFirst = c === 0;
      const isLast = c === subChunks.length - 1;

      if (isFirst && iv.graceSlash && !iv.isRest) {
        events.push({
          id: `${iv.id}-grace`,
          isRest: false,
          isGrace: true,
          graceSlash: true,
          offsetDiv: localOffset,
          durationDiv: 0,
          rhythmicType: 'eighth',
          dots: 0,
          pitch: iv.pitch ? { ...iv.pitch } : undefined,
          displayStep: iv.displayStep,
          displayOctave: iv.displayOctave,
          svgNotehead: 'normal',
          svgFilled: true,
          xmlDisplayStep: iv.xmlDisplayStep,
          xmlDisplayOctave: iv.xmlDisplayOctave,
          xmlNotehead: 'normal',
          xmlFilled: true,
          cue: false,
          accent: false,
          stemDirection: iv.stemDirection,
          timbalHand: iv.timbalHand,
        });
      }

      events.push({
        id: `${iv.id}-${c}`,
        isRest: iv.isRest,
        offsetDiv: localOffset,
        durationDiv: ch.div,
        rhythmicType: ch.type,
        dots: ch.dots,
        tuplet: iv.tuplet
          ? {
              actualNotes: iv.tuplet.actualNotes,
              normalNotes: iv.tuplet.normalNotes,
              start: isFirst ? iv.tuplet.start : undefined,
              stop: isLast ? iv.tuplet.stop : undefined,
            }
          : ch.tuplet
            ? { actualNotes: ch.tuplet.actualNotes, normalNotes: ch.tuplet.normalNotes }
            : undefined,
        pitch: isFirst && iv.pitch ? { ...iv.pitch } : iv.pitch ? { ...iv.pitch, accidental: undefined } : undefined,
        displayStep: iv.displayStep,
        displayOctave: iv.displayOctave,
        svgNotehead: iv.svgNotehead,
        svgFilled: iv.svgFilled,
        xmlDisplayStep: iv.xmlDisplayStep,
        xmlDisplayOctave: iv.xmlDisplayOctave,
        xmlNotehead: iv.xmlNotehead,
        xmlFilled: iv.xmlFilled,
        cue: iv.cue,
        accent: isFirst ? iv.accent : false,
        stemDirection: iv.stemDirection,
        tremolo: iv.tremolo,
        tieStart: !iv.isRest && (!isLast || iv.tieStart) ? true : undefined,
        tieStop: !iv.isRest && (!isFirst || iv.tieStop) ? true : undefined,
        slurStart: isFirst ? iv.slurStart : undefined,
        slurStop: isLast ? iv.slurStop : undefined,
        wedge: isFirst ? iv.wedge : undefined,
        lyric: isFirst ? iv.lyric : undefined,
        timbalHand: isFirst ? iv.timbalHand : undefined,
      });

      localOffset += ch.div;
    }
  }

  if (tupletBeats && tupletBeats.length > 0) {
    for (const tb of tupletBeats) {
      const inBeat = events.filter(
        (ev) => !ev.isGrace && ev.offsetDiv >= tb.startDiv && ev.offsetDiv + ev.durationDiv <= tb.endDiv
      );
      if (inBeat.length >= 2 && inBeat.every((ev) => Boolean(ev.tuplet))) {
        inBeat[0].tuplet = { ...inBeat[0].tuplet!, start: true };
        inBeat[inBeat.length - 1].tuplet = { ...inBeat[inBeat.length - 1].tuplet!, stop: true };
      } else {
        for (const ev of inBeat) {
          if (ev.tuplet && ev.durationDiv === tb.endDiv - tb.startDiv) ev.tuplet = undefined;
        }
      }
    }
  }

  return events;
}
