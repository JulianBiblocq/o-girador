/**
 * Point d'entrée des traductions de l'onglet Partition Solfège & MuseScore.
 */
import { scoreSheetTranslationsFr } from './scoreSheetTranslationsFr';
import { scoreSheetTranslationsPt } from './scoreSheetTranslationsPt';

export const SCORE_SHEET_I18N = {
  fr: scoreSheetTranslationsFr,
  pt: scoreSheetTranslationsPt,
} as const;

export type ScoreSheetI18nKey = keyof typeof scoreSheetTranslationsFr;

export function tScoreSheet(lang: 'fr' | 'pt' | undefined, key: ScoreSheetI18nKey): string {
  const currentLang = lang === 'fr' ? 'fr' : 'pt';
  return SCORE_SHEET_I18N[currentLang][key] || SCORE_SHEET_I18N.pt[key] || key;
}
