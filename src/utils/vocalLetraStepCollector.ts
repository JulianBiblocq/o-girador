/**
 * vocalLetraStepCollector.ts — Collecteur pur des pas vocaux unifiés (`preRoll -> main -> tail`)
 * avec projection enharmonique optionnelle (`projectVocalNote`) pour `vocalLetraWordBuilder.ts`.
 */
import type { Pattern } from '../types';
import { projectVocalNote } from './vocal/vocalNoteProjection';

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

export interface LetraTransposeOpts {
  deltaSemitones?: number;
  troupeKey?: string;
  referenceText?: string;
}

export interface RawLetraStepEntry {
  globalStep: number;
  localStep: number;
  zone: LetraStepZone;
  active: boolean;
  lyric: string;
  note: string;
}

const HOLD_ONLY_RE = /^[-─–—_~\s]+$/;

function isActiveVal(val: unknown): boolean {
  return val !== undefined && val !== null && val !== 0 && val !== '0' && val !== '' && val !== '-';
}

function projectRawStepNote(
  raw: unknown,
  deltaSt: number,
  troupeKey?: string
): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed || HOLD_ONLY_RE.test(trimmed)) return trimmed;
  return deltaSt !== 0 ? projectVocalNote(trimmed, deltaSt, troupeKey) : trimmed;
}

export function collectUnifiedLetraEntries(
  pattern: Pattern,
  defaultSteps = 16,
  transposeOpts?: LetraTransposeOpts
): RawLetraStepEntry[] {
  const entries: RawLetraStepEntry[] = [];
  const mainLen = pattern.steps || pattern.activeSteps?.length || defaultSteps;
  const deltaSt = Math.round(Number(transposeOpts?.deltaSemitones ?? 0));
  const troupeKey = transposeOpts?.troupeKey;

  if (pattern.preRollActiveSteps && pattern.preRollLyrics) {
    const preLen = pattern.preRollActiveSteps.length || defaultSteps;
    for (let s = 0; s < preLen; s++) {
      entries.push({
        globalStep: s - preLen,
        localStep: s,
        zone: 'preRoll',
        active: isActiveVal(pattern.preRollActiveSteps[s]),
        lyric: typeof pattern.preRollLyrics[s] === 'string' ? pattern.preRollLyrics[s] : '',
        note: projectRawStepNote(pattern.preRollNotes?.[s], deltaSt, troupeKey),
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
        note: projectRawStepNote(pattern.notes?.[s], deltaSt, troupeKey),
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
        note: projectRawStepNote(pattern.tailNotes?.[s], deltaSt, troupeKey),
      });
    }
  }

  return entries;
}
