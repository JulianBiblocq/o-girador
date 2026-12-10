/**
 * xiloVoicePastilleLabels.ts — Résolution pure des libellés et règle d'unisson `Puxador + Coro`.
 */
import type { VoiceStepData } from './voiceStepExtraction';

export type VoiceStampMode = 'puxador' | 'coro' | 'split';

export interface ResolvedVoiceLabels {
  mode: VoiceStampMode;
  pText: string;
  cText: string;
  isUnison: boolean;
  centerText: string;
}

const HOLD_OR_MELISMA_RE = /^[-─–—_~\s]+$/;

function isHoldOrMelismaToken(raw: string): boolean {
  const trimmed = raw.trim();
  return trimmed.length > 0 && HOLD_OR_MELISMA_RE.test(trimmed);
}

function isDrawableVoiceAttack(step: VoiceStepData): boolean {
  if (!step.active || step.isProlongation) return false;
  const sylTrim = (step.syl || '').trim();
  if (isHoldOrMelismaToken(sylTrim)) return false;
  if (!sylTrim && isHoldOrMelismaToken(step.note || '')) return false;
  return true;
}

function cleanSingleVoiceText(step: VoiceStepData, fallback: 'P' | 'C'): string {
  const sylTrim = (step.syl || '').trim();
  const noteTrim = (step.note || '').trim();
  let raw = sylTrim && !isHoldOrMelismaToken(sylTrim)
    ? sylTrim
    : (noteTrim && !isHoldOrMelismaToken(noteTrim) ? noteTrim : fallback);
  if (raw.endsWith('-')) raw = raw.slice(0, -1);
  const trimmed = raw.trim();
  return isHoldOrMelismaToken(trimmed) ? '' : trimmed;
}

export function resolveVoicePastilleLabels(
  pStep: VoiceStepData,
  cStep: VoiceStepData
): ResolvedVoiceLabels | null {
  const showPux = isDrawableVoiceAttack(pStep);
  const showCoro = isDrawableVoiceAttack(cStep);
  if (!showPux && !showCoro) return null;

  if (showPux && showCoro) {
    const pText = cleanSingleVoiceText(pStep, 'P');
    const cText = cleanSingleVoiceText(cStep, 'C');
    const isUnison = pText.toLowerCase() === cText.toLowerCase();
    return {
      mode: 'split',
      pText,
      cText,
      isUnison,
      centerText: isUnison ? pText : '',
    };
  }

  if (showPux) {
    const pText = cleanSingleVoiceText(pStep, 'P');
    return { mode: 'puxador', pText, cText: '', isUnison: true, centerText: pText };
  }

  const cText = cleanSingleVoiceText(cStep, 'C');
  return { mode: 'coro', pText: '', cText, isUnison: true, centerText: cText };
}
