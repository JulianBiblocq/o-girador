/**
 * Compression intelligente de partition (mode `'condensed'` vs `'unfolded'`) :
 * 1) Reprises globales `𝄆 ... 𝄇 ×N` et Voltas (`1.` / `2.`) sur blocs identiques multi-mesures.
 * 2) Répétition de 2 mesures `//` (prioritaire) et d'1 mesure `%` par partie,
 *    tout en conservant intégralement `measure.events` pour MusicXML 4.0.
 */
import type { ScoreDocumentIR, ScoreMeasure, ScorePart } from './scoreTypes';

function measureEventsFingerprint(m: ScoreMeasure): string {
  return m.events
    .map((e) => {
      const p = e.pitch ? `${e.pitch.step}${e.pitch.alter}${e.pitch.octave}` : `${e.displayStep || ''}${e.displayOctave || ''}`;
      const l = e.lyric ? `${e.lyric.text}:${e.lyric.syllabic}` : '';
      return `${e.isRest ? 'R' : 'N'}:${e.isGrace ? 'G' : ''}:${e.offsetDiv}:${e.durationDiv}:${p}:${e.svgNotehead}:${e.cue ? 1 : 0}:${e.accent ? 1 : 0}:${e.tremolo || 0}:${l}:${e.timbalHand || ''}`;
    })
    .join(';');
}

function measureGlobalFingerprint(parts: ScorePart[], mIdx: number): string {
  const m0 = parts[0]?.measures[mIdx];
  if (!m0) return '';
  const meta = `${m0.timeSig}|${m0.bpm ?? ''}|${m0.sectionLabel ?? ''}|${m0.markerLabel ?? ''}|${m0.signalLabel ?? ''}`;
  const evs = parts.map((p) => measureEventsFingerprint(p.measures[mIdx])).join('||');
  return `${meta}##${evs}`;
}

function isMeasureAllRests(m: ScoreMeasure): boolean {
  return m.events.every((e) => e.isRest);
}

function hasMeasureBoundary(m: ScoreMeasure): boolean {
  return Boolean(
    m.isPickup ||
    m.sectionLabel ||
    m.markerLabel ||
    m.signalLabel ||
    m.barlines?.repeatStart ||
    m.barlines?.repeatEndCount ||
    m.barlines?.voltaStart ||
    m.barlines?.voltaStop ||
    m.barlines?.voltaDiscontinue
  );
}

function applyPerPartMeasureRepeats(part: ScorePart): ScorePart {
  const ms = part.measures.map((m) => ({ ...m, repeatMark: undefined as ScoreMeasure['repeatMark'] }));
  const fps = ms.map(measureEventsFingerprint);
  const nonEmpty = ms.map((m) => !isMeasureAllRests(m));

  let i = 0;
  while (i < ms.length) {
    // Priorité à la répétition de 2 mesures `//`
    if (
      i >= 2 &&
      i + 1 < ms.length &&
      !hasMeasureBoundary(ms[i]) &&
      !hasMeasureBoundary(ms[i + 1]) &&
      !ms[i - 2].isPickup &&
      ms[i].timeSig === ms[i - 2].timeSig &&
      ms[i + 1].timeSig === ms[i - 1].timeSig &&
      ms[i].bpm === ms[i - 2].bpm &&
      ms[i + 1].bpm === ms[i - 1].bpm &&
      (nonEmpty[i] || nonEmpty[i + 1]) &&
      fps[i] === fps[i - 2] &&
      fps[i + 1] === fps[i - 1] &&
      ms[i - 2].repeatMark?.kind !== 'start' &&
      ms[i - 1].repeatMark?.kind !== 'start'
    ) {
      ms[i].repeatMark = { slashes: 2, kind: 'start' };
      ms[i + 1].repeatMark = { slashes: 2, kind: 'stop' };
      i += 2;
      continue;
    }

    // Repli sur répétition d'1 mesure `%`
    if (
      i >= 1 &&
      !hasMeasureBoundary(ms[i]) &&
      !ms[i - 1].isPickup &&
      ms[i].timeSig === ms[i - 1].timeSig &&
      ms[i].bpm === ms[i - 1].bpm &&
      nonEmpty[i] &&
      fps[i] === fps[i - 1] &&
      ms[i - 1].repeatMark?.kind !== 'start'
    ) {
      ms[i].repeatMark = { slashes: 1, kind: 'single' };
    }
    i++;
  }

  return { ...part, measures: ms };
}

function findGlobalRepeatOrVolta(parts: ScorePart[], startIdx: number): {
  len: number;
  repeatCount: number;
  hasVolta: boolean;
  consumedMeasures: number;
} | null {
  const total = parts[0]?.measures.length ?? 0;
  const maxBlock = Math.floor((total - startIdx) / 2);
  for (let len = Math.min(8, maxBlock); len >= 2; len--) {
    let copies = 1;
    while (startIdx + (copies + 1) * len <= total) {
      let allMatch = true;
      for (let k = 0; k < len; k++) {
        if (measureGlobalFingerprint(parts, startIdx + k) !== measureGlobalFingerprint(parts, startIdx + copies * len + k)) {
          allMatch = false;
          break;
        }
      }
      if (!allMatch) break;
      copies++;
    }
    if (copies >= 2) {
      return { len, repeatCount: copies, hasVolta: false, consumedMeasures: copies * len };
    }
  }

  // Détection Volta 1. / 2. : même corps [0..len-2], dernière mesure différente
  for (let len = Math.min(8, maxBlock); len >= 2; len--) {
    let bodyMatch = true;
    for (let k = 0; k < len - 1; k++) {
      if (measureGlobalFingerprint(parts, startIdx + k) !== measureGlobalFingerprint(parts, startIdx + len + k)) {
        bodyMatch = false;
        break;
      }
    }
    if (bodyMatch && measureGlobalFingerprint(parts, startIdx + len - 1) !== measureGlobalFingerprint(parts, startIdx + 2 * len - 1)) {
      return { len, repeatCount: 2, hasVolta: true, consumedMeasures: 2 * len };
    }
  }

  return null;
}

export function applyScoreCompression(doc: ScoreDocumentIR): ScoreDocumentIR {
  if (doc.compressionMode === 'unfolded' || doc.parts.length === 0) return doc;

  const numMeasures = doc.parts[0].measures.length;
  const startAt = doc.hasPickup ? 1 : 0;
  const keptIndices: number[] = [];
  const barlinesByKeptPos = new Map<number, ScoreMeasure['barlines']>();

  if (doc.hasPickup && numMeasures > 0) keptIndices.push(0);

  let idx = startAt;
  while (idx < numMeasures) {
    const match = findGlobalRepeatOrVolta(doc.parts, idx);
    if (!match) {
      keptIndices.push(idx);
      idx++;
      continue;
    }

    if (!match.hasVolta) {
      const startPos = keptIndices.length;
      for (let k = 0; k < match.len; k++) keptIndices.push(idx + k);
      const endPos = keptIndices.length - 1;
      barlinesByKeptPos.set(startPos, { ...barlinesByKeptPos.get(startPos), repeatStart: true });
      barlinesByKeptPos.set(endPos, { ...barlinesByKeptPos.get(endPos), repeatEndCount: match.repeatCount });
    } else {
      const startPos = keptIndices.length;
      for (let k = 0; k < match.len; k++) keptIndices.push(idx + k);
      const v1Pos = keptIndices.length - 1;
      keptIndices.push(idx + 2 * match.len - 1);
      const v2Pos = keptIndices.length - 1;

      barlinesByKeptPos.set(startPos, { ...barlinesByKeptPos.get(startPos), repeatStart: true });
      barlinesByKeptPos.set(v1Pos, {
        ...barlinesByKeptPos.get(v1Pos),
        voltaStart: '1',
        voltaStop: '1',
        repeatEndCount: 2,
      });
      barlinesByKeptPos.set(v2Pos, {
        ...barlinesByKeptPos.get(v2Pos),
        voltaStart: '2',
        voltaDiscontinue: true,
      });
    }

    idx += match.consumedMeasures;
  }

  const foldedParts = doc.parts.map((part) => {
    const measures = keptIndices.map((origIdx, keptPos) => {
      const m = part.measures[origIdx];
      const bl = barlinesByKeptPos.get(keptPos);
      return bl ? { ...m, barlines: { ...m.barlines, ...bl } } : { ...m };
    });
    return applyPerPartMeasureRepeats({ ...part, measures });
  });

  return { ...doc, parts: foldedParts };
}
