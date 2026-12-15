// @ts-ignore — vitest est exécuté via npx vitest hors devDependencies locales
import { describe, it, expect } from 'vitest';
import path from 'node:path';
// @ts-ignore — module ESM hors tsconfig src
import { runI18nAstAudit } from '../../../scripts/audit_sequenciador_i18n_ast.mjs';
// @ts-ignore — module ESM hors tsconfig src
import { isLikelyHardcodedFrench } from '../../../scripts/audit_sequenciador_i18n_rules.mjs';
import { getAoVivoLabUiStrings } from '../../components/AoVivo/aoVivoLabUiI18n';
import { getVocalPaperI18n } from '../../components/paper/vocalPaperI18n';
import { getPresetNomenclatures } from '../../universes/maracatu/nomenclature/maracatuPresets';

const PROJECT_ROOT = path.resolve(__dirname, '../../..');

describe('Palier C2 — Certification AST 100 % bilingue FR | PT-BR (o-girador-sequenciador)', () => {
  it('certifie 0 chaîne française en dur et 0 asymétrie FR/PT-BR sur 100 % de src/', () => {
    const result = runI18nAstAudit(PROJECT_ROOT);

    expect(result.scannedFiles).toBeGreaterThan(1500);
    expect(result.findings).toEqual([]);
    expect(result.parityErrors).toEqual([]);
  }, 30000);

  it('détecte les chaînes françaises en dur tout en autorisant les constantes techniques universelles', () => {
    expect(isLikelyHardcodedFrench('Enregistrer la disposition')).toBe(true);
    expect(isLikelyHardcodedFrench('Échec de la génération audio')).toBe(true);
    expect(isLikelyHardcodedFrench('Fermer')).toBe(true);

    expect(isLikelyHardcodedFrench('BPM')).toBe(false);
    expect(isLikelyHardcodedFrench('dBFS')).toBe(false);
    expect(isLikelyHardcodedFrench('Sequenciador')).toBe(false);
    expect(isLikelyHardcodedFrench('Alfaia')).toBe(false);
    expect(isLikelyHardcodedFrench('Gonguê')).toBe(false);
    expect(isLikelyHardcodedFrench('Toada')).toBe(false);
  });

  it('fournit des traductions idiomatiques FR et PT-BR sur les nouveaux dictionnaires Studio', () => {
    const aoVivoFr = getAoVivoLabUiStrings('fr');
    const aoVivoPt = getAoVivoLabUiStrings('pt');
    expect(aoVivoFr.closeLabTitle).toContain('Fermer');
    expect(aoVivoPt.closeLabTitle).toContain('Fechar');
    expect(Object.keys(aoVivoFr).sort()).toEqual(Object.keys(aoVivoPt).sort());

    const paperFr = getVocalPaperI18n('fr');
    const paperPt = getVocalPaperI18n('pt');
    expect(paperFr.closeBtn).toBe('Fermer');
    expect(paperPt.closeBtn).toBe('Fechar');
    expect(Object.keys(paperFr).sort()).toEqual(Object.keys(paperPt).sort());

    const nomFr = getPresetNomenclatures('fr');
    const nomPt = getPresetNomenclatures('pt');
    expect(nomFr[0].name).toBe('Baque Virado Traditionnel');
    expect(nomPt[0].name).toBe('Baque Virado Tradicional');
  });
});
