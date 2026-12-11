/**
 * baquePcmVoiceAdvance.ts — Boucle sample-accurate d'avancement des voix PCM actives
 * (enveloppe 3 phases, Barulho continu, chokes/duckings, Hermite 4 points et filtres 1-pôle) (< 120 lignes utiles).
 */
import { sampleHermite4 } from './baquePcmBarulhoOps';
import type { PcmActiveVoice } from './baquePcmTypes';

function advanceSingleVoice(
  v: PcmActiveVoice,
  trackL: Float32Array,
  trackR: Float32Array,
  fromFrame: number,
  toFrame: number
): void {
  const ch0 = v.sample.ch0;
  const ch1 = v.sample.ch1;
  const maxIdx = v.sample.length - 1;
  const loopSpan = v.loopWrap - v.loopResume;
  const canLoop = v.isBarulho && v.loopWrap > v.loopResume && loopSpan > 0;

  for (let f = fromFrame; f < toFrame; f++) {
    if (canLoop) {
      while (v.readPos >= v.loopWrap) v.readPos -= loopSpan;
    } else if (v.readPos >= maxIdx || (!v.isBarulho && v.elapsed >= v.endFrames)) {
      v.finished = true;
      break;
    }

    if (v.isBarulho) {
      if (v.rampFramesLeft > 0) {
        v.gain = Math.max(0, v.gain + v.rampDelta);
        v.rampFramesLeft--;
        if (v.rampFramesLeft <= 0 && v.autoFreeAfterRamp && v.gain <= 0.0001) {
          v.finished = true;
          break;
        }
      }
    } else {
      if (v.elapsed < v.holdFrames) v.gain = v.peakGain;
      else if (v.isFullBuffer) v.gain += v.linStep2;
      else if (v.elapsed < v.midRelFrames) v.gain += v.linStep1;
      else if (v.elapsed < v.relEndFrames) v.gain *= v.expMul;
      else v.gain += v.linStep2;
      if (v.gain < 0) v.gain = 0;
    }

    if (v.choking) {
      v.chokeMul += v.chokeDelta;
      v.chokeFramesLeft--;
      if (v.chokeFramesLeft <= 0 || v.chokeMul <= 0.00001) {
        v.chokeMul = 0;
        v.finished = true;
        break;
      }
    }
    if (v.duckFramesLeft > 0) {
      v.duckMul += v.duckDelta;
      v.duckFramesLeft--;
      if (v.duckFramesLeft <= 0) v.duckMul = v.duckTarget;
    }

    const effGain = v.gain * v.chokeMul * v.duckMul;
    let s0 = sampleHermite4(ch0, v.readPos, v.loopResume, v.loopWrap);
    if (v.velAlpha > 0) {
      v.velL += v.velAlpha * (s0 - v.velL);
      s0 = v.velL;
    }
    if (v.lpActive) {
      if (v.lpMixFramesLeft > 0) {
        v.lpMix += v.lpMixDelta;
        v.lpMixFramesLeft--;
        if (v.lpMixFramesLeft <= 0) v.lpMix = 1.0;
      }
      v.lpL1 += v.lpAlpha * (s0 - v.lpL1);
      v.lpL2 += v.lpAlpha * (v.lpL1 - v.lpL2);
      s0 += v.lpMix * (v.lpL2 - s0);
    }
    trackL[f] += s0 * effGain * v.gainL;

    if (ch1 !== null) {
      let s1 = sampleHermite4(ch1, v.readPos, v.loopResume, v.loopWrap);
      if (v.velAlpha > 0) {
        v.velR += v.velAlpha * (s1 - v.velR);
        s1 = v.velR;
      }
      if (v.lpActive) {
        v.lpR1 += v.lpAlpha * (s1 - v.lpR1);
        v.lpR2 += v.lpAlpha * (v.lpR1 - v.lpR2);
        s1 += v.lpMix * (v.lpR2 - s1);
      }
      trackR[f] += s1 * effGain * v.gainR;
    } else {
      trackR[f] += s0 * effGain * v.gainR;
    }

    v.readPos += v.readStep;
    v.elapsed++;
  }
}

/** Avance toutes les voix actives sur `[fromFrame, toFrame)` et évince immédiatement les terminées. */
export function advanceAndCompactVoices(
  activeVoices: PcmActiveVoice[],
  trackL: Float32Array,
  trackR: Float32Array,
  fromFrame: number,
  toFrame: number
): void {
  if (toFrame <= fromFrame || activeVoices.length === 0) return;
  let writeIdx = 0;
  for (let i = 0; i < activeVoices.length; i++) {
    const v = activeVoices[i];
    advanceSingleVoice(v, trackL, trackR, fromFrame, toFrame);
    if (!v.finished) activeVoices[writeIdx++] = v;
  }
  activeVoices.length = writeIdx;
}
