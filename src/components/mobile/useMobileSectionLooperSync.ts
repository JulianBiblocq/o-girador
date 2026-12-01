import { useEffect, useState, useRef, useCallback, MutableRefObject } from 'react';
import { getLastAudibleTick, getLiveOrStoreMeasure, subscribeToTick, unsubscribeFromTick } from '../../audio/visualTickBuffer';
import { SongSection } from '../../types';

interface UseMobileSectionLooperSyncArgs {
  topSections: SongSection[];
  storeMeasure: number;
  isPlaying: boolean;
  containerRef: MutableRefObject<HTMLDivElement | null>;
  pillRefs: MutableRefObject<(HTMLButtonElement | null)[]>;
}

/**
 * Synchronise le centrage horizontal du ruban mobile sans reflow en lecture (< 85 lignes).
 */
export function useMobileSectionLooperSync({
  topSections,
  storeMeasure,
  isPlaying,
  containerRef,
  pillRefs,
}: UseMobileSectionLooperSyncArgs): number {
  const layoutCacheRef = useRef<{ containerW: number; pillCenters: number[] }>({
    containerW: 0,
    pillCenters: [],
  });

  const findSecIdx = useCallback(
    (m: number) => {
      const idx = topSections.findIndex((s) => m >= s.startMeasure && m <= s.endMeasure);
      return idx >= 0 ? idx : 0;
    },
    [topSections]
  );

  const [activeIdx, setActiveIdx] = useState<number>(() => findSecIdx(getLiveOrStoreMeasure(storeMeasure)));
  const activeIdxRef = useRef(activeIdx);
  activeIdxRef.current = activeIdx;

  useEffect(() => {
    const container = containerRef.current;
    if (!container || topSections.length === 0) return;
    const measureLayout = () => {
      layoutCacheRef.current = {
        containerW: container.clientWidth,
        pillCenters: topSections.map((_, i) => {
          const el = pillRefs.current[i];
          return el ? el.offsetLeft + el.offsetWidth * 0.5 : 0;
        }),
      };
      const cx = layoutCacheRef.current.pillCenters[activeIdxRef.current];
      if (cx !== undefined && layoutCacheRef.current.containerW > 0) {
        container.scrollLeft = Math.max(0, cx - layoutCacheRef.current.containerW * 0.5);
      }
    };
    measureLayout();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measureLayout) : null;
    ro?.observe(container);
    return () => ro?.disconnect();
  }, [topSections, containerRef, pillRefs]);

  useEffect(() => {
    const container = containerRef.current;
    const { containerW, pillCenters } = layoutCacheRef.current;
    const cx = pillCenters[activeIdx];
    if (!container || cx === undefined || containerW <= 0) return;
    const targetLeft = Math.max(0, cx - containerW * 0.5);
    if (!isPlaying) {
      container.scrollLeft = targetLeft;
      return;
    }
    const timer = window.setTimeout(() => {
      if (containerRef.current) containerRef.current.scrollLeft = targetLeft;
    }, 55);
    return () => window.clearTimeout(timer);
  }, [activeIdx, isPlaying, containerRef]);

  useEffect(() => {
    if (!isPlaying) setActiveIdx(findSecIdx(storeMeasure));
  }, [isPlaying, storeMeasure, findSecIdx]);

  useEffect(() => {
    if (!isPlaying || topSections.length === 0) return;
    const syncSec = (m: number) => {
      const next = findSecIdx(m);
      if (next !== activeIdxRef.current) {
        activeIdxRef.current = next;
        setActiveIdx(next);
      }
    };
    const last = getLastAudibleTick();
    if (last && last.step >= 0 && !last.isPreRoll) syncSec(last.measure);
    const onTick = (evt: any) => {
      if (evt && evt.step >= 0 && !evt.isPreRoll) syncSec(evt.measure ?? 0);
    };
    subscribeToTick(onTick);
    return () => unsubscribeFromTick(onTick);
  }, [isPlaying, topSections, findSecIdx]);

  return activeIdx;
}
