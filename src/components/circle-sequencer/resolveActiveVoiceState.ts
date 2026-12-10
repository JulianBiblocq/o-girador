/**
 * resolveActiveVoiceState.ts — Résolveur unifié Letra (Centre Roda, Panneau latéral & Tiroir mobile) :
 * - Consomme l'horloge visuelle continue (`measureIdx`, `playheadRatio`, `isPreRollNow`, `isPlayheadActive`).
 * - Combine `puxador` et `coro` en mode exclusif ou simultané (`both`).
 */
import type { TrackGroup, Pattern } from '../../types';
import { instrumentsConfig } from '../../data';
import { resolveActiveBeatResolutions } from '../../utils/rodaTimeSigGeometry';
import { resolveSingleVoiceRole, type VoiceRoleResolvedState } from './voiceRoleStateResolver';

export type { VoiceRoleResolvedState };

export interface ActiveVoiceState {
  activePattern: Pattern | null | undefined;
  activeRole: 'puxador' | 'coro' | 'both' | 'baque' | 'none';
  isAnacrusis: boolean;
  currentStep: number;
  localStep: number;
  totalSteps: number;
  measureIdx: number;
  puxador: VoiceRoleResolvedState | null;
  coro: VoiceRoleResolvedState | null;
}

export interface VoiceCursorInput {
  measureIdx?: number;
  playheadRatio?: number;
  isPreRollNow?: boolean;
  isPlayheadActive?: boolean;
  preRollVoiceRatio?: number;
  step?: number;
  measure?: number;
  maxTicks?: number;
  ratio?: number;
  isPreRoll?: boolean;
}

function resolveTimeSigAt(
  measureIdx: number,
  timeSig?: string,
  measureTimeSigs?: Record<number, string> | string[]
): string {
  const local = measureTimeSigs
    ? (Array.isArray(measureTimeSigs) ? measureTimeSigs[measureIdx] : measureTimeSigs[measureIdx])
    : undefined;
  return local || timeSig || '4/4';
}

function findVoiceTracks(rawTracks: TrackGroup[]): { puxTrack?: TrackGroup; coroTrack?: TrackGroup } {
  let puxTrack = rawTracks.find((t) => {
    const inst = instrumentsConfig[t.instrumentIdx];
    return (
      inst?.id === 'puxador' ||
      String(t.id) === 'puxador' ||
      (t as any).name === 'puxador' ||
      t.customName?.toLowerCase() === 'puxador'
    );
  });
  const coroTrack = rawTracks.find((t) => {
    const inst = instrumentsConfig[t.instrumentIdx];
    return (
      inst?.id === 'coro' ||
      String(t.id) === 'coro' ||
      (t as any).name === 'coro' ||
      t.customName?.toLowerCase() === 'coro'
    );
  });
  if (!puxTrack && !coroTrack) {
    puxTrack = rawTracks.find((t) => {
      const inst = instrumentsConfig[t.instrumentIdx];
      if (inst?.type === 'voice') return true;
      return t.patterns?.some((p) => p.lyrics && p.lyrics.some((l) => l && l.trim() && l.trim() !== '-'));
    });
  }
  return { puxTrack, coroTrack };
}

export function resolveActiveVoiceState(
  live: VoiceCursorInput,
  rawTracks: TrackGroup[],
  totalMeasures: number,
  isLoopRegionActive?: boolean,
  loopStartMeasure?: number | null,
  loopEndMeasure?: number | null,
  soloPlayId?: number | null,
  timeSig?: string,
  measureTimeSigs?: Record<number, string> | string[]
): ActiveVoiceState {
  const totalM = Math.max(1, totalMeasures || 1);
  const isPreRollNow = Boolean(live.isPreRollNow ?? live.isPreRoll);
  const isPlayheadActive = live.isPlayheadActive !== undefined
    ? Boolean(live.isPlayheadActive)
    : Boolean((live.step !== undefined && live.step >= 0) || isPreRollNow);

  const rawMeasure = live.measureIdx !== undefined
    ? live.measureIdx
    : (isPlayheadActive && live.measure !== undefined ? live.measure : (live.measure ?? 0));
  const measureIdx = Math.max(0, Math.min(rawMeasure, totalM - 1));

  const playheadRatio = live.playheadRatio !== undefined
    ? live.playheadRatio
    : (live.ratio !== undefined && Number.isFinite(live.ratio)
      ? live.ratio
      : (live.step !== undefined && live.step >= 0 && (live.maxTicks ?? 0) > 0
        ? live.step / (live.maxTicks || 1)
        : -1));
  const preRollVoiceRatio = live.preRollVoiceRatio !== undefined ? live.preRollVoiceRatio : playheadRatio;

  const effectiveTimeSig = resolveTimeSigAt(measureIdx, timeSig, measureTimeSigs);
  const { puxTrack, coroTrack } = findVoiceTracks(rawTracks);
  const hasTimelineVocalAssignments = Boolean(
    puxTrack?.patterns?.some((p) => p.measureAssignments?.some(Boolean)) ||
    coroTrack?.patterns?.some((p) => p.measureAssignments?.some(Boolean))
  );

  const isSolo = soloPlayId !== undefined && soloPlayId !== null;
  const nextMeasureIdx = isSolo
    ? measureIdx
    : (isLoopRegionActive && loopEndMeasure !== null && loopEndMeasure !== undefined && measureIdx === loopEndMeasure
      ? (loopStartMeasure ?? 0)
      : (measureIdx + 1) % totalM);

  let prevMeasureIdx: number | null = null;
  if (isSolo) {
    prevMeasureIdx = measureIdx;
  } else if (isLoopRegionActive && loopStartMeasure !== null && loopStartMeasure !== undefined && measureIdx === loopStartMeasure) {
    prevMeasureIdx = loopEndMeasure !== null && loopEndMeasure !== undefined ? loopEndMeasure : totalM - 1;
  } else if (measureIdx > 0) {
    prevMeasureIdx = measureIdx - 1;
  } else if (totalM > 1) {
    prevMeasureIdx = totalM - 1;
  }

  const shared = {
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
  };
  const puxador = resolveSingleVoiceRole({ ...shared, role: 'puxador', track: puxTrack });
  const coro = resolveSingleVoiceRole({ ...shared, role: 'coro', track: coroTrack });
  const fallbackSteps = resolveActiveBeatResolutions(effectiveTimeSig, puxador?.pattern || coro?.pattern)
    .reduce((a, b) => a + b, 0);

  if (puxador && coro) {
    const bothActive = puxador.isActiveNow && coro.isActiveNow;
    const neitherActive = !puxador.isActiveNow && !coro.isActiveNow;
    if (bothActive || neitherActive) {
      return {
        activePattern: puxador.pattern,
        activeRole: 'both',
        isAnacrusis: puxador.isAnacrusis && coro.isAnacrusis,
        currentStep: puxador.globalStep,
        localStep: puxador.localStep,
        totalSteps: puxador.cellsPerMeasure,
        measureIdx,
        puxador,
        coro,
      };
    }
    const primary = puxador.isActiveNow ? puxador : coro;
    return {
      activePattern: primary.pattern,
      activeRole: primary.role,
      isAnacrusis: primary.isAnacrusis,
      currentStep: primary.globalStep,
      localStep: primary.localStep,
      totalSteps: primary.cellsPerMeasure,
      measureIdx,
      puxador,
      coro,
    };
  }

  const single = puxador || coro;
  if (single) {
    return {
      activePattern: single.pattern,
      activeRole: single.role,
      isAnacrusis: single.isAnacrusis,
      currentStep: single.globalStep,
      localStep: single.localStep,
      totalSteps: single.cellsPerMeasure,
      measureIdx,
      puxador,
      coro,
    };
  }

  return {
    activePattern: null,
    activeRole: hasTimelineVocalAssignments && !isPreRollNow ? 'baque' : 'none',
    isAnacrusis: false,
    currentStep: 0,
    localStep: 0,
    totalSteps: fallbackSteps,
    measureIdx,
    puxador: null,
    coro: null,
  };
}
