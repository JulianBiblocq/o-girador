/**
 * toadaCycleDeployer.ts
 * Déploiement partiel ou complet d'un tour vocal Toada (`slots[k..fin]`),
 * respectant les motifs multi-mesures, la cohabitation Puxador/Coro, les silences
 * et l'arrêt automatique devant une frontière de tempo > 30 % (< 160 L utiles).
 */
import { instrumentsConfig } from '../../universes/maracatu/presets/instrumentsConfig';
import type { Pattern, ToadaConductorSlot, TrackGroup } from '../../types/store.types';
import {
  evaluateVocalSpanTempoCompatibility,
  evaluateVocalTempoCompatibility,
  resolveEffectiveMeasureBpm,
} from './vocalTempoCompatibility';

export interface DeployToadaCycleOptions {
  ignoreTempoGuard?: boolean;
}

export interface RetainedToadaSlot {
  slot: ToadaConductorSlot;
  startM: number;
  span: number;
}

export interface ToadaDeploySummary {
  deployedSlotsCount: number;
  deployedMeasures: number;
  stoppedAtTempoBoundary: boolean;
  stoppedMeasureIdx: number | null;
}

export interface PreviewToadaDeployResult extends ToadaDeploySummary {
  retainedSlots: RetainedToadaSlot[];
}

export interface DeployToadaCycleResult extends ToadaDeploySummary {
  statePatch: Partial<any>;
}

const EMPTY_PREVIEW: PreviewToadaDeployResult = {
  deployedSlotsCount: 0,
  deployedMeasures: 0,
  stoppedAtTempoBoundary: false,
  stoppedMeasureIdx: null,
  retainedSlots: [],
};

function findVocalTracks(tracks: TrackGroup[]) {
  return {
    puxTrack: tracks.find((t) => instrumentsConfig[t.instrumentIdx]?.id === 'puxador'),
    coroTrack: tracks.find((t) => instrumentsConfig[t.instrumentIdx]?.id === 'coro'),
  };
}

function findPatternById(track: TrackGroup | undefined, patternId: number | undefined): Pattern | undefined {
  if (!track || patternId === undefined || patternId === null) return undefined;
  return track.patterns?.find((p) => p.id === patternId);
}

/**
 * Évalue à blanc les créneaux déployables à partir de `startSlotIdx` dès `targetMeasureIdx`
 * sans modifier le store, afin de détecter conflits bornés et frontières de tempo > 30 %.
 */
export function previewToadaDeploymentFromSlot(
  state: any,
  startSlotIdx: number,
  targetMeasureIdx: number,
  options?: DeployToadaCycleOptions
): PreviewToadaDeployResult {
  const slots: ToadaConductorSlot[] = state?.toadaConductorSlots || [];
  if (!slots.length || startSlotIdx < 0 || startSlotIdx >= slots.length || targetMeasureIdx < 0) {
    return EMPTY_PREVIEW;
  }

  const tracks: TrackGroup[] = state.tracks || [];
  const { puxTrack, coroTrack } = findVocalTracks(tracks);
  if (!puxTrack && !coroTrack) return EMPTY_PREVIEW;

  const packFallbackBpm = state.metadata?.officialBpm ?? null;
  const rawMeasureBpms: number[] | undefined = state.measureBpms;
  const lastBpm =
    Array.isArray(rawMeasureBpms) && rawMeasureBpms.length > 0
      ? rawMeasureBpms[rawMeasureBpms.length - 1]
      : (state.bpm ?? 88);

  const retainedSlots: RetainedToadaSlot[] = [];
  let cursorM = targetMeasureIdx;
  let stoppedAtTempoBoundary = false;
  let stoppedMeasureIdx: number | null = null;

  for (let i = startSlotIdx; i < slots.length; i++) {
    const slot = slots[i];
    const span = Math.max(1, slot.advanceMeasures || slot.measuresCount || 1);

    if (!options?.ignoreTempoGuard && !slot.isSilenceSlot) {
      const puxPat = findPatternById(puxTrack, slot.puxadorPatternId);
      const coroPat = findPatternById(coroTrack, slot.coroPatternId);
      const isPatIncompatible = (pat: Pattern | undefined): boolean => {
        if (!pat) return false;
        if (evaluateVocalSpanTempoCompatibility(pat, cursorM, rawMeasureBpms, lastBpm, packFallbackBpm).isIncompatible) {
          return true;
        }
        for (let m = cursorM; m < cursorM + span; m++) {
          const effBpm = resolveEffectiveMeasureBpm(m, rawMeasureBpms, lastBpm);
          if (evaluateVocalTempoCompatibility(pat, effBpm, packFallbackBpm).isIncompatible) {
            return true;
          }
        }
        return false;
      };

      if (isPatIncompatible(puxPat) || isPatIncompatible(coroPat)) {
        stoppedAtTempoBoundary = true;
        stoppedMeasureIdx = cursorM;
        break;
      }
    }

    retainedSlots.push({ slot, startM: cursorM, span });
    cursorM += span;
  }

  return {
    deployedSlotsCount: retainedSlots.length,
    deployedMeasures: cursorM - targetMeasureIdx,
    stoppedAtTempoBoundary,
    stoppedMeasureIdx,
    retainedSlots,
  };
}

/**
 * Déploie les créneaux `slots[startSlotIdx..fin]` à partir de `targetMeasureIdx`
 * en préservant intactes les mesures avant `targetMeasureIdx` et après la plage écrite.
 */
export function deployToadaCycleFromSlot(
  state: any,
  startSlotIdx: number,
  targetMeasureIdx: number,
  options?: DeployToadaCycleOptions
): DeployToadaCycleResult {
  const { retainedSlots, ...summary } = previewToadaDeploymentFromSlot(
    state,
    startSlotIdx,
    targetMeasureIdx,
    options
  );
  if (retainedSlots.length === 0) {
    return { statePatch: {}, ...summary };
  }

  const tracks: TrackGroup[] = state.tracks || [];
  const { puxTrack, coroTrack } = findVocalTracks(tracks);
  const endMeasure = targetMeasureIdx + summary.deployedMeasures;
  const nextTotal = Math.max(state.totalMeasures || 8, endMeasure);

  const expand = <T>(arr: T[] | undefined, fill: T): T[] => {
    const copy = [...(arr || [])];
    while (copy.length < nextTotal) copy.push(fill);
    return copy;
  };

  const lastBpm = state.measureBpms?.[state.measureBpms.length - 1] ?? state.bpm ?? 100;
  const lastSig = state.measureTimeSigs?.[state.measureTimeSigs.length - 1] ?? state.timeSig ?? '4/4';
  const lastVol = state.measureVols?.[state.measureVols.length - 1] ?? 100;

  const nextTracks = tracks.map((t) => {
    const isPux = Boolean(puxTrack && t.id === puxTrack.id);
    const isCoro = Boolean(coroTrack && t.id === coroTrack.id);
    if (!isPux && !isCoro) {
      return {
        ...t,
        patterns: t.patterns.map((p) => ({
          ...p,
          measureAssignments: expand(p.measureAssignments, false),
        })),
      };
    }

    const resetPatterns = t.patterns.map((p) => {
      const assign = expand(p.measureAssignments, false);
      for (let m = targetMeasureIdx; m < endMeasure && m < nextTotal; m++) assign[m] = false;
      return { ...p, measureAssignments: assign };
    });

    for (const { slot, startM, span } of retainedSlots) {
      if (slot.isSilenceSlot) continue;
      const pat = findPatternById({ ...t, patterns: resetPatterns }, isPux ? slot.puxadorPatternId : slot.coroPatternId);
      if (!pat) continue;
      for (let m = startM; m < startM + span && m < nextTotal; m++) pat.measureAssignments[m] = true;
    }

    return { ...t, patterns: resetPatterns };
  });

  return {
    statePatch: {
      totalMeasures: nextTotal,
      tracks: nextTracks,
      measureBpms: expand(state.measureBpms, lastBpm),
      measureTimeSigs: expand(state.measureTimeSigs, lastSig),
      measureVols: expand(state.measureVols, lastVol),
      measureBpmTransitions: expand(state.measureBpmTransitions, 'immediate'),
      measureVolTransitions: expand(state.measureVolTransitions, 'immediate'),
      measureSignals: expand(state.measureSignals, null),
      tracksVersion: (state.tracksVersion || 0) + 1,
    },
    ...summary,
  };
}
