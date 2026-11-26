/**
 * paintRodaFrameStep.ts — Exécution d'une trame unifiée de la Roda (< 138 lignes) :
 * - Source de vérité unique `MeasureTimeline` partagée entre le Rotor GPU (`z-[1]`/`z-[5]`) et `stepsCanvas` (`z-[2]`).
 */
import React from 'react';
import { resolvePredictedNextMeasure, VisualTimelineCursor } from '../../audio/clock/measureTimeline';
import { audioEngine } from '../../hooks/useAudioSync';
import { frozenPlaybackState } from '../../hooks/audio-sync/frozenPlaybackState';
import { getLiveVariationRodaSnapshots, syncLiveVariationRodaVisualFrame } from '../../hooks/audio-sync/liveVariationLookaheadEngine';
import { useSequencerStore } from '../../stores/useSequencerStore';
import { getRodaMeasureGeometry } from '../../utils/rodaTimeSigGeometry';
import { LivePlaybackState } from './circleSequencerTypes';
import { composeRodaMeasureLayers } from './composeRodaMeasureLayers';
import { drawActiveStepHitOverlay } from './drawActiveStepHitOverlay';
import { drawAlfaiaBackground } from './drawAlfaiaBackground';
import { drawMetronomeHalo, isMetronomeHaloAnimating, MetronomeHaloState } from './drawMetronomeHalo';
import { buildRodaRingsLayerSignature, drawRodaRingsAndLabels } from './drawRodaRingsAndLabels';
import { buildVisibleRodaSignature, resolveOrderedVisibleRodaTracks } from './resolveVisibleRodaTracks';
import { invalidateKaraokeLayerCache, KaraokeLayerCache, syncKaraokeOverlayLayer } from './rodaKaraokeLayer';
import { invalidateRodaMeasureLayerPool, RodaMeasureLayerPool, syncRodaMeasureLayerPool } from './rodaMeasureLayerCache';
import { scheduleIdleRodaSpritePrewarm } from './rodaSpritePrewarmer';
import { syncRodaTwinRotor } from './syncRodaTwinRotor';

export interface RodaFrameRuntime {
  canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D;
  bgCanvasRef: React.RefObject<HTMLCanvasElement | null>; fallbackBgCanvas: HTMLCanvasElement;
  karaokeCanvasRef: React.RefObject<HTMLCanvasElement | null>;
  needleGroupRef: React.RefObject<HTMLDivElement | null>; broomGroupRef: React.RefObject<HTMLDivElement | null>;
  frozenStickAngleRef: React.MutableRefObject<number>;
  rotorCache: { lastTransform: string; lastBroomVisible: boolean };
  measurePool: RodaMeasureLayerPool; haloState: MetronomeHaloState; karaokeCache: KaraokeLayerCache;
  isBgCached: boolean; lastBgSig: string; lastVisSig: string;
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
  const { canvas, ctx, measurePool, haloState, karaokeCache } = rt;
  const domBg = rt.bgCanvasRef.current, bgCanvas = domBg ?? rt.fallbackBgCanvas, bgCtx = bgCanvas.getContext('2d');
  const storeSt = useSequencerStore.getState(), isEco = Boolean(storeSt.isEcoMode), stCur = rt.stateRef.current;
  const isMobileDevice = Boolean(stCur.isMobile || (typeof window !== 'undefined' && window.innerWidth <= 768));
  const targetPx = resolveCanvasTargetPx(isMobileDevice);

  if (canvas.width !== targetPx || canvas.height !== targetPx || bgCanvas.width !== targetPx || bgCanvas.height !== targetPx) {
    canvas.width = targetPx; canvas.height = targetPx; bgCanvas.width = targetPx; bgCanvas.height = targetPx;
    rt.isBgCached = false; rt.lastBgSig = ''; invalidateKaraokeLayerCache(karaokeCache); invalidateRodaMeasureLayerPool(measurePool);
  }

  const scaleFactor = canvas.width / 1200, live = rt.livePlaybackRef.current, theme = rt.themeRef.current;
  const liveRawTracks = stCur.explicitTracks ?? storeSt.tracks, liveRodaOrder = stCur.explicitRodaTrackOrder ?? storeSt.rodaTrackOrder;
  const isCurrentlyPlaying = Boolean(stCur.isPlaying || audioEngine?.getIsPlaying());
  const isPreRollNow = Boolean(live?.isPreRoll || cursor?.isPreRoll);
  const useCursor = Boolean(isCurrentlyPlaying && !isPreRollNow && cursor?.valid);
  const isPlayingGrid = Boolean(useCursor || (isCurrentlyPlaying && (live as any)?.isPlaying !== false && !isPreRollNow && live.step >= 0));
  const isFrozen = !isPlayingGrid && frozenPlaybackState.active;

  const measureIdx = isFrozen ? frozenPlaybackState.measure : useCursor ? cursor!.measureIdx : isPlayingGrid ? live.measure : (rt.pendingTargetMeasureRef.current ?? stCur.currentMeasure);
  const localTimeSig = useCursor ? cursor!.currTimeSig : (stCur.measureTimeSigs?.[measureIdx] || stCur.timeSig || '4/4');
  const localTicks = getRodaMeasureGeometry(localTimeSig).maxTicks, totalM = storeSt.totalMeasures || 1, soloId = stCur.soloPatternPlayId ?? null;
  const predNext = resolvePredictedNextMeasure(measureIdx, totalM, soloId, storeSt);
  const nextMeasureIdx = useCursor ? cursor!.nextMeasureIdx : (predNext ?? ((measureIdx + 1) % totalM));
  const hasNextMeasure = useCursor ? cursor!.hasNextMeasure : predNext !== null;
  const snaps = getLiveVariationRodaSnapshots(nextMeasureIdx);
  const nextSig = useCursor ? cursor!.nextTimeSig : (stCur.measureTimeSigs?.[nextMeasureIdx] || stCur.timeSig || '4/4');
  const effPrevM = useCursor ? cursor!.prevMeasureIdx : snaps.prevMeasureIdx;
  const effHasPrev = useCursor ? cursor!.hasPrevMeasure : snaps.hasPrevMeasure;
  const prevSig = useCursor ? cursor!.prevTimeSig : (effPrevM !== null ? (stCur.measureTimeSigs?.[effPrevM] || stCur.timeSig || '4/4') : localTimeSig);
  const sweepMode = storeSt.rodaSweepMode || 'sweep6h';

  const rotor = syncRodaTwinRotor({
    needleEl: rt.needleGroupRef.current, broomEl: rt.broomGroupRef.current, isCurrentlyPlaying, isEco,
    rodaSweepMode: sweepMode, cursor, live, visualCtxSec: ctxTime, currTimeSig: localTimeSig, nextTimeSig: nextSig,
    prevTimeSig: prevSig, hasPrevMeasure: effHasPrev, hasNextMeasure, frozenStickAngleRef: rt.frozenStickAngleRef, rotorCache: rt.rotorCache,
  });
  const isPlayheadActive = isPlayingGrid || isFrozen;
  const playheadRatio = isFrozen ? frozenPlaybackState.progress : (isPlayingGrid ? rotor.progressRatio : -1);
  syncLiveVariationRodaVisualFrame(isPlayheadActive, measureIdx, Math.max(0, playheadRatio), rt.activeVariationsRef, useCursor ? cursor!.seqId : (isPlayingGrid ? (live?.measureSeqId ?? 0) : 0));

  const activeVisibleTracks = resolveOrderedVisibleRodaTracks(liveRawTracks, {
    ...(stCur.rodaFilterProps || {}), isMobile: isMobileDevice,
    showLinkedTracksOnRoda: stCur.explicitShowLinkedTracksOnRoda ?? storeSt.showLinkedTracksOnRoda,
  }, liveRodaOrder);
  const visSig = buildVisibleRodaSignature(activeVisibleTracks), isHeavyDisabled = isEco || isMobileDevice;
  if (rt.lastVisSig !== visSig) {
    rt.lastVisSig = visSig; rt.clearStepCaches();
    scheduleIdleRodaSpritePrewarm(activeVisibleTracks, liveRawTracks, Boolean(stCur.isLeftHanded), stCur.timeSig, stCur.measureTimeSigs);
  }

  const soloVarId = stCur.soloPatternVariationId ?? null, currVarMap = snaps.currentStepsByTrackId || rt.activeVariationsRef?.current;
  const ringsSig = buildRodaRingsLayerSignature(activeVisibleTracks, liveRawTracks, measureIdx, localTimeSig, soloId, soloVarId, currVarMap, isPlayheadActive, isEco, rt.getLiveActivePatternId);
  const nextBgSig = `${localTimeSig}_${localTicks}_${Boolean(theme.isDark)}_${isHeavyDisabled}_${ringsSig}`;
  if (rt.lastBgSig !== nextBgSig) { rt.isBgCached = false; rt.lastBgSig = nextBgSig; }

  if (!rt.isBgCached && bgCtx) {
    bgCtx.setTransform(1, 0, 0, 1, 0, 0); bgCtx.clearRect(0, 0, bgCanvas.width, bgCanvas.height);
    bgCtx.setTransform(scaleFactor, 0, 0, scaleFactor, 0, 0);
    drawAlfaiaBackground(bgCtx, 1200, localTimeSig, localTicks, 600, 600, theme, isHeavyDisabled);
    drawRodaRingsAndLabels(bgCtx, activeVisibleTracks, liveRawTracks, measureIdx, localTimeSig, soloId, soloVarId, currVarMap, isPlayheadActive, isEco, 600, 600, theme.skinBorder, theme.skinInk, rt.getLiveActivePatternId);
    rt.isBgCached = true;
  }

  const nVis = activeVisibleTracks.length, dynamicScale = nVis === 0 ? 1 : (nVis <= 2 ? 1.95 : 1 + ((10 - Math.min(nVis, 10)) * 0.08));
  syncRodaMeasureLayerPool({
    pool: measurePool, targetPx, measureIdx, nextMeasureIdx, prevMeasureIdx: effPrevM, hasPrevMeasure: effHasPrev,
    isPlayheadActive, playheadRatio, visibleTracks: activeVisibleTracks, rawTracks: liveRawTracks, visSig, dynamicScale, isEco,
    themeBorder: theme.skinBorder, themeWood: theme.skinWood, themeText: theme.skinInk, isDark: Boolean(theme.isDark),
    getLiveActivePatternId: rt.getLiveActivePatternId, livePlaybackRef: rt.livePlaybackRef, stateVal: stCur, pendingTargetMeasureRef: rt.pendingTargetMeasureRef, activeVariationsRef: rt.activeVariationsRef,
  });

  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1.0; ctx.globalCompositeOperation = 'source-over';
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  if (!domBg) ctx.drawImage(bgCanvas, 0, 0, canvas.width, canvas.height);

  composeRodaMeasureLayers({
    ctx, canvasPx: canvas.width, scaleFactor, pool: measurePool, isPlayheadActive, playheadRatio,
    rodaSweepMode: sweepMode, measureIdx, nextMeasureIdx, prevMeasureIdx: effPrevM, hasPrevMeasure: effHasPrev, hasNextMeasure,
    currTimeSig: localTimeSig, nextTimeSig: nextSig, prevTimeSig: prevSig, visibleTracks: activeVisibleTracks, rawTracks: liveRawTracks,
    dynamicScale, isEco, isLeftHanded: Boolean(stCur.isLeftHanded), soloId, themeWood: theme.skinWood, themeBorder: theme.skinBorder, themeText: theme.skinInk, activeVariationsRef: rt.activeVariationsRef,
  });

  ctx.setTransform(scaleFactor, 0, 0, scaleFactor, 0, 0);
  if (isPlayheadActive) drawActiveStepHitOverlay({ ctx, visibleTracks: activeVisibleTracks, rawTracks: liveRawTracks, measureIdx, nextMeasureIdx, activeTimeSig: localTimeSig, playheadRatio, dynamicScale, isEco, isLeftHanded: Boolean(stCur.isLeftHanded), soloId, themeWood: theme.skinWood, themeBorder: theme.skinBorder, themeText: theme.skinInk, activeVariationsRef: rt.activeVariationsRef });
  drawMetronomeHalo(ctx, 600, 600, live, isCurrentlyPlaying, localTimeSig, Math.max(0, playheadRatio), Boolean(theme.isDark), isEco, haloState);
  ctx.setTransform(1, 0, 0, 1, 0, 0);

  syncKaraokeOverlayLayer(rt.karaokeCanvasRef.current, targetPx, isCurrentlyPlaying, localTicks, live, { ...stCur, tracks: activeVisibleTracks, rawTracks: liveRawTracks }, dynamicScale, isHeavyDisabled, karaokeCache);
  if (!isCurrentlyPlaying && isMetronomeHaloAnimating(haloState)) rt.scheduleIdleRedraw();
}
