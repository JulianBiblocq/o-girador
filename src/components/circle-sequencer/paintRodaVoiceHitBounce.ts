import { instrumentsConfig } from '../../data';
import { isToadaBus } from '../../stores/useSequencerStore';
import { InstrumentConfig, TrackGroup } from '../../types';
import { angleToNormalizedRodaRatio, computeRodaStepAngles, resolveActiveBeatResolutions } from '../../utils/rodaTimeSigGeometry';
import { drawSingleVoicePastille } from './drawSingleVoicePastille';
import { resolvePatternForMeasure } from './measurePatternHelpers';
import { recordHitDirtyRect, RodaHitBounceState } from './rodaHitBounceDirtyBuffer';
import { resolveCachedToadaStepsAndBlocks } from './rodaToadaTrackCache';

const VOICE_DECAY_ARC_RAD = 0.52;

export function resolvePassedDeltaRad(r: number, p: number, canWrapPrev: boolean): number {
  let dp = r - p;
  if (dp < -1e-5) {
    if (!canWrapPrev) return 999;
    dp += 1;
  } else if (dp < 0) {
    dp = 0;
  }
  return dp * Math.PI * 2;
}

export function paintRodaVoiceTrackBounce(params: {
  ctx: CanvasRenderingContext2D; state: RodaHitBounceState; scaleFactor: number;
  track: TrackGroup; inst: InstrumentConfig; rawTracks: TrackGroup[]; tRad: number;
  r: number; measureIdx: number; nextMeasureIdx: number; prevMeasureIdx: number | null;
  currTimeSig: string; soloId: number | null; dynamicScale: number;
  themeWood: string; themeBorder: string;
  currMap: Record<number, any> | null | undefined;
}): void {
  const { ctx, state, scaleFactor, track, inst, rawTracks, tRad, r, measureIdx, nextMeasureIdx, prevMeasureIdx, currTimeSig, soloId, dynamicScale, themeWood, themeBorder, currMap } = params;
  const isToada = isToadaBus(track);
  const pux = isToada ? rawTracks.find((t) => instrumentsConfig[t.instrumentIdx]?.id === 'puxador') : (inst.id !== 'coro' ? track : undefined);
  const coro = isToada ? rawTracks.find((t) => instrumentsConfig[t.instrumentIdx]?.id === 'coro') : (inst.id === 'coro' ? track : undefined);
  const puxPat = resolvePatternForMeasure(pux, measureIdx, soloId);
  const coroPat = resolvePatternForMeasure(coro, measureIdx, soloId);
  const refPat = puxPat || coroPat;
  if (!refPat) return;

  const beatRes = resolveActiveBeatResolutions(currTimeSig, refPat);
  const angles = computeRodaStepAngles(currTimeSig, beatRes);
  const { puxSteps, coroSteps } = resolveCachedToadaStepsAndBlocks({
    trackId: track.id, effectiveStepCount: angles.length, hasSeparateVoiceTracks: Boolean(pux || coro),
    puxPattern: puxPat, coroPattern: coroPat,
    nextPuxPattern: resolvePatternForMeasure(pux, nextMeasureIdx, soloId),
    nextCoroPattern: resolvePatternForMeasure(coro, nextMeasureIdx, soloId),
    prevPuxPattern: prevMeasureIdx !== null && prevMeasureIdx >= 0 ? resolvePatternForMeasure(pux, prevMeasureIdx, soloId) : null,
    prevCoroPattern: prevMeasureIdx !== null && prevMeasureIdx >= 0 ? resolvePatternForMeasure(coro, prevMeasureIdx, soloId) : null,
    activePattern: refPat, currentInst: inst,
    puxPlayingSteps: currMap && pux ? (currMap[pux.id] || puxPat?.activeSteps) : puxPat?.activeSteps,
    coroPlayingSteps: currMap && coro ? (currMap[coro.id] || coroPat?.activeSteps) : coroPat?.activeSteps,
    activePlayingSteps: refPat.activeSteps, soloPlayId: soloId, currentStep: -1,
    stepsInFirstBeat: beatRes[0] || 4, stepsInLastBeat: beatRes[beatRes.length - 1] || 4,
  });

  const vRad = 22 * dynamicScale;
  for (let s = 0; s < angles.length; s++) {
    const pS = puxSteps[s], cS = coroSteps[s];
    if (!((pS?.active && !pS.isProlongation) || (cS?.active && !cS.isProlongation))) continue;
    const dRad = resolvePassedDeltaRad(r, angleToNormalizedRodaRatio(angles[s]), false);
    if (dRad > VOICE_DECAY_ARC_RAD) continue;
    const hitInt = Math.pow(1 - dRad / VOICE_DECAY_ARC_RAD, 1.55), sc = 1 + 0.20 * hitInt;
    const x = 600 + Math.cos(angles[s]) * tRad, y = 600 + Math.sin(angles[s]) * tRad;
    ctx.save(); ctx.translate(x, y); ctx.scale(sc, sc);
    drawSingleVoicePastille(ctx, 0, 0, vRad, pS, cS, dynamicScale, themeBorder);
    ctx.beginPath(); ctx.arc(0, 0, vRad + 4.5, 0, Math.PI * 2);
    ctx.strokeStyle = (pS?.isAnacrusis || cS?.isAnacrusis) ? '#f59e0b' : themeWood;
    ctx.lineWidth = 2.4; ctx.globalAlpha = 0.85 * hitInt; ctx.stroke();
    ctx.restore();
    recordHitDirtyRect(state, x, y, (vRad + 8) * sc, scaleFactor);
  }
}
