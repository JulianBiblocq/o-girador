/**
 * Ruban dynamique des sections scrollable au doigt et auto-centré à 12h sans reflow en lecture (< 105 lignes).
 */
import React, { useRef, useMemo } from 'react';
import { Repeat } from 'lucide-react';
import { useSequencerStore } from '../../stores/useSequencerStore';
import { getLiveOrStoreMeasure } from '../../audio/visualTickBuffer';
import { clearPendingEndStopTimer } from '../../hooks/audio-sync/pendingEndStopTimer';
import { SongSection } from '../../types';
import { filterTopLevelSections } from '../../utils/sections/resolveTopLevelSectionForMeasure';
import { getContrastTextColor, resolveColorToHex } from '../../utils/contrastHelpers';
import { useMobileSectionLooperSync } from './useMobileSectionLooperSync';

interface Props {
  isPlaying: boolean;
  onNavigateMeasure?: (m: number) => void;
}

export const MobileSectionLooper: React.FC<Props> = ({ isPlaying, onNavigateMeasure }) => {
  const songSections = useSequencerStore((s) => s.songSections || []);
  const storeMeasure = useSequencerStore((s) => s.currentMeasure);
  const loopStartMeasure = useSequencerStore((s) => s.loopStartMeasure);
  const loopEndMeasure = useSequencerStore((s) => s.loopEndMeasure);
  const isLoopRegionActive = useSequencerStore((s) => s.isLoopRegionActive);
  const setLoopStartMeasure = useSequencerStore((s) => s.setLoopStartMeasure);
  const setLoopEndMeasure = useSequencerStore((s) => s.setLoopEndMeasure);
  const setIsLoopRegionActive = useSequencerStore((s) => s.setIsLoopRegionActive);
  const setPendingLoopRange = useSequencerStore((s) => s.setPendingLoopRange);

  const containerRef = useRef<HTMLDivElement>(null);
  const pillRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const topSections = useMemo(() => filterTopLevelSections(songSections), [songSections]);

  const activeIdx = useMobileSectionLooperSync({
    topSections,
    storeMeasure,
    isPlaying,
    containerRef,
    pillRefs,
  });

  const handleSectionClick = (sec: SongSection, e: React.MouseEvent) => {
    e.stopPropagation();
    clearPendingEndStopTimer();
    const st = useSequencerStore.getState();
    st.clearLoopExitRequest();
    st.setIsLoopBypassed(false);
    st.setCurrentLoopIteration(1);
    if (e.shiftKey && loopStartMeasure !== null) {
      setLoopStartMeasure(Math.min(loopStartMeasure, sec.startMeasure));
      setLoopEndMeasure(Math.max(loopEndMeasure ?? loopStartMeasure, sec.endMeasure));
      setIsLoopRegionActive(true);
      return;
    }
    if (isLoopRegionActive && loopStartMeasure === sec.startMeasure && loopEndMeasure === sec.endMeasure) {
      setIsLoopRegionActive(false);
      setPendingLoopRange(null);
    } else {
      setLoopStartMeasure(sec.startMeasure);
      setLoopEndMeasure(sec.endMeasure);
      setIsLoopRegionActive(true);
      const liveM = getLiveOrStoreMeasure(storeMeasure);
      if (!isPlaying || liveM < sec.startMeasure || liveM > sec.endMeasure) onNavigateMeasure?.(sec.startMeasure);
    }
  };

  return (
    <div
      ref={containerRef}
      onWheel={(e) => { if (containerRef.current && Math.abs(e.deltaY) > Math.abs(e.deltaX)) containerRef.current.scrollLeft += e.deltaY; }}
      className="relative w-full h-10 overflow-x-auto no-scrollbar [&::-webkit-scrollbar]:hidden flex items-center touch-pan-x select-none z-30 border-b-2 border-[var(--cordel-border)] bg-[var(--cordel-surface)] gap-1.5"
      style={{ scrollbarWidth: 'none', msOverflowStyle: 'none', maskImage: 'linear-gradient(to right, transparent, black 8%, black 92%, transparent)', WebkitMaskImage: 'linear-gradient(to right, transparent, black 8%, black 92%, transparent)' }}
    >
      <div className="shrink-0 w-[calc(50%-24px)]" />
      {topSections.map((sec, idx) => {
        const isCurrent = idx === activeIdx;
        const isLooped = isLoopRegionActive && loopStartMeasure !== null && loopEndMeasure !== null && sec.startMeasure >= loopStartMeasure && sec.endMeasure <= loopEndMeasure;
        const fallbackBg = isLooped ? 'var(--cordel-wood)' : isCurrent ? 'var(--cordel-accent)' : 'var(--cordel-parchment-bg)';
        const bgColor = resolveColorToHex(sec.color) || sec.color || fallbackBg;
        const textColor = getContrastTextColor(bgColor);
        const stateCls = isLooped
          ? 'border-[var(--cordel-ink-dark)] ring-2 ring-[var(--cordel-gold)] shadow-[2px_2px_0px_var(--cordel-ink-dark)] opacity-100'
          : isCurrent
            ? 'border-[var(--cordel-ink-dark)] shadow-[2px_2px_0px_var(--cordel-ink-dark)] opacity-100'
            : 'border-[var(--cordel-ink-dark)]/70 opacity-80 hover:opacity-100 shadow-[1px_1px_0px_var(--cordel-shadow-color)]';
        return (
          <button
            key={sec.id}
            type="button"
            ref={(el) => { pillRefs.current[idx] = el; }}
            onClick={(e) => handleSectionClick(sec, e)}
            style={{ backgroundColor: bgColor, color: textColor }}
            className={`h-7 min-h-[28px] px-2.5 text-xs font-cactus font-bold uppercase border-2 rounded-none shrink-0 flex items-center gap-1 cursor-pointer ${stateCls}`}
            title={`${sec.name} (${sec.startMeasure + 1}-${sec.endMeasure + 1})`}
          >
            {isLooped && <Repeat size={10} className="shrink-0" style={{ color: textColor }} />}
            <span className="whitespace-nowrap truncate max-w-[120px]" style={{ color: textColor }}>{sec.name}</span>
            <span className="text-[9px] font-mono opacity-85 whitespace-nowrap" style={{ color: textColor }}>M{sec.startMeasure + 1}-{sec.endMeasure + 1}</span>
          </button>
        );
      })}
      <div className="shrink-0 w-[calc(50%-24px)]" />
    </div>
  );
};
