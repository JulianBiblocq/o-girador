import type { Pattern } from '../../types';

const isStepValActive = (val: any) =>
  val !== 0 && val !== '0' && val !== '' && val !== undefined && val !== null && val !== '-';

const sanitizeStepNote = (rawNote: string, rawSyl: string, ignorePitch?: boolean): string => {
  const n = (rawNote || '').trim();
  const s = (rawSyl || '').trim();
  if (!ignorePitch) return n;
  return (n === '───' || n === '-' || s === '───') ? '───' : '';
};

export interface SeparateVoiceMultiMeasureOpts {
  puxStepOffset?: number;
  coroStepOffset?: number;
  nextPuxIsBlockStart?: boolean;
  nextCoroIsBlockStart?: boolean;
  prevPuxIsBlockEnd?: boolean;
  prevCoroIsBlockEnd?: boolean;
}

export function extractSeparateVoiceStep(
  i: number,
  _effectiveStepCount: number,
  puxPattern: Pattern | null,
  coroPattern: Pattern | null,
  nextPuxPattern: Pattern | null,
  nextCoroPattern: Pattern | null,
  puxPlayingSteps: any,
  coroPlayingSteps: any,
  soloPlayId: number | null | undefined,
  prevPuxPattern: Pattern | null = null,
  prevCoroPattern: Pattern | null = null,
  _currentStep: number = -1,
  stepsInFirstBeat: number = 4,
  _stepsInLastBeat: number = 4,
  multiMeasureOpts?: SeparateVoiceMultiMeasureOpts
): {
  pActive: boolean;
  pNote: string;
  pSyl: string;
  pAnacrusis: boolean;
  cActive: boolean;
  cNote: string;
  cSyl: string;
  cAnacrusis: boolean;
} {
  let pActive = false;
  let pNote = '';
  let pSyl = '';
  let pAnacrusis = false;
  let cActive = false;
  let cNote = '';
  let cSyl = '';
  let cAnacrusis = false;

  const puxOffset = multiMeasureOpts?.puxStepOffset ?? 0;
  const coroOffset = multiMeasureOpts?.coroStepOffset ?? 0;
  const nextPuxIsBlockStart = multiMeasureOpts?.nextPuxIsBlockStart ?? Boolean(nextPuxPattern);
  const nextCoroIsBlockStart = multiMeasureOpts?.nextCoroIsBlockStart ?? Boolean(nextCoroPattern);
  const prevPuxIsBlockEnd = multiMeasureOpts?.prevPuxIsBlockEnd ?? Boolean(prevPuxPattern);
  const prevCoroIsBlockEnd = multiMeasureOpts?.prevCoroIsBlockEnd ?? Boolean(prevCoroPattern);

  const puxIdx = puxOffset + i;
  const coroIdx = coroOffset + i;

  if (puxPattern && puxPlayingSteps && isStepValActive(puxPlayingSteps[puxIdx])) {
    pActive = true;
    pSyl = (puxPattern.lyrics?.[puxIdx] || '').trim();
    pNote = sanitizeStepNote(puxPattern.notes?.[puxIdx] || '', pSyl, puxPattern.ignoreMelodyPitch);
  }
  if (coroPattern && coroPlayingSteps && isStepValActive(coroPlayingSteps[coroIdx])) {
    cActive = true;
    cSyl = (coroPattern.lyrics?.[coroIdx] || '').trim();
    cNote = sanitizeStepNote(coroPattern.notes?.[coroIdx] || '', cSyl, coroPattern.ignoreMelodyPitch);
  }

  const isSolo = soloPlayId !== undefined && soloPlayId !== null;
  const beatOneSpan = Math.max(1, stepsInFirstBeat);

  if (i < beatOneSpan) {
    if (!pActive) {
      const pTailPat = isSolo
        ? (isStepValActive(puxPattern?.tailActiveSteps?.[i]) ? puxPattern : null)
        : (prevPuxIsBlockEnd && isStepValActive(prevPuxPattern?.tailActiveSteps?.[i]) ? prevPuxPattern : null);
      if (pTailPat) {
        pActive = true;
        pSyl = (pTailPat.tailLyrics?.[i] || '').trim();
        pNote = sanitizeStepNote(pTailPat.tailNotes?.[i] || '', pSyl, pTailPat.ignoreMelodyPitch);
      }
    }
    if (!cActive) {
      const cTailPat = isSolo
        ? (isStepValActive(coroPattern?.tailActiveSteps?.[i]) ? coroPattern : null)
        : (prevCoroIsBlockEnd && isStepValActive(prevCoroPattern?.tailActiveSteps?.[i]) ? prevCoroPattern : null);
      if (cTailPat) {
        cActive = true;
        cSyl = (cTailPat.tailLyrics?.[i] || '').trim();
        cNote = sanitizeStepNote(cTailPat.tailNotes?.[i] || '', cSyl, cTailPat.ignoreMelodyPitch);
      }
    }
  }

  if (isSolo) {
    if (!pActive && isStepValActive(puxPattern?.preRollActiveSteps?.[i])) {
      pActive = true;
      pSyl = (puxPattern?.preRollLyrics?.[i] || '').trim();
      pNote = sanitizeStepNote(puxPattern?.preRollNotes?.[i] || '', pSyl, puxPattern?.ignoreMelodyPitch);
      pAnacrusis = true;
    }
    if (!cActive && isStepValActive(coroPattern?.preRollActiveSteps?.[i])) {
      cActive = true;
      cSyl = (coroPattern?.preRollLyrics?.[i] || '').trim();
      cNote = sanitizeStepNote(coroPattern?.preRollNotes?.[i] || '', cSyl, coroPattern?.ignoreMelodyPitch);
      cAnacrusis = true;
    }
  } else if (i >= beatOneSpan) {
    if (!pActive && nextPuxIsBlockStart && isStepValActive(nextPuxPattern?.preRollActiveSteps?.[i])) {
      pActive = true;
      pSyl = (nextPuxPattern?.preRollLyrics?.[i] || '').trim();
      pNote = sanitizeStepNote(nextPuxPattern?.preRollNotes?.[i] || '', pSyl, nextPuxPattern?.ignoreMelodyPitch);
      pAnacrusis = true;
    }
    if (!cActive && nextCoroIsBlockStart && isStepValActive(nextCoroPattern?.preRollActiveSteps?.[i])) {
      cActive = true;
      cSyl = (nextCoroPattern?.preRollLyrics?.[i] || '').trim();
      cNote = sanitizeStepNote(nextCoroPattern?.preRollNotes?.[i] || '', cSyl, nextCoroPattern?.ignoreMelodyPitch);
      cAnacrusis = true;
    }
  }

  return { pActive, pNote, pSyl, pAnacrusis, cActive, cNote, cSyl, cAnacrusis };
}
