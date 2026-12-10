/**
 * vocalMidiChainResolver.ts — Moteur pur unifié du Guide Synthé MIDI Vocal :
 * - Ré-attaque obligatoire sur chaque vraie syllabe chantée même à hauteur répétée (`A#3 -> A#3`, `A3 -> A3`).
 * - Liaisons trans-frontières `preRoll -> 12h -> main (32 pas) -> tail (+1T)`.
 * - Soutien intégral des longues tenues écrites (`spanSteps > 10`) + respiration syllabique anti-collision `PolySynth`.
 */
import type { Pattern } from '../../types';
import {
  isVoiceHoldNote,
  isVoiceHoldSyllable,
  isVoiceMelismaStep,
  isVoiceStepProlongation,
  resolveEffectiveVoicePitch,
  type VoiceMelismaGlide,
} from '../../utils/musicTheory';
import { projectVocalNote } from '../../utils/vocal/vocalNoteProjection';
import { getVoiceNoteStepsFromDecay, noteToFrequency } from './vocalSampleHelpers';

export type VocalMidiZone = 'preRoll' | 'main' | 'tail';

export interface VocalMidiStepAction {
  shouldAttack: boolean;
  isProlongation: boolean;
  isMelisma: boolean;
  attackNote: string;
  spanSteps: number;
  effectiveSteps: number;
  durationSec: number;
  followedByAttack: boolean;
  melismaGlides: VoiceMelismaGlide[];
}

interface UnifiedSlot {
  active: boolean;
  note: string;
  lyric: string;
  zone: VocalMidiZone;
  localIdx: number;
}

const HOLD_ONLY_RE = /^[-─–—_~\s]+$/;

const EMPTY_ACTION: VocalMidiStepAction = {
  shouldAttack: false,
  isProlongation: false,
  isMelisma: false,
  attackNote: '',
  spanSteps: 0,
  effectiveSteps: 0,
  durationSec: 0,
  followedByAttack: false,
  melismaGlides: [],
};

export function shouldTriggerVocalMidiSynth(
  vocalMode: string | undefined,
  hasVocalSample: boolean,
  ignoreMelodyPitch: boolean
): boolean {
  if (ignoreMelodyPitch) return false;
  return vocalMode === 'synth' || vocalMode === 'both' || !hasVocalSample;
}

export function isVocalStepActiveValue(val: unknown): boolean {
  return val !== undefined && val !== null && val !== 0 && val !== '0' && val !== '' && val !== '-';
}

export function hasRealVocalSyllable(syl: string | undefined | null): boolean {
  if (!syl) return false;
  const trimmed = syl.trim();
  if (!trimmed || trimmed === '0' || trimmed === '𝄽') return false;
  return !isVoiceHoldSyllable(trimmed) && !HOLD_ONLY_RE.test(trimmed);
}

export function computeArticulatedVocalDurationSec(
  effectiveSteps: number,
  singleStepSec: number,
  followedByAttack: boolean
): number {
  const rawSpanSec = Math.max(1, effectiveSteps) * Math.max(0.01, singleStepSec);
  if (followedByAttack) {
    return Math.max(0.035, Math.min(rawSpanSec * 0.92, rawSpanSec - 0.016));
  }
  return Math.max(0.05, rawSpanSec * 0.95);
}

function appendZoneSlots(
  out: UnifiedSlot[],
  zone: VocalMidiZone,
  len: number,
  activeArr: unknown[] | undefined,
  notesArr: Array<string | undefined> | undefined,
  lyricsArr: Array<string | undefined> | undefined
): void {
  for (let i = 0; i < len; i++) {
    out.push({
      active: isVocalStepActiveValue(activeArr?.[i]),
      note: typeof notesArr?.[i] === 'string' ? notesArr[i]!.trim() : '',
      lyric: typeof lyricsArr?.[i] === 'string' ? lyricsArr[i]! : '',
      zone,
      localIdx: i,
    });
  }
}

function resolvePitchBackward(slots: readonly UnifiedSlot[], idx: number): string {
  for (let i = idx; i >= 0; i--) {
    const s = slots[i];
    if (!s || !s.active) return '';
    if (s.note && !isVoiceHoldNote(s.note) && s.note !== '0' && s.note !== '𝄽') return s.note;
  }
  return '';
}

function isSeamHoldProlongation(slot: UnifiedSlot, prevPitch: string): boolean {
  if (!slot.active || !prevPitch || hasRealVocalSyllable(slot.lyric)) return false;
  const sylTrim = slot.lyric.trim();
  if (sylTrim === '_') {
    return !(slot.note && !isVoiceHoldNote(slot.note) && slot.note !== prevPitch);
  }
  if (sylTrim.length > 0 && HOLD_ONLY_RE.test(sylTrim)) return true;
  if (isVoiceHoldNote(slot.note)) return true;
  return isVoiceStepProlongation(true, true, slot.note, prevPitch, slot.lyric);
}

export function resolveVocalMidiStepAction(params: {
  pattern: Pattern;
  zone: VocalMidiZone;
  index: number;
  singleStepSec: number;
  decayVal?: number | number[];
  transposeDelta?: number;
  targetKeyHint?: string;
}): VocalMidiStepAction {
  const { pattern, zone, index, singleStepSec, decayVal, transposeDelta = 0, targetKeyHint } = params;
  const preLen = pattern.preRollActiveSteps?.length || 0;
  const mainLen = pattern.steps || pattern.activeSteps?.length || 16;
  const tailLen = pattern.tailActiveSteps?.length || 0;

  const slots: UnifiedSlot[] = [];
  appendZoneSlots(slots, 'preRoll', preLen, pattern.preRollActiveSteps, pattern.preRollNotes, pattern.preRollLyrics);
  appendZoneSlots(slots, 'main', mainLen, pattern.activeSteps, pattern.notes, pattern.lyrics);
  appendZoneSlots(slots, 'tail', tailLen, pattern.tailActiveSteps, pattern.tailNotes, pattern.tailLyrics);

  const unifiedIdx = zone === 'preRoll' ? index : zone === 'main' ? preLen + index : preLen + mainLen + index;
  const cur = slots[unifiedIdx];
  if (!cur || !cur.active) return EMPTY_ACTION;

  const prev = unifiedIdx > 0 ? slots[unifiedIdx - 1] : undefined;
  const prevIsActive = Boolean(prev?.active);
  const prevPitch = prevIsActive
    ? (zone === 'main' && index === 0 && preLen > 0
      ? (resolveEffectiveVoicePitch(pattern.preRollNotes, pattern.preRollActiveSteps, preLen - 1) ||
        resolvePitchBackward(slots, unifiedIdx - 1))
      : resolvePitchBackward(slots, unifiedIdx - 1))
    : '';

  const isRealSyllable = hasRealVocalSyllable(cur.lyric);
  let isProlongation = false;
  let isMelisma = false;

  if (!isRealSyllable && prevIsActive) {
    const isAt12hSeam = zone === 'main' && index === 0 && preLen > 0;
    if (Boolean(prevPitch) && isVoiceMelismaStep(true, true, cur.note, prevPitch, cur.lyric)) {
      isMelisma = true;
    } else if (isAt12hSeam && isSeamHoldProlongation(cur, prevPitch)) {
      isProlongation = true;
    } else {
      isProlongation = isVoiceStepProlongation(true, true, cur.note, prevPitch, cur.lyric);
    }
  }
  if (isProlongation || isMelisma) return { ...EMPTY_ACTION, isProlongation, isMelisma };

  const rawAttackNote = cur.note && !isVoiceHoldNote(cur.note) && cur.note !== '0' && cur.note !== '𝄽'
    ? cur.note
    : (isRealSyllable ? prevPitch : '');
  if (!rawAttackNote || isVoiceHoldNote(rawAttackNote)) return EMPTY_ACTION;
  const attackNote = projectVocalNote(rawAttackNote, transposeDelta, targetKeyHint);

  let spanSteps = 1;
  const melismaGlides: VoiceMelismaGlide[] = [];
  let runningPitch = rawAttackNote;
  let nextIdx = unifiedIdx + 1;

  while (nextIdx < slots.length) {
    const next = slots[nextIdx];
    if (!next.active || hasRealVocalSyllable(next.lyric)) break;
    const crossing12h = next.zone === 'main' && next.localIdx === 0;
    if (isVoiceMelismaStep(true, true, next.note, runningPitch, next.lyric)) {
      const projectedGlide = projectVocalNote(next.note, transposeDelta, targetKeyHint);
      melismaGlides.push({
        note: projectedGlide,
        freq: noteToFrequency(projectedGlide),
        offsetSec: (nextIdx - unifiedIdx) * singleStepSec,
      });
      runningPitch = next.note;
      spanSteps++;
      nextIdx++;
    } else if (
      isVoiceStepProlongation(true, true, next.note, runningPitch, next.lyric) ||
      (crossing12h && isSeamHoldProlongation(next, runningPitch))
    ) {
      spanSteps++;
      nextIdx++;
    } else {
      break;
    }
  }

  const rawDecay = decayVal !== undefined
    ? decayVal
    : (zone === 'preRoll' ? pattern.preRollDecays?.[index] : pattern.decays?.[index]) ?? 10;
  const decayNum = Array.isArray(rawDecay) ? (rawDecay[0] ?? 10) : (typeof rawDecay === 'number' ? rawDecay : 10);
  const extraTail = Math.max(0, Math.floor(getVoiceNoteStepsFromDecay(decayNum)) - spanSteps);

  let silentTail = 0;
  for (let i = unifiedIdx + spanSteps; i < Math.min(slots.length, unifiedIdx + spanSteps + extraTail); i++) {
    if (slots[i].active) break;
    silentTail++;
  }

  const effectiveSteps = spanSteps + silentTail;
  const afterIdx = unifiedIdx + effectiveSteps;
  const followedByAttack = afterIdx < slots.length && slots[afterIdx].active;
  const durationSec = computeArticulatedVocalDurationSec(effectiveSteps, singleStepSec, followedByAttack);

  return {
    shouldAttack: true,
    isProlongation: false,
    isMelisma: false,
    attackNote,
    spanSteps,
    effectiveSteps,
    durationSec,
    followedByAttack,
    melismaGlides,
  };
}
