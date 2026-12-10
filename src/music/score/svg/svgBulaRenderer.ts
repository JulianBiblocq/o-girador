/**
 * Rendu du cartouche *Bula* dynamique dédoublonné par famille d'instruments :
 * - Fusionne `Caixa` + `Tarol` en un seul bloc `Caixa / Tarol`
 * - Fusionne `Marcante` + `Meião` + `Repique` en un seul bloc `Alfaias` (avec équipement détecté)
 * - Micro-portées SVG fidèles + mention Timbal `□ = Main droite • • = Main gauche`.
 */
import { tScoreSheet, type ScoreSheetI18nKey } from '../../../i18n/scoreSheetTranslations';
import { normalizePercussionInstId } from '../scoreNomenclature';
import type { ScoreDocumentIR, ScoreNoteheadType } from '../scoreTypes';
import { LINE_SPACING, renderNoteheadSvg, staffStepToY } from './svgNotePrimitives';
import { A4_WIDTH, PAGE_MARGIN_X } from './svgScoreLayout';

const INK = '#111111';

interface BulaItem {
  step: 'C' | 'D' | 'E' | 'F' | 'G' | 'A' | 'B';
  oct: number;
  head: ScoreNoteheadType;
  filled: boolean;
  cue: boolean;
  labelKey: ScoreSheetI18nKey;
  tremolo?: boolean;
  grace?: boolean;
}

interface BulaFamilyBlock {
  familyKey: string;
  titleKey: ScoreSheetI18nKey;
  staffLines: 1 | 5;
  badgeText?: string;
  footerText?: string;
  items: BulaItem[];
}

const ALFAIA_ITEMS: BulaItem[] = [
  { step: 'F', oct: 4, head: 'normal', filled: true, cue: false, labelKey: 'strokeStrongM1' },
  { step: 'F', oct: 4, head: 'normal', filled: true, cue: true, labelKey: 'strokeGhostM1' },
  { step: 'D', oct: 4, head: 'normal', filled: true, cue: false, labelKey: 'strokeStrongM2' },
  { step: 'D', oct: 4, head: 'slash', filled: true, cue: false, labelKey: 'strokeAbafado' },
  { step: 'D', oct: 4, head: 'slashed', filled: true, cue: false, labelKey: 'strokeBacalhau' },
  { step: 'E', oct: 4, head: 'x', filled: true, cue: false, labelKey: 'strokeAro' },
  { step: 'F', oct: 4, head: 'circle-x', filled: true, cue: false, labelKey: 'strokeClick' },
];

const CAIXA_ITEMS: BulaItem[] = [
  { step: 'F', oct: 4, head: 'normal', filled: true, cue: false, labelKey: 'strokeStrongM1' },
  { step: 'D', oct: 4, head: 'normal', filled: true, cue: true, labelKey: 'strokeGhostM2' },
  { step: 'F', oct: 4, head: 'normal', filled: true, cue: false, labelKey: 'strokeRufada', tremolo: true },
  { step: 'F', oct: 4, head: 'normal', filled: true, cue: false, labelKey: 'strokeFla', grace: true },
  { step: 'F', oct: 4, head: 'slashed', filled: true, cue: false, labelKey: 'strokeRimshot' },
  { step: 'E', oct: 4, head: 'x', filled: true, cue: false, labelKey: 'strokeAro' },
  { step: 'F', oct: 4, head: 'circle-x', filled: true, cue: false, labelKey: 'strokeClick' },
];

const TIMBAL_ITEMS: BulaItem[] = [
  { step: 'F', oct: 4, head: 'normal', filled: true, cue: false, labelKey: 'strokeTimbalBasse' },
  { step: 'A', oct: 4, head: 'normal', filled: true, cue: true, labelKey: 'strokeTimbalDoigts' },
  { step: 'B', oct: 4, head: 'slash', filled: true, cue: false, labelKey: 'strokeTimbalPresse' },
  { step: 'B', oct: 4, head: 'normal', filled: true, cue: false, labelKey: 'strokeTimbalAberto' },
  { step: 'F', oct: 5, head: 'diamond', filled: true, cue: false, labelKey: 'strokeTimbalSlap' },
  { step: 'F', oct: 5, head: 'slashed', filled: true, cue: false, labelKey: 'strokeTimbalTapa' },
  { step: 'G', oct: 5, head: 'circle-x', filled: true, cue: false, labelKey: 'strokeTimbalClap' },
];

export function collectBulaFamilies(doc: ScoreDocumentIR, lang: 'fr' | 'pt'): BulaFamilyBlock[] {
  const seen = new Set<string>();
  const blocks: BulaFamilyBlock[] = [];

  for (const part of doc.parts) {
    if (part.isVoice) {
      if (part.isRhythmOnlyVocal && !seen.has('vocal-rhythm')) {
        seen.add('vocal-rhythm');
        blocks.push({
          familyKey: 'vocal-rhythm',
          titleKey: 'familyVocalRhythm',
          staffLines: 1,
          items: [{ step: 'E', oct: 4, head: 'diamond', filled: true, cue: false, labelKey: 'strokeVocalRhythm' }],
        });
      }
      continue;
    }

    if (part.isPalmasFallback) {
      if (!seen.has('palmas')) {
        seen.add('palmas');
        blocks.push({
          familyKey: 'palmas',
          titleKey: 'familyPalmas',
          staffLines: 1,
          items: [{ step: 'F', oct: 4, head: 'circle-x', filled: true, cue: false, labelKey: 'strokePalmas' }],
        });
      }
      continue;
    }

    const norm = normalizePercussionInstId(part.instId);
    if (norm === 'marcante' || norm === 'meiao' || norm === 'repique') {
      if (!seen.has('alfaias')) {
        seen.add('alfaias');
        const eq = doc.parts.find((p) => p.alfaiaEquipment === 'bacalhau')?.alfaiaEquipment
          || doc.parts.find((p) => p.alfaiaEquipment === 'fina')?.alfaiaEquipment
          || part.alfaiaEquipment
          || 'macaneta';
        const eqKey: ScoreSheetI18nKey = eq === 'bacalhau' ? 'equipBacalhau' : eq === 'fina' ? 'equipFina' : 'equipMacaneta';
        blocks.push({ familyKey: 'alfaias', titleKey: 'familyAlfaias', staffLines: 1, badgeText: tScoreSheet(lang, eqKey), items: ALFAIA_ITEMS });
      }
    } else if (norm === 'caixa' || norm === 'tarol') {
      if (!seen.has('caixa-tarol')) {
        seen.add('caixa-tarol');
        blocks.push({ familyKey: 'caixa-tarol', titleKey: 'familyCaixaTarol', staffLines: 1, items: CAIXA_ITEMS });
      }
    } else if (norm === 'gongue' && !seen.has('gongue')) {
      seen.add('gongue');
      blocks.push({
        familyKey: 'gongue',
        titleKey: 'familyGongue',
        staffLines: 1,
        items: [
          { step: 'D', oct: 4, head: 'normal', filled: true, cue: false, labelKey: 'strokeGongueGrave' },
          { step: 'F', oct: 4, head: 'normal', filled: true, cue: false, labelKey: 'strokeGongueAgudo' },
          { step: 'E', oct: 4, head: 'slash', filled: true, cue: false, labelKey: 'strokeAbafado' },
        ],
      });
    } else if (norm === 'agbe' && !seen.has('agbe')) {
      seen.add('agbe');
      blocks.push({
        familyKey: 'agbe',
        titleKey: 'familyAgbe',
        staffLines: 1,
        items: [
          { step: 'E', oct: 4, head: 'arrow-left', filled: true, cue: false, labelKey: 'strokeAgbeLeft' },
          { step: 'E', oct: 4, head: 'arrow-right', filled: true, cue: false, labelKey: 'strokeAgbeRight' },
          { step: 'F', oct: 4, head: 'triangle', filled: true, cue: false, labelKey: 'strokeAgbeSalto' },
          { step: 'D', oct: 4, head: 'inverted triangle', filled: true, cue: false, labelKey: 'strokeAgbeVolta' },
        ],
      });
    } else if (norm === 'mineiro' && !seen.has('mineiro')) {
      seen.add('mineiro');
      blocks.push({
        familyKey: 'mineiro',
        titleKey: 'familyMineiro',
        staffLines: 1,
        items: [
          { step: 'F', oct: 4, head: 'triangle', filled: true, cue: false, labelKey: 'strokeMineiroPush' },
          { step: 'D', oct: 4, head: 'inverted triangle', filled: true, cue: false, labelKey: 'strokeMineiroPull' },
          { step: 'E', oct: 4, head: 'arrow-left', filled: true, cue: false, labelKey: 'strokeMineiroSide' },
        ],
      });
    } else if (norm === 'timbal' && !seen.has('timbal')) {
      seen.add('timbal');
      blocks.push({
        familyKey: 'timbal',
        titleKey: 'familyTimbal',
        staffLines: 5,
        footerText: tScoreSheet(lang, doc.isLeftHanded ? 'timbalHandsLeft' : 'timbalHandsNormal'),
        items: TIMBAL_ITEMS,
      });
    } else if (norm === 'apito' && !seen.has('apito')) {
      seen.add('apito');
      blocks.push({
        familyKey: 'apito',
        titleKey: 'familyApito',
        staffLines: 1,
        items: [
          { step: 'E', oct: 4, head: 'normal', filled: true, cue: false, labelKey: 'strokeApitoShort' },
          { step: 'E', oct: 4, head: 'normal', filled: true, cue: false, labelKey: 'strokeApitoLong', tremolo: true },
        ],
      });
    }
  }

  return blocks;
}

export function estimateBulaHeight(blocks: BulaFamilyBlock[]): number {
  if (blocks.length === 0) return 0;
  const rows = Math.ceil(blocks.length / 2);
  return 34 + rows * 68;
}

export function renderBulaCartoucheSvg(blocks: BulaFamilyBlock[], yTop: number, lang: 'fr' | 'pt'): string {
  if (blocks.length === 0) return '';
  const width = A4_WIDTH - PAGE_MARGIN_X * 2;
  const height = estimateBulaHeight(blocks);
  const colW = (width - 28) / 2;
  const out: string[] = [
    `<g>`,
    `<rect x="${PAGE_MARGIN_X}" y="${yTop}" width="${width}" height="${height}" fill="#ffffff" stroke="${INK}" stroke-width="1.2"/>`,
    `<text x="${PAGE_MARGIN_X + 12}" y="${yTop + 18}" font-size="10.5" font-weight="800" letter-spacing="0.8" fill="${INK}">${tScoreSheet(lang, 'bulaTitle')}</text>`,
  ];

  blocks.forEach((blk, idx) => {
    const col = idx % 2;
    const row = Math.floor(idx / 2);
    const bx = PAGE_MARGIN_X + 12 + col * (colW + 8);
    const by = yTop + 30 + row * 68;
    const header = blk.badgeText ? `${tScoreSheet(lang, blk.titleKey)} — ${blk.badgeText}` : tScoreSheet(lang, blk.titleKey);
    out.push(`<text x="${bx}" y="${by + 10}" font-size="9" font-weight="700" fill="${INK}">${header}</text>`);

    const staffY = by + (blk.staffLines === 5 ? 22 : 34);
    if (blk.staffLines === 5) {
      for (let l = 0; l < 5; l++) {
        const ly = staffY + l * (LINE_SPACING * 0.72);
        out.push(`<line x1="${bx}" y1="${ly}" x2="${bx + colW - 10}" y2="${ly}" stroke="${INK}" stroke-width="0.7" opacity="0.65"/>`);
      }
    } else {
      out.push(`<line x1="${bx}" y1="${staffY}" x2="${bx + colW - 10}" y2="${staffY}" stroke="${INK}" stroke-width="0.85" opacity="0.7"/>`);
    }

    const spacing = Math.min(48, (colW - 22) / Math.max(1, blk.items.length));
    blk.items.forEach((it, k) => {
      const ix = bx + 14 + k * spacing;
      const iy = blk.staffLines === 5
        ? staffY + ((38 - (it.oct * 7 + ['C', 'D', 'E', 'F', 'G', 'A', 'B'].indexOf(it.step))) * (LINE_SPACING * 0.72)) / 2
        : staffStepToY(it.step, it.oct, 1, staffY);
      out.push(renderNoteheadSvg({ x: ix, y: iy, head: it.head, filled: it.filled, cue: it.cue, rhythmicType: 'quarter' }));
      out.push(`<text x="${ix}" y="${by + 53}" text-anchor="middle" font-size="6.8" fill="${INK}">${tScoreSheet(lang, it.labelKey).slice(0, 14)}</text>`);
    });

    if (blk.footerText) {
      out.push(`<text x="${bx}" y="${by + 63}" font-size="7.5" font-weight="700" fill="${INK}">${blk.footerText}</text>`);
    }
  });

  out.push(`</g>`);
  return out.join('');
}
