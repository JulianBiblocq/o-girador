/**
 * voiceRoleStateResolver.ts — Résolution indépendante par voix (`puxador` ou `coro`)
 * pour la vue Letra : précompte, chute `+1T`, anacrouse `M-1` et corps multi-mesures (32 pas).
 */
import type { Pattern, TrackGroup } from '../../types';
import { resolveActiveBeatResolutions } from '../../utils/rodaTimeSigGeometry';
import { getPhysicalStepFromRatio, resolvePatternForMeasure } from './measurePatternHelpers';
import { resolveVoiceMeasureWindowMeta } from './voiceMultiMeasureHelpers';

export interface VoiceRoleResolvedState {
  role: 'puxador' | 'coro';
  pattern: Pattern;
  source: 'preRoll' | 'main' | 'tail' | 'anacrusis';
  localStep: number;
  globalStep: number;
  stepOffset: number;
  cellsPerMeasure: number;
  isActiveNow: boolean;
  isAnacrusis: boolean;
}

export interface SingleVoiceResolveParams {
  role: 'puxador' | 'coro';
  track: TrackGroup | undefined;
  measureIdx: number;
  nextMeasureIdx: number;
  prevMeasureIdx: number | null;
  effectiveTimeSig: string;
  playheadRatio: number;
  preRollVoiceRatio: number;
  isPreRollNow: boolean;
  isPlayheadActive: boolean;
  hasTimelineVocalAssignments: boolean;
  soloPlayId: number | null | undefined;
}

function isStepValActive(val: unknown): boolean {
  return val !== undefined && val !== null && val !== 0 && val !== '0' && val !== '' && val !== '-';
}

function hasAnyActive(arr: readonly unknown[] | undefined, start = 0, end?: number): boolean {
  if (!Array.isArray(arr) || arr.length === 0) return false;
  const hi = Math.min(arr.length, end ?? arr.length);
  for (let i = Math.max(0, start); i < hi; i++) {
    if (isStepValActive(arr[i])) return true;
  }
  return false;
}

export function resolveSingleVoiceRole(params: SingleVoiceResolveParams): VoiceRoleResolvedState | null {
  const {
    role,
    track,
    measureIdx,
    nextMeasureIdx,
    prevMeasureIdx,
    effectiveTimeSig,
    playheadRatio,
    preRollVoiceRatio,
    isPreRollNow,
    isPlayheadActive,
    hasTimelineVocalAssignments,
    soloPlayId,
  } = params;
  if (!track) return null;

  const currPattern =
    resolvePatternForMeasure(track, measureIdx, soloPlayId) ||
    (!hasTimelineVocalAssignments ? (track.patterns?.[0] || null) : null);
  const nextPattern = resolvePatternForMeasure(track, nextMeasureIdx, soloPlayId);
  const prevPattern = prevMeasureIdx !== null ? resolvePatternForMeasure(track, prevMeasureIdx, soloPlayId) : null;

  const beatRes = resolveActiveBeatResolutions(effectiveTimeSig, currPattern || nextPattern || prevPattern);
  const cellsPerMeasure = Math.max(1, beatRes.reduce((acc, v) => acc + v, 0));
  const beatsCount = Math.max(1, beatRes.length);
  const stepsInFirstBeat = Math.max(1, beatRes[0] || 4);

  const ratioForStep = isPreRollNow ? preRollVoiceRatio : playheadRatio;
  const localStep = isPreRollNow
    ? (ratioForStep >= 0 ? getPhysicalStepFromRatio(ratioForStep, currPattern, cellsPerMeasure, beatsCount, beatRes) : -1)
    : (isPlayheadActive && ratioForStep >= 0
      ? getPhysicalStepFromRatio(ratioForStep, currPattern, cellsPerMeasure, beatsCount, beatRes)
      : 0);

  const { stepOffset, nextIsBlockStart, prevIsBlockEnd } = resolveVoiceMeasureWindowMeta({
    track,
    currPattern,
    nextPattern,
    prevPattern,
    measureIdx,
    nextMeasureIdx,
    prevMeasureIdx,
    effectiveStepCount: cellsPerMeasure,
    soloPlayId,
  });

  if (isPreRollNow) {
    if (currPattern && stepOffset === 0 && hasAnyActive(currPattern.preRollActiveSteps)) {
      const preLen = currPattern.preRollActiveSteps!.length || cellsPerMeasure;
      const isActiveNow = localStep >= 0 && isStepValActive(currPattern.preRollActiveSteps![localStep]);
      const globalStep = localStep >= 0 ? localStep - preLen : -preLen - 1;
      return {
        role,
        pattern: currPattern,
        source: 'preRoll',
        localStep,
        globalStep,
        stepOffset: 0,
        cellsPerMeasure,
        isActiveNow,
        isAnacrusis: true,
      };
    }
    return null;
  }

  const safeLocal = Math.max(0, localStep);
  const currGlobalStep = stepOffset + safeLocal;
  const currActiveNow = Boolean(currPattern && isStepValActive(currPattern.activeSteps?.[currGlobalStep]));

  if (
    safeLocal < stepsInFirstBeat &&
    prevIsBlockEnd &&
    prevPattern &&
    !currActiveNow &&
    isStepValActive(prevPattern.tailActiveSteps?.[safeLocal])
  ) {
    const prevMainLen = prevPattern.steps || cellsPerMeasure;
    return {
      role,
      pattern: prevPattern,
      source: 'tail',
      localStep: safeLocal,
      globalStep: prevMainLen + safeLocal,
      stepOffset: 0,
      cellsPerMeasure,
      isActiveNow: true,
      isAnacrusis: false,
    };
  }

  if (nextIsBlockStart && nextPattern && hasAnyActive(nextPattern.preRollActiveSteps) && !currActiveNow) {
    const preArr = nextPattern.preRollActiveSteps!;
    const preLen = preArr.length || cellsPerMeasure;
    const nextPreActiveNow = isStepValActive(preArr[safeLocal]);
    const hasRemainingMain = Boolean(
      currPattern && hasAnyActive(currPattern.activeSteps, currGlobalStep, stepOffset + cellsPerMeasure)
    );
    const hasStartedAnac = hasAnyActive(preArr, 0, safeLocal + 1);
    const hasLaterAnac = hasAnyActive(preArr, safeLocal + 1, preLen);
    if (nextPreActiveNow || (!hasRemainingMain && safeLocal >= stepsInFirstBeat && hasStartedAnac && hasLaterAnac)) {
      return {
        role,
        pattern: nextPattern,
        source: 'anacrusis',
        localStep: safeLocal,
        globalStep: safeLocal - preLen,
        stepOffset: 0,
        cellsPerMeasure,
        isActiveNow: nextPreActiveNow,
        isAnacrusis: true,
      };
    }
  }

  const hasSubMeasureContent = Boolean(
    currPattern && (
      hasAnyActive(currPattern.activeSteps, stepOffset, stepOffset + cellsPerMeasure) ||
      currPattern.hasVocalAudio ||
      currPattern.vocalClip
    )
  );
  if (currPattern && hasSubMeasureContent) {
    return {
      role,
      pattern: currPattern,
      source: 'main',
      localStep: safeLocal,
      globalStep: currGlobalStep,
      stepOffset,
      cellsPerMeasure,
      isActiveNow: isPlayheadActive && currActiveNow,
      isAnacrusis: false,
    };
  }

  return null;
}
