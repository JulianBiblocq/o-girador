/**
 * toadaArrangement.ts
 * Logique pure d'arrangement, de résolution de suite vocale (refrains répétés)
 * et de délégation du déploiement Toada (< 180 L utiles).
 */
import { instrumentsConfig } from '../universes/maracatu/presets/instrumentsConfig';
import { isToadaBus } from '../stores/helpers/trackVisibilityHelpers';
import type { TrackGroup, ToadaConductorSlot } from '../types/store.types';
import {
  deployToadaCycleFromSlot,
  previewToadaDeploymentFromSlot,
  type DeployToadaCycleOptions,
  type DeployToadaCycleResult,
} from './vocal/toadaCycleDeployer';
import {
  evaluateVocalSpanTempoCompatibility,
  resolvePatternBlockStartMeasure,
} from './vocal/vocalTempoCompatibility';

export { deployToadaCycleFromSlot, previewToadaDeploymentFromSlot };
export type { DeployToadaCycleOptions, DeployToadaCycleResult };

export interface ToadaQuickDeployCandidate {
  slotIdx: number;
  label: string;
  deployMeasures: number;
  deployedSlotsCount: number;
  hasOverwriteConflict: boolean;
  stopsAtTempoBoundary: boolean;
  stoppedMeasureIdx: number | null;
}

export interface PendingToadaQuickDeploy {
  measureIdx: number;
  selectedSlotIdx: number;
  candidates: ToadaQuickDeployCandidate[];
}

export function buildToadaConductorSlots(
  rawSlots: any[] = [],
  rawPatterns: any[] = [],
  patIdMap: Map<string, number>
): ToadaConductorSlot[] {
  return rawSlots.map((s) => {
    const pPat = rawPatterns.find(
      (x: any) => s.puxadorPatternId !== undefined && s.puxadorPatternId !== null && String(x.id) === String(s.puxadorPatternId)
    );
    const cPat = rawPatterns.find(
      (x: any) => s.coroPatternId !== undefined && s.coroPatternId !== null && String(x.id) === String(s.coroPatternId)
    );
    const explicitAdv = Number(s.advanceMeasures || 0);
    const patMeasures = Math.max(pPat?.measuresCount || 0, cPat?.measuresCount || 0);
    const measuresCount = Math.max(
      1,
      Math.min(8, explicitAdv > 0 ? explicitAdv : Math.max(Number(s.measuresCount) || 0, patMeasures, 1))
    );
    const isSilenceSlot = Boolean(s.isSilenceSlot) || (!s.puxadorPatternId && !s.coroPatternId);
    return {
      puxadorPatternId: s.puxadorPatternId !== undefined && s.puxadorPatternId !== null
        ? (patIdMap.get(s.puxadorPatternId) ?? patIdMap.get(String(s.puxadorPatternId)))
        : undefined,
      coroPatternId: s.coroPatternId !== undefined && s.coroPatternId !== null
        ? (patIdMap.get(s.coroPatternId) ?? patIdMap.get(String(s.coroPatternId)))
        : undefined,
      measuresCount,
      advanceMeasures: measuresCount,
      isSilenceSlot,
    };
  });
}

export function deployToadaCycle(state: any, startMeasureIdx: number): Partial<any> {
  return deployToadaCycleFromSlot(state, 0, startMeasureIdx).statePatch;
}

function getAssignedPatternAt(track: TrackGroup | undefined, mIdx: number): number | null {
  if (!track || mIdx < 0) return null;
  const found = track.patterns?.find((p) => Boolean(p.measureAssignments?.[mIdx]));
  return found ? found.id : null;
}

function matchesPreviousSlotContext(
  prevSlot: ToadaConductorSlot,
  prevMeasureIdx: number,
  puxTrack: TrackGroup | undefined,
  coroTrack: TrackGroup | undefined
): 'non-silence' | 'silence' | null {
  if (prevMeasureIdx < 0) return null;
  const prevPux = getAssignedPatternAt(puxTrack, prevMeasureIdx);
  const prevCoro = getAssignedPatternAt(coroTrack, prevMeasureIdx);

  if (prevSlot.isSilenceSlot) {
    return prevPux === null && prevCoro === null ? 'silence' : null;
  }
  const hasAnyExpected = prevSlot.puxadorPatternId !== undefined || prevSlot.coroPatternId !== undefined;
  if (!hasAnyExpected) return null;
  const puxOk = prevSlot.puxadorPatternId === undefined || prevPux === prevSlot.puxadorPatternId;
  const coroOk = prevSlot.coroPatternId === undefined || prevCoro === prevSlot.coroPatternId;
  return puxOk && coroOk ? 'non-silence' : null;
}

function hasBoundedDeployConflict(
  puxTrack: TrackGroup | undefined,
  coroTrack: TrackGroup | undefined,
  slot: ToadaConductorSlot,
  measureIdx: number,
  currentSpan: number,
  deployMeasures: number,
  totalMeasures: number
): boolean {
  const maxCheck = Math.min(totalMeasures, measureIdx + deployMeasures);
  for (let m = measureIdx + currentSpan; m < maxCheck; m++) {
    if (getAssignedPatternAt(puxTrack, m) !== null) return true;
    if (getAssignedPatternAt(coroTrack, m) !== null) return true;
  }
  const endCur = Math.min(totalMeasures, measureIdx + currentSpan);
  for (let m = measureIdx; m < endCur; m++) {
    const curPux = getAssignedPatternAt(puxTrack, m);
    const curCoro = getAssignedPatternAt(coroTrack, m);
    if (curPux !== null && slot.puxadorPatternId !== curPux) return true;
    if (curCoro !== null && slot.coroPatternId !== curCoro) return true;
  }
  return false;
}

/**
 * Résout tous les créneaux candidats (`slots[k..fin]`) pour une phrase placée en `measureIdx`
 * sur Puxador, Coro ou le bus Toada, avec désambiguïsation contextuelle des refrains répétés.
 */
export function resolveToadaCandidatesForPlacement(
  state: any,
  trackId: number,
  patternId: number,
  measureIdx: number
): PendingToadaQuickDeploy | null {
  if (!state) return null;
  const slots: ToadaConductorSlot[] = state.toadaConductorSlots || [];
  if (slots.length === 0 || measureIdx < 0) return null;

  const tracks: TrackGroup[] = state.tracks || [];
  const clickedTrack = tracks.find((t) => t.id === trackId);
  if (!clickedTrack) return null;

  const puxTrack = tracks.find((t) => instrumentsConfig[t.instrumentIdx]?.id === 'puxador');
  const coroTrack = tracks.find((t) => instrumentsConfig[t.instrumentIdx]?.id === 'coro');
  const isToada = isToadaBus(clickedTrack);
  const isPux = Boolean(puxTrack && clickedTrack.id === puxTrack.id);
  const isCoro = Boolean(coroTrack && clickedTrack.id === coroTrack.id);
  if (!isToada && !isPux && !isCoro) return null;

  const placedPat =
    puxTrack?.patterns.find((p) => p.id === patternId) ||
    coroTrack?.patterns.find((p) => p.id === patternId);
  if (!placedPat) return null;

  const blockStartM = resolvePatternBlockStartMeasure(placedPat, measureIdx);
  if (
    evaluateVocalSpanTempoCompatibility(
      placedPat,
      blockStartM,
      state.measureBpms,
      state.bpm,
      state.metadata?.officialBpm
    ).isIncompatible
  ) {
    return null;
  }

  const totalM = Math.max(1, state.totalMeasures || 8);
  const candidates: ToadaQuickDeployCandidate[] = [];

  for (let k = 0; k < slots.length; k++) {
    const s = slots[k];
    if (s.isSilenceSlot) continue;
    const matchesRole = isToada
      ? s.puxadorPatternId === patternId || s.coroPatternId === patternId
      : isPux
        ? s.puxadorPatternId === patternId
        : s.coroPatternId === patternId;
    if (!matchesRole) continue;

    const missingPux = s.puxadorPatternId !== undefined && getAssignedPatternAt(puxTrack, measureIdx) !== s.puxadorPatternId;
    const missingCoro = s.coroPatternId !== undefined && getAssignedPatternAt(coroTrack, measureIdx) !== s.coroPatternId;
    const hasMissingCounterRole = missingPux || missingCoro;
    const hasSuiteAfter = k < slots.length - 1;
    if (!hasSuiteAfter && !hasMissingCounterRole) continue;

    const preview = previewToadaDeploymentFromSlot(state, k, measureIdx);
    if (preview.deployedSlotsCount === 0) continue;
    if (preview.deployedSlotsCount === 1 && !hasMissingCounterRole) continue;

    const currentSpan = Math.max(1, s.advanceMeasures || s.measuresCount || 1);
    const hasOverwriteConflict = hasBoundedDeployConflict(
      puxTrack, coroTrack, s, measureIdx, currentSpan, preview.deployedMeasures, totalM
    );

    candidates.push({
      slotIdx: k,
      label: `#${k + 1} (${preview.deployedMeasures}M)`,
      deployMeasures: preview.deployedMeasures,
      deployedSlotsCount: preview.deployedSlotsCount,
      hasOverwriteConflict,
      stopsAtTempoBoundary: preview.stoppedAtTempoBoundary,
      stoppedMeasureIdx: preview.stoppedMeasureIdx,
    });
  }

  if (candidates.length === 0) return null;

  let selectedSlotIdx = candidates[0].slotIdx;
  if (candidates.length > 1) {
    let bestRank = 0;
    for (const c of candidates) {
      if (c.slotIdx === 0) continue;
      const prevSlot = slots[c.slotIdx - 1];
      const prevSpan = Math.max(1, prevSlot.advanceMeasures || prevSlot.measuresCount || 1);
      const matchType = matchesPreviousSlotContext(prevSlot, measureIdx - prevSpan, puxTrack, coroTrack);
      const rank = matchType === 'non-silence' ? 2 : matchType === 'silence' ? 1 : 0;
      if (rank > bestRank) {
        bestRank = rank;
        selectedSlotIdx = c.slotIdx;
      }
    }
  }

  return { measureIdx, selectedSlotIdx, candidates };
}

export function checkAndTriggerToadaQuickPrompt(
  store: any,
  trackId: number,
  patternId: number,
  measureIdx: number
): void {
  if (!store) return;
  const pending = resolveToadaCandidatesForPlacement(store, trackId, patternId, measureIdx);
  store.setPendingToadaQuickDeploy(pending);
}
