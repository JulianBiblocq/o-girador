/**
 * syncRodaHitAndHaloDom.ts — Pilotage GPU sans Canvas (`Draws/f = 0`) du Halo métronomique
 * et du léger pulse d'impact sous la Baguette sur `CircleHitAndHaloOverlay` (`z-[3]`, < 130 L).
 */
import React from 'react';
import { instrumentsConfig } from '../../data';
import { getLiveVariationRodaSnapshots } from '../../hooks/audio-sync/liveVariationLookaheadEngine';
import { getEffectiveMuteState, isToadaBus, useSequencerStore } from '../../stores/useSequencerStore';
import { useTransportStore } from '../../stores/useTransportStore';
import { TrackGroup } from '../../types';
import { getBeatsPerMeasure } from '../../utils/measureHelpers';
import { recordPerfDomWrite } from '../../utils/perfTelemetryHud';
import { computeRodaStepAngles, getRodaMeasureGeometry, resolveActiveBeatResolutions } from '../../utils/rodaTimeSigGeometry';
import { MAX_RODA_HIT_SLOTS } from './CircleHitAndHaloOverlay';
import { getTrackRadius } from './circleGeometry';
import { LivePlaybackState } from './circleSequencerTypes';
import { MetronomeHaloState } from './drawMetronomeHalo';
import { getPhysicalStepFromRatio, resolvePatternForMeasure } from './measurePatternHelpers';
import { resolveStepPastilleData } from './resolveStepPastilleData';
import { resolveCachedTrackStepsForMeasure } from './rodaTrackFrameCache';
import { isRodaDrawableTrack } from './sortTracksByRodaOrder';

const HALO_DURATION_MS = 200;
const DECAY_ARC_RAD = 0.42;

export interface RodaHitDomCache {
  haloVisible: boolean;
  haloBeatOne: boolean | null;
  slotVisible: boolean[];
  slotKey: string[];
}

export function createRodaHitDomCache(): RodaHitDomCache {
  return { haloVisible: false, haloBeatOne: null, slotVisible: Array(MAX_RODA_HIT_SLOTS).fill(false), slotKey: Array(MAX_RODA_HIT_SLOTS).fill('') };
}

export function syncRodaHitAndHaloDom(params: {
  haloGroupEl: SVGGElement | null; haloOuterEl: SVGCircleElement | null; haloInnerEl: SVGCircleElement | null;
  hitSlotEls: Array<SVGCircleElement | null>; cache: RodaHitDomCache; haloState: MetronomeHaloState;
  isCurrentlyPlaying: boolean; isPlayheadActive: boolean; isEco: boolean; isLeftHanded: boolean;
  live: LivePlaybackState; localTimeSig: string; playheadRatio: number;
  measureIdx: number; nextMeasureIdx: number; soloId: number | null; dynamicScale: number;
  visibleTracks: TrackGroup[]; rawTracks: TrackGroup[];
  activeVariationsRef?: React.MutableRefObject<{ [trackId: number]: any }>;
}): void {
  const { haloGroupEl, haloOuterEl, haloInnerEl, hitSlotEls, cache, haloState, isCurrentlyPlaying, isPlayheadActive, isEco, isLeftHanded, live, localTimeSig, playheadRatio, measureIdx, nextMeasureIdx, soloId, dynamicScale, visibleTracks, rawTracks, activeVariationsRef } = params;
  let domWrites = 0;

  // 1. Halo métronomique SVG (0 écriture DOM quand désactivé ou hors flash de 200 ms)
  const isMetroVis = useTransportStore.getState().isVisualMetronomeActive;
  if (haloGroupEl) {
    if (!isMetroVis || (!isCurrentlyPlaying && !live.isPreRoll)) {
      haloState.lastBeatKey = ''; haloState.flashStartTime = 0;
      if (cache.haloVisible) { haloGroupEl.style.display = 'none'; cache.haloVisible = false; domWrites++; }
    } else {
      const beats = getBeatsPerMeasure(localTimeSig), isPre = Boolean(live.isPreRoll);
      const beat = isPre ? (live.preRollBeat ?? 0) : Math.min(beats - 1, Math.max(0, Math.floor(Math.max(0, Math.min(0.999999, playheadRatio)) * beats)));
      const bKey = isPre ? `pre_${live.measure}_${beat}` : `${live.measure}_${beat}`;
      const now = typeof performance !== 'undefined' ? performance.now() : 0;
      if (bKey !== haloState.lastBeatKey) { haloState.flashStartTime = now; haloState.flashBeat = beat; haloState.lastBeatKey = bKey; }
      const elapsed = now - haloState.flashStartTime;
      if (haloState.flashStartTime <= 0 || elapsed >= HALO_DURATION_MS) {
        if (cache.haloVisible) { haloGroupEl.style.display = 'none'; cache.haloVisible = false; domWrites++; }
      } else {
        const isB1 = haloState.flashBeat === 0, alpha = (isB1 ? 0.95 : 0.78) * Math.pow(1 - elapsed / HALO_DURATION_MS, 2);
        if (!cache.haloVisible) { haloGroupEl.style.display = 'inline'; cache.haloVisible = true; domWrites++; }
        if (cache.haloBeatOne !== isB1) {
          if (haloOuterEl) { haloOuterEl.style.display = isEco ? 'none' : 'inline'; haloOuterEl.setAttribute('stroke-width', isB1 ? '30' : '20'); }
          if (haloInnerEl) haloInnerEl.setAttribute('stroke-width', isB1 ? '14' : '8');
          cache.haloBeatOne = isB1; domWrites++;
        }
        haloGroupEl.style.opacity = alpha.toFixed(3); domWrites++;
      }
    }
  }

  // 2. Léger pulse d'impact sous la Baguette (0 opération hors impact)
  const rodaTracks = !isEco && isPlayheadActive && playheadRatio >= 0 ? visibleTracks.filter(isRodaDrawableTrack) : [];
  const totalRings = Math.min(MAX_RODA_HIT_SLOTS, rodaTracks.length);
  const st = useSequencerStore.getState();
  const currVarMap = totalRings > 0 ? (getLiveVariationRodaSnapshots(nextMeasureIdx).currentStepsByTrackId || activeVariationsRef?.current) : undefined;
  const stickAngle = -Math.PI / 2 + Math.max(0, playheadRatio) * Math.PI * 2;
  const beatsCount = totalRings > 0 ? getRodaMeasureGeometry(localTimeSig).beatsCount : 4;

  for (let i = 0; i < MAX_RODA_HIT_SLOTS; i++) {
    const el = hitSlotEls[i];
    if (!el) continue;
    let hitX = 0, hitY = 0, hitR = 18, hitIntensity = 0, slotKey = '';

    if (i < totalRings) {
      const track = rodaTracks[i], inst = instrumentsConfig[track.instrumentIdx];
      if (inst && !(soloId == null && getEffectiveMuteState(rawTracks, track.id))) {
        const tRad = getTrackRadius(i, rodaTracks.length);
        if (isToadaBus(track) || inst.type === 'voice') {
          const pux = isToadaBus(track) ? rawTracks.find((t) => instrumentsConfig[t.instrumentIdx]?.id === 'puxador') : (inst.id !== 'coro' ? track : undefined);
          const coro = isToadaBus(track) ? rawTracks.find((t) => instrumentsConfig[t.instrumentIdx]?.id === 'coro') : (inst.id === 'coro' ? track : undefined);
          const refPat = resolvePatternForMeasure(pux, measureIdx, soloId) || resolvePatternForMeasure(coro, measureIdx, soloId);
          const beatRes = resolveActiveBeatResolutions(localTimeSig, refPat), angles = computeRodaStepAngles(localTimeSig, beatRes);
          const cStep = getPhysicalStepFromRatio(playheadRatio, refPat, angles.length, beatsCount, beatRes);
          const rawV = cStep >= 0 ? refPat?.activeSteps?.[cStep] : 0;
          if (cStep >= 0 && cStep < angles.length && rawV && rawV !== 0 && rawV !== '0' && rawV !== '_') {
            const ang = angles[cStep];
            hitX = 600 + Math.cos(ang) * tRad; hitY = 600 + Math.sin(ang) * tRad; hitR = 22 * dynamicScale + 4; hitIntensity = 0.75; slotKey = `v_${track.id}_${measureIdx}_${cStep}_${hitR.toFixed(1)}`;
          }
        } else {
          const curr = resolveCachedTrackStepsForMeasure(1, track, rawTracks, measureIdx, soloId, currVarMap, st.measureTimeSigs, st.timeSig);
          for (let s = 0; s < curr.stepCount; s++) {
            const ang = curr.stepAngles[s], dRad = ((stickAngle - ang) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2);
            if (dRad > DECAY_ARC_RAD) continue;
            const rawVal = curr.activeSteps?.[s] ?? 0;
            if (!rawVal || rawVal === 0 || rawVal === '0') continue;
            const master = Array.isArray(rawVal) ? rawVal[0] : rawVal;
            const pData = resolveStepPastilleData(master, [], inst, track, rawTracks, instrumentsConfig, isLeftHanded, dynamicScale, rodaTracks.length, tRad, curr.stepCount);
            if (pData.hasEvent) {
              hitX = 600 + Math.cos(ang) * tRad; hitY = 600 + Math.sin(ang) * tRad; hitR = pData.radiusSize + 3.5;
              hitIntensity = Math.pow(1 - dRad / DECAY_ARC_RAD, 1.55); slotKey = `p_${track.id}_${measureIdx}_${s}_${hitR.toFixed(1)}`;
              break;
            }
          }
        }
      }
    }

    if (hitIntensity <= 0.02) {
      if (cache.slotVisible[i]) { el.style.display = 'none'; cache.slotVisible[i] = false; cache.slotKey[i] = ''; domWrites++; }
    } else {
      if (!cache.slotVisible[i]) { el.style.display = 'inline'; cache.slotVisible[i] = true; domWrites++; }
      if (cache.slotKey[i] !== slotKey) { el.setAttribute('r', hitR.toFixed(1)); cache.slotKey[i] = slotKey; domWrites++; }
      const sc = 1 + 0.14 * hitIntensity;
      el.style.transform = `translate3d(${hitX.toFixed(1)}px, ${hitY.toFixed(1)}px, 0) scale(${sc.toFixed(3)})`;
      el.style.opacity = (0.55 * hitIntensity).toFixed(3);
      domWrites++;
    }
  }
  if (domWrites > 0) recordPerfDomWrite(domWrites);
}
