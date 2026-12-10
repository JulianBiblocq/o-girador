/**
 * Mise en page A4 Portrait (`794×1123`) pour la partition SVG :
 * découpage en systèmes, pagination sans coupure de système,
 * alignement synchrone `tickToX` et repli `//` -> `%` au saut de système.
 */
import type {
  ScoreDocumentIR,
  ScoreMeasureRepeatMark,
  ScoreMeasuresPerLine,
  ScorePart,
} from '../scoreTypes';

export const A4_WIDTH = 794;
export const A4_HEIGHT = 1123;
export const PAGE_MARGIN_X = 36;
export const PAGE_MARGIN_TOP = 34;
export const PAGE_MARGIN_BOTTOM = 38;
export const HEADER_HEIGHT_P1 = 76;
export const SYSTEM_LABEL_W = 88;
export const SYSTEM_CLEF_W = 54;
export const STAFF_ROW_H_5 = 66;
export const STAFF_ROW_H_1 = 48;
export const SYSTEM_GAP = 22;

export interface MeasureColumnLayout {
  measureArrayIdx: number;
  x: number;
  width: number;
  contentX: number;
  contentW: number;
  capacityDiv: number;
}

export interface ScoreSystemLayout {
  systemIndex: number;
  y: number;
  height: number;
  measureCols: MeasureColumnLayout[];
  partYOffsets: number[];
}

export interface ScorePageLayout {
  pageIndex: number;
  systems: ScoreSystemLayout[];
  hasBula: boolean;
  bulaY: number;
}

export function getPartRowHeight(part: ScorePart): number {
  const base = part.staffLines === 5 ? STAFF_ROW_H_5 : STAFF_ROW_H_1;
  if (part.isVoice) return base + 18; // Espace paroles sous la portée
  if (part.instId === 'timbal' && !part.isPalmasFallback) return base + 14; // Espace □ / •
  return base;
}

export function computeSystemHeight(parts: ScorePart[]): number {
  return parts.reduce((sum, p) => sum + getPartRowHeight(p), 16);
}

export const PAD_LEFT_SIMPLE = 17;
export const PAD_LEFT_REPEAT_START = 23;
export const PAD_LEFT_INLINE_TIMESIG = 26;
export const PAD_RIGHT_SIMPLE = 15;
export const PAD_RIGHT_REPEAT_END = 21;

function getMeasureColumnMetrics(doc: ScoreDocumentIR, mIdx: number) {
  const percOffsets = new Set<number>();
  const allOffsets = new Set<number>();
  let allCondensedOrRest = true;
  let hasLyrics = false;
  let hasSplitSteps = false;
  let hasRepeatStart = false;
  let hasRepeatEnd = false;

  for (const part of doc.parts) {
    const m = part.measures[mIdx];
    if (!m) continue;
    if (m.barlines?.repeatStart) hasRepeatStart = true;
    if (m.barlines?.repeatEndCount) hasRepeatEnd = true;

    const isCondensed = Boolean(m.repeatMark);
    const activeNotes = m.events.filter((e) => !e.isRest && !e.isGrace);
    if (!isCondensed && activeNotes.length > 0) {
      allCondensedOrRest = false;
    }
    for (const ev of activeNotes) {
      allOffsets.add(ev.offsetDiv);
      if (part.isVoice && ev.lyric?.text?.trim()) {
        hasLyrics = true;
      }
      if (!part.isVoice && !isCondensed) {
        percOffsets.add(ev.offsetDiv);
      }
      if (ev.rhythmicType === '32nd' || ev.durationDiv < 36) {
        hasSplitSteps = true;
      }
    }
  }

  return {
    distinctCount: allOffsets.size,
    percDistinctCount: percOffsets.size,
    allCondensedOrRest,
    hasLyrics,
    hasSplitSteps,
    hasRepeatStart,
    hasRepeatEnd,
  };
}

export function resolveAutoMeasuresPerLine(doc: ScoreDocumentIR): 2 | 4 {
  const numMeasures = doc.parts[0]?.measures.length ?? 0;
  for (let i = 0; i < numMeasures; i++) {
    const metrics = getMeasureColumnMetrics(doc, i);
    if (metrics.hasLyrics || metrics.percDistinctCount > 8 || metrics.hasSplitSteps) {
      return 2;
    }
  }
  return 4;
}

function estimateColumnWeight(
  doc: ScoreDocumentIR,
  mIdx: number,
  isFirstInSystem: boolean,
  hasInlineTimeSig: boolean
): number {
  const m0 = doc.parts[0].measures[mIdx];
  if (m0.isPickup) return 0.72;

  const metrics = getMeasureColumnMetrics(doc, mIdx);
  let weight = metrics.allCondensedOrRest
    ? 0.95
    : 1.0 + Math.min(16, metrics.distinctCount) * 0.048;

  if (metrics.hasLyrics) weight += 0.18;
  if (isFirstInSystem) weight += 0.16;
  if (hasInlineTimeSig) weight += 0.14;
  if (metrics.hasRepeatStart || metrics.hasRepeatEnd) weight += 0.08;
  return weight;
}

export function tickToX(offsetDiv: number, capacityDiv: number, contentX: number, contentW: number): number {
  const ratio = capacityDiv > 0 ? Math.max(0, Math.min(1, offsetDiv / capacityDiv)) : 0;
  return contentX + ratio * contentW;
}

export function resolveSvgRepeatMarksForSystems(
  doc: ScoreDocumentIR,
  systems: Array<{ measureIndices: number[] }>
): Map<string, ScoreMeasureRepeatMark | undefined> {
  const map = new Map<string, ScoreMeasureRepeatMark | undefined>();
  const systemOfMeasure = new Map<number, number>();
  systems.forEach((sys, sIdx) => {
    for (const mIdx of sys.measureIndices) systemOfMeasure.set(mIdx, sIdx);
  });

  for (const part of doc.parts) {
    for (let i = 0; i < part.measures.length; i++) {
      const mark = part.measures[i].repeatMark;
      if (!mark) continue;
      if (mark.slashes === 2 && mark.kind === 'start') {
        const s0 = systemOfMeasure.get(i);
        const s1 = systemOfMeasure.get(i + 1);
        if (s0 !== s1) {
          map.set(`${part.partId}:${i}`, { slashes: 1, kind: 'single' });
          if (i + 1 < part.measures.length) {
            map.set(`${part.partId}:${i + 1}`, { slashes: 1, kind: 'single' });
          }
          continue;
        }
      }
      if (!map.has(`${part.partId}:${i}`)) {
        map.set(`${part.partId}:${i}`, mark);
      }
    }
  }
  return map;
}

export function buildA4ScoreLayout(
  doc: ScoreDocumentIR,
  bulaHeight: number,
  measuresPerLine: ScoreMeasuresPerLine = 'auto'
): {
  pages: ScorePageLayout[];
  rawSystems: Array<{ measureIndices: number[] }>;
} {
  const numMeasures = doc.parts[0]?.measures.length ?? 0;
  if (numMeasures === 0 || doc.parts.length === 0) {
    return {
      pages: [{ pageIndex: 0, systems: [], hasBula: bulaHeight > 0, bulaY: PAGE_MARGIN_TOP + HEADER_HEIGHT_P1 }],
      rawSystems: [],
    };
  }

  const usableW = A4_WIDTH - PAGE_MARGIN_X * 2 - SYSTEM_LABEL_W;
  const isExplicitCount = typeof measuresPerLine === 'number';
  const maxSystemMeasures = isExplicitCount ? measuresPerLine : resolveAutoMeasuresPerLine(doc);
  const rawSystems: Array<{ measureIndices: number[] }> = [];

  let cursor = 0;
  while (cursor < numMeasures) {
    const slice: number[] = [];
    let accWeight = 0;
    while (cursor < numMeasures && slice.length < maxSystemMeasures) {
      const prevM = cursor > 0 ? doc.parts[0].measures[cursor - 1] : undefined;
      const curM = doc.parts[0].measures[cursor];
      const hasInlineTimeSig = slice.length > 0 && Boolean(prevM && curM.timeSig !== prevM.timeSig);
      const w = estimateColumnWeight(doc, cursor, slice.length === 0, hasInlineTimeSig);
      if (!isExplicitCount && maxSystemMeasures > 2 && slice.length > 0 && accWeight + w > 4.6) {
        break;
      }
      slice.push(cursor);
      accWeight += w;
      cursor++;
    }
    rawSystems.push({ measureIndices: slice });
  }

  const sysHeight = computeSystemHeight(doc.parts);
  const partYOffsets: number[] = [];
  let accY = 14;
  for (const p of doc.parts) {
    partYOffsets.push(accY + (p.staffLines === 5 ? 16 : 20));
    accY += getPartRowHeight(p);
  }

  const pages: ScorePageLayout[] = [];
  let currentPage: ScorePageLayout = { pageIndex: 0, systems: [], hasBula: false, bulaY: 0 };
  let yCursor = PAGE_MARGIN_TOP + HEADER_HEIGHT_P1;
  const maxY = A4_HEIGHT - PAGE_MARGIN_BOTTOM;

  rawSystems.forEach((sys, sIdx) => {
    if (yCursor + sysHeight > maxY && currentPage.systems.length > 0) {
      pages.push(currentPage);
      currentPage = { pageIndex: pages.length, systems: [], hasBula: false, bulaY: 0 };
      yCursor = PAGE_MARGIN_TOP + 24;
    }

    const weights = sys.measureIndices.map((idx, k) => {
      const prevM = idx > 0 ? doc.parts[0].measures[idx - 1] : undefined;
      const curM = doc.parts[0].measures[idx];
      const hasInlineTimeSig = k > 0 && Boolean(prevM && curM.timeSig !== prevM.timeSig);
      return estimateColumnWeight(doc, idx, k === 0, hasInlineTimeSig);
    });
    const totalW = weights.reduce((a, b) => a + b, 0) || 1;
    const availForBars = usableW - SYSTEM_CLEF_W;
    let xCursor = PAGE_MARGIN_X + SYSTEM_LABEL_W + SYSTEM_CLEF_W;

    const measureCols: MeasureColumnLayout[] = sys.measureIndices.map((mArrayIdx, k) => {
      const width = (availForBars * weights[k]) / totalW;
      const m = doc.parts[0].measures[mArrayIdx];
      const prevM = mArrayIdx > 0 ? doc.parts[0].measures[mArrayIdx - 1] : undefined;
      const metrics = getMeasureColumnMetrics(doc, mArrayIdx);
      const hasInlineTimeSig = k > 0 && Boolean(prevM && m.timeSig !== prevM.timeSig);

      let padL = metrics.hasRepeatStart ? PAD_LEFT_REPEAT_START : PAD_LEFT_SIMPLE;
      if (hasInlineTimeSig) {
        padL = Math.max(padL, PAD_LEFT_INLINE_TIMESIG);
      }
      const padR = metrics.hasRepeatEnd ? PAD_RIGHT_REPEAT_END : PAD_RIGHT_SIMPLE;
      const col: MeasureColumnLayout = {
        measureArrayIdx: mArrayIdx,
        x: xCursor,
        width,
        contentX: xCursor + padL,
        contentW: Math.max(24, width - padL - padR),
        capacityDiv: m.capacityDiv,
      };
      xCursor += width;
      return col;
    });

    currentPage.systems.push({
      systemIndex: sIdx,
      y: yCursor,
      height: sysHeight,
      measureCols,
      partYOffsets,
    });
    yCursor += sysHeight + SYSTEM_GAP;
  });

  if (bulaHeight > 0) {
    if (yCursor + bulaHeight <= maxY) {
      currentPage.hasBula = true;
      currentPage.bulaY = yCursor + 6;
      pages.push(currentPage);
    } else {
      pages.push(currentPage);
      pages.push({
        pageIndex: pages.length,
        systems: [],
        hasBula: true,
        bulaY: PAGE_MARGIN_TOP + 24,
      });
    }
  } else {
    pages.push(currentPage);
  }

  return { pages, rawSystems };
}
