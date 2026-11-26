/**
 * prewarmXiloAtlasSync.ts — Pré-chauffage synchrone `< 5 ms` de `xiloTextureAtlas` `2048×2048` avant `Play` (< 95 L).
 * Parcourt l'ensemble des motifs & variations assignés du morceau pour éliminer 100 % des cold-misses aux changements de section.
 */
import { getVisualStrokeSymbol, instrumentsConfig, isDarkText } from '../../data';
import { isToadaBus } from '../../stores/useSequencerStore';
import { Pattern, TrackGroup } from '../../types';
import { computeRodaStepAngles, resolveActiveBeatResolutions } from '../../utils/rodaTimeSigGeometry';
import { getTrackRadius } from './circleGeometry';
import { formatStrokeSymbol } from './percussionSatelliteHelpers';
import { resolveStepPastilleData } from './resolveStepPastilleData';
import { isRodaDrawableTrack } from './sortTracksByRodaOrder';
import { getOrCreateXiloAtlasStamp } from './xiloTextureAtlas';

function prewarmSingleStepToken(
  rawState: any, isAccentVar: boolean, inst: any, track: TrackGroup, allTracks: TrackGroup[],
  isLeftHanded: boolean, dynamicScale: number, totalRings: number, tRad: number, stepCount: number, seenKeys: Set<string>
): void {
  if (!rawState || rawState === 0 || rawState === '0') return;
  const isRas = Array.isArray(rawState) && rawState.length === 2;
  const master = isRas ? rawState[0] : rawState;
  const mainKey = `${track.id}:${String(master)}:${stepCount}:${isAccentVar ? 1 : 0}`;
  if (!seenKeys.has(mainKey)) {
    seenKeys.add(mainKey);
    const pData = resolveStepPastilleData(master, [], inst, track, allTracks, instrumentsConfig, isLeftHanded, dynamicScale, totalRings, tRad, stepCount);
    if (pData.hasEvent) {
      getOrCreateXiloAtlasStamp(pData.leftFillColor, pData.leftTxtColor, pData.leftText, pData.radiusSize, dynamicScale, isAccentVar);
    }
  }
  if (isRas && rawState[1] && rawState[1] !== 0 && rawState[1] !== '0') {
    const sub = rawState[1], subKey = `sub:${inst.id}:${String(sub)}`;
    if (!seenKeys.has(subKey)) {
      seenKeys.add(subKey);
      const vis = getVisualStrokeSymbol(sub, isLeftHanded, inst.id);
      const prim = String(Array.isArray(vis) ? vis[0] : vis);
      const fill = (inst.colors && inst.colors[prim]) ? inst.colors[prim] : (inst.color || '#fff');
      const txtCol = isDarkText(inst.id, String(sub)) ? '#1a1a1a' : '#f4ecd8';
      getOrCreateXiloAtlasStamp(fill, txtCol, formatStrokeSymbol(inst.id, prim), 9 * dynamicScale, dynamicScale, prim === prim.toUpperCase());
    }
  }
}

export function prewarmXiloAtlasForSongSync(
  visibleTracks: TrackGroup[],
  rawTracks: TrackGroup[],
  isLeftHanded: boolean,
  defaultTimeSig = '4/4',
  measureTimeSigs?: Record<number, string> | string[]
): void {
  const rodaTracks = visibleTracks.filter(isRodaDrawableTrack), totalRings = rodaTracks.length;
  if (totalRings === 0) return;
  const dynamicScale = totalRings <= 2 ? 1.95 : 1 + ((10 - Math.min(totalRings, 10)) * 0.08);

  const uniqueSigs = new Set<string>([defaultTimeSig || '4/4']);
  if (measureTimeSigs) {
    const vals = Array.isArray(measureTimeSigs) ? measureTimeSigs : Object.values(measureTimeSigs);
    for (let i = 0; i < vals.length; i++) if (vals[i]) uniqueSigs.add(vals[i]);
  }
  const sigList = Array.from(uniqueSigs);
  const seenKeys = new Set<string>();

  for (let i = 0; i < totalRings; i++) {
    const track = rodaTracks[i], inst = instrumentsConfig[track.instrumentIdx];
    if (!inst || isToadaBus(track) || inst.type === 'voice') continue;
    const tRad = getTrackRadius(i, totalRings);
    const owner = track.linkedToTrackId && !track.isLinkMaster
      ? (rawTracks.find((t) => String(t.id) === String(track.linkedToTrackId)) || track)
      : track;
    const patterns: Pattern[] = owner.patterns || [];
    for (let p = 0; p < patterns.length; p++) {
      const pat = patterns[p];
      if (!pat) continue;
      for (let sIdx = 0; sIdx < sigList.length; sIdx++) {
        const sig = sigList[sIdx];
        const stepCount = computeRodaStepAngles(sig, resolveActiveBeatResolutions(sig, pat)).length;
        const steps = pat.activeSteps || [];
        for (let k = 0; k < steps.length; k++) {
          prewarmSingleStepToken(steps[k], false, inst, track, rawTracks, isLeftHanded, dynamicScale, totalRings, tRad, stepCount, seenKeys);
        }
        const vars = pat.variations || [];
        for (let v = 0; v < vars.length; v++) {
          const vSteps = vars[v]?.steps || [];
          for (let k = 0; k < vSteps.length; k++) {
            prewarmSingleStepToken(vSteps[k], true, inst, track, rawTracks, isLeftHanded, dynamicScale, totalRings, tRad, stepCount, seenKeys);
          }
        }
      }
    }
  }
}
