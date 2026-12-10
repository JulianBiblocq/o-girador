/**
 * Rendu des hampes, ligatures (beams) et crochets de triolets :
 * Sur les portées vocales et 5 lignes, les ligatures secondaires (16e, 32e)
 * sont strictement parallèles à la ligature principale et chaque hampe
 * intermédiaire est étirée exactement jusqu'à `yPrimary(x)`.
 */
import type { ScoreNoteEvent } from '../scoreTypes';

const INK = '#111111';

export interface PositionedNoteEvent {
  event: ScoreNoteEvent;
  x: number;
  y: number;
}

function beamLevel(ev: ScoreNoteEvent): number {
  if (ev.isRest || ev.isGrace) return 0;
  if (ev.rhythmicType === 'eighth') return 1;
  if (ev.rhythmicType === '16th') return 2;
  if (ev.rhythmicType === '32nd') return 3;
  return 0;
}

function resolveGroupStemUp(items: PositionedNoteEvent[], midStaffY: number): boolean {
  const explicit = items.find((it) => it.event.stemDirection === 'up' || it.event.stemDirection === 'down');
  if (explicit) return explicit.event.stemDirection === 'up';
  const avgY = items.reduce((s, it) => s + it.y, 0) / Math.max(1, items.length);
  return avgY >= midStaffY;
}

function renderTremoloBarsSvg(stemX: number, midY: number): string {
  const bars: string[] = [];
  for (let k = -1; k <= 1; k++) {
    const cy = midY + k * 4.2;
    bars.push(`<line x1="${(stemX - 4.2).toFixed(1)}" y1="${(cy + 2.4).toFixed(1)}" x2="${(stemX + 4.2).toFixed(1)}" y2="${(cy - 2.4).toFixed(1)}" stroke="${INK}" stroke-width="1.8"/>`);
  }
  return bars.join('');
}

function renderBeamPolygon(x1: number, y1: number, x2: number, y2: number, thickness: number, dirSign: number): string {
  const dy = dirSign * thickness;
  return `<polygon points="${x1.toFixed(1)},${y1.toFixed(1)} ${x2.toFixed(1)},${y2.toFixed(1)} ${x2.toFixed(1)},${(y2 + dy).toFixed(1)} ${x1.toFixed(1)},${(y1 + dy).toFixed(1)}" fill="${INK}"/>`;
}

function renderSingleStem(item: PositionedNoteEvent, midStaffY: number): string {
  const { event, x, y } = item;
  if (event.isRest) return '';
  if (event.isGrace) {
    const gx = x + 2.8;
    return `<line x1="${gx.toFixed(1)}" y1="${y.toFixed(1)}" x2="${gx.toFixed(1)}" y2="${(y - 16).toFixed(1)}" stroke="${INK}" stroke-width="1"/><path d="M${gx.toFixed(1)},${(y - 16).toFixed(1)} Q${(gx + 5).toFixed(1)},${(y - 12).toFixed(1)} ${(gx + 3.5).toFixed(1)},${(y - 6).toFixed(1)}" fill="none" stroke="${INK}" stroke-width="1.2"/><line x1="${(gx - 3).toFixed(1)}" y1="${(y - 7).toFixed(1)}" x2="${(gx + 5).toFixed(1)}" y2="${(y - 14).toFixed(1)}" stroke="${INK}" stroke-width="1.1"/>`;
  }
  if (event.rhythmicType === 'whole') return '';

  const stemUp = event.stemDirection === 'up' ? true : event.stemDirection === 'down' ? false : y >= midStaffY;
  const stemX = stemUp ? x + 3.8 : x - 3.8;
  const stemLen = 25;
  const endY = stemUp ? y - stemLen : y + stemLen;
  const out: string[] = [
    `<line x1="${stemX.toFixed(1)}" y1="${y.toFixed(1)}" x2="${stemX.toFixed(1)}" y2="${endY.toFixed(1)}" stroke="${INK}" stroke-width="1.2"/>`,
  ];

  const flags = beamLevel(event);
  for (let f = 0; f < flags; f++) {
    const fy = stemUp ? endY + f * 4.5 : endY - f * 4.5;
    const ctrlY = stemUp ? fy + 4.5 : fy - 4.5;
    const tipY = stemUp ? fy + 10 : fy - 10;
    out.push(`<path d="M${stemX.toFixed(1)},${fy.toFixed(1)} Q${(stemX + 6.5).toFixed(1)},${ctrlY.toFixed(1)} ${(stemX + 4.5).toFixed(1)},${tipY.toFixed(1)}" fill="none" stroke="${INK}" stroke-width="1.4" stroke-linecap="round"/>`);
  }

  if (event.tremolo === 3) {
    out.push(renderTremoloBarsSvg(stemX, (y + endY) / 2));
  }
  return out.join('');
}

function renderBeamedGroup(group: PositionedNoteEvent[], midStaffY: number): string {
  const stemUp = resolveGroupStemUp(group, midStaffY);
  const dirSign = stemUp ? 1 : -1;
  const maxLvl = Math.max(...group.map((g) => beamLevel(g.event)));
  const minStemLen = maxLvl >= 3 ? 31 : maxLvl >= 2 ? 27 : 24;

  const xs = group.map((g) => (stemUp ? g.x + 3.8 : g.x - 3.8));
  const x0 = xs[0];
  const xN = xs[xs.length - 1];
  const dx = Math.max(1, xN - x0);
  const rawSlope = (group[group.length - 1].y - group[0].y) / dx;
  const slope = Math.max(-0.22, Math.min(0.22, rawSlope));

  let shift = stemUp ? Infinity : -Infinity;
  for (let i = 0; i < group.length; i++) {
    const base = slope * (xs[i] - x0);
    if (stemUp) {
      shift = Math.min(shift, group[i].y - minStemLen - base);
    } else {
      shift = Math.max(shift, group[i].y + minStemLen - base);
    }
  }

  const yPrimary = (x: number): number => shift + slope * (x - x0);
  const out: string[] = [];

  for (let i = 0; i < group.length; i++) {
    const sx = xs[i];
    const py = yPrimary(sx);
    out.push(`<line x1="${sx.toFixed(1)}" y1="${group[i].y.toFixed(1)}" x2="${sx.toFixed(1)}" y2="${py.toFixed(1)}" stroke="${INK}" stroke-width="1.2"/>`);
    if (group[i].event.tremolo === 3) {
      out.push(renderTremoloBarsSvg(sx, (group[i].y + py) / 2));
    }
  }

  // Ligature principale
  out.push(renderBeamPolygon(x0, yPrimary(x0), xN, yPrimary(xN), 3.3, dirSign));

  // Ligatures secondaires strictement parallèles (16e et 32e)
  for (let lvl = 2; lvl <= maxLvl; lvl++) {
    const off = dirSign * (lvl - 1) * 4.8;
    let i = 0;
    while (i < group.length) {
      if (beamLevel(group[i].event) < lvl) {
        i++;
        continue;
      }
      let j = i;
      while (j + 1 < group.length && beamLevel(group[j + 1].event) >= lvl) j++;
      if (j > i) {
        out.push(renderBeamPolygon(xs[i], yPrimary(xs[i]) + off, xs[j], yPrimary(xs[j]) + off, 2.7, dirSign));
      } else {
        const stubW = i === 0 ? 8.5 : -8.5;
        const sx = xs[i];
        const ex = sx + stubW;
        const xA = Math.min(sx, ex);
        const xB = Math.max(sx, ex);
        out.push(renderBeamPolygon(xA, yPrimary(xA) + off, xB, yPrimary(xB) + off, 2.7, dirSign));
      }
      i = j + 1;
    }
  }

  return out.join('');
}

export function renderMeasureStemsAndBeamsSvg(
  positioned: PositionedNoteEvent[],
  beatDiv: number,
  midStaffY: number
): string {
  const out: string[] = [];
  let i = 0;

  while (i < positioned.length) {
    const cur = positioned[i];
    if (beamLevel(cur.event) === 0) {
      out.push(renderSingleStem(cur, midStaffY));
      i++;
      continue;
    }

    const curBeat = Math.floor(cur.event.offsetDiv / Math.max(1, beatDiv));
    const group: PositionedNoteEvent[] = [cur];
    let j = i + 1;
    while (j < positioned.length) {
      const nxt = positioned[j];
      if (nxt.event.isGrace) {
        out.push(renderSingleStem(nxt, midStaffY));
        j++;
        continue;
      }
      if (beamLevel(nxt.event) === 0) break;
      const nxtBeat = Math.floor(nxt.event.offsetDiv / Math.max(1, beatDiv));
      const sameTuplet = Boolean(cur.event.tuplet && nxt.event.tuplet && curBeat === nxtBeat);
      if (nxtBeat !== curBeat && !sameTuplet) break;
      group.push(nxt);
      j++;
    }

    if (group.length >= 2) {
      out.push(renderBeamedGroup(group, midStaffY));
    } else {
      out.push(renderSingleStem(group[0], midStaffY));
    }
    i = j;
  }

  // Crochets de triolets
  let tStart: PositionedNoteEvent | null = null;
  for (const p of positioned) {
    if (p.event.tuplet?.start) tStart = p;
    if (p.event.tuplet?.stop && tStart) {
      const topY = Math.min(tStart.y, p.y) - 34;
      out.push(`<path d="M${(tStart.x - 4).toFixed(1)},${(topY + 4).toFixed(1)} L${(tStart.x - 4).toFixed(1)},${topY.toFixed(1)} L${(p.x + 4).toFixed(1)},${topY.toFixed(1)} L${(p.x + 4).toFixed(1)},${(topY + 4).toFixed(1)}" fill="none" stroke="${INK}" stroke-width="1"/>`);
      out.push(`<text x="${((tStart.x + p.x) / 2).toFixed(1)}" y="${(topY - 2).toFixed(1)}" text-anchor="middle" font-size="9.5" font-weight="700" fill="${INK}">${p.event.tuplet.actualNotes}</text>`);
      tStart = null;
    }
  }

  return out.join('');
}
