// @ts-ignore
import { describe, it, expect, afterEach } from 'vitest';
import { buildPaperLegendPupitres } from '../../components/paper/legend/PaperLegendStrokesView';
import { PANORAMA_POLES } from '../../components/right-sidebar/shortcuts/ShortcutsPanoramaSection';
import { renderLegendConductorHTML } from '../../utils/paper/paperLegendConductorHtml';
import { renderHandwritingGuideHTML } from '../../utils/paper/paperHandwritingGuide';
import { renderMasterExampleHTML } from '../../utils/paper/paperLegendMasterExample';
import { generateMemoFooterText } from '../../utils/paper/paperLegendHelper';
import { renderLegendStrokesHTML } from '../../utils/paper/paperLegendStrokesHtml';
import { generateLegendHTML } from '../../utils/tablature/tablatureLegendHtml';
import { generateLegendTxt } from '../../utils/tablature/tablatureLegendTxt';
import { useNomenclatureStore } from '../../stores/useNomenclatureStore';
import { SHOW_AFINADOR, SHOW_DANCADOR } from '../../constants/featureFlags';
import { TOUR_STEPS_PRACTICE } from '../tour/tourStepsPractice';
import { TOUR_STEPS_STUDIO } from '../tour/tourStepsStudio';

const RISKY_UNICODE_OR_EMOJI_RE = /[\u{1D100}-\u{1D1FF}\p{Extended_Pictographic}]/u;

describe('tourAndPaperLegendsParity — Atelier Papier, PT-BR A4, Nomenclature dynamique & TourOverlay', () => {
  afterEach(() => {
    useNomenclatureStore.getState().setCustomNomenclature(null);
  });

  it('aligne PaperLegendStrokesView sur Gonguê X (Étouffé/Abafado sans Parada), Apito L/l/C (avec note W/w) et Alfaia A', () => {
    for (const lang of ['fr', 'pt'] as const) {
      const pupitres = buildPaperLegendPupitres(lang);
      const al = pupitres.find((p) => p.code === 'al')!;
      const gg = pupitres.find((p) => p.code === 'gg')!;
      const ap = pupitres.find((p) => p.code === 'ap')!;

      expect(al.strokes.map((s) => s.key)).toContain('A');
      expect(al.strokes.map((s) => s.key)).not.toContain('A / a');

      const ggX = gg.strokes.find((s) => s.key === 'X')!;
      expect(ggX).toBeDefined();
      expect(ggX.desc).toContain(lang === 'fr' ? 'Étouffé' : 'Abafado');
      expect(ggX.desc).not.toMatch(/Parada|Arrêt étouffé/i);

      expect(ap.strokes.map((s) => s.key)).toEqual(['L / l', 'C']);
      expect(ap.note).toContain('W / w');
    }
  });

  it('garantit 0 phrase française résiduelle dans les modules HTML d’impression en mode PT-BR', () => {
    const ptConductor = renderLegendConductorHTML('pt');
    const ptHandwriting = renderHandwritingGuideHTML('pt');
    const ptMaster = renderMasterExampleHTML('pt');
    const ptMemo = generateMemoFooterText(['al', 'cx', 'gg', 'ab', 'mi', 'tb', 'ap', 'td'], 'pt');

    for (const html of [ptConductor, ptHandwriting, ptMaster, ptMemo]) {
      expect(html).not.toMatch(/Multiplicateurs|MAJUSCULES BÂTONS|Marge G\.|Temps 1|cases vides = hérite|fin \/ coupure nette|Base = recopie|E paume|Tenue liée|MAJ=Droite/i);
    }
  });

  it('propage useNomenclatureStore aux légendes Papier, HTML et TXT', () => {
    useNomenclatureStore.getState().setCustomNomenclature({
      alfaia_grave: 'Trovão Grave',
      gongue: 'Ferro Real',
    });

    expect(buildPaperLegendPupitres('fr').find((p) => p.code === 'al')!.subtitle).toContain('Trovão Grave');
    expect(buildPaperLegendPupitres('pt').find((p) => p.code === 'gg')!.title).toContain('Ferro Real');
    expect(renderLegendStrokesHTML('fr')).toContain('Trovão Grave');
    expect(renderLegendStrokesHTML('pt')).toContain('Ferro Real');
    expect(generateLegendHTML(false, 'fr')).toContain('Trovão Grave');
    expect(generateLegendTxt('pt')).toContain('Ferro Real');
  });

  it('verrouille ShortcutsPanoramaSection et TourOverlay (Practice + Studio) sur SHOW_DANCADOR / SHOW_AFINADOR et Règle 0', () => {
    const pole8 = PANORAMA_POLES.find((p) => p.num === '8')!;
    if (!SHOW_DANCADOR) {
      expect(pole8.descFr).not.toContain('Dançador');
      expect(pole8.descPt).not.toContain('Dançador');
    }
    if (SHOW_AFINADOR) {
      expect(pole8.descFr).toContain('Afinador');
      expect(pole8.descPt).toContain('Afinador');
    }

    const allTourSteps = [...TOUR_STEPS_PRACTICE, ...TOUR_STEPS_STUDIO];
    for (const s of allTourSteps) {
      const txt = `${s.badgeFr} ${s.badgePt} ${s.titleFr} ${s.titlePt} ${s.bodyFr} ${s.bodyPt}`;
      expect(RISKY_UNICODE_OR_EMOJI_RE.test(txt)).toBe(false);
      expect(txt).not.toMatch(/\bBateria\b|\bIA\b|illustrées|MENU > Guide a qualquer/i);
      if (!SHOW_DANCADOR) expect(txt).not.toContain('Dançador');
    }
  });
});
