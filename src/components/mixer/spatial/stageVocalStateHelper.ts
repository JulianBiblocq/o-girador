/**
 * stageVocalStateHelper.ts — Filtrage des ancres scéniques fixes (Apito, Puxador, Coro, Toada)
 * et résolution de l'état d'audibilité vocale pour « La Place » 140° (< 80 lignes).
 */
import { instrumentsConfig } from '../../../data';
import { getAncestorChainBottomUp } from '../../../stores/helpers/trackHierarchyParentResolver';
import { getEffectiveMuteState } from '../../../stores/useSequencerStore';
import type { TrackGroup } from '../../../types';

export interface StageVocalState {
  hasPuxador: boolean;
  isPuxadorAudible: boolean;
  hasCoro: boolean;
  isCoroAudible: boolean;
}

const VOCAL_STAGE_IDS = new Set(['puxador', 'coro', 'toada']);

export function isApitoTrack(track: TrackGroup | null | undefined): boolean {
  if (!track || track.instrumentIdx === undefined) return false;
  const inst = instrumentsConfig[track.instrumentIdx];
  return Boolean(inst && (inst.id || '').toLowerCase() === 'apito');
}

export function isVocalStageTrack(track: TrackGroup | null | undefined): boolean {
  if (!track) return false;
  if ((track as { isToadaBus?: boolean }).isToadaBus) return true;
  if (track.instrumentIdx === undefined) return false;
  const inst = instrumentsConfig[track.instrumentIdx];
  if (!inst) return false;
  const idLower = (inst.id || '').toLowerCase();
  return inst.type === 'voice' || VOCAL_STAGE_IDS.has(idLower);
}

export function isExcludedFromStagePawns(track: TrackGroup | null | undefined): boolean {
  return isApitoTrack(track) || isVocalStageTrack(track);
}

function isVocalTrackAudible(tracks: TrackGroup[], track: TrackGroup): boolean {
  if (track.isMute === true) return false;
  const ancestors = getAncestorChainBottomUp(tracks, track.id);
  if (ancestors.some((a) => a.isMute === true)) return false;
  if (!getEffectiveMuteState(tracks, track.id)) return true;
  return ancestors.some((a) => a.isSolo === true && a.isMute !== true);
}

export function resolveStageVocalState(tracks: readonly TrackGroup[]): StageVocalState {
  const mutTracks = tracks as TrackGroup[];
  const puxTracks: TrackGroup[] = [];
  const coroTracks: TrackGroup[] = [];

  for (const t of tracks) {
    if (!t || t.isBusFolder || t.isLinkFolder || t.instrumentIdx === undefined) continue;
    const inst = instrumentsConfig[t.instrumentIdx];
    if (!inst) continue;
    const idLower = (inst.id || '').toLowerCase();
    const nameLower = (t.customName || '').trim().toLowerCase();
    if (idLower === 'puxador' || (inst.type === 'voice' && nameLower === 'puxador')) {
      puxTracks.push(t);
    } else if (idLower === 'coro' || (inst.type === 'voice' && nameLower === 'coro')) {
      coroTracks.push(t);
    }
  }

  return {
    hasPuxador: puxTracks.length > 0,
    isPuxadorAudible: puxTracks.some((t) => isVocalTrackAudible(mutTracks, t)),
    hasCoro: coroTracks.length > 0,
    isCoroAudible: coroTracks.some((t) => isVocalTrackAudible(mutTracks, t)),
  };
}
