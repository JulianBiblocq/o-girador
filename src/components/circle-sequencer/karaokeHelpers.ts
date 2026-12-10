/**
 * karaokeHelpers.ts — Cache & façade Letra du centre Roda sur le moteur pur `vocalLetraWordBuilder.ts`.
 */
import type { Pattern } from '../../types';
import { useSequencerStore } from '../../stores/useSequencerStore';
import { resolveEffectiveVocalTransposeDelta } from '../../utils/vocal/vocalNoteProjection';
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
  const seqState = useSequencerStore.getState();
  const deltaSemitones = resolveEffectiveVocalTransposeDelta(
    pattern,
    undefined,
    seqState.vocalTransposeSteps ?? 0,
    seqState.metadata
  );
  const troupeKey = seqState.metadata?.troupeKey || '';
  const referenceText = [
    seqState.letras || '',
    ((seqState.metadata as any)?.lyrics as string) || '',
    seqState.metadata?.toada || '',
  ]
    .filter(Boolean)
    .join('\n');
  const mainLen = pattern.steps || defaultSteps;
  const preKey = pattern.preRollLyrics ? `${pattern.preRollLyrics.join('|')}:${pattern.preRollActiveSteps?.join(',')}` : '';
  const mainKey = pattern.lyrics ? `${pattern.lyrics.join('|')}:${pattern.activeSteps?.join(',')}` : '';
  const tailKey = pattern.tailLyrics ? `${pattern.tailLyrics.join('|')}:${pattern.tailActiveSteps?.join(',')}` : '';
  const refSig = `${pattern.assignedLyricsText || ''}|${referenceText.length}:${referenceText.slice(0, 24)}:${referenceText.slice(-24)}`;
  const cacheKey = `${pattern.id}_${mainLen}_${pattern.ignoreMelodyPitch ? 1 : 0}_${deltaSemitones}_${troupeKey}_${refSig}_${preKey}_${mainKey}_${tailKey}`;

  const cached = patternWordsCache.get(cacheKey);
  if (cached) return cached;
  if (patternWordsCache.size > 120) patternWordsCache.clear();

  const words = buildUnifiedPatternLetraWords(pattern, defaultSteps, {
    deltaSemitones,
    troupeKey: troupeKey || undefined,
    referenceText: referenceText || undefined,
  });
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
