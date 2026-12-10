import { TrackGroup, Pattern, InstrumentConfig } from '../../types';
import { instrumentsConfig } from '../../data';
import { useSequencerStore } from '../../stores/useSequencerStore';
import { VoiceThemeColors } from './circleSequencerTypes';
import { resolvePatternForMeasure } from './measurePatternHelpers';
import { resolveCachedToadaStepsAndBlocks } from './rodaToadaTrackCache';
import { drawVoiceRibbons } from './drawVoiceRibbons';
import { drawVoicePastilles } from './drawVoicePastilles';
import { resolveVoiceMeasureWindowMeta } from './voiceMultiMeasureHelpers';

export const drawToadaTrack = (
  ctx: CanvasRenderingContext2D,
  track: TrackGroup,
  currentInst: InstrumentConfig,
  isToada: boolean,
  currentRawTracks: TrackGroup[],
  activePattern: Pattern,
  activePlayingSteps: any,
  stepAngles: number[],
  effectiveStepCount: number,
  currentStep: number,
  tRad: number,
  centerX: number,
  centerY: number,
  dynamicScale: number,
  isEco: boolean,
  measureIdx: number,
  soloPlayId: number | null | undefined,
  totalMeasures: number,
  isLoopRegionActive: boolean | undefined,
  loopStartMeasure: number | null | undefined,
  loopEndMeasure: number | null | undefined,
  activeVariationsRef: React.MutableRefObject<{ [trackId: number]: any }> | undefined,
  themeWood: string,
  themeBorder: string,
  themeText: string,
  beatResolutions?: readonly number[],
  opts?: { skipLabel?: boolean; skipCurrentRing?: boolean; voiceColors?: VoiceThemeColors }
): void => {
  ctx.save();
  ctx.globalCompositeOperation = 'source-over';
  let puxTrackObj = currentRawTracks.find((t) => instrumentsConfig[t.instrumentIdx]?.id === 'puxador');
  let coroTrackObj = currentRawTracks.find((t) => instrumentsConfig[t.instrumentIdx]?.id === 'coro');

  let puxPattern = resolvePatternForMeasure(puxTrackObj, measureIdx, soloPlayId);
  let coroPattern = resolvePatternForMeasure(coroTrackObj, measureIdx, soloPlayId);

  if (isToada && !puxPattern && !coroPattern && activePattern) {
    if (currentInst.id === 'coro') coroPattern = activePattern;
    else puxPattern = activePattern;
  } else if (!isToada) {
    if (currentInst.id === 'coro') {
      coroPattern = activePattern;
      coroTrackObj = track;
      puxTrackObj = undefined;
      puxPattern = null;
    } else {
      puxPattern = activePattern;
      puxTrackObj = track;
      coroTrackObj = undefined;
      coroPattern = null;
    }
  }

  const totalM = totalMeasures || 1;
  const queuedM = useSequencerStore.getState().queuedMeasure;
  let nextMeasureIdx: number;
  if (queuedM !== null && queuedM !== undefined) {
    nextMeasureIdx = queuedM;
  } else if (isLoopRegionActive && loopEndMeasure !== null && loopEndMeasure !== undefined && measureIdx === loopEndMeasure) {
    nextMeasureIdx = loopStartMeasure !== null && loopStartMeasure !== undefined ? loopStartMeasure : 0;
  } else {
    nextMeasureIdx = (measureIdx + 1) % totalM;
  }

  let prevMeasureIdx = -1;
  if (isLoopRegionActive && loopStartMeasure !== null && loopStartMeasure !== undefined && measureIdx === loopStartMeasure) {
    prevMeasureIdx = loopEndMeasure !== null && loopEndMeasure !== undefined ? loopEndMeasure : -1;
  } else if (measureIdx > 0) {
    prevMeasureIdx = measureIdx - 1;
  } else if (currentStep >= 0 && totalM > 1) {
    prevMeasureIdx = totalM - 1;
  }

  const nextPuxPattern = resolvePatternForMeasure(puxTrackObj, nextMeasureIdx, soloPlayId);
  const nextCoroPattern = resolvePatternForMeasure(coroTrackObj, nextMeasureIdx, soloPlayId);
  const prevPuxPattern = prevMeasureIdx >= 0 ? resolvePatternForMeasure(puxTrackObj, prevMeasureIdx, soloPlayId) : null;
  const prevCoroPattern = prevMeasureIdx >= 0 ? resolvePatternForMeasure(coroTrackObj, prevMeasureIdx, soloPlayId) : null;

  const hasSeparateVoiceTracks = Boolean(puxTrackObj || coroTrackObj);
  const puxPlayingSteps = activeVariationsRef?.current && puxTrackObj
    ? (activeVariationsRef.current[puxTrackObj.id] || puxPattern?.activeSteps)
    : puxPattern?.activeSteps;
  const coroPlayingSteps = activeVariationsRef?.current && coroTrackObj
    ? (activeVariationsRef.current[coroTrackObj.id] || coroPattern?.activeSteps)
    : coroPattern?.activeSteps;

  const stepsInFirstBeat = beatResolutions?.[0] || 4;
  const stepsInLastBeat = beatResolutions?.[beatResolutions.length - 1] || stepsInFirstBeat;

  const puxMeta = resolveVoiceMeasureWindowMeta({
    track: puxTrackObj,
    currPattern: puxPattern,
    nextPattern: nextPuxPattern,
    prevPattern: prevPuxPattern,
    measureIdx,
    nextMeasureIdx,
    prevMeasureIdx: prevMeasureIdx >= 0 ? prevMeasureIdx : null,
    effectiveStepCount,
    soloPlayId,
  });
  const coroMeta = resolveVoiceMeasureWindowMeta({
    track: coroTrackObj,
    currPattern: coroPattern,
    nextPattern: nextCoroPattern,
    prevPattern: prevCoroPattern,
    measureIdx,
    nextMeasureIdx,
    prevMeasureIdx: prevMeasureIdx >= 0 ? prevMeasureIdx : null,
    effectiveStepCount,
    soloPlayId,
  });

  const { puxSteps, coroSteps, puxBlocks, coroBlocks } = resolveCachedToadaStepsAndBlocks({
    trackId: track.id,
    effectiveStepCount,
    hasSeparateVoiceTracks,
    puxPattern,
    coroPattern,
    nextPuxPattern,
    nextCoroPattern,
    prevPuxPattern,
    prevCoroPattern,
    activePattern,
    currentInst,
    puxPlayingSteps,
    coroPlayingSteps,
    activePlayingSteps,
    soloPlayId,
    currentStep,
    stepsInFirstBeat,
    stepsInLastBeat,
    puxStepOffset: puxMeta.stepOffset,
    coroStepOffset: coroMeta.stepOffset,
    nextPuxIsBlockStart: puxMeta.nextIsBlockStart,
    nextCoroIsBlockStart: coroMeta.nextIsBlockStart,
    prevPuxIsBlockEnd: puxMeta.prevIsBlockEnd,
    prevCoroIsBlockEnd: coroMeta.prevIsBlockEnd,
  });
  drawVoiceRibbons(
    ctx,
    centerX,
    centerY,
    tRad,
    stepAngles,
    effectiveStepCount,
    puxBlocks,
    coroBlocks,
    dynamicScale,
    opts?.voiceColors
  );

  const isPauseMeasure = !puxPattern && !coroPattern;
  const trackLabel = isPauseMeasure ? 'Baque' : (track.customName || currentInst.name || (isToada ? 'Toada' : 'Voix'));
  drawVoicePastilles(
    ctx,
    centerX,
    centerY,
    tRad,
    stepAngles,
    effectiveStepCount,
    currentStep,
    puxSteps,
    coroSteps,
    dynamicScale,
    isEco,
    themeWood,
    themeBorder,
    themeText,
    trackLabel,
    opts
  );

  ctx.setLineDash([]);
  ctx.restore();
};
