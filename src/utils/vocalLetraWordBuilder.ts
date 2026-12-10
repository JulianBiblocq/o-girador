/**
 * vocalLetraWordBuilder.ts — Reconstruction pure des mots & syllabes pour la vue Letra
 * (Centre Roda, Panneau latéral & Tiroir mobile) :
 * - Grammaire Vocale v2 (soudure sur `-` final intra-mot, fermeture de mot sinon) + repli v1 (`' '` final).
 * - Extension de plage sur les pas de tenue/mélisme (`───`, `_`, `-`, `—`, `~`, `''`) sans polluer le texte.
 * - Soudure trans-frontières `preRoll [-preLen..-1] -> main [0..steps-1] -> tail [steps..steps+tailLen-1]`.
 */
import type { Pattern } from '../types';
import { cleanVoiceSyllableForDisplay, isKaraokeHiddenToken } from './musicTheory';

export type LetraStepZone = 'preRoll' | 'main' | 'tail';

export interface LetraSyllableItem {
  step: number;
  endStep: number;
  cleanText: string;
  hasSpace: boolean;
  note?: string;
  zone: LetraStepZone;
  localStep: number;
}

export interface LetraWordItem {
  startStep: number;
  endStep: number;
  fullWord: string;
  syllables: LetraSyllableItem[];
}

const HOLD_ONLY_RE = /^[-─–—_~\s]+$/;

function isActiveVal(val: unknown): boolean {
  return val !== undefined && val !== null && val !== 0 && val !== '0' && val !== '' && val !== '-';
}

export function isLetraHoldToken(raw: string | undefined | null): boolean {
  if (raw === undefined || raw === null) return true;
  const trimmed = raw.trim();
  if (trimmed === '') return true;
  return HOLD_ONLY_RE.test(trimmed);
}

interface RawStepEntry {
  globalStep: number;
  localStep: number;
  zone: LetraStepZone;
  active: boolean;
  lyric: string;
  note: string;
}

function collectUnifiedEntries(pattern: Pattern, defaultSteps = 16): RawStepEntry[] {
  const entries: RawStepEntry[] = [];
  const mainLen = pattern.steps || pattern.activeSteps?.length || defaultSteps;

  if (pattern.preRollActiveSteps && pattern.preRollLyrics) {
    const preLen = pattern.preRollActiveSteps.length || defaultSteps;
    for (let s = 0; s < preLen; s++) {
      entries.push({
        globalStep: s - preLen,
        localStep: s,
        zone: 'preRoll',
        active: isActiveVal(pattern.preRollActiveSteps[s]),
        lyric: typeof pattern.preRollLyrics[s] === 'string' ? pattern.preRollLyrics[s] : '',
        note: typeof pattern.preRollNotes?.[s] === 'string' ? pattern.preRollNotes[s].trim() : '',
      });
    }
  }

  if (pattern.activeSteps && pattern.lyrics) {
    for (let s = 0; s < mainLen; s++) {
      entries.push({
        globalStep: s,
        localStep: s,
        zone: 'main',
        active: isActiveVal(pattern.activeSteps[s]),
        lyric: typeof pattern.lyrics[s] === 'string' ? pattern.lyrics[s] : '',
        note: typeof pattern.notes?.[s] === 'string' ? pattern.notes[s].trim() : '',
      });
    }
  }

  if (pattern.tailActiveSteps && pattern.tailLyrics) {
    const tailLen = pattern.tailActiveSteps.length;
    for (let s = 0; s < tailLen; s++) {
      entries.push({
        globalStep: mainLen + s,
        localStep: s,
        zone: 'tail',
        active: isActiveVal(pattern.tailActiveSteps[s]),
        lyric: typeof pattern.tailLyrics[s] === 'string' ? pattern.tailLyrics[s] : '',
        note: typeof pattern.tailNotes?.[s] === 'string' ? pattern.tailNotes[s].trim() : '',
      });
    }
  }

  return entries;
}

function detectUsesGrammarV2Hyphens(pattern: Pattern, entries: readonly RawStepEntry[]): boolean {
  for (let i = 0; i < entries.length; i++) {
    const e = entries[i];
    if (!e.active || !e.lyric) continue;
    const trimmed = e.lyric.trim();
    if (trimmed.length > 1 && !HOLD_ONLY_RE.test(trimmed) && trimmed.endsWith('-')) {
      return true;
    }
  }
  return Boolean(pattern.cantadorPatternId);
}

/**
 * Construit la liste complète des mots soudés d'un motif sur l'axe unifié
 * `preRoll -> main -> tail (+1T)`.
 */
export function buildUnifiedPatternLetraWords(
  pattern: Pattern | undefined | null,
  defaultSteps = 16
): LetraWordItem[] {
  if (!pattern) return [];
  const entries = collectUnifiedEntries(pattern, defaultSteps);
  if (entries.length === 0) return [];

  const usesV2 = detectUsesGrammarV2Hyphens(pattern, entries);
  const words: LetraWordItem[] = [];
  let currentSyllables: LetraSyllableItem[] = [];
  let lastWordEndStep = 0;

  const flushCurrent = (endStep: number) => {
    if (currentSyllables.length === 0) return;
    words.push({
      syllables: [...currentSyllables],
      fullWord: currentSyllables.map((item) => item.cleanText).join(''),
      startStep: currentSyllables[0].step,
      endStep,
    });
    currentSyllables = [];
  };

  for (let i = 0; i < entries.length; i++) {
    const e = entries[i];
    if (!e.active) continue;
    const rawText = e.lyric;
    const trimmed = rawText.trim();
    const hasTrailingSpace = rawText.endsWith(' ');

    if (isLetraHoldToken(rawText)) {
      if (currentSyllables.length > 0) {
        const lastSyl = currentSyllables[currentSyllables.length - 1];
        lastSyl.endStep = e.globalStep;
        lastWordEndStep = e.globalStep;
        if (hasTrailingSpace) {
          lastSyl.hasSpace = true;
          flushCurrent(e.globalStep);
        }
      } else if (words.length > 0) {
        const prevWord = words[words.length - 1];
        prevWord.endStep = e.globalStep;
        const prevSyl = prevWord.syllables[prevWord.syllables.length - 1];
        if (prevSyl) prevSyl.endStep = e.globalStep;
      }
      continue;
    }

    if (isKaraokeHiddenToken(trimmed)) continue;
    const cleanText = cleanVoiceSyllableForDisplay(rawText);
    if (!cleanText) continue;

    const joinsNext = usesV2 && trimmed.endsWith('-') && !hasTrailingSpace;
    const closesWord = usesV2 ? !joinsNext : hasTrailingSpace;
    const note = pattern.ignoreMelodyPitch
      ? undefined
      : (e.note && !HOLD_ONLY_RE.test(e.note) ? e.note : undefined);

    currentSyllables.push({
      step: e.globalStep,
      endStep: e.globalStep,
      cleanText,
      hasSpace: closesWord,
      note,
      zone: e.zone,
      localStep: e.localStep,
    });
    lastWordEndStep = e.globalStep;

    if (closesWord) flushCurrent(e.globalStep);
  }

  flushCurrent(lastWordEndStep);
  return words;
}

/**
 * Sélectionne les mots pertinents pour une fenêtre temporelle `[windowStart, windowEnd]`
 * (ex. sous-mesure M1 `[0..15]`, sous-mesure M2 `[16..31]`, ou anacrouse `[-16..-1]`).
 */
export function filterLetraWordsForWindow(
  words: readonly LetraWordItem[],
  windowStart: number,
  windowEnd: number
): LetraWordItem[] {
  return words.filter((w) => w.endStep >= windowStart && w.startStep <= windowEnd);
}

/**
 * Retourne le mot et l'indice de syllabe actifs à la coordonnée unifiée `globalStep`.
 */
export function findActiveLetraWordAtStep(
  words: readonly LetraWordItem[],
  globalStep: number
): { activeWord: LetraWordItem | null; activeSyllableIndex: number } {
  for (let i = 0; i < words.length; i++) {
    const word = words[i];
    for (let s = 0; s < word.syllables.length; s++) {
      const syl = word.syllables[s];
      if (globalStep >= syl.step && globalStep <= syl.endStep) {
        return { activeWord: word, activeSyllableIndex: s };
      }
    }
  }

  for (let i = words.length - 1; i >= 0; i--) {
    const word = words[i];
    if (word.startStep <= globalStep) {
      let bestSyl = -1;
      for (let s = word.syllables.length - 1; s >= 0; s--) {
        if (word.syllables[s].step <= globalStep) {
          bestSyl = s;
          break;
        }
      }
      return { activeWord: word, activeSyllableIndex: bestSyl };
    }
  }

  return words.length > 0
    ? { activeWord: words[0], activeSyllableIndex: -1 }
    : { activeWord: null, activeSyllableIndex: -1 };
}

/**
 * Reconstruit la ligne de texte propre d'une sous-mesure donnée sans dupliquer un motif 32 pas.
 */
export function buildSubMeasureLetraLine(
  pattern: Pattern | undefined | null,
  stepOffset: number,
  cellsPerMeasure: number,
  options: { includePreRoll?: boolean; includeTail?: boolean } = {}
): string {
  if (!pattern) return '';
  const allWords = buildUnifiedPatternLetraWords(pattern, cellsPerMeasure);
  if (allWords.length === 0) return '';

  const winStart = options.includePreRoll && stepOffset === 0
    ? -(pattern.preRollActiveSteps?.length || cellsPerMeasure)
    : stepOffset;
  const mainLen = pattern.steps || cellsPerMeasure;
  const isLastBar = stepOffset + cellsPerMeasure >= mainLen;
  const winEnd = options.includeTail && isLastBar
    ? mainLen + (pattern.tailActiveSteps?.length || 0) - 1
    : stepOffset + cellsPerMeasure - 1;

  const owned = allWords.filter((w) => w.startStep >= winStart && w.startStep <= winEnd);
  if (owned.length > 0) {
    return owned.map((w) => w.fullWord).join(' ');
  }
  const carried = allWords.filter((w) => w.startStep < winStart && w.endStep >= stepOffset);
  return carried.map((w) => w.fullWord).join(' ');
}
