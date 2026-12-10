/**
 * Graveur SVG A4 Portrait (`794×1123`) pour partition multi-portées (Chant, Apito, Percussions) :
 * alignement vertical synchrone `tickToX`, ligatures parallèles, barres de reprise/voltas,
 * repli `//` -> `%` au saut de système et cartouche *Bula* dédoublonné.
 */
import { tScoreSheet } from '../../../i18n/scoreSheetTranslations';
import { getRodaMeasureGeometry } from '../../../utils/rodaTimeSigCore';
import {
  TICKS_TO_DIV,
  type ScoreDocumentIR,
  type ScoreMeasure,
  type ScorePart,
  type ScoreSvgRenderOptions,
} from '../scoreTypes';
import { renderMeasureStemsAndBeamsSvg, type PositionedNoteEvent } from './svgBeamRenderer';
import { collectBulaFamilies, estimateBulaHeight, renderBulaCartoucheSvg } from './svgBulaRenderer';
import {
  LINE_SPACING,
  renderAccidentalSvg,
  renderClefSvg,
  renderKeySignatureSvg,
  renderLedgerLinesSvg,
  renderMeasureRepeatGlyphSvg,
  renderNoteheadSvg,
  renderRestSvg,
  staffStepToY,
} from './svgNotePrimitives';
import {
  A4_HEIGHT,
  A4_WIDTH,
  buildA4ScoreLayout,
  PAGE_MARGIN_BOTTOM,
  PAGE_MARGIN_TOP,
  PAGE_MARGIN_X,
  resolveSvgRepeatMarksForSystems,
  SYSTEM_CLEF_W,
  SYSTEM_LABEL_W,
  tickToX,
  type MeasureColumnLayout,
  type ScoreSystemLayout,
} from './svgScoreLayout';

const INK = '#111111';

function escSvg(s: string): string {
  return String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function renderTimeSigSvg(x: number, staffTopY: number, staffLines: 1 | 5, timeSig: string): string {
  const [num, den] = timeSig.split('/');
  const cy = staffLines === 5 ? staffTopY + 2 * LINE_SPACING : staffTopY;
  return `<text x="${x}" y="${cy - 2}" text-anchor="middle" font-size="13" font-weight="800" font-family="serif" fill="${INK}">${num}</text><text x="${x}" y="${cy + 12}" text-anchor="middle" font-size="13" font-weight="800" font-family="serif" fill="${INK}">${den}</text>`;
}

function renderMeasureEventsSvg(
  m: ScoreMeasure,
  col: MeasureColumnLayout,
  part: ScorePart,
  staffTopY: number
): string {
  const out: string[] = [];
  const geom = getRodaMeasureGeometry(m.timeSig);
  const beatDiv = geom.ticksPerBeat * TICKS_TO_DIV;
  const midStaffY = part.staffLines === 5 ? staffTopY + 2 * LINE_SPACING : staffTopY;
  const positioned: PositionedNoteEvent[] = [];

  for (const ev of m.events) {
    const x = tickToX(ev.offsetDiv, col.capacityDiv, col.contentX, col.contentW) + (ev.isGrace ? -9 : 0);
    if (ev.isRest) {
      out.push(renderRestSvg(x + 4, midStaffY, ev.rhythmicType, ev.dots));
      continue;
    }

    const step = ev.pitch?.step ?? ev.displayStep ?? 'E';
    const oct = ev.pitch?.octave ?? ev.displayOctave ?? 4;
    const y = staffStepToY(step, oct, part.staffLines, staffTopY);

    out.push(renderLedgerLinesSvg(y, x, part.staffLines, staffTopY));
    out.push(renderAccidentalSvg(x, y, ev.pitch?.accidental));
    out.push(
      renderNoteheadSvg({
        x,
        y,
        head: ev.svgNotehead,
        filled: ev.svgFilled,
        cue: ev.cue,
        rhythmicType: ev.rhythmicType,
      })
    );

    for (let d = 0; d < ev.dots; d++) {
      out.push(`<circle cx="${(x + 7.2 + d * 3.8).toFixed(1)}" cy="${(y - 1.5).toFixed(1)}" r="1.25" fill="${INK}"/>`);
    }
    if (ev.accent) {
      out.push(`<path d="M${(x - 4).toFixed(1)},${(y - 11).toFixed(1)} L${(x + 4).toFixed(1)},${(y - 8.5).toFixed(1)} L${(x - 4).toFixed(1)},${(y - 6).toFixed(1)}" fill="none" stroke="${INK}" stroke-width="1.3"/>`);
    }
    if (ev.lyric) {
      const ly = staffTopY + (part.staffLines === 5 ? 4 * LINE_SPACING + 21 : 22);
      out.push(`<text x="${x.toFixed(1)}" y="${ly.toFixed(1)}" text-anchor="middle" font-size="9.2" font-family="sans-serif" fill="${INK}">${escSvg(ev.lyric.text)}</text>`);
    }
    if (ev.timbalHand) {
      const hy = staffTopY + 4 * LINE_SPACING + 16;
      if (ev.timbalHand === '□') {
        out.push(`<rect x="${(x - 3).toFixed(1)}" y="${(hy - 6).toFixed(1)}" width="6" height="6" fill="#ffffff" stroke="${INK}" stroke-width="1.15"/>`);
      } else {
        out.push(`<circle cx="${x.toFixed(1)}" cy="${(hy - 3).toFixed(1)}" r="2.7" fill="${INK}"/>`);
      }
    }
    if (ev.wedge === 'crescendo' || ev.wedge === 'diminuendo') {
      const wy = midStaffY + 18;
      const d = ev.wedge === 'crescendo'
        ? `M${x},${wy} L${x + 22},${wy - 3.5} M${x},${wy} L${x + 22},${wy + 3.5}`
        : `M${x},${wy - 3.5} L${x + 22},${wy} M${x},${wy + 3.5} L${x + 22},${wy}`;
      out.push(`<path d="${d}" fill="none" stroke="${INK}" stroke-width="1"/>`);
    }
    positioned.push({ event: ev, x, y });
  }

  out.push(renderMeasureStemsAndBeamsSvg(positioned, beatDiv, midStaffY));

  for (let i = 0; i < positioned.length; i++) {
    const p = positioned[i];
    if (p.event.tieStart || p.event.slurStart) {
      const next = positioned[i + 1];
      const x2 = next ? next.x : col.x + col.width - 4;
      const y2 = next ? next.y : p.y;
      const curve = p.y > midStaffY ? 8 : -8;
      out.push(`<path d="M${(p.x + 4).toFixed(1)},${(p.y + curve * 0.4).toFixed(1)} Q${((p.x + x2) / 2).toFixed(1)},${(((p.y + y2) / 2) + curve).toFixed(1)} ${(x2 - 4).toFixed(1)},${(y2 + curve * 0.4).toFixed(1)}" fill="none" stroke="${INK}" stroke-width="1.1"/>`);
    }
  }

  return out.join('');
}

function renderSystemSvg(
  doc: ScoreDocumentIR,
  sys: ScoreSystemLayout,
  repeatMap: Map<string, { slashes: 1 | 2; kind: 'single' | 'start' | 'stop' } | undefined>
): string {
  const out: string[] = [];
  const startX = PAGE_MARGIN_X + SYSTEM_LABEL_W;
  const endX = A4_WIDTH - PAGE_MARGIN_X;

  doc.parts.forEach((part, pIdx) => {
    const staffTopY = sys.y + sys.partYOffsets[pIdx];
    const staffBottomY = part.staffLines === 5 ? staffTopY + 4 * LINE_SPACING : staffTopY;
    const midY = (staffTopY + staffBottomY) / 2;

    out.push(`<text x="${PAGE_MARGIN_X}" y="${midY + 3}" font-size="9.5" font-weight="700" fill="${INK}">${escSvg(part.displayName)}</text>`);
    if (part.staffLines === 5) {
      for (let l = 0; l < 5; l++) {
        const ly = staffTopY + l * LINE_SPACING;
        out.push(`<line x1="${startX}" y1="${ly}" x2="${endX}" y2="${ly}" stroke="${INK}" stroke-width="0.9"/>`);
      }
    } else {
      out.push(`<line x1="${startX}" y1="${staffTopY}" x2="${endX}" y2="${staffTopY}" stroke="${INK}" stroke-width="1"/>`);
    }

    out.push(renderClefSvg(startX + 6, staffTopY, part.staffLines, part.clef));
    if (part.isVoice && !part.isRhythmOnlyVocal) {
      out.push(renderKeySignatureSvg(startX + 24, staffTopY, doc.keyFifths));
    }
    const firstM = doc.parts[0].measures[sys.measureCols[0].measureArrayIdx];
    if (sys.systemIndex === 0 && firstM) {
      out.push(renderTimeSigSvg(startX + SYSTEM_CLEF_W - 12, staffTopY, part.staffLines, firstM.timeSig));
    }

    sys.measureCols.forEach((col, cIdx) => {
      const m = part.measures[col.measureArrayIdx];
      const mark = repeatMap.get(`${part.partId}:${col.measureArrayIdx}`);
      const prevM = col.measureArrayIdx > 0 ? part.measures[col.measureArrayIdx - 1] : undefined;

      if (cIdx > 0 && prevM && m.timeSig !== prevM.timeSig) {
        out.push(renderTimeSigSvg(col.x + 8, staffTopY, part.staffLines, m.timeSig));
      }

      if (pIdx === 0) {
        const topLabel = [m.sectionLabel, m.markerLabel, m.signalLabel].filter(Boolean).join(' • ');
        if (topLabel) {
          out.push(`<text x="${col.x + 4}" y="${sys.y + 4}" font-size="8.5" font-weight="800" fill="${INK}">${escSvg(topLabel)}</text>`);
        }
        if (!m.isPickup) {
          out.push(`<text x="${col.x + 3}" y="${staffTopY - 8}" font-size="7.5" opacity="0.65" fill="${INK}">${m.measureNumber}</text>`);
        }
        if (m.barlines?.voltaStart) {
          out.push(`<path d="M${col.x},${sys.y + 8} L${col.x},${sys.y - 2} L${col.x + col.width - 2},${sys.y - 2}" fill="none" stroke="${INK}" stroke-width="1"/>`);
          out.push(`<text x="${col.x + 5}" y="${sys.y + 7}" font-size="8" font-weight="700" fill="${INK}">${escSvg(m.barlines.voltaStart)}.</text>`);
        }
      }

      // Barres de mesure & reprises
      const barTop = part.staffLines === 5 ? staffTopY : staffTopY - 12;
      const barBot = part.staffLines === 5 ? staffBottomY : staffTopY + 12;
      if (m.barlines?.repeatStart) {
        out.push(`<line x1="${col.x}" y1="${barTop}" x2="${col.x}" y2="${barBot}" stroke="${INK}" stroke-width="2.6"/>`);
        out.push(`<line x1="${col.x + 4}" y1="${barTop}" x2="${col.x + 4}" y2="${barBot}" stroke="${INK}" stroke-width="0.9"/>`);
        out.push(`<circle cx="${col.x + 8}" cy="${midY - 3.5}" r="1.4" fill="${INK}"/><circle cx="${col.x + 8}" cy="${midY + 3.5}" r="1.4" fill="${INK}"/>`);
      }

      const rightX = col.x + col.width;
      if (m.barlines?.repeatEndCount) {
        out.push(`<circle cx="${rightX - 8}" cy="${midY - 3.5}" r="1.4" fill="${INK}"/><circle cx="${rightX - 8}" cy="${midY + 3.5}" r="1.4" fill="${INK}"/>`);
        out.push(`<line x1="${rightX - 4}" y1="${barTop}" x2="${rightX - 4}" y2="${barBot}" stroke="${INK}" stroke-width="0.9"/>`);
        out.push(`<line x1="${rightX}" y1="${barTop}" x2="${rightX}" y2="${barBot}" stroke="${INK}" stroke-width="2.6"/>`);
        if (pIdx === 0) {
          out.push(`<text x="${(rightX - 11).toFixed(1)}" y="${(barTop - 6).toFixed(1)}" text-anchor="end" font-size="8.5" font-weight="800" fill="${INK}">×${m.barlines.repeatEndCount}</text>`);
        }
      } else {
        out.push(`<line x1="${rightX}" y1="${barTop}" x2="${rightX}" y2="${barBot}" stroke="${INK}" stroke-width="0.9"/>`);
      }

      if (mark?.slashes === 1) {
        out.push(renderMeasureRepeatGlyphSvg(col.x + col.width / 2, midY, 1));
      } else if (mark?.slashes === 2 && mark.kind === 'start') {
        out.push(renderMeasureRepeatGlyphSvg(col.x + col.width, midY, 2));
      } else if (mark?.slashes === 2 && mark.kind === 'stop') {
        // Glyphe // déjà centré sur la barre intermédiaire
      } else {
        out.push(renderMeasureEventsSvg(m, col, part, staffTopY));
      }
    });
  });

  // Accolade / barre de système à gauche
  if (doc.parts.length > 0) {
    const firstTop = sys.y + sys.partYOffsets[0];
    const lastIdx = doc.parts.length - 1;
    const lastBot = sys.y + sys.partYOffsets[lastIdx] + (doc.parts[lastIdx].staffLines === 5 ? 4 * LINE_SPACING : 0);
    out.push(`<line x1="${startX}" y1="${firstTop}" x2="${startX}" y2="${lastBot}" stroke="${INK}" stroke-width="1.6"/>`);
  }

  return out.join('');
}

export function renderScoreToA4SvgPages(
  doc: ScoreDocumentIR,
  options: ScoreSvgRenderOptions
): string[] {
  const bulaBlocks = options.showBula ? collectBulaFamilies(doc, options.lang) : [];
  const bulaH = estimateBulaHeight(bulaBlocks);
  const { pages, rawSystems } = buildA4ScoreLayout(doc, bulaH, options.measuresPerLine ?? 'auto');
  const repeatMap = resolveSvgRepeatMarksForSystems(doc, rawSystems);
  const totalPages = pages.length;

  return pages.map((page) => {
    const body: string[] = [
      `<rect x="0" y="0" width="${A4_WIDTH}" height="${A4_HEIGHT}" fill="#ffffff"/>`,
    ];

    if (page.pageIndex === 0) {
      const sub = [doc.nacao, doc.ritmo, doc.compositor].filter(Boolean).join(' — ');
      body.push(`<text x="${A4_WIDTH / 2}" y="${PAGE_MARGIN_TOP + 18}" text-anchor="middle" font-size="18" font-weight="800" fill="${INK}">${escSvg(doc.title)}</text>`);
      if (sub) {
        body.push(`<text x="${A4_WIDTH / 2}" y="${PAGE_MARGIN_TOP + 35}" text-anchor="middle" font-size="10.5" fill="${INK}" opacity="0.8">${escSvg(sub)}</text>`);
      }
      body.push(`<text x="${PAGE_MARGIN_X}" y="${PAGE_MARGIN_TOP + 54}" font-size="10" font-weight="700" fill="${INK}">♩ = ${Math.round(doc.bpm)}</text>`);
      body.push(`<text x="${A4_WIDTH - PAGE_MARGIN_X}" y="${PAGE_MARGIN_TOP + 54}" text-anchor="end" font-size="10" font-weight="700" fill="${INK}">${tScoreSheet(options.lang, 'keyLabel')}: ${escSvg(doc.keyLabel)}</text>`);
    }

    for (const sys of page.systems) {
      body.push(renderSystemSvg(doc, sys, repeatMap));
    }

    if (page.hasBula && bulaBlocks.length > 0) {
      body.push(renderBulaCartoucheSvg(bulaBlocks, page.bulaY, options.lang));
    }

    body.push(`<text x="${A4_WIDTH / 2}" y="${A4_HEIGHT - PAGE_MARGIN_BOTTOM + 18}" text-anchor="middle" font-size="9" fill="${INK}" opacity="0.7">${tScoreSheet(options.lang, 'pageLabel')} ${page.pageIndex + 1} / ${totalPages}</text>`);

    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${A4_WIDTH} ${A4_HEIGHT}" width="${A4_WIDTH}" height="${A4_HEIGHT}">${body.join('')}</svg>`;
  });
}
