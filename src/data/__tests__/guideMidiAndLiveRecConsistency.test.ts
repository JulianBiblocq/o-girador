// @ts-ignore
import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';
import { GUIDE_POLES } from '../guide';
import { GUIDE_MEDIA_MANIFEST } from '../guide/guideMediaManifest';
import { PANORAMA_TRACKS } from '../guide/pole0Panorama';
import { TOUR_STEPS_PRACTICE } from '../tour/tourStepsPractice';
import { TOUR_STEPS_STUDIO } from '../tour/tourStepsStudio';

const EMOJI_OR_RISKY_RE = /[\u{1D100}-\u{1D1FF}\p{Extended_Pictographic}]/u;
const LEGACY_EDITOR_NAMING_RE =
  /détail instrument|detalhe do instrumento|éditeur détail|editor detalhado|éditeur détaillé|editor detalhe/i;
const FR_LEAK_IN_PT_RE =
  /\b(Apprentissage|Contrôleurs|contrôleur|Suppr|Retour arr|Mixeur|tranches|tranche|baguettes|cartouches|clavier|souris|mesures|enregistrer|sauvegarde|pupitre|pupitres|onglet)\b/i;

describe('guideMidiAndLiveRecConsistency — 27 fiches, 54 médias, terminologie Éditeur & étanchéité FR-BR', () => {
  it('expose exactement 27 fiches réparties sur les 5 pôles et 54 médias > 8 Ko sur disque', () => {
    const byPole = Object.fromEntries(
      GUIDE_POLES.filter((p) => p.id !== 'panorama').map((p) => [p.id, p.cards.map((c) => c.id)])
    );
    expect(byPole).toEqual({
      'pole-1': ['p1-1', 'p1-2', 'p1-3', 'p1-4'],
      'pole-2': ['p2-1', 'p2-2', 'p2-3', 'p2-4', 'p2-5', 'p2-6'],
      'pole-3': ['p3-1', 'p3-2', 'p3-3', 'p3-4'],
      'pole-4': ['p4-1', 'p4-2', 'p4-3', 'p4-4', 'p4-5', 'p4-6', 'p4-7', 'p4-8'],
      'pole-5': ['p5-5', 'p5-1', 'p5-2', 'p5-3', 'p5-4'],
    });

    const manifestIds = Object.keys(GUIDE_MEDIA_MANIFEST).sort();
    expect(manifestIds).toHaveLength(27);

    const mediaPaths = manifestIds.flatMap((id) => [
      GUIDE_MEDIA_MANIFEST[id].mediaLightSrc,
      GUIDE_MEDIA_MANIFEST[id].mediaDarkSrc,
    ]);
    expect(new Set(mediaPaths).size).toBe(54);

    for (const relSrc of mediaPaths) {
      const full = path.resolve(process.cwd(), 'public', relSrc.replace(/^\//, ''));
      expect(fs.existsSync(full), `Média absent: ${relSrc}`).toBe(true);
      expect(fs.statSync(full).size, `Média <= 8 Ko: ${relSrc}`).toBeGreaterThan(8192);
    }
  });

  it('bannit « Détail Instrument / Detalhe do Instrumento » dans GUIDE_POLES et TOUR_STEPS et vérifie FR-BR', () => {
    const allPolesText = JSON.stringify(GUIDE_POLES) + ' ' + JSON.stringify(PANORAMA_TRACKS);
    const allToursText = JSON.stringify(TOUR_STEPS_PRACTICE) + ' ' + JSON.stringify(TOUR_STEPS_STUDIO);
    expect(LEGACY_EDITOR_NAMING_RE.test(allPolesText)).toBe(false);
    expect(LEGACY_EDITOR_NAMING_RE.test(allToursText)).toBe(false);

    const allCards = GUIDE_POLES.flatMap((p) => p.cards);
    const byId = Object.fromEntries(allCards.map((c) => [c.id, c]));

    expect(byId['p2-3'].tipFr).toMatch(/P2-5.*P2-6/);
    expect(byId['p2-6'].contextFr).toContain("l'onglet Éditeur");
    expect(byId['p2-6'].contextPt).toContain('na aba Editor');
    expect(byId['p4-6'].stepsFr[0]).toContain('8 cartouches de numéros illuminés en terracotta');
    expect(byId['p4-6'].stepsPt[0]).toContain('8 selos numéricos destacados em terracota');

    for (const id of ['p2-5', 'p2-6', 'p4-5', 'p4-6']) {
      const card = byId[id];
      expect(card.level).toBe('studio');
      expect(card.stepsFr).toHaveLength(4);
      expect(card.stepsPt).toHaveLength(4);
      const ptCorpus = [
        card.shortcutPt ?? '', card.titlePt, card.goalPt, card.contextPt,
        card.mediaAltPt ?? '', ...card.stepsPt, card.tipPt,
      ].join(' ');
      expect(FR_LEAK_IN_PT_RE.test(ptCorpus), `Fuite FR dans ${id} PT: ${ptCorpus}`).toBe(false);
      expect(EMOJI_OR_RISKY_RE.test(ptCorpus)).toBe(false);
    }
  });

  it('garantit 100 % var(--cordel-*) et data-midi-target SSOT dans les composants du panneau MIDI', () => {
    const midiFiles = [
      'src/components/midi-manager/MidiConnectionBanner.tsx',
      'src/components/midi-manager/MidiLearnKitMatrix.tsx',
      'src/components/midi-manager/MidiPadsSection.tsx',
      'src/components/midi-manager/MidiTransportSection.tsx',
    ];
    for (const rel of midiFiles) {
      const src = fs.readFileSync(path.resolve(process.cwd(), rel), 'utf8');
      expect(src, `Hex en dur dans ${rel}`).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
      expect(src, `bg-white/bg-black dans ${rel}`).not.toMatch(/\bbg-(?:white|black)\b/);
      expect(EMOJI_OR_RISKY_RE.test(src)).toBe(false);
    }
    const matrixSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/components/midi-manager/MidiLearnKitMatrix.tsx'), 'utf8');
    expect(matrixSrc).toContain('data-midi-target={`${inst.id}-${sym}`}');
  });
});
