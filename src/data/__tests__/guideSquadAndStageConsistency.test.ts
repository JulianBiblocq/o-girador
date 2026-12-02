// @ts-ignore
import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';
import { SHOW_DANCADOR } from '../../constants/featureFlags';
import { useGuideStore } from '../../stores/useGuideStore';
import { GUIDE_POLES } from '../guide';
import { GUIDE_MEDIA_MANIFEST } from '../guide/guideMediaManifest';
import { PANORAMA_TRACKS } from '../guide/pole0Panorama';
import { TOUR_STEPS_STUDIO } from '../tour/tourStepsStudio';

const RISKY_RE = /[\u{1D100}-\u{1D1FF}\p{Extended_Pictographic}]/u;
const FR_LEAK_IN_PT_RE = /\b(Apprentissage|Contrôleurs|contrôleur|Suppr|Retour arr|Mixeur|tranches|tranche|baguettes|cartouches|clavier|souris|mesures|enregistrer|sauvegarde|pupitre|pupitres|onglet)\b/i;
const FR_SHORTCUT_LEAK_RE = /\b(Espace|PISTES|Entraînement|Molette|Plein Écran|ÉCRANS|Lutherie|MIXEUR|Mode Éco|La Presse|Atelier Papier|Signaux|Sauvegarder)\b/;

const allCards = GUIDE_POLES.filter((p) => p.id !== 'panorama').flatMap((p) => p.cards);
const byId = Object.fromEntries(allCards.map((c) => [c.id, c]));
const NEW_IDS = ['p4-7', 'p4-8', 'p5-5'];
const frOf = (id: string) => [byId[id].titleFr, byId[id].goalFr, byId[id].contextFr, ...byId[id].stepsFr, byId[id].tipFr].join(' ');
const ptOf = (id: string) => [byId[id].titlePt, byId[id].goalPt, byId[id].contextPt, ...byId[id].stepsPt, byId[id].tipPt, byId[id].shortcutPt ?? ''].join(' ');

describe('guideSquadAndStageConsistency — fiches p4-7, p4-8, p5-5 (Escouades, La Place 140°, Nouveau Morceau)', () => {
  it('conserve les IDs, place p5-5 en tête du Pôle 5 et p4-7/p4-8 en fin de Pôle 4, avec 6 médias .webm > 8 Ko', () => {
    const ids = (pole: string) => GUIDE_POLES.find((p) => p.id === pole)!.cards.map((c) => c.id);
    expect(ids('pole-4').slice(-2)).toEqual(['p4-7', 'p4-8']);
    expect(ids('pole-5')[0]).toBe('p5-5');
    for (const id of NEW_IDS) {
      const c = byId[id];
      expect(c.level).toBe('studio');
      expect(c.mediaKind).toBe('loop');
      expect(GUIDE_MEDIA_MANIFEST[id].mediaLightSrc).toBe(`/guide/${id}-light.webm`);
      expect(c.stepsFr).toHaveLength(4);
      expect(c.stepsPt).toHaveLength(4);
      for (const src of [c.mediaLightSrc!, c.mediaDarkSrc!]) {
        const disk = path.resolve(process.cwd(), 'public', src.replace(/^\//, ''));
        expect(fs.existsSync(disk), `Média manquant: ${src}`).toBe(true);
        expect(fs.statSync(disk).size, `Média <= 8 Ko: ${src}`).toBeGreaterThan(8192);
      }
    }
  });

  it('infère le bon pôle pour les nouveaux IDs (ouverture directe ?guide=p4-7 / p4-8 / p5-5)', () => {
    for (const [id, pole] of [['p4-7', 'pole-4'], ['p4-8', 'pole-4'], ['p5-5', 'pole-5']] as const) {
      useGuideStore.getState().openGuide(undefined, id);
      expect(useGuideStore.getState().activePoleId).toBe(pole);
      expect(useGuideStore.getState().highlightedCardId).toBe(id);
    }
  });

  it('étanchéité FR | BR, lexique Batuque/Baque, 0 emoji et respect de SHOW_DANCADOR', () => {
    for (const id of NEW_IDS) {
      const fr = frOf(id), pt = ptOf(id);
      const all = `${fr} ${pt} ${byId[id].mediaAltFr} ${byId[id].mediaAltPt}`;
      expect(FR_LEAK_IN_PT_RE.test(pt), `Fuite FR dans ${id}`).toBe(false);
      expect(FR_SHORTCUT_LEAK_RE.test(byId[id].shortcutPt ?? '')).toBe(false);
      expect(RISKY_RE.test(all)).toBe(false);
      expect(all).not.toMatch(/\bBateria\b|\bIA\b/);
      if (!SHOW_DANCADOR) expect(all).not.toContain('Dançador');
    }
    expect(frOf('p4-7')).not.toMatch(/\bE100\b/);
    expect(ptOf('p4-7')).not.toMatch(/\bG100\b/);
    expect(frOf('p4-8')).not.toMatch(/\bE100\b/);
    expect(ptOf('p4-8')).not.toMatch(/\bG100\b/);
  });

  it('p4-7 : quotas ×5/×4, Axe + Écart -> Sortie, [ Centrer (C) ], plafond G100/E100 et repères PAN', () => {
    const fr = frOf('p4-7'), pt = ptOf('p4-7');
    for (const k of ['×5', '×4', 'Meneur #1', 'Centrer (C)', 'Écart', 'Sortie', 'G100', 'D100', 'Bascule Globale', 'repères autour du bouton PAN']) expect(fr).toContain(k);
    for (const k of ['×5', '×4', 'Líder #1', 'Centralizar (C)', 'Desvio', 'Saída', 'E100', 'D100', 'Eixo Global', 'ao redor do botão PAN']) expect(pt).toContain(k);
    expect(fr).toContain('±2,5 cents');
  });

  it('p4-8 : angle 70° <-> PAN, +6 dB à -18 dB <-> fader sans gain caché, MESTRE / PUXADOR / CORO, liens et automation', () => {
    const fr = frOf('p4-8'), pt = ptOf('p4-8');
    for (const k of ['La Place (140°)', '70°', 'G100 à D100', '+6 dB', '-18 dB', 'Aucun gain caché', 'MESTRE', 'PUXADOR', 'CORO', 'Maître', 'Esclaves', 'automation']) expect(fr).toContain(k);
    for (const k of ['A Praça (140°)', '70°', 'E100 a D100', '+6 dB', '-18 dB', 'Nenhum ganho escondido', 'MESTRE', 'PUXADOR', 'CORO', 'Mestre', 'Escravas', 'automação']) expect(pt).toContain(k);
  });

  it('p5-5 : 4 portes d’entrée, Assistant en 3 étapes (La Place, Son & Balanço, Structure & Signes) et astuce Gabarit', () => {
    const fr = frOf('p5-5'), pt = ptOf('p5-5');
    for (const k of ['Créer Roda vide', 'Gabarit de Batuque', 'Assistant du Mestre en 3 étapes', 'Importer Partition', 'La Place', 'Son & Balanço', 'Structure & Signes', 'Gabarit du Baque', 'A Oficina [O] > Mes Gabarits']) expect(fr).toContain(k);
    for (const k of ['Criar Roda vazia', 'Modelo de Batuque', 'Assistente do Mestre em 3 etapas', 'Importar Partitura', 'O Palco', 'Som & Balanço', 'Estrutura & Sinais', 'Modelo do Baque', 'A Oficina [O] > Meus Modelos']) expect(pt).toContain(k);
  });

  it('synchronise Panorama, Tuto Studio et pont tutorial.html (ancres ?card= / #pX-Y -> /?guide=)', () => {
    expect(PANORAMA_TRACKS[1].pointsFr.join(' ')).toContain('Assistant du Mestre');
    expect(PANORAMA_TRACKS[1].pointsFr.join(' ')).toContain('La Place 140°');
    expect(PANORAMA_TRACKS[1].pointsPt.join(' ')).toContain('Assistente do Mestre');
    const ids = TOUR_STEPS_STUDIO.map((s) => s.id);
    expect(ids).toContain('studio-new-roda');
    expect(ids).toContain('studio-squads-place');
    for (const s of TOUR_STEPS_STUDIO) expect(RISKY_RE.test(`${s.titleFr} ${s.bodyFr} ${s.titlePt} ${s.bodyPt}`)).toBe(false);
    const html = fs.readFileSync(path.resolve(process.cwd(), 'public/tutorial.html'), 'utf8');
    expect(html).toContain("'/?guide=' + (card || '1')");
    expect(html).toContain("params.get('card')");
    expect(html).not.toMatch(/style="[^"]*#[0-9a-fA-F]{3,8}/);
  });
});
