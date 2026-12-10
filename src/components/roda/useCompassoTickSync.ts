import { useEffect, MutableRefObject } from 'react';
import { useSequencerStore } from '../../stores/useSequencerStore';
import { subscribeToTick, unsubscribeFromTick, getLastAudibleTick } from '../../audio/visualTickBuffer';

interface UseCompassoTickSyncArgs {
  isActive: boolean;
  isPlaying: boolean;
  currentMeasure: number;
  expanded: { baseMeasure: number; iteration: number }[];
  displayTotal: number;
  currentExpandedMeasureIdx: number;
  queuedExpandedMeasureIdx: number | null;
  labelSpanRef: MutableRefObject<HTMLSpanElement | null>;
  liveExpandedIdxRef: MutableRefObject<number>;
}

/**
 * Synchronise l'affichage du numéro de mesure hors React (Zero Render Thrashing) en lecture,
 * en pause et à l'arrêt, y compris sur les réinitialisations et navigations synchrones (`⏮ / Home`).
 */
export function useCompassoTickSync({
  isActive,
  isPlaying,
  currentMeasure,
  expanded,
  displayTotal,
  currentExpandedMeasureIdx,
  queuedExpandedMeasureIdx,
  labelSpanRef,
  liveExpandedIdxRef,
}: UseCompassoTickSyncArgs): void {
  useEffect(() => {
    if (isPlaying || queuedExpandedMeasureIdx !== null) return;
    const currentBase = expanded[currentExpandedMeasureIdx]?.baseMeasure;
    let resolvedIdx = currentExpandedMeasureIdx;
    if (currentBase !== currentMeasure) {
      const firstMatch = expanded.findIndex((item) => item.baseMeasure === currentMeasure);
      if (firstMatch !== -1) {
        resolvedIdx = firstMatch;
        useSequencerStore.getState().setCurrentExpandedMeasureIdx(firstMatch);
      } else {
        resolvedIdx = currentMeasure;
      }
    }
    liveExpandedIdxRef.current = resolvedIdx;
    const nextText = `${resolvedIdx + 1} / ${displayTotal}`;
    if (labelSpanRef.current && labelSpanRef.current.textContent !== nextText) {
      labelSpanRef.current.textContent = nextText;
    }
  }, [currentMeasure, expanded, displayTotal, currentExpandedMeasureIdx, queuedExpandedMeasureIdx, isPlaying, labelSpanRef, liveExpandedIdxRef]);

  useEffect(() => {
    if (!isActive) return;
    const resolveExpIdx = (m: number, iter: number) => {
      if (expanded.length === 0) return m;
      const exact = expanded.findIndex((item) => item.baseMeasure === m && item.iteration === iter);
      if (exact !== -1) return exact;
      const first = expanded.findIndex((item) => item.baseMeasure === m);
      return first !== -1 ? first : m;
    };
    let lastM = -1;
    let lastIter = -1;
    let lastQ: number | null | undefined = undefined;
    const updateDom = (m: number, iter: number, forceSync = false) => {
      const qIdx = useSequencerStore.getState().queuedExpandedMeasureIdx;
      if (!forceSync && m === lastM && iter === lastIter && qIdx === lastQ) return;
      lastM = m;
      lastIter = iter;
      lastQ = qIdx;
      const idx = resolveExpIdx(m, iter);
      liveExpandedIdxRef.current = idx;
      const shownIdx = qIdx !== null ? qIdx : idx;
      if (labelSpanRef.current) {
        const nextText = `${shownIdx + 1} / ${displayTotal}`;
        if (labelSpanRef.current.textContent !== nextText) {
          labelSpanRef.current.textContent = nextText;
        }
      }
    };
    if (isPlaying) {
      const last = getLastAudibleTick();
      if (last && last.step >= 0 && !last.isPreRoll) updateDom(last.measure, last.iteration || 1);
    }
    const handleTick = (evt: any) => {
      if (!evt || evt.isPreRoll) return;
      const isResetOrNav = Boolean(evt.isNavigation) || evt.step <= 0;
      if (!isPlaying && !isResetOrNav && !evt.isPaused) return;
      updateDom(evt.measure ?? 0, evt.iteration || 1, isResetOrNav);
    };
    subscribeToTick(handleTick);
    return () => unsubscribeFromTick(handleTick);
  }, [isActive, isPlaying, expanded, displayTotal, queuedExpandedMeasureIdx, labelSpanRef, liveExpandedIdxRef]);
}
