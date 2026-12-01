/**
 * Dictionnaire SSOT des pupitres et symboles de frappe Cordel (< 85 lignes).
 */
import { PupitreCode, PupitreInfo } from '../../types/paperWorkshop.types';
import { resolvePupitreAbbr, resolvePupitreDisplayName } from './paperNomenclatureHelper';
export { renderHandwritingGuideHTML } from './paperHandwritingGuide';

export const PUPITRES_REGISTRY: PupitreInfo[] = [
  {
    code: 'al', nameFr: 'Alfaias', namePt: 'Alfaias', instId: 'marcante',
    symbolMemo: 'D/d (Droite), E/e (Gauche), A (Abafado), I (Bacalhau), C (Clic), X (Aro), B/b (Barulho)',
    symbolMemoPt: 'D/d (Direita), E/e (Esquerda), A (Abafado), I (Bacalhau), C (Clique), X (Aro), B/b (Barulho)',
  },
  {
    code: 'cx', nameFr: 'Caixas & Tarol', namePt: 'Caixas e Tarol', instId: 'caixa',
    symbolMemo: 'D/d (Droite), E/e (Gauche), R/r (Rufada), F/f (Fla), A/a (Rimshot), C (Clic), X (Aro), B/b (Barulho : B -> b -> / -> .)',
    symbolMemoPt: 'D/d (Direita), E/e (Esquerda), R/r (Rufada), F/f (Fla), A/a (Rimshot), C (Clique), X (Aro), B/b (Barulho : B -> b -> / -> .)',
  },
  {
    code: 'gg', nameFr: 'Gonguê', namePt: 'Gonguê', instId: 'gongue',
    symbolMemo: 'Cloche unique : G/g (Grave — Haut), A/a (Aigu — Base), X (Étouffé), B/b (Barulho)',
    symbolMemoPt: 'Campana única : G/g (Grave — Topo), A/a (Agudo — Base), X (Abafado), B/b (Barulho)',
  },
  {
    code: 'ab', nameFr: 'Agbê', namePt: 'Agbê', instId: 'agbe',
    symbolMemo: 'E/e (Gauche — Paume), D/d (Droite — Retour), S (Salto), V (Volta), B/b (Barulho)',
    symbolMemoPt: 'E/e (Esquerda — Palma), D/d (Direita — Retorno), S (Salto), V (Volta), B/b (Barulho)',
  },
  {
    code: 'mi', nameFr: 'Mineiro', namePt: 'Mineiro', instId: 'mineiro',
    symbolMemo: 'P/p (Poussé / Projetar), T/t (Tiré / Trazer), L (Latéral), B/b (Barulho)',
    symbolMemoPt: 'P/p (Projetar frente), T/t (Trazer trás), L (Lado), B/b (Barulho)',
  },
  {
    code: 'tb', nameFr: 'Timbal', namePt: 'Timbal', instId: 'timbal',
    symbolMemo: 'G/g (Basse), A/a (Ouvert), S/s (Slap), T/t (Slap O.), D/d (Doigts), P/p (Pressé), F/f, V/v, C, B • MAJ=Droite / min=Gauche',
    symbolMemoPt: 'G/g (Grave), A/a (Aberto), S/s (Slap), T/t (Tapa Ab.), D/d (Dedos), P/p (Preso), F/f, V/v, C, B • MAI=Direita / min=Esquerda',
  },
  {
    code: 'ap', nameFr: 'Apito', namePt: 'Apito', instId: 'apito',
    symbolMemo: 'L/l (Long bouclé : L -> l -> / -> .), C (Court) [W/w reconnu au scan]',
    symbolMemoPt: 'L/l (Longo contínuo : L -> l -> / -> .), C (Curto) [W/w aceito no scan]',
  },
  {
    code: 'td', nameFr: 'Toada (Voix)', namePt: 'Toada (Voz)', instId: 'puxador',
    symbolMemo: 'P (Puxador), C (Coro), _ (Tenue liée), / (Soudure), 0 (Silence vocal), + (Anacrouse)',
    symbolMemoPt: 'P (Puxador), C (Coro), _ (Sustentação ligada), / (Soldadura), 0 (Silêncio vocal), + (Anacruse)',
  },
];

function resolveRegistryName(p: PupitreInfo, lang: 'fr' | 'pt'): string {
  if (p.code === 'al') return 'Alfaias';
  if (p.code === 'cx') {
    const joiner = lang === 'pt' ? 'e' : '&';
    return `${resolvePupitreDisplayName('cx', lang)} ${joiner} ${resolvePupitreDisplayName('tr', lang)}`;
  }
  if (p.code === 'td') return lang === 'pt' ? p.namePt : p.nameFr;
  return resolvePupitreDisplayName(p.code, lang);
}

export const getPupitreInfo = (code: PupitreCode): PupitreInfo =>
  PUPITRES_REGISTRY.find((p) => p.code === code) || PUPITRES_REGISTRY[0];

export const generateMemoFooterText = (pupitres: PupitreCode[], lang: 'fr' | 'pt'): string => {
  const selected = PUPITRES_REGISTRY.filter((p) => pupitres.includes(p.code));
  const prefix = lang === 'fr' ? 'MEMO FRAPPES : ' : 'LEGENDA DE TOQUES : ';
  return prefix + selected.map((p) => `[${resolvePupitreAbbr(p.code).toUpperCase()}] ${lang === 'pt' ? (p.symbolMemoPt || p.symbolMemo) : p.symbolMemo}`).join('  •  ');
};

export const generateMemoFooterHTML = (pupitres: PupitreCode[], lang: 'fr' | 'pt'): string => {
  const selected = PUPITRES_REGISTRY.filter((p) => pupitres.includes(p.code));
  const title = lang === 'fr' ? 'MÉMO DES LETTRES & FRAPPES' : 'LEGENDA DE TOQUES & LETRAS';
  return `
    <div style="box-sizing: border-box; flex-shrink: 0; margin-top: auto; padding: 4px 8px; border: 1.5px solid var(--cordel-ink-dark, #1a1a1a); font-family: monospace; font-size: 8pt; line-height: 1.25; background: var(--cordel-parchment-bg, #f4ecd8);">
      <div style="font-weight: bold; text-transform: uppercase; margin-bottom: 2px; font-size: 8.5pt; letter-spacing: 0.5px;">${title} :</div>
      <div style="display: flex; flex-wrap: wrap; gap: 8px;">
        ${selected.map((p) => `<div><strong>${resolvePupitreAbbr(p.code).toUpperCase()} (${resolveRegistryName(p, lang)}) :</strong> ${lang === 'pt' ? (p.symbolMemoPt || p.symbolMemo) : p.symbolMemo}</div>`).join('')}
      </div>
      <div style="margin-top: 2px; color: var(--cordel-text-muted, #44403c); font-style: italic; font-size: 7.5pt;">
        ${lang === 'fr' ? 'Case vide = Silence (0)  •  Double barre || = Fin/Coupure  •  Sauf Timbal & Rimshot A/a Cx/Tr : MAJ = Droite │ min = Gauche' : 'Casa vazia = Silêncio (0)  •  Barra dupla || = Fim  •  Exceto Timbal e A/a Cx/Tr: MAI = Direita │ min = Esquerda'}
      </div>
    </div>
  `;
};
