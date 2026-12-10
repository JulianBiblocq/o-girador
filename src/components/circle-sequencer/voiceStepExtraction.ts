import { Pattern, InstrumentConfig } from '../../types';
import {
  isVoiceHoldSyllable,
  isVoiceStepProlongation,
  resolveEffectiveVoicePitch,
} from '../../utils/musicTheory';
import { extractSeparateVoiceStep, SeparateVoiceMultiMeasureOpts } from './extractSeparateVoiceStep';
import { extractLegacyVoiceStep } from './extractLegacyVoiceStep';

export interface VoiceStepData {
  active: boolean;
  note: string;
  syl: string;
  isProlongation: boolean;
  isAnacrusis: boolean;
}

const HOLD_OR_MELISMA_RE = /^[-─–—_~\s]+$/;

function isStepValActive(val: unknown): boolean {
  return val !== 0 && val !== '0' && val !== '' && val !== undefined && val !== null && val !== '-';
}

function isHoldOrMelismaOnlyToken(raw: string): boolean {
  const trimmed = raw.trim();
  return trimmed.length > 0 && HOLD_OR_MELISMA_RE.test(trimmed);
}

function hasRealSungSyllable(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed || trimmed === '0' || trimmed === '𝄽') return false;
  return !isVoiceHoldSyllable(trimmed) && !HOLD_OR_MELISMA_RE.test(trimmed);
}

function resolvePrevBeforeBarStart(
  pattern: Pattern | null,
  playingSteps: unknown[] | undefined,
  stepOffset: number,
  prevPattern: Pattern | null,
  prevIsBlockEnd: boolean
): { active: boolean; note: string } {
  if (stepOffset > 0 && pattern && playingSteps) {
    const prevIdx = stepOffset - 1;
    if (isStepValActive(playingSteps[prevIdx])) {
      const resolved =
        resolveEffectiveVoicePitch(pattern.notes, playingSteps, prevIdx) ||
        (pattern.notes?.[prevIdx] || '').trim();
      return { active: true, note: resolved };
    }
    return { active: false, note: '' };
  }

  const mainStep0Active = Boolean(pattern && playingSteps && isStepValActive(playingSteps[0]));
  if (mainStep0Active && pattern?.preRollActiveSteps?.length) {
    const lastPre = pattern.preRollActiveSteps.length - 1;
    if (isStepValActive(pattern.preRollActiveSteps[lastPre])) {
      const resolved =
        resolveEffectiveVoicePitch(pattern.preRollNotes, pattern.preRollActiveSteps, lastPre) ||
        (pattern.preRollNotes?.[lastPre] || '').trim();
      return { active: true, note: resolved };
    }
  }

  if (!mainStep0Active && prevIsBlockEnd && prevPattern?.activeSteps?.length) {
    const lastPrev = prevPattern.activeSteps.length - 1;
    if (isStepValActive(prevPattern.activeSteps[lastPrev])) {
      const resolved =
        resolveEffectiveVoicePitch(prevPattern.notes, prevPattern.activeSteps, lastPrev) ||
        (prevPattern.notes?.[lastPrev] || '').trim();
      return { active: true, note: resolved };
    }
  }

  return { active: false, note: '' };
}

function computeVoiceProlongation(
  active: boolean,
  prevActive: boolean,
  note: string,
  prevNote: string,
  syl: string
): boolean {
  if (!active) return false;
  if (hasRealSungSyllable(syl)) return false;
  if (isHoldOrMelismaOnlyToken(syl) || isHoldOrMelismaOnlyToken(note)) return true;
  return isVoiceStepProlongation(active, prevActive, note, prevNote, syl);
}

export function extractVoiceSteps(
  effectiveStepCount: number,
  hasSeparateVoiceTracks: boolean,
  puxPattern: Pattern | null,
  coroPattern: Pattern | null,
  nextPuxPattern: Pattern | null,
  nextCoroPattern: Pattern | null,
  activePattern: Pattern | null,
  currentInst: InstrumentConfig,
  puxPlayingSteps: any,
  coroPlayingSteps: any,
  activePlayingSteps: any,
  soloPlayId: number | null | undefined,
  prevPuxPattern: Pattern | null = null,
  prevCoroPattern: Pattern | null = null,
  currentStep: number = -1,
  stepsInFirstBeat: number = 4,
  stepsInLastBeat: number = 4,
  multiMeasureOpts?: SeparateVoiceMultiMeasureOpts
): { puxSteps: VoiceStepData[]; coroSteps: VoiceStepData[] } {
  const puxSteps: VoiceStepData[] = [];
  const coroSteps: VoiceStepData[] = [];
  const puxOffset = multiMeasureOpts?.puxStepOffset ?? 0;
  const coroOffset = multiMeasureOpts?.coroStepOffset ?? 0;
  const prevPuxIsBlockEnd = multiMeasureOpts?.prevPuxIsBlockEnd ?? Boolean(prevPuxPattern);
  const prevCoroIsBlockEnd = multiMeasureOpts?.prevCoroIsBlockEnd ?? Boolean(prevCoroPattern);

  const prevPuxBefore0 = hasSeparateVoiceTracks
    ? resolvePrevBeforeBarStart(puxPattern, puxPlayingSteps, puxOffset, prevPuxPattern, prevPuxIsBlockEnd)
    : { active: false, note: '' };
  const prevCoroBefore0 = hasSeparateVoiceTracks
    ? resolvePrevBeforeBarStart(coroPattern, coroPlayingSteps, coroOffset, prevCoroPattern, prevCoroIsBlockEnd)
    : { active: false, note: '' };

  for (let i = 0; i < effectiveStepCount; i++) {
    const { pActive, pNote, pSyl, pAnacrusis, cActive, cNote, cSyl, cAnacrusis } = hasSeparateVoiceTracks
      ? extractSeparateVoiceStep(
          i,
          effectiveStepCount,
          puxPattern,
          coroPattern,
          nextPuxPattern,
          nextCoroPattern,
          puxPlayingSteps,
          coroPlayingSteps,
          soloPlayId,
          prevPuxPattern,
          prevCoroPattern,
          currentStep,
          stepsInFirstBeat,
          stepsInLastBeat,
          multiMeasureOpts
        )
      : extractLegacyVoiceStep(
          i,
          effectiveStepCount,
          puxPattern,
          coroPattern,
          activePattern,
          nextPuxPattern,
          nextCoroPattern,
          currentInst,
          activePlayingSteps,
          soloPlayId,
          stepsInLastBeat,
          multiMeasureOpts
        );

    const prevPActive = i > 0
      ? puxSteps[i - 1].active && puxSteps[i - 1].isAnacrusis === pAnacrusis
      : !pAnacrusis && prevPuxBefore0.active;
    const prevPNote = i > 0 ? puxSteps[i - 1].note : prevPuxBefore0.note;
    const isPProlongation = computeVoiceProlongation(pActive, prevPActive, pNote, prevPNote, pSyl);
    puxSteps.push({
      active: pActive,
      note: pNote,
      syl: pSyl,
      isProlongation: isPProlongation,
      isAnacrusis: pAnacrusis,
    });

    const prevCActive = i > 0
      ? coroSteps[i - 1].active && coroSteps[i - 1].isAnacrusis === cAnacrusis
      : !cAnacrusis && prevCoroBefore0.active;
    const prevCNote = i > 0 ? coroSteps[i - 1].note : prevCoroBefore0.note;
    const isCProlongation = computeVoiceProlongation(cActive, prevCActive, cNote, prevCNote, cSyl);
    coroSteps.push({
      active: cActive,
      note: cNote,
      syl: cSyl,
      isProlongation: isCProlongation,
      isAnacrusis: cAnacrusis,
    });
  }

  return { puxSteps, coroSteps };
}
