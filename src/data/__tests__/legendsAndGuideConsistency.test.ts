// @ts-ignore
import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { i18n } from '../../data';
import { getStrokesForRole, ALL_STROKE_LETTERS } from '../../utils/paper/paperPopoverStrokes';
import { DICTIONARY_ITEMS } from '../../utils/paper/paperDictionaryData';
import { PUPITRES_REGISTRY } from '../../utils/paper/paperLegendHelper';
import { renderMasterExampleHTML } from '../../utils/paper/paperLegendMasterExample';
import { renderLegendStrokesHTML } from '../../utils/paper/paperLegendStrokesHtml';
import { generateLegendHTML } from '../../utils/tablature/tablatureLegendHtml';
import { generateLegendTxt } from '../../utils/tablature/tablatureLegendTxt';
import { SHOW_AFINADOR, SHOW_DANCADOR } from '../../constants/featureFlags';
import { GuideActionCardView, resolveGuideCardMediaSrc } from '../../components/guide/GuideActionCardView';
import { GUIDE_POLES } from '../guide';
import { PANORAMA_ECOSYSTEM, PANORAMA_TRACKS } from '../guide/pole0Panorama';

const RISKY_UNICODE_OR_EMOJI_RE = /[\u{1D100}-\u{1D1FF}\p{Extended_Pictographic}]/u;
const FRENCH_SHORTCUT_LEAK_RE = /\b(Espace|PISTES|Entraînement|Molette|Plein Écran|ÉCRANS|Lutherie|MIXEUR|Mode Éco|La Presse|Atelier Papier|Signaux|Sauvegarder)\b/;

describe('legendsAndGuideConsistency — alignement SSOT intégral & Mode d’Emploi sans placeholder', () => {
  it('verrouille les frappes SSOT de paperPopoverStrokes (Alfaia A sans F/b/i, Gonguê G/A/X/B, Apito L/l/C)', () => {
    for (const alRole of ['al', 'mc', 'me', 'rp']) {
      const cfg = getStrokesForRole(alRole);
      expect(cfg.strong).toEqual(['D', 'E', 'A', 'I', 'C', 'X', 'B']);
      expect(cfg.weak).toEqual(['d', 'e']);
      expect([...cfg.strong, ...cfg.weak]).not.toContain('F');
      expect([...cfg.strong, ...cfg.weak]).not.toContain('b');
      expect([...cfg.strong, ...cfg.weak]).not.toContain('i');
    }

    expect(getStrokesForRole('gg').strong).toEqual(['G', 'A', 'X', 'B']);
    expect(getStrokesForRole('gg').weak).toEqual(['g', 'a']);
    expect(getStrokesForRole('ab').strong).toEqual(['E', 'D', 'S', 'V', 'B']);
    expect(getStrokesForRole('ab').weak).toEqual(['e', 'd']);
    expect(getStrokesForRole('mi').strong).toEqual(['P', 'T', 'L', 'B']);
    expect(getStrokesForRole('mi').weak).toEqual(['p', 't']);
    expect(getStrokesForRole('tb').strong).toEqual(['G', 'A', 'S', 'T', 'D', 'P', 'F', 'V', 'C', 'B']);
    expect(getStrokesForRole('tb').weak).toEqual(['g', 'a', 's', 't', 'd', 'p', 'f', 'v']);
    expect(getStrokesForRole('ap').strong).toEqual(['L', 'C']);
    expect(getStrokesForRole('ap').weak).toEqual(['l']);
    expect(ALL_STROKE_LETTERS).not.toContain('i');
  });

  it('vérifie que le dictionnaire papier et l’exemple maître bilingue utilisent les vraies lettres', () => {
    const miBase = DICTIONARY_ITEMS.find((d) => d.id === 'base_mineiro')!;
    const tbBase = DICTIONARY_ITEMS.find((d) => d.id === 'base_timbal')!;
    const miValid = new Set([0, ...getStrokesForRole('mi').strong, ...getStrokesForRole('mi').weak]);
    const tbValid = new Set([0, ...getStrokesForRole('tb').strong, ...getStrokesForRole('tb').weak]);
    miBase.patterns.mi?.forEach((s) => expect(miValid.has(s as any)).toBe(true));
    tbBase.patterns.tb?.forEach((s) => expect(tbValid.has(s as any)).toBe(true));

    expect(renderMasterExampleHTML('fr')).toContain('E paume / D retour');
    expect(renderMasterExampleHTML('pt')).toContain('E palma / D retorno');
  });

  it('aligne toutes les légendes FR / PT sans Parada/Arrêt étouffé sur Gonguê ni glyphe risqué', () => {
    expect(PUPITRES_REGISTRY.map((p) => p.code)).toEqual(['al', 'cx', 'gg', 'ab', 'mi', 'tb', 'ap', 'td']);

    for (const lang of ['fr', 'pt'] as const) {
      const blobs = [
        JSON.stringify(i18n[lang]),
        renderLegendStrokesHTML(lang),
        generateLegendHTML(false, lang),
        generateLegendTxt(lang),
      ];

      for (const txt of blobs) {
        expect(txt).not.toMatch(/deux cloches|duas campanas|petite campane|grande campane/i);
        expect(txt).not.toMatch(/Bord \/ Corps|Borda \/ Corpo|C4:Vou|legendGongueBord/i);
        expect(txt).not.toMatch(/Arrêt étouffé|Toque abafado|X — Parada|X \(Parada/i);
        expect(RISKY_UNICODE_OR_EMOJI_RE.test(txt)).toBe(false);
        if (!SHOW_DANCADOR) expect(txt).not.toContain('Dançador');
      }

      const fullLegendTxt = generateLegendTxt(lang);
      for (const inst of ['ALFAIAS', 'CAIXA', 'GONGUÊ', 'AGBÊ', 'MINEIRO', 'TIMBAL', 'APITO', 'TOADA']) {
        expect(fullLegendTxt).toContain(inst);
      }
      expect(fullLegendTxt).toContain('1ª VEZ');
    }
  });

  it('valide le Mode d’Emploi : Panorama + 20 fiches FR/BR, shortcutPt bilingues, 4 nouveautés et 0 cadre vide', () => {
    expect(GUIDE_POLES.map((p) => p.id)).toEqual(['panorama', 'pole-1', 'pole-2', 'pole-3', 'pole-4', 'pole-5']);
    expect(PANORAMA_TRACKS).toHaveLength(2);
    expect(PANORAMA_ECOSYSTEM.map((e) => e.appName)).toEqual([
      'Orquestrador',
      'Organizador & Mostrador',
      'Cantador',
      ...(SHOW_DANCADOR ? ['Dançador'] : []),
      ...(SHOW_AFINADOR ? ['Afinador'] : []),
    ]);

    const allCards = GUIDE_POLES.filter((p) => p.id !== 'panorama').flatMap((p) => p.cards);
    expect(allCards).toHaveLength(20);

    for (const c of allCards) {
      expect(c.mediaLightSrc).toMatch(/^\/guide\/p[1-5]-[1-4]-light\.(webp|webm)$/);
      expect(c.mediaDarkSrc).toMatch(/^\/guide\/p[1-5]-[1-4]-dark\.(webp|webm)$/);
      for (const src of [c.mediaLightSrc!, c.mediaDarkSrc!]) {
        const diskPath = path.resolve(process.cwd(), 'public', src.replace(/^\//, ''));
        expect(fs.existsSync(diskPath), `Média manquant: ${src}`).toBe(true);
        expect(fs.statSync(diskPath).size).toBeGreaterThan(8192);
      }
      expect(resolveGuideCardMediaSrc(c, false)).toBe(c.mediaLightSrc);
      expect(resolveGuideCardMediaSrc(c, true)).toBe(c.mediaDarkSrc);
      expect(c.stepsFr.length).toBeGreaterThanOrEqual(4);
      expect(c.stepsPt.length).toBeGreaterThanOrEqual(4);
      const ptBadge = c.shortcutPt ?? c.shortcut ?? '';
      expect(FRENCH_SHORTCUT_LEAK_RE.test(ptBadge), `Fuite FR dans shortcutPt de ${c.id}: "${ptBadge}"`).toBe(false);
      const joined = [c.titleFr, c.titlePt, c.goalFr, c.goalPt, c.contextFr, c.contextPt, c.mediaAltFr ?? '', c.mediaAltPt ?? '', ...c.stepsFr, ...c.stepsPt, c.tipFr, c.tipPt].join(' ');
      expect(joined).not.toMatch(/\bBateria\b|\bIA\b/i);
      expect(RISKY_UNICODE_OR_EMOJI_RE.test(joined)).toBe(false);
    }

    const byId = Object.fromEntries(allCards.map((c) => [c.id, c]));
    expect(byId['p1-3'].stepsFr.join(' ')).toContain('badge coloré');
    expect(byId['p3-1'].stepsFr.join(' ')).toMatch(/10 <-> 6/);
    expect(byId['p3-1'].stepsFr.join(' ')).toContain('Insérer | Écraser');
    expect(byId['p4-3'].stepsFr.join(' ')).toContain('[ Ø ]');
    expect(byId['p4-3'].stepsFr.join(' ')).toContain('COMP');
    expect(byId['p5-3'].stepsFr.join(' ')).toContain('Galerie des Signes');
    expect(byId['p5-4'].stepsFr.join(' ')).toContain('30 mesures');
    expect(byId['p5-4'].stepsFr.join(' ')).toContain('-14 LUFS');
    expect(byId['p5-4'].stepsFr.join(' ')).not.toMatch(/barre de transport/i);
    expect(resolveGuideCardMediaSrc({ mediaLightSrc: '   ', mediaDarkSrc: '' }, true)).toBeUndefined();

    const emptyHtml = renderToStaticMarkup(React.createElement(GuideActionCardView, { card: { ...byId['p1-1'], mediaLightSrc: undefined, mediaDarkSrc: undefined }, isFr: true, isDarkMode: true }));
    expect(emptyHtml).not.toContain('aspect-video');
    const imgHtml = renderToStaticMarkup(React.createElement(GuideActionCardView, { card: byId['p1-2'], isFr: true, isDarkMode: true }));
    expect(imgHtml).toContain('<img');
    expect(imgHtml).toContain('decoding="async"');
    const loopHtml = renderToStaticMarkup(React.createElement(GuideActionCardView, { card: byId['p1-1'], isFr: false, isDarkMode: true }));
    expect(loopHtml).toContain('<video');
    expect(loopHtml).toContain('preload="metadata"');
  });
});
