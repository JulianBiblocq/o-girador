/**
 * baquePcmSkinPhysics.ts — Physique de peau et étouffements sélectifs sur pool PCM actif (< 130 lignes utiles).
 * Parité stricte avec `alfaiaTrackVoicePhysics.ts`, `selectiveTrackChokePhysics.ts` et `workletChokeRules.ts`.
 */
import { ALFAIA_INSTRUMENTS } from '../../audio/engine/engineTypes';
import {
  isWebAudioLoopVoiceSymbol,
  resolveFrankStrokeBarulhoChokeSec,
} from '../../audio/engine/selectiveTrackChokePhysics';
import {
  ALFAIA_GHOST_DUCK_GAIN,
  GONGUE_OPEN_DUCK_GAIN,
  SNARE_GHOST_TOUCH_DUCK_GAIN,
  SNARE_STRONG_RING_DUCK_GAIN,
  TIMBAL_LP_AIR_DECAY_SEC,
  TIMBAL_LP_MIX_RAMP_SEC,
} from '../../audio/worklet/processor/workletChokeRules';
import type { PcmActiveVoice } from './baquePcmTypes';

const ALFAIA_WOOD_STROKES = new Set(['C', 'c', 'X', 'x']);
const CAIXA_OPEN_RING = new Set(['D', 'E', 'A', 'a', 'F', 'f', 'R', 'r']);
const GONGUE_ALL_OPEN = new Set(['G', 'g', 'A', 'a']);
const TIMBAL_HIGH_VOICES = new Set(['A', 'a', 'F', 'f', 'S', 's', 'T', 't', 'V', 'v']);
const TIMBAL_LP_TRIGGERS = new Set(['P', 'p', 'S', 's', 'V', 'v']);

/** Arme un étouffement linéaire multiplicatif sans clic sur une voix PCM active. */
export function chokePcmVoice(v: PcmActiveVoice, rampFrames: number): void {
  const frames = Math.max(1, Math.round(rampFrames));
  if (v.choking && v.chokeFramesLeft <= frames) return;
  if (v.chokeMul <= 0.00001) {
    v.finished = true;
    return;
  }
  v.choking = true;
  v.chokeFramesLeft = frames;
  v.chokeDelta = -v.chokeMul / frames;
}

/** Arme un ducking linéaire multiplicatif (avec plancher 0.125) sur une voix PCM active. */
export function duckPcmVoice(v: PcmActiveVoice, durFrames: number, gainMul: number): void {
  const frames = Math.max(1, Math.round(durFrames));
  const nextTarget = Math.max(0.125, v.duckTarget * gainMul);
  v.duckTarget = nextTarget;
  v.duckFramesLeft = frames;
  v.duckDelta = (nextTarget - v.duckMul) / frames;
  v.isDucked = true;
}

/** Déclenche le filtre passe-bas Timbal (< 160 Hz en 15 ms) et la résonance d'air 150 ms. */
export function lowPassChokePcmVoice(v: PcmActiveVoice, sr: number): void {
  const mixFrames = Math.max(1, Math.round(TIMBAL_LP_MIX_RAMP_SEC * sr));
  v.lpActive = true;
  v.lpMixFramesLeft = mixFrames;
  v.lpMixDelta = (1.0 - v.lpMix) / mixFrames;
  chokePcmVoice(v, Math.round(TIMBAL_LP_AIR_DECAY_SEC * sr));
}

function applyNonAlfaiaPcmPhysics(
  v: PcmActiveVoice,
  instId: string,
  strokeSymbol: string,
  sr: number
): void {
  const sym = v.strokeSymbol;
  if (instId === 'caixa' || instId === 'tarol') {
    if (strokeSymbol === 'X' || strokeSymbol === 'x' || strokeSymbol === 'C' || strokeSymbol === 'c') return;
    if (!CAIXA_OPEN_RING.has(sym)) return;
    if ((strokeSymbol === 'd' || strokeSymbol === 'e') && !v.isDucked) {
      duckPcmVoice(v, Math.round(0.035 * sr), SNARE_GHOST_TOUCH_DUCK_GAIN);
    } else if (CAIXA_OPEN_RING.has(strokeSymbol)) {
      duckPcmVoice(v, Math.round(0.028 * sr), SNARE_STRONG_RING_DUCK_GAIN);
    }
    return;
  }
  if (instId === 'gongue') {
    if ((strokeSymbol === 'X' || strokeSymbol === 'x') && GONGUE_ALL_OPEN.has(sym)) {
      chokePcmVoice(v, Math.round(0.020 * sr));
    } else if ((strokeSymbol === 'G' || strokeSymbol === 'A') && (sym === 'G' || sym === 'A')) {
      duckPcmVoice(v, Math.round(0.025 * sr), GONGUE_OPEN_DUCK_GAIN);
    }
    return;
  }
  if (instId === 'agbe' && (strokeSymbol === 'D' || strokeSymbol === 'E' || strokeSymbol === 'S' || strokeSymbol === 's')) {
    const opp = strokeSymbol === 'D' ? 'E' : (strokeSymbol === 'E' ? 'D' : '');
    if (sym === 'V' || sym === 'v' || (opp !== '' && sym === opp)) chokePcmVoice(v, Math.round(0.025 * sr));
    return;
  }
  if (instId === 'mineiro' && (strokeSymbol === 'P' || strokeSymbol === 'T')) {
    const opp = strokeSymbol === 'P' ? 'T' : 'P';
    if (sym === 'L' || sym === 'l' || sym === opp) chokePcmVoice(v, Math.round(0.025 * sr));
    return;
  }
  if (instId === 'apito' && strokeSymbol !== 'l' && strokeSymbol !== '/' && strokeSymbol !== '.') {
    if (sym === 'C' || sym === 'c' || sym === 'w' || sym === 'L' || sym === 'W') {
      chokePcmVoice(v, Math.round(0.006 * sr));
    }
    return;
  }
  if (instId === 'timbal') {
    if ((strokeSymbol === 'G' || strokeSymbol === 'g') && (sym === 'G' || sym === 'g')) {
      chokePcmVoice(v, Math.round(0.022 * sr));
    } else if (TIMBAL_LP_TRIGGERS.has(strokeSymbol)) {
      if (sym === 'G' || sym === 'g') lowPassChokePcmVoice(v, sr);
      else if (TIMBAL_HIGH_VOICES.has(sym)) chokePcmVoice(v, Math.round(0.020 * sr));
    } else if (
      (strokeSymbol === 'A' || strokeSymbol === 'a' || strokeSymbol === 'T' || strokeSymbol === 't' || strokeSymbol === 'F' || strokeSymbol === 'f') &&
      TIMBAL_HIGH_VOICES.has(sym)
    ) {
      chokePcmVoice(v, Math.round(0.020 * sr));
    }
  }
}

/** Applique les règles physiques d'étouffement et de ducking aux seules voix actives du joueur courant. */
export function applyPcmTrackSkinPhysics(
  activeVoices: PcmActiveVoice[],
  instId: string,
  strokeSymbol: string,
  playerIdx: number,
  currentFrame: number,
  sr: number
): void {
  if (activeVoices.length === 0) return;
  const isAlfaia = ALFAIA_INSTRUMENTS.has(instId);
  const isFrank = !isWebAudioLoopVoiceSymbol(instId, strokeSymbol) && strokeSymbol !== '/' && strokeSymbol !== '.';
  const barChokeFrames = isFrank ? Math.max(1, Math.round(resolveFrankStrokeBarulhoChokeSec(instId, strokeSymbol) * sr)) : 0;

  for (let i = 0; i < activeVoices.length; i++) {
    const v = activeVoices[i];
    if (v.finished || v.playerIdx !== playerIdx || v.startFrame >= currentFrame) continue;
    if (isFrank && v.isBarulho) {
      chokePcmVoice(v, barChokeFrames);
      continue;
    }
    if (isAlfaia) {
      if (strokeSymbol === 'd' || strokeSymbol === 'e') {
        if ((v.strokeSymbol === 'D' || v.strokeSymbol === 'E') && !v.isDucked) {
          duckPcmVoice(v, Math.round(0.035 * sr), ALFAIA_GHOST_DUCK_GAIN);
        }
      } else if ((strokeSymbol === 'A' || strokeSymbol === 'a' || strokeSymbol === 'D' || strokeSymbol === 'E') && !ALFAIA_WOOD_STROKES.has(v.strokeSymbol)) {
        const rampSec = strokeSymbol === 'A' || strokeSymbol === 'a' ? 0.025 : 0.022;
        chokePcmVoice(v, Math.round(rampSec * sr));
      }
    } else {
      applyNonAlfaiaPcmPhysics(v, instId, strokeSymbol, sr);
    }
  }
}
