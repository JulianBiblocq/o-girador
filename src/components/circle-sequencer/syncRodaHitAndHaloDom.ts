/**
 * syncRodaHitAndHaloDom.ts — Pilotage GPU SVG du Halo métronomique (`z-[3]`)
 * avec anticipation rythmique Pistes B + C en lecture et flash uniforme en pré-roll.
 */
import type { VisualTimelineCursor } from '../../audio/clock/measureTimeline';
import { useTransportStore } from '../../stores/useTransportStore';
import { getBeatsPerMeasure } from '../../utils/measureHelpers';
import { recordPerfDomWrite } from '../../utils/perfTelemetryHud';
import { isCompoundTimeSig } from '../../utils/rodaTimeSigGeometry';
import { LivePlaybackState } from './circleSequencerTypes';
import {
  computeAnticipatedHaloEnvelope,
  IMPACT_INNER_STROKE_WIDTH,
  IMPACT_OUTER_STROKE_WIDTH,
  IMPACT_PEAK_OPACITY,
  MetronomeHaloPhase,
  MetronomeHaloState,
  PRE_ROLL_DECAY_MS,
} from './drawMetronomeHalo';

export interface RodaHitDomCache {
  haloVisible: boolean;
  lastDisableAnimations: boolean | null;
}

export interface SyncRodaHaloDomParams {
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
  cursor?: VisualTimelineCursor | null;
  audibleSec: number;
}

/** Crée le cache d'écritures DOM minimal pour le calque SVG du halo. */
export function createRodaHitDomCache(): RodaHitDomCache {
  return { haloVisible: false, lastDisableAnimations: null };
}

function hideHaloDom(params: SyncRodaHaloDomParams): void {
  const { haloGroupEl, cache, haloState } = params;
  haloState.lastPhase = 'off';
  if (haloGroupEl && cache.haloVisible) {
    haloGroupEl.style.display = 'none';
    cache.haloVisible = false;
    recordPerfDomWrite(1);
  }
}

function applyHaloDom(
  params: SyncRodaHaloDomParams,
  phase: MetronomeHaloPhase,
  opacity: number,
  outerWidth: string,
  innerWidth: string
): void {
  const { haloGroupEl, haloOuterEl, haloInnerEl, cache, haloState, disableAnimations } = params;
  if (!haloGroupEl) return;
  if (phase === 'off' || opacity <= 0.001) {
    hideHaloDom(params);
    return;
  }

  let domWrites = 0;
  if (!cache.haloVisible) {
    haloGroupEl.style.display = 'inline';
    cache.haloVisible = true;
    domWrites++;
  }

  if (haloState.lastPhase !== phase || cache.lastDisableAnimations !== disableAnimations) {
    if (haloOuterEl) {
      haloOuterEl.style.display = disableAnimations ? 'none' : 'inline';
      haloOuterEl.setAttribute('stroke-width', outerWidth);
    }
    if (haloInnerEl) {
      haloInnerEl.setAttribute('stroke-width', innerWidth);
    }
    haloState.lastPhase = phase;
    cache.lastDisableAnimations = disableAnimations;
    domWrites++;
  }

  haloGroupEl.style.opacity = opacity.toFixed(3);
  recordPerfDomWrite(domWrites + 1);
}

function syncDiscreteFallbackHalo(params: SyncRodaHaloDomParams, beatKey: string): void {
  const { haloState } = params;
  const now = typeof performance !== 'undefined' ? performance.now() : 0;
  if (beatKey !== haloState.lastBeatKey) {
    haloState.flashStartTime = now;
    haloState.lastBeatKey = beatKey;
  }

  const elapsed = now - haloState.flashStartTime;
  if (haloState.flashStartTime <= 0 || elapsed >= PRE_ROLL_DECAY_MS) {
    hideHaloDom(params);
    return;
  }

  const rem = Math.max(0, 1 - elapsed / PRE_ROLL_DECAY_MS);
  const alpha = IMPACT_PEAK_OPACITY * rem * rem;
  applyHaloDom(params, 'impact', alpha, IMPACT_OUTER_STROKE_WIDTH, IMPACT_INNER_STROKE_WIDTH);
}

/** Synchronise le calque SVG du halo métronomique à chaque trame rAF sans allocation. */
export function syncRodaHitAndHaloDom(params: SyncRodaHaloDomParams): void {
  const { haloGroupEl, haloState, isCurrentlyPlaying, live, localTimeSig, playheadRatio, cursor, audibleSec } = params;
  if (!haloGroupEl) return;

  const isMetroVis = useTransportStore.getState().isVisualMetronomeActive;
  const isPre = Boolean(live.isPreRoll || cursor?.isPreRoll);
  if (!isMetroVis || (!isCurrentlyPlaying && !isPre)) {
    haloState.lastBeatKey = '';
    haloState.flashStartTime = 0;
    hideHaloDom(params);
    return;
  }

  if (isPre) {
    syncDiscreteFallbackHalo(params, `pre_${live.measure}_${live.preRollBeat ?? 0}`);
    return;
  }

  if (cursor?.valid && !cursor.isPreRoll) {
    const ps = haloState.paramsScratch;
    ps.audibleSec = audibleSec;
    ps.currBeatAudioSec = cursor.currBeatAudioSec;
    ps.nextBeatAudioSec = cursor.nextBeatAudioSec;
    ps.beatDurationSec = cursor.beatDurationSec;
    ps.isCompoundMeter = isCompoundTimeSig(cursor.currTimeSig);
    ps.hasNextBeat = cursor.beatIdx < cursor.beatsCount - 1 ? true : cursor.hasNextMeasure;

    const env = computeAnticipatedHaloEnvelope(ps, haloState.envelope);
    haloState.lastBeatKey = '';
    haloState.flashStartTime = 0;
    applyHaloDom(params, env.phase, env.opacity, env.outerWidth, env.innerWidth);
    return;
  }

  const beats = getBeatsPerMeasure(localTimeSig);
  const clampedRatio = Math.max(0, Math.min(0.999999, playheadRatio));
  const beat = Math.min(beats - 1, Math.max(0, Math.floor(clampedRatio * beats)));
  syncDiscreteFallbackHalo(params, `${live.measure}_${beat}`);
}
