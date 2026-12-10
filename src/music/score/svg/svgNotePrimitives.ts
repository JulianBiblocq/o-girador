/**
 * Primitives vectorielles SVG N&B éco-encre (`#111111` sur `#ffffff`) pour têtes de notes,
 * silences, clés, altérations, symboles `%` / `//` / `///` et signes de reprise.
 */
import type { ScoreNoteheadType, ScorePitch, ScoreRhythmicType } from '../scoreTypes';
import { diatonicStepIndex } from '../scorePitchHelper';

const INK = '#111111';
export const LINE_SPACING = 7.5; // Interligne 5 lignes = 30px de E4 à F5

export function staffStepToY(
  step: 'C' | 'D' | 'E' | 'F' | 'G' | 'A' | 'B',
  octave: number,
  staffLines: 1 | 5,
  staffTopY: number
): number {
  if (staffLines === 1) {
    if (step === 'F' && octave >= 4) return staffTopY - LINE_SPACING * 0.85;
    if (step === 'D' && octave <= 4) return staffTopY + LINE_SPACING * 0.85;
    return staffTopY;
  }
  // 5 lignes : ligne du haut = F5 (index 5*7+3 = 38), ligne du bas = E4 (index 4*7+2 = 30)
  const f5Idx = diatonicStepIndex('F', 5);
  const noteIdx = diatonicStepIndex(step, octave);
  return staffTopY + (f5Idx - noteIdx) * (LINE_SPACING / 2);
}

export function renderLedgerLinesSvg(y: number, x: number, staffLines: 1 | 5, staffTopY: number): string {
  if (staffLines === 1) return '';
  const bottomY = staffTopY + 4 * LINE_SPACING;
  const out: string[] = [];
  if (y <= staffTopY - LINE_SPACING) {
    for (let ly = staffTopY - LINE_SPACING; ly >= y - 0.5; ly -= LINE_SPACING) {
      out.push(`<line x1="${(x - 7).toFixed(1)}" y1="${ly.toFixed(1)}" x2="${(x + 7).toFixed(1)}" y2="${ly.toFixed(1)}" stroke="${INK}" stroke-width="1"/>`);
    }
  } else if (y >= bottomY + LINE_SPACING) {
    for (let ly = bottomY + LINE_SPACING; ly <= y + 0.5; ly += LINE_SPACING) {
      out.push(`<line x1="${(x - 7).toFixed(1)}" y1="${ly.toFixed(1)}" x2="${(x + 7).toFixed(1)}" y2="${ly.toFixed(1)}" stroke="${INK}" stroke-width="1"/>`);
    }
  }
  return out.join('');
}

export function renderNoteheadSvg(params: {
  x: number;
  y: number;
  head: ScoreNoteheadType;
  filled: boolean;
  cue: boolean;
  rhythmicType: ScoreRhythmicType;
}): string {
  const { x, y, head, filled, cue, rhythmicType } = params;
  const isHollowByDuration = rhythmicType === 'whole' || rhythmicType === 'half';
  const fill = isHollowByDuration ? '#ffffff' : (filled ? INK : '#ffffff');
  const scale = cue && head === 'normal' ? 0.55 : 1;
  const rx = 4.3 * scale;
  const ry = 3.1 * scale;

  if (head === 'x') {
    return `<g stroke="${INK}" stroke-width="1.5" stroke-linecap="round"><line x1="${x - 3.6}" y1="${y - 3.6}" x2="${x + 3.6}" y2="${y + 3.6}"/><line x1="${x - 3.6}" y1="${y + 3.6}" x2="${x + 3.6}" y2="${y - 3.6}"/></g>`;
  }
  if (head === 'circle-x') {
    return `<g stroke="${INK}" stroke-width="1.3"><circle cx="${x}" cy="${y}" r="4.2" fill="#ffffff"/><line x1="${x - 2.9}" y1="${y - 2.9}" x2="${x + 2.9}" y2="${y + 2.9}"/><line x1="${x - 2.9}" y1="${y + 2.9}" x2="${x + 2.9}" y2="${y - 2.9}"/></g>`;
  }
  if (head === 'slash') {
    return `<line x1="${x - 4}" y1="${y + 4}" x2="${x + 4}" y2="${y - 4}" stroke="${INK}" stroke-width="2.1" stroke-linecap="round"/>`;
  }
  if (head === 'slashed') {
    return `<g><ellipse cx="${x}" cy="${y}" rx="4.2" ry="3" fill="${fill}" stroke="${INK}" stroke-width="1.4" transform="rotate(-18 ${x} ${y})"/><line x1="${x - 4.8}" y1="${y + 4.4}" x2="${x + 4.8}" y2="${y - 4.4}" stroke="${INK}" stroke-width="1.5"/></g>`;
  }
  if (head === 'triangle') {
    return `<polygon points="${x},${y - 4.5} ${x - 4.3},${y + 3.6} ${x + 4.3},${y + 3.6}" fill="${filled ? INK : '#ffffff'}" stroke="${INK}" stroke-width="1.35" stroke-linejoin="round"/>`;
  }
  if (head === 'inverted triangle') {
    return `<polygon points="${x},${y + 4.5} ${x - 4.3},${y - 3.6} ${x + 4.3},${y - 3.6}" fill="${filled ? INK : '#ffffff'}" stroke="${INK}" stroke-width="1.35" stroke-linejoin="round"/>`;
  }
  if (head === 'diamond') {
    return `<polygon points="${x},${y - 4.4} ${x + 4.4},${y} ${x},${y + 4.4} ${x - 4.4},${y}" fill="${filled ? INK : '#ffffff'}" stroke="${INK}" stroke-width="1.35"/>`;
  }
  if (head === 'arrow-left') {
    return `<polygon points="${x - 4.8},${y} ${x + 4.2},${y - 4.2} ${x + 4.2},${y + 4.2}" fill="${filled ? INK : '#ffffff'}" stroke="${INK}" stroke-width="1.35" stroke-linejoin="round"/>`;
  }
  if (head === 'arrow-right') {
    return `<polygon points="${x + 4.8},${y} ${x - 4.2},${y - 4.2} ${x - 4.2},${y + 4.2}" fill="${filled ? INK : '#ffffff'}" stroke="${INK}" stroke-width="1.35" stroke-linejoin="round"/>`;
  }

  return `<ellipse cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" rx="${rx.toFixed(2)}" ry="${ry.toFixed(2)}" fill="${fill}" stroke="${INK}" stroke-width="1.3" transform="rotate(-18 ${x.toFixed(1)} ${y.toFixed(1)})"/>`;
}

export function renderRestSvg(x: number, centerY: number, type: ScoreRhythmicType, dots: number): string {
  const parts: string[] = [];
  if (type === 'whole') {
    parts.push(`<rect x="${x - 5}" y="${centerY - 4}" width="10" height="4" fill="${INK}"/>`);
  } else if (type === 'half') {
    parts.push(`<rect x="${x - 5}" y="${centerY}" width="10" height="4" fill="${INK}"/>`);
  } else if (type === 'quarter') {
    parts.push(`<path d="M${x - 2},${centerY - 7} L${x + 2.5},${centerY - 2} L${x - 2},${centerY + 2} L${x + 2.5},${centerY + 6} Q${x - 1},${centerY + 8} ${x - 2.5},${centerY + 5}" fill="none" stroke="${INK}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>`);
  } else {
    const flags = type === 'eighth' ? 1 : type === '16th' ? 2 : 3;
    parts.push(`<line x1="${x + 2.5}" y1="${centerY - 5}" x2="${x - 2}" y2="${centerY + 7}" stroke="${INK}" stroke-width="1.5" stroke-linecap="round"/>`);
    for (let f = 0; f < flags; f++) {
      const fy = centerY - 4 + f * 3.8;
      parts.push(`<circle cx="${x - 1.5}" cy="${fy}" r="1.5" fill="${INK}"/><path d="M${x - 1.5},${fy} Q${x + 1},${fy + 1.5} ${x + 2.5},${fy - 1}" fill="none" stroke="${INK}" stroke-width="1.2"/>`);
    }
  }
  for (let d = 0; d < dots; d++) {
    parts.push(`<circle cx="${x + 7 + d * 4}" cy="${centerY + 2}" r="1.3" fill="${INK}"/>`);
  }
  return parts.join('');
}

export function renderAccidentalSvg(x: number, y: number, acc?: ScorePitch['accidental']): string {
  if (!acc) return '';
  const sym = acc === 'sharp' ? '♯' : acc === 'flat' ? '♭' : '♮';
  return `<text x="${(x - 10.5).toFixed(1)}" y="${(y + 4).toFixed(1)}" font-size="12" font-family="serif" fill="${INK}">${sym}</text>`;
}

export function renderClefSvg(x: number, staffTopY: number, staffLines: 1 | 5, clef: 'treble' | 'percussion'): string {
  if (staffLines === 1 || clef === 'percussion') {
    const midY = staffLines === 5 ? staffTopY + 2 * LINE_SPACING : staffTopY;
    return `<rect x="${x}" y="${midY - 7}" width="3" height="14" fill="${INK}"/><rect x="${x + 5}" y="${midY - 7}" width="3" height="14" fill="${INK}"/>`;
  }
  return `<text x="${x - 1}" y="${staffTopY + 27}" font-size="34" font-family="serif" fill="${INK}">𝄞</text>`;
}

export function renderKeySignatureSvg(x: number, staffTopY: number, fifths: number): string {
  if (!fifths) return '';
  const sharpY = [0, 3, -1, 2, 5, 1, 4];
  const flatY = [4, 1, 5, 2, 6, 3, 7];
  const count = Math.min(7, Math.abs(fifths));
  const isSharp = fifths > 0;
  const out: string[] = [];
  for (let i = 0; i < count; i++) {
    const pos = isSharp ? sharpY[i] : flatY[i];
    const y = staffTopY + pos * (LINE_SPACING / 2) + 4;
    out.push(`<text x="${(x + i * 7).toFixed(1)}" y="${y.toFixed(1)}" font-size="11.5" font-family="serif" fill="${INK}">${isSharp ? '♯' : '♭'}</text>`);
  }
  return out.join('');
}

export function renderMeasureRepeatGlyphSvg(centerX: number, centerY: number, slashes: 1 | 2): string {
  if (slashes === 1) {
    return `<g stroke="${INK}" stroke-width="1.8"><line x1="${centerX - 7}" y1="${centerY + 7}" x2="${centerX + 7}" y2="${centerY - 7}"/><circle cx="${centerX - 5}" cy="${centerY - 4}" r="1.7" fill="${INK}" stroke="none"/><circle cx="${centerX + 5}" cy="${centerY + 4}" r="1.7" fill="${INK}" stroke="none"/></g>`;
  }
  return `<g stroke="${INK}" stroke-width="2"><line x1="${centerX - 9}" y1="${centerY + 7}" x2="${centerX + 3}" y2="${centerY - 7}"/><line x1="${centerX - 3}" y1="${centerY + 7}" x2="${centerX + 9}" y2="${centerY - 7}"/><circle cx="${centerX - 8}" cy="${centerY - 4}" r="1.7" fill="${INK}" stroke="none"/><circle cx="${centerX + 8}" cy="${centerY + 4}" r="1.7" fill="${INK}" stroke="none"/></g>`;
}
