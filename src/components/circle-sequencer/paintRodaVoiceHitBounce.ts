import { InstrumentConfig, TrackGroup } from '../../types';
import {
  angleToNormalizedRodaRatio,
  computeRodaStepAngles,
  resolveActiveBeatResolutions,
} from '../../utils/rodaTimeSigGeometry';
import { VoiceThemeColors } from './circleSequencerTypes';
import { drawSingleVoicePastille } from './drawSingleVoicePastille';
import { resolvePatternForMeasure } from './measurePatternHelpers';
import { recordHitDirtyRect, RodaHitBounceState } from './rodaHitBounceDirtyBuffer';
import { hasTargetMeasureVocalAnacrusis, resolveVocalTrackPair } from './rodaToadaPreRollHelpers';
import { buildPreRollVirtualToadaSlot } from './rodaToadaSweepMath';
import { resolveCachedToadaStepsAndBlocks } from './rodaToadaTrackCache';
import { resolveVoiceThemeColors } from './useThemeColors';
import { resolveVoiceMeasureWindowMeta } from './voiceMultiMeasureHelpers';
import { VoiceStepData } from './voiceStepExtraction';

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

export interface PaintRodaVoiceTrackBounceParams {
  ctx: CanvasRenderingContext2D;
  state: RodaHitBounceState;
  scaleFactor: number;
  track: TrackGroup;
  inst: InstrumentConfig;
  rawTracks: TrackGroup[];
  tRad: number;
  r: number;
  measureIdx: number;
  nextMeasureIdx: number;
  prevMeasureIdx: number | null;
  hasNextMeasure?: boolean;
  hasPrevMeasure?: boolean;
  isPreRollNow?: boolean;
  currTimeSig: string;
  soloId: number | null;
  dynamicScale: number;
  themeWood: string;
  themeBorder: string;
  voiceColors?: VoiceThemeColors;
  currMap: Record<number, any> | null | undefined;
}

export function paintRodaVoiceTrackBounce(p: PaintRodaVoiceTrackBounceParams): void {
  const {
    ctx, state, scaleFactor, track, inst, rawTracks, tRad, r, measureIdx,
    nextMeasureIdx, prevMeasureIdx, currTimeSig, soloId, dynamicScale,
    themeWood, themeBorder, voiceColors, currMap,
  } = p;
  const hasNextMeasure = p.hasNextMeasure ?? nextMeasureIdx >= 0;
  const hasPrevMeasure = p.hasPrevMeasure ?? (prevMeasureIdx !== null && prevMeasureIdx >= 0);

  let angles: number[];
  let puxSteps: VoiceStepData[];
  let coroSteps: VoiceStepData[];

  if (p.isPreRollNow) {
    const hasAnac = hasTargetMeasureVocalAnacrusis({
      track, inst, rawTracks, targetMeasureIdx: measureIdx, timeSig: currTimeSig, soloId,
    });
    if (!hasAnac) return;
    const preSlot = buildPreRollVirtualToadaSlot(0, track, inst, rawTracks, measureIdx, currTimeSig, soloId);
    angles = preSlot.stepAngles;
    puxSteps = preSlot.geom.puxSteps;
    coroSteps = preSlot.geom.coroSteps;
  } else {
    const { pux, coro } = resolveVocalTrackPair(track, inst, rawTracks);
    const puxPat = resolvePatternForMeasure(pux, measureIdx, soloId);
    const coroPat = resolvePatternForMeasure(coro, measureIdx, soloId);
    const effNextM = hasNextMeasure ? nextMeasureIdx : null;
    const effPrevM = hasPrevMeasure && prevMeasureIdx !== null && prevMeasureIdx >= 0 ? prevMeasureIdx : null;
    const nextPuxPat = effNextM !== null ? resolvePatternForMeasure(pux, effNextM, soloId) : null;
    const nextCoroPat = effNextM !== null ? resolvePatternForMeasure(coro, effNextM, soloId) : null;
    const prevPuxPat = effPrevM !== null ? resolvePatternForMeasure(pux, effPrevM, soloId) : null;
    const prevCoroPat = effPrevM !== null ? resolvePatternForMeasure(coro, effPrevM, soloId) : null;

    const refPat = puxPat || coroPat;
    const hasAnyProjectedVoice = Boolean(
      refPat ||
      nextPuxPat?.preRollActiveSteps?.length ||
      nextCoroPat?.preRollActiveSteps?.length ||
      prevPuxPat?.tailActiveSteps?.length ||
      prevCoroPat?.tailActiveSteps?.length
    );
    if (!hasAnyProjectedVoice) return;

    const resPat = refPat || nextPuxPat || nextCoroPat || prevPuxPat || prevCoroPat;
    const beatRes = resolveActiveBeatResolutions(currTimeSig, resPat);
    angles = computeRodaStepAngles(currTimeSig, beatRes);
    const stepCount = angles.length;

    const puxMeta = resolveVoiceMeasureWindowMeta({
      track: pux, currPattern: puxPat, nextPattern: nextPuxPat, prevPattern: prevPuxPat,
      measureIdx, nextMeasureIdx: effNextM, prevMeasureIdx: effPrevM, effectiveStepCount: stepCount, soloPlayId: soloId,
    });
    const coroMeta = resolveVoiceMeasureWindowMeta({
      track: coro, currPattern: coroPat, nextPattern: nextCoroPat, prevPattern: prevCoroPat,
      measureIdx, nextMeasureIdx: effNextM, prevMeasureIdx: effPrevM, effectiveStepCount: stepCount, soloPlayId: soloId,
    });

    const resolved = resolveCachedToadaStepsAndBlocks({
      trackId: track.id, effectiveStepCount: stepCount, hasSeparateVoiceTracks: Boolean(pux || coro),
      puxPattern: puxPat, coroPattern: coroPat, nextPuxPattern: nextPuxPat, nextCoroPattern: nextCoroPat,
      prevPuxPattern: prevPuxPat, prevCoroPattern: prevCoroPat, activePattern: refPat, currentInst: inst,
      puxPlayingSteps: currMap && pux ? (currMap[pux.id] || puxPat?.activeSteps) : puxPat?.activeSteps,
      coroPlayingSteps: currMap && coro ? (currMap[coro.id] || coroPat?.activeSteps) : coroPat?.activeSteps,
      activePlayingSteps: refPat?.activeSteps, soloPlayId: soloId, currentStep: -1,
      stepsInFirstBeat: beatRes[0] || 4, stepsInLastBeat: beatRes[beatRes.length - 1] || 4,
      puxStepOffset: puxMeta.stepOffset, coroStepOffset: coroMeta.stepOffset,
      nextPuxIsBlockStart: puxMeta.nextIsBlockStart, nextCoroIsBlockStart: coroMeta.nextIsBlockStart,
      prevPuxIsBlockEnd: puxMeta.prevIsBlockEnd, prevCoroIsBlockEnd: coroMeta.prevIsBlockEnd,
    });
    puxSteps = resolved.puxSteps;
    coroSteps = resolved.coroSteps;
  }

  const colors = resolveVoiceThemeColors(voiceColors);
  const vRad = 22 * dynamicScale;
  for (let s = 0; s < angles.length; s++) {
    const pS = puxSteps[s];
    const cS = coroSteps[s];
    if (!((pS?.active && !pS.isProlongation) || (cS?.active && !cS.isProlongation))) continue;
    const dRad = resolvePassedDeltaRad(r, angleToNormalizedRodaRatio(angles[s]), false);
    if (dRad > VOICE_DECAY_ARC_RAD) continue;
    const hitInt = Math.pow(1 - dRad / VOICE_DECAY_ARC_RAD, 1.55);
    const sc = 1 + 0.20 * hitInt;
    const x = 600 + Math.cos(angles[s]) * tRad;
    const y = 600 + Math.sin(angles[s]) * tRad;
    const isAnac = Boolean(pS?.isAnacrusis || cS?.isAnacrusis);
    const ringStroke = isAnac
      ? (pS?.isAnacrusis && !cS?.isAnacrusis
          ? colors.voicePuxador
          : cS?.isAnacrusis && !pS?.isAnacrusis
            ? colors.voiceCoro
            : themeWood)
      : themeWood;
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(sc, sc);
    drawSingleVoicePastille(ctx, 0, 0, vRad, pS, cS, dynamicScale, themeBorder, colors);
    ctx.beginPath();
    ctx.arc(0, 0, vRad + 4.5, 0, Math.PI * 2);
    ctx.strokeStyle = ringStroke;
    ctx.lineWidth = 2.4;
    ctx.globalAlpha = 0.85 * hitInt;
    ctx.stroke();
    ctx.restore();
    recordHitDirtyRect(state, x, y, (vRad + 8) * sc, scaleFactor);
  }
}
