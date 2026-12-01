/**
 * syncRodaHitAndHaloDom.ts — Pilotage GPU sans Canvas du Halo métronomique SVG (`z-[3]`, < 75 L).
 */
import { useTransportStore } from '../../stores/useTransportStore';
import { getBeatsPerMeasure } from '../../utils/measureHelpers';
import { recordPerfDomWrite } from '../../utils/perfTelemetryHud';
import { LivePlaybackState } from './circleSequencerTypes';
import { MetronomeHaloState } from './drawMetronomeHalo';

const HALO_DURATION_MS = 200;

export interface RodaHitDomCache {
  haloVisible: boolean;
  haloBeatOne: boolean | null;
}

export function createRodaHitDomCache(): RodaHitDomCache {
  return { haloVisible: false, haloBeatOne: null };
}

export function syncRodaHitAndHaloDom(params: {
  haloGroupEl: SVGGElement | null;
  haloOuterEl: SVGCircleElement | null;
  haloInnerEl: SVGCircleElement | null;
  cache: RodaHitDomCache;
  haloState: MetronomeHaloState;
  isCurrentlyPlaying: boolean;
  disableAnimations: boolean;
  live: LivePlaybackState;
  localTimeSig: string;
  playheadRatio: number;
}): void {
  const { haloGroupEl, haloOuterEl, haloInnerEl, cache, haloState, isCurrentlyPlaying, disableAnimations, live, localTimeSig, playheadRatio } = params;
  if (!haloGroupEl) return;

  const isMetroVis = useTransportStore.getState().isVisualMetronomeActive;
  if (!isMetroVis || (!isCurrentlyPlaying && !live.isPreRoll)) {
    haloState.lastBeatKey = '';
    haloState.flashStartTime = 0;
    if (cache.haloVisible) {
      haloGroupEl.style.display = 'none';
      cache.haloVisible = false;
      recordPerfDomWrite(1);
    }
    return;
  }

  const beats = getBeatsPerMeasure(localTimeSig);
  const isPre = Boolean(live.isPreRoll);
  const beat = isPre ? (live.preRollBeat ?? 0) : Math.min(beats - 1, Math.max(0, Math.floor(Math.max(0, Math.min(0.999999, playheadRatio)) * beats)));
  const bKey = isPre ? `pre_${live.measure}_${beat}` : `${live.measure}_${beat}`;
  const now = typeof performance !== 'undefined' ? performance.now() : 0;
  if (bKey !== haloState.lastBeatKey) {
    haloState.flashStartTime = now;
    haloState.flashBeat = beat;
    haloState.lastBeatKey = bKey;
  }

  const elapsed = now - haloState.flashStartTime;
  if (haloState.flashStartTime <= 0 || elapsed >= HALO_DURATION_MS) {
    if (cache.haloVisible) {
      haloGroupEl.style.display = 'none';
      cache.haloVisible = false;
      recordPerfDomWrite(1);
    }
    return;
  }

  let domWrites = 0;
  const isB1 = haloState.flashBeat === 0;
  const alpha = (isB1 ? 0.95 : 0.78) * Math.pow(1 - elapsed / HALO_DURATION_MS, 2);
  if (!cache.haloVisible) { haloGroupEl.style.display = 'inline'; cache.haloVisible = true; domWrites++; }
  if (cache.haloBeatOne !== isB1) {
    if (haloOuterEl) { haloOuterEl.style.display = disableAnimations ? 'none' : 'inline'; haloOuterEl.setAttribute('stroke-width', isB1 ? '30' : '20'); }
    if (haloInnerEl) haloInnerEl.setAttribute('stroke-width', isB1 ? '14' : '8');
    cache.haloBeatOne = isB1; domWrites++;
  }
  haloGroupEl.style.opacity = alpha.toFixed(3);
  recordPerfDomWrite(domWrites + 1);
}
