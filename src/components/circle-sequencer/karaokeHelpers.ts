/**
 * karaokeHelpers.ts — Cache & façade Letra du centre Roda sur le moteur pur `vocalLetraWordBuilder.ts`.
 */
import type { Pattern } from '../../types';
import {
  buildUnifiedPatternLetraWords,
  filterLetraWordsForWindow,
  findActiveLetraWordAtStep,
  type LetraWordItem,
} from '../../utils/vocalLetraWordBuilder';
import type { WordItem } from './circleSequencerTypes';

export const patternWordsCache = new Map<string, LetraWordItem[]>();

export function getUnifiedPatternWords(
  pattern: Pattern | undefined | null,
  defaultSteps = 16
): LetraWordItem[] {
  if (!pattern) return [];
  const mainLen = pattern.steps || defaultSteps;
  const preKey = pattern.preRollLyrics ? `${pattern.preRollLyrics.join('|')}:${pattern.preRollActiveSteps?.join(',')}` : '';
  const mainKey = pattern.lyrics ? `${pattern.lyrics.join('|')}:${pattern.activeSteps?.join(',')}` : '';
  const tailKey = pattern.tailLyrics ? `${pattern.tailLyrics.join('|')}:${pattern.tailActiveSteps?.join(',')}` : '';
  const cacheKey = `${pattern.id}_${mainLen}_${pattern.ignoreMelodyPitch ? 1 : 0}_${preKey}_${mainKey}_${tailKey}`;

  const cached = patternWordsCache.get(cacheKey);
  if (cached) return cached;
  if (patternWordsCache.size > 120) patternWordsCache.clear();

  const words = buildUnifiedPatternLetraWords(pattern, defaultSteps);
  patternWordsCache.set(cacheKey, words);
  return words;
}

export function getPatternWords(
  pattern: Pattern | undefined | null,
  isAnacrusis: boolean,
  totalSteps = 16
): WordItem[] {
  if (!pattern) return [];
  const unified = getUnifiedPatternWords(pattern, totalSteps);
  if (isAnacrusis) {
    const preLen = pattern.preRollActiveSteps?.length || totalSteps;
    return filterLetraWordsForWindow(unified, -preLen, -1);
  }
  const mainLen = pattern.steps || totalSteps;
  const tailLen = pattern.tailActiveSteps?.length || 0;
  return filterLetraWordsForWindow(unified, 0, mainLen + tailLen - 1);
}

export { filterLetraWordsForWindow, findActiveLetraWordAtStep };
