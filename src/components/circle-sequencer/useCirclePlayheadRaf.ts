import React, { useEffect, useRef } from 'react';
import { getVisualContextTimeSec, resolvePredictedNextMeasure, resolveVisualCursor, sampleVisualAudioClock, VisualTimelineCursor } from '../../audio/visualTickBuffer';
import { frozenPlaybackState } from '../../hooks/audio-sync/frozenPlaybackState';
import { getLiveVariationRodaSnapshots } from '../../hooks/audio-sync/liveVariationLookaheadEngine';
import { audioEngine } from '../../hooks/useAudioSync';
import { useSequencerStore } from '../../stores/useSequencerStore';
import { useTransportStore } from '../../stores/useTransportStore';
import { isDetailEditorOpen } from '../controls/vuMeterTicker';
import { attachRodaIdleDirtyListeners } from './attachRodaIdleDirtyListeners';
import { LivePlaybackState } from './circleSequencerTypes';
import { createMetronomeHaloState } from './drawMetronomeHalo';
import { executePaintRodaFrame, resolveCanvasTargetPx, RodaFrameRuntime, RodaHitDomRefs } from './paintRodaFrameStep';
import { createKaraokeLayerCache, invalidateKaraokeLayerCache } from './rodaKaraokeLayer';
import { createRodaHitBounceState, purgeRodaHitBounceCanvas } from './rodaHitBounceDirtyBuffer';
import { createRodaStepsCanvasState, invalidateRodaStepsCanvasState } from './rodaStepsCanvasPainter';
import { clearRodaToadaTrackCache } from './rodaToadaTrackCache';
import { clearRodaTrackFrameCache } from './rodaTrackFrameCache';
import { createRodaHitDomCache } from './syncRodaHitAndHaloDom';
import { cancelRodaTwinRotorAnimations, RodaRotorCache, syncRodaTwinRotor } from './syncRodaTwinRotor';
import { useThemeColors } from './useThemeColors';

export function useCirclePlayheadRaf(
  bgCanvasRef: React.RefObject<HTMLCanvasElement | null>,
  canvasRef: React.RefObject<HTMLCanvasElement | null>,
  karaokeCanvasRef: React.RefObject<HTMLCanvasElement | null>,
  needleGroupRef: React.RefObject<HTMLDivElement | null>,
  broomGroupRef: React.RefObject<HTMLDivElement | null>,
  hitDomRefs: RodaHitDomRefs,
  isActive: boolean,
  stateRef: React.MutableRefObject<any>,
  livePlaybackRef: React.MutableRefObject<LivePlaybackState>,
  frozenStickAngleRef: React.MutableRefObject<number>,
  pendingTargetMeasureRef: React.MutableRefObject<number | null>,
  getLiveActivePatternId: (t: any) => number | null,
  activeVariationsRef?: React.MutableRefObject<{ [trackId: number]: any }>
): () => void {
  const visibleRef = useRef(isActive);
  const requestRedrawRef = useRef<() => void>(() => {});
  const themeRef = useThemeColors(() => requestRedrawRef.current());

  useEffect(() => {
    visibleRef.current = isActive;
    if (isActive) requestRedrawRef.current();
  }, [isActive]);

  useEffect(() => {
    const canvas = canvasRef.current, ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;

    const initPx = resolveCanvasTargetPx(Boolean(stateRef.current.isMobile));
    const fallbackBgCanvas = document.createElement('canvas');
    fallbackBgCanvas.width = initPx; fallbackBgCanvas.height = initPx;
    const stepsState = createRodaStepsCanvasState();
    let idleRafId: number | null = null;

    const clearStepCaches = () => {
      clearRodaTrackFrameCache();
      clearRodaToadaTrackCache();
      invalidateRodaStepsCanvasState(stepsState);
      purgeRodaHitBounceCanvas(hitDomRefs.hitCanvasRef.current, rt.hitBounceState);
    };

    const rt: RodaFrameRuntime = {
      canvas, ctx, bgCanvasRef, fallbackBgCanvas, karaokeCanvasRef, needleGroupRef, broomGroupRef,
      hitDomRefs, hitDomCache: createRodaHitDomCache(), hitBounceState: createRodaHitBounceState(),
      frozenStickAngleRef, rotorCache: { lastTransform: '', lastBroomVisible: false } as RodaRotorCache,
      stepsState, haloState: createMetronomeHaloState(), karaokeCache: createKaraokeLayerCache(),
      isBgCached: false, lastBgSig: '', lastVisSig: '', preRollTargetMeasureIdx: null,
      stateRef, livePlaybackRef, pendingTargetMeasureRef, themeRef,
      getLiveActivePatternId, activeVariationsRef, clearStepCaches, scheduleIdleRedraw: () => {},
    };

    const syncIdleRotorNow = () => {
      const storeSt = useSequencerStore.getState(), stCur = stateRef.current, live = livePlaybackRef.current;
      const isPlayingNow = Boolean(stCur.isPlaying || storeSt.isPlaying || useTransportStore.getState().isPlaying || audioEngine?.getIsPlaying());
      const clk = sampleVisualAudioClock(undefined, undefined, false);
      const cur = isPlayingNow ? resolveVisualCursor(clk.audibleSec) : null;
      const mIdx = !isPlayingNow && frozenPlaybackState.active
        ? frozenPlaybackState.measure
        : (cur?.valid && !cur.isPreRoll ? cur.measureIdx : (pendingTargetMeasureRef.current ?? stCur.explicitCurrentMeasure ?? storeSt.currentMeasure ?? 0));
      const cSig = stCur.measureTimeSigs?.[mIdx] || stCur.timeSig || '4/4';
      const predNext = resolvePredictedNextMeasure(mIdx, storeSt.totalMeasures || 1, stCur.soloPatternPlayId ?? null, storeSt);
      const nextM = predNext ?? ((mIdx + 1) % Math.max(1, storeSt.totalMeasures || 1));
      const snaps = getLiveVariationRodaSnapshots(nextM);
      const prevM = snaps.prevMeasureIdx;
      syncRodaTwinRotor({
        needleEl: needleGroupRef.current, broomEl: broomGroupRef.current, isCurrentlyPlaying: isPlayingNow,
        isEco: Boolean(storeSt.isEcoMode), rodaSweepMode: storeSt.rodaSweepMode || 'sweep6h',
        cursor: cur, live, visualCtxSec: clk.visualCtxSec, audibleSec: clk.audibleSec, isAudioAdvancing: clk.isAudioAdvancing, currTimeSig: cSig,
        nextTimeSig: stCur.measureTimeSigs?.[nextM] || stCur.timeSig || '4/4',
        prevTimeSig: prevM !== null ? (stCur.measureTimeSigs?.[prevM] || stCur.timeSig || '4/4') : cSig,
        hasPrevMeasure: snaps.hasPrevMeasure, hasNextMeasure: predNext !== null, frozenStickAngleRef, rotorCache: rt.rotorCache,
      });
    };

    const paintRodaFrame = (ctxTime: number, cursor?: VisualTimelineCursor | null) => {
      if (!visibleRef.current || isDetailEditorOpen()) return;
      executePaintRodaFrame(rt, ctxTime, cursor);
    };

    const scheduleIdleRedraw = () => {
      if (!visibleRef.current || idleRafId !== null || typeof requestAnimationFrame !== 'function') return;
      idleRafId = requestAnimationFrame(() => {
        idleRafId = null;
        const clk = sampleVisualAudioClock(undefined, undefined, false);
        paintRodaFrame(clk.visualCtxSec, resolveVisualCursor(clk.audibleSec));
      });
    };
    rt.scheduleIdleRedraw = scheduleIdleRedraw;

    const invalidateAndRedraw = () => {
      rt.isBgCached = false; rt.lastBgSig = ''; clearStepCaches();
      invalidateKaraokeLayerCache(rt.karaokeCache);
      syncIdleRotorNow();
      scheduleIdleRedraw();
    };
    requestRedrawRef.current = invalidateAndRedraw;
    const detach = attachRodaIdleDirtyListeners(canvas, { paintRodaFrame, scheduleIdleRedraw, invalidateAndRedraw });
    if (visibleRef.current) paintRodaFrame(getVisualContextTimeSec(), null);

    return () => {
      if (idleRafId !== null) cancelAnimationFrame(idleRafId);
      cancelRodaTwinRotorAnimations(rt.rotorCache);
      detach();
      fallbackBgCanvas.width = 0; fallbackBgCanvas.height = 0;
    };
  }, []);

  return () => requestRedrawRef.current();
}
