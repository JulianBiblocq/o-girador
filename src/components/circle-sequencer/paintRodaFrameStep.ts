/**
 * paintRodaFrameStep.ts — Exécution d'une trame Roda Lot 2 (< 138 L) :
 * - `bgCanvas` (`z-0`, `0 FPS` en lecture), Rotor jumeau GPU (`z-[1]`/`z-[5]`),
 * - `stepsCanvas` (`z-[2]`, zéro `ctx.clip()`, `0.00 ms` hors changement de pas), `hitCanvas` + Halo (`z-[3]`).
 */
import React from 'react';
import { resolvePredictedNextMeasure, VisualTimelineCursor } from '../../audio/clock/measureTimeline';
import { getLockedVisualDelaySec, isVisualClockAdvancing } from '../../audio/visualTickBuffer';
import { audioEngine } from '../../hooks/useAudioSync';
import { frozenPlaybackState } from '../../hooks/audio-sync/frozenPlaybackState';
import { getLiveVariationRodaSnapshots, syncLiveVariationRodaVisualFrame } from '../../hooks/audio-sync/liveVariationLookaheadEngine';
import { useSequencerStore } from '../../stores/useSequencerStore';
import { useTransportStore } from '../../stores/useTransportStore';
import { recordPerfCanvasDraw } from '../../utils/perfTelemetryHud';
import { getRodaMeasureGeometry } from '../../utils/rodaTimeSigGeometry';
import { LivePlaybackState } from './circleSequencerTypes';
import { drawAlfaiaBackground } from './drawAlfaiaBackground';
import { isMetronomeHaloAnimating, MetronomeHaloState } from './drawMetronomeHalo';
import { buildRodaRingsLayerSignature, drawRodaRingsAndLabels } from './drawRodaRingsAndLabels';
import { paintRodaHitBounceCanvas } from './paintRodaHitBounceCanvas';
import { buildVisibleRodaSignature, resolveOrderedVisibleRodaTracks } from './resolveVisibleRodaTracks';
import { RodaHitBounceState } from './rodaHitBounceDirtyBuffer';
import { invalidateKaraokeLayerCache, KaraokeLayerCache, syncKaraokeOverlayLayer } from './rodaKaraokeLayer';
import { invalidateRodaStepsCanvasState, RodaStepsCanvasState, syncRodaStepsCanvas } from './rodaStepsCanvasPainter';
import { computePreRollVoiceRatio, hasAnyVisibleVocalAnacrusis } from './rodaToadaPreRollHelpers';
import { RodaHitDomCache, syncRodaHitAndHaloDom } from './syncRodaHitAndHaloDom';
import { RodaRotorCache, syncRodaTwinRotor } from './syncRodaTwinRotor';

export interface RodaHitDomRefs {
  hitCanvasRef: React.RefObject<HTMLCanvasElement | null>;
  haloGroupRef: React.RefObject<SVGGElement | null>;
  haloOuterRef: React.RefObject<SVGCircleElement | null>;
  haloInnerRef: React.RefObject<SVGCircleElement | null>;
}

export interface RodaFrameRuntime {
  canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D;
  bgCanvasRef: React.RefObject<HTMLCanvasElement | null>; fallbackBgCanvas: HTMLCanvasElement;
  karaokeCanvasRef: React.RefObject<HTMLCanvasElement | null>;
  needleGroupRef: React.RefObject<HTMLDivElement | null>; broomGroupRef: React.RefObject<HTMLDivElement | null>;
  hitDomRefs: RodaHitDomRefs; hitDomCache: RodaHitDomCache; hitBounceState: RodaHitBounceState;
  frozenStickAngleRef: React.MutableRefObject<number>; rotorCache: RodaRotorCache;
  stepsState: RodaStepsCanvasState; haloState: MetronomeHaloState; karaokeCache: KaraokeLayerCache;
  isBgCached: boolean; lastBgSig: string; lastVisSig: string;
  preRollTargetMeasureIdx: number | null;
  stateRef: React.MutableRefObject<any>; livePlaybackRef: React.MutableRefObject<LivePlaybackState>;
  pendingTargetMeasureRef: React.MutableRefObject<number | null>;
  themeRef: React.MutableRefObject<any>; getLiveActivePatternId: (t: any) => number | null;
  activeVariationsRef?: React.MutableRefObject<{ [trackId: number]: any }>;
  clearStepCaches: () => void; scheduleIdleRedraw: () => void;
}

export function resolveCanvasTargetPx(isMobileFlag: boolean): number {
  const w = typeof window !== 'undefined' ? window.innerWidth : 1280;
  return isMobileFlag || w <= 768 ? 600 : (w <= 1024 ? 960 : 1200);
}

export function executePaintRodaFrame(rt: RodaFrameRuntime, ctxTime: number, cursor?: VisualTimelineCursor | null): void {
  const { canvas, ctx, stepsState, haloState, karaokeCache, hitBounceState } = rt;
  const domBg = rt.bgCanvasRef.current, bgCanvas = domBg ?? rt.fallbackBgCanvas, bgCtx = bgCanvas.getContext('2d');
  const storeSt = useSequencerStore.getState(), isEco = Boolean(storeSt.isEcoMode), stCur = rt.stateRef.current;
  const disableAnimations = Boolean(storeSt.ecoConfig?.disableAnimations);
  const isMobileDevice = Boolean(stCur.isMobile || (typeof window !== 'undefined' && window.innerWidth <= 768));
  const disableSmoothBroomFade = Boolean(disableAnimations || isMobileDevice);
  const targetPx = resolveCanvasTargetPx(isMobileDevice);

  if (canvas.width !== targetPx || canvas.height !== targetPx || bgCanvas.width !== targetPx || bgCanvas.height !== targetPx) {
    canvas.width = targetPx; canvas.height = targetPx; bgCanvas.width = targetPx; bgCanvas.height = targetPx;
    rt.isBgCached = false; rt.lastBgSig = ''; invalidateKaraokeLayerCache(karaokeCache); invalidateRodaStepsCanvasState(stepsState);
  }

  const scaleFactor = canvas.width / 1200, live = rt.livePlaybackRef.current, theme = rt.themeRef.current;
  const liveRawTracks = stCur.explicitTracks ?? storeSt.tracks, liveRodaOrder = stCur.explicitRodaTrackOrder ?? storeSt.rodaTrackOrder;
  const isCurrentlyPlaying = Boolean(stCur.isPlaying || storeSt.isPlaying || useTransportStore.getState().isPlaying || audioEngine?.getIsPlaying());
  const isPreRollNow = Boolean(live?.isPreRoll || cursor?.isPreRoll), useCursor = Boolean(isCurrentlyPlaying && !isPreRollNow && cursor?.valid);
  const isPlayingGrid = Boolean(useCursor || (isCurrentlyPlaying && (live as any)?.isPlaying !== false && !isPreRollNow && live.step >= 0));
  const isFrozen = !isPlayingGrid && frozenPlaybackState.active;

  const liveStoreMeasure = stCur.explicitCurrentMeasure ?? storeSt.currentMeasure;
  const measureIdx = isFrozen ? frozenPlaybackState.measure : useCursor ? cursor!.measureIdx : isPlayingGrid ? live.measure : (isPreRollNow && cursor?.valid ? cursor.measureIdx : (rt.pendingTargetMeasureRef.current ?? liveStoreMeasure));
  const localTimeSig = useCursor ? cursor!.currTimeSig : (stCur.measureTimeSigs?.[measureIdx] || stCur.timeSig || '4/4');
  const localTicks = getRodaMeasureGeometry(localTimeSig).maxTicks, totalM = storeSt.totalMeasures || 1, soloId = stCur.soloPatternPlayId ?? null;
  const predNext = resolvePredictedNextMeasure(measureIdx, totalM, soloId, storeSt);
  const nextMeasureIdx = useCursor ? cursor!.nextMeasureIdx : (predNext ?? ((measureIdx + 1) % totalM)), hasNextMeasure = useCursor ? cursor!.hasNextMeasure : predNext !== null;
  const snaps = getLiveVariationRodaSnapshots(nextMeasureIdx), nextSig = useCursor ? cursor!.nextTimeSig : (stCur.measureTimeSigs?.[nextMeasureIdx] || stCur.timeSig || '4/4');
  const effPrevM = useCursor ? cursor!.prevMeasureIdx : snaps.prevMeasureIdx, effHasPrev = useCursor ? cursor!.hasPrevMeasure : snaps.hasPrevMeasure;
  const prevSig = useCursor ? cursor!.prevTimeSig : (effPrevM !== null ? (stCur.measureTimeSigs?.[effPrevM] || stCur.timeSig || '4/4') : localTimeSig);
  const sweepMode = storeSt.rodaSweepMode || 'sweep6h';
  const audibleSec = Math.max(0, ctxTime - getLockedVisualDelaySec());

  const activeVisibleTracks = resolveOrderedVisibleRodaTracks(liveRawTracks, { ...(stCur.rodaFilterProps || {}), isMobile: isMobileDevice, showLinkedTracksOnRoda: stCur.explicitShowLinkedTracksOnRoda ?? storeSt.showLinkedTracksOnRoda }, liveRodaOrder);
  if (!isCurrentlyPlaying) rt.preRollTargetMeasureIdx = null;
  else if (isPreRollNow) rt.preRollTargetMeasureIdx = measureIdx;

  const hasVisibleAnacForPreRoll = Boolean(
    rt.preRollTargetMeasureIdx === measureIdx &&
    !effHasPrev &&
    hasAnyVisibleVocalAnacrusis(activeVisibleTracks, liveRawTracks, measureIdx, localTimeSig, soloId)
  );
  const rawProbeRatio = useCursor ? cursor!.progressRatio : (isPlayingGrid ? (live?.ratio ?? 0) : -1);
  const usePreRollVirtualPrev = Boolean(
    isCurrentlyPlaying && !isPreRollNow && isPlayingGrid && hasVisibleAnacForPreRoll && rawProbeRatio >= 0 && rawProbeRatio < 0.56
  );
  if (isCurrentlyPlaying && !isPreRollNow && rt.preRollTargetMeasureIdx !== null && !usePreRollVirtualPrev) {
    rt.preRollTargetMeasureIdx = null;
  }

  const rotor = syncRodaTwinRotor({
    needleEl: rt.needleGroupRef.current, broomEl: rt.broomGroupRef.current, isCurrentlyPlaying, isEco, rodaSweepMode: sweepMode, cursor, live,
    visualCtxSec: ctxTime, audibleSec, isAudioAdvancing: isVisualClockAdvancing(),
    currTimeSig: localTimeSig, nextTimeSig: nextSig, prevTimeSig: prevSig, hasPrevMeasure: effHasPrev || usePreRollVirtualPrev, hasNextMeasure, frozenStickAngleRef: rt.frozenStickAngleRef, rotorCache: rt.rotorCache,
  });
  const isPlayheadActive = isPlayingGrid || isFrozen, playheadRatio = isFrozen ? frozenPlaybackState.progress : (isPlayingGrid ? rotor.progressRatio : -1);
  syncLiveVariationRodaVisualFrame(isPlayheadActive, measureIdx, Math.max(0, playheadRatio), rt.activeVariationsRef, useCursor ? cursor!.seqId : (isPlayingGrid ? (live?.measureSeqId ?? 0) : 0));

  const visSig = buildVisibleRodaSignature(activeVisibleTracks), isHeavyDisabled = isEco || isMobileDevice;
  if (rt.lastVisSig !== visSig) { rt.lastVisSig = visSig; rt.clearStepCaches(); }

  const soloVarId = stCur.soloPatternVariationId ?? null;
  const ringsSig = buildRodaRingsLayerSignature(activeVisibleTracks, liveRawTracks, isCurrentlyPlaying ? 0 : measureIdx, localTimeSig, soloId, soloVarId, undefined, isCurrentlyPlaying, isEco, rt.getLiveActivePatternId);
  const nextBgSig = `${targetPx}_${localTimeSig}_${localTicks}_${Boolean(theme.isDark)}_${isHeavyDisabled}_${ringsSig}`;
  if (rt.lastBgSig !== nextBgSig) { rt.isBgCached = false; rt.lastBgSig = nextBgSig; }

  if (!rt.isBgCached && bgCtx) {
    bgCtx.setTransform(1, 0, 0, 1, 0, 0); bgCtx.clearRect(0, 0, bgCanvas.width, bgCanvas.height); bgCtx.setTransform(scaleFactor, 0, 0, scaleFactor, 0, 0);
    drawAlfaiaBackground(bgCtx, 1200, localTimeSig, localTicks, 600, 600, theme, isHeavyDisabled);
    drawRodaRingsAndLabels(bgCtx, activeVisibleTracks, liveRawTracks, isCurrentlyPlaying ? 0 : measureIdx, localTimeSig, soloId, soloVarId, undefined, isCurrentlyPlaying, isEco, 600, 600, theme.skinBorder, theme.skinInk, rt.getLiveActivePatternId);
    recordPerfCanvasDraw(1); rt.isBgCached = true;
  }

  const preRollBpm = (stCur.measureBpms?.[measureIdx] || stCur.bpm || storeSt.bpm || 100);
  const preRollInfo = computePreRollVoiceRatio({ isPreRollNow, cursor, live, audibleSec, timeSig: localTimeSig, bpm: preRollBpm });
  const nVis = activeVisibleTracks.length, dynamicScale = nVis === 0 ? 1 : (nVis <= 2 ? 1.95 : 1 + ((10 - Math.min(nVis, 10)) * 0.08));
  syncRodaStepsCanvas({
    ctx, canvasPx: canvas.width, scaleFactor, state: stepsState, visibleTracks: activeVisibleTracks, rawTracks: liveRawTracks, visSig,
    isCurrentlyPlaying, isPlayheadActive, isPreRollNow, usePreRollVirtualPrev, disableSmoothBroomFade, playheadRatio, rodaSweepMode: sweepMode, measureIdx, nextMeasureIdx, prevMeasureIdx: effPrevM, hasPrevMeasure: effHasPrev, hasNextMeasure,
    currTimeSig: localTimeSig, nextTimeSig: nextSig, prevTimeSig: prevSig, soloId, soloVarId, dynamicScale, isEco, isDark: Boolean(theme.isDark),
    isLeftHanded: Boolean(stCur.isLeftHanded), themeWood: theme.skinWood, themeBorder: theme.skinBorder, themeText: theme.skinInk, voiceColors: theme, activeVariationsRef: rt.activeVariationsRef,
  });
  paintRodaHitBounceCanvas({
    hitCanvas: rt.hitDomRefs.hitCanvasRef.current, targetPx, scaleFactor, state: hitBounceState, visibleTracks: activeVisibleTracks, rawTracks: liveRawTracks,
    isCurrentlyPlaying, isPlayheadActive, isPreRollNow, preRollVoiceRatio: preRollInfo.isLastPreRollBar ? preRollInfo.ratio : -1, usePreRollVirtualPrev, disableAnimations, disableSmoothBroomFade, isEco, playheadRatio, rodaSweepMode: sweepMode, measureIdx, nextMeasureIdx, prevMeasureIdx: effPrevM,
    hasPrevMeasure: effHasPrev, hasNextMeasure, currTimeSig: localTimeSig, nextTimeSig: nextSig, prevTimeSig: prevSig, soloId, dynamicScale,
    isLeftHanded: Boolean(stCur.isLeftHanded), themeWood: theme.skinWood, themeBorder: theme.skinBorder, voiceColors: theme, activeVariationsRef: rt.activeVariationsRef,
  });
  syncRodaHitAndHaloDom({ haloGroupEl: rt.hitDomRefs.haloGroupRef.current, haloOuterEl: rt.hitDomRefs.haloOuterRef.current, haloInnerEl: rt.hitDomRefs.haloInnerRef.current, cache: rt.hitDomCache, haloState, isCurrentlyPlaying, disableAnimations, live, localTimeSig, playheadRatio, cursor, audibleSec });
  syncKaraokeOverlayLayer({
    karaokeCanvas: rt.karaokeCanvasRef.current,
    targetPx,
    measureIdx,
    playheadRatio,
    preRollVoiceRatio: preRollInfo.isLastPreRollBar ? preRollInfo.ratio : -1,
    isPreRollNow,
    isPlayheadActive,
    stateVal: { ...stCur, tracks: activeVisibleTracks, rawTracks: liveRawTracks },
    dynamicScale,
    isHeavyDisabled,
    theme,
    cache: karaokeCache,
  });
  if (!isCurrentlyPlaying && isMetronomeHaloAnimating(haloState)) rt.scheduleIdleRedraw();
}
