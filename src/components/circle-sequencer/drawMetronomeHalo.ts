/**
 * drawMetronomeHalo.ts — Enveloppe mathématique pure du halo métronomique (Pistes B + C)
 * : anticipation rythmique proportionnelle au tempo et double détente C⁰ sans allocation rAF.
 */

export type MetronomeHaloPhase = 'off' | 'pre' | 'impact';

export const DISPLAY_LEAD_MS = 12;
export const CREST_HOLD_MS = 18;
export const PRE_GLOW_MAX_OPACITY = 0.35;
export const IMPACT_PEAK_OPACITY = 0.92;
export const PRE_ROLL_DECAY_MS = 190;
export const IMPACT_OUTER_STROKE_WIDTH = '26';
export const IMPACT_INNER_STROKE_WIDTH = '12';
export const PRE_OUTER_STROKE_WIDTH = '14';
export const PRE_INNER_STROKE_WIDTH = '5';
const BOUNDARY_EPS_MS = 1e-6;

export interface AnticipatedHaloParams {
  audibleSec: number;
  currBeatAudioSec: number;
  nextBeatAudioSec: number;
  beatDurationSec: number;
  isCompoundMeter: boolean;
  hasNextBeat: boolean;
}

export interface AnticipatedHaloEnvelope {
  phase: MetronomeHaloPhase;
  opacity: number;
  outerWidth: string;
  innerWidth: string;
  leadMs: number;
  decayMs: number;
}

export interface MetronomeHaloState {
  flashStartTime: number;
  lastBeatKey: string;
  lastPhase: MetronomeHaloPhase;
  paramsScratch: AnticipatedHaloParams;
  envelope: AnticipatedHaloEnvelope;
}

function createDefaultEnvelope(): AnticipatedHaloEnvelope {
  return {
    phase: 'off',
    opacity: 0,
    outerWidth: PRE_OUTER_STROKE_WIDTH,
    innerWidth: PRE_INNER_STROKE_WIDTH,
    leadMs: 150,
    decayMs: PRE_ROLL_DECAY_MS,
  };
}

/** Crée l'état mutable pré-alloué du halo métronomique (zéro allocation rAF). */
export function createMetronomeHaloState(): MetronomeHaloState {
  return {
    flashStartTime: 0,
    lastBeatKey: '',
    lastPhase: 'off',
    paramsScratch: {
      audibleSec: 0,
      currBeatAudioSec: 0,
      nextBeatAudioSec: 0,
      beatDurationSec: 0.6,
      isCompoundMeter: false,
      hasNextBeat: false,
    },
    envelope: createDefaultEnvelope(),
  };
}

/** Indique si un flash discret (pré-roll ou repli) est encore en cours d'extinction. */
export function isMetronomeHaloAnimating(haloState: MetronomeHaloState): boolean {
  return haloState.lastPhase === 'impact' && haloState.flashStartTime > 0 && (performance.now() - haloState.flashStartTime) < PRE_ROLL_DECAY_MS;
}

/**
 * Calcule l'enveloppe continue Pistes B + C du halo métronomique :
 * - Piste C : fenêtre d'appel proportionnelle au tempo (binaire 1/4, ternaire composé 1/3)
 *   bornée pour garantir >= 20 % d'extinction franche entre deux temps à tout BPM.
 * - Piste B : pré-lueur d'appel fine puis saut d'impact avec avance VSync (12 ms) et plateau crête (18 ms).
 */
export function computeAnticipatedHaloEnvelope(
  params: AnticipatedHaloParams,
  out?: AnticipatedHaloEnvelope
): AnticipatedHaloEnvelope {
  const res = out ?? createDefaultEnvelope();
  const beatDurationMs = Math.max(50, params.beatDurationSec * 1000);
  const rawLeadMs = beatDurationMs * (params.isCompoundMeter ? (1 / 3) : 0.25);
  const leadMs = Math.min(160, Math.max(75, rawLeadMs), beatDurationMs * 0.34);
  const decayMs = Math.min(PRE_ROLL_DECAY_MS, beatDurationMs * 0.46);

  res.leadMs = leadMs;
  res.decayMs = decayMs;
  res.phase = 'off';
  res.opacity = 0;
  res.outerWidth = PRE_OUTER_STROKE_WIDTH;
  res.innerWidth = PRE_INNER_STROKE_WIDTH;

  const elapsedSinceCurrMs = (params.audibleSec - params.currBeatAudioSec) * 1000;
  const timeToNextMs = (params.nextBeatAudioSec - params.audibleSec) * 1000;

  let postImpactMs = -1;
  if (params.hasNextBeat && timeToNextMs >= -BOUNDARY_EPS_MS && timeToNextMs <= DISPLAY_LEAD_MS + BOUNDARY_EPS_MS) {
    postImpactMs = Math.max(0, DISPLAY_LEAD_MS - timeToNextMs);
  } else if (elapsedSinceCurrMs >= 0 && (elapsedSinceCurrMs + DISPLAY_LEAD_MS) < decayMs) {
    postImpactMs = elapsedSinceCurrMs + DISPLAY_LEAD_MS;
  }

  if (postImpactMs >= 0) {
    res.phase = 'impact';
    res.outerWidth = IMPACT_OUTER_STROKE_WIDTH;
    res.innerWidth = IMPACT_INNER_STROKE_WIDTH;
    if (postImpactMs <= CREST_HOLD_MS) {
      res.opacity = IMPACT_PEAK_OPACITY;
    } else {
      const uDecay = (postImpactMs - CREST_HOLD_MS) / Math.max(1, decayMs - CREST_HOLD_MS);
      const rem = Math.max(0, 1 - uDecay);
      res.opacity = IMPACT_PEAK_OPACITY * rem * rem;
    }
    return res;
  }

  if (params.hasNextBeat && timeToNextMs > DISPLAY_LEAD_MS + BOUNDARY_EPS_MS && timeToNextMs <= (leadMs + DISPLAY_LEAD_MS + BOUNDARY_EPS_MS)) {
    const rawPre = 1 - ((timeToNextMs - DISPLAY_LEAD_MS) / Math.max(1, leadMs));
    const uPre = Math.max(0, Math.min(1, rawPre));
    res.phase = 'pre';
    res.opacity = PRE_GLOW_MAX_OPACITY * (0.20 * uPre + 0.80 * uPre * uPre);
  }

  return res;
}
