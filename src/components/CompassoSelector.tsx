import React, { useMemo, useRef } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useSequencerStore } from '../stores/useSequencerStore';
import { useAudio } from '../contexts/AudioContext';
import { getExpandedMeasures } from '../utils/measureHelpers';
import { useCompassoTickSync } from './roda/useCompassoTickSync';

interface CompassoSelectorProps {
  className?: string;
  style?: React.CSSProperties;
  isActive?: boolean;
  compact?: boolean;
}

export const CompassoSelector: React.FC<CompassoSelectorProps> = ({
  className = '',
  style,
  isActive = true,
  compact = false,
}) => {
  const lang = useSequencerStore((state) => state.lang);
  const currentMeasure = useSequencerStore((state) => state.currentMeasure);
  const totalMeasures = useSequencerStore((state) => state.totalMeasures);
  const songSections = useSequencerStore((state) => state.songSections);
  const currentExpandedMeasureIdx = useSequencerStore((state) => state.currentExpandedMeasureIdx);
  const queuedExpandedMeasureIdx = useSequencerStore((state) => state.queuedExpandedMeasureIdx);
  const isPlaying = useSequencerStore((state) => state.isPlaying);

  const audio = useAudio();
  const expanded = useMemo(() => getExpandedMeasures(totalMeasures, songSections), [totalMeasures, songSections]);
  const displayTotal = expanded.length > 0 ? expanded.length : totalMeasures;
  const labelSpanRef = useRef<HTMLSpanElement>(null);
  const liveExpandedIdxRef = useRef<number>(currentExpandedMeasureIdx);

  useCompassoTickSync({
    isActive,
    isPlaying,
    currentMeasure,
    expanded,
    displayTotal,
    currentExpandedMeasureIdx,
    queuedExpandedMeasureIdx,
    labelSpanRef,
    liveExpandedIdxRef,
  });

  const effectiveExpandedIdx =
    isPlaying && queuedExpandedMeasureIdx !== null
      ? queuedExpandedMeasureIdx
      : (isPlaying ? liveExpandedIdxRef.current : currentExpandedMeasureIdx);
  const displayMeasure = effectiveExpandedIdx + 1;
  const isArmed = Boolean(isPlaying && queuedExpandedMeasureIdx !== null);

  const navigateStep = (delta: -1 | 1) => {
    if (displayTotal <= 0) return;
    const store = useSequencerStore.getState();
    const baseIdx =
      store.isPlaying && store.queuedExpandedMeasureIdx !== null
        ? store.queuedExpandedMeasureIdx
        : (store.isPlaying ? liveExpandedIdxRef.current : store.currentExpandedMeasureIdx);
    const nextIdx = (baseIdx + delta + displayTotal) % displayTotal;
    const targetBaseMeasure = expanded.length > 0 ? expanded[nextIdx].baseMeasure : nextIdx;
    const targetIteration = expanded.length > 0 ? expanded[nextIdx].iteration : 1;

    if (store.isPlaying) {
      store.armQueuedMeasure(targetBaseMeasure, nextIdx);
    } else {
      liveExpandedIdxRef.current = nextIdx;
      store.clearQueuedMeasure();
      store.setCurrentExpandedMeasureIdx(nextIdx);
    }
    audio.handleTimelineNavigate(targetBaseMeasure, 0, 16, targetIteration);
  };

  const heightCls = compact ? 'h-[32px] min-h-[32px] max-h-[32px] px-1.5 gap-1.5' : 'h-[38px] min-h-[38px] max-h-[38px] px-2 gap-2';
  const stepBtnCls = compact ? 'w-5 h-5' : 'w-6 h-6';

  return (
    <div
      className={`${heightCls} rounded-none bg-[var(--cordel-paper-surface)] text-[var(--cordel-paper-ink)] border-2 border-[var(--cordel-paper-ink)] shadow-[2px_2px_0px_var(--cordel-shadow-color)] box-border flex items-center select-none shrink-0 ${className}`}
      style={style}
    >
      <button
        type="button"
        onClick={(e) => { e.stopPropagation(); navigateStep(-1); }}
        className={`${stepBtnCls} rounded-none border border-[var(--cordel-paper-ink)] bg-[var(--cordel-paper-surface)] text-[var(--cordel-paper-ink)] font-bold text-xs flex items-center justify-center cursor-pointer hover:bg-[var(--cordel-paper-ink)] hover:text-[var(--cordel-paper-surface)] transition-colors shrink-0 active:scale-95`}
        title={lang === 'pt' ? 'Compasso anterior' : 'Mesure précédente'}
      >
        <ChevronLeft size={14} />
      </button>
      <div className="flex flex-col items-center justify-center min-w-[55px]">
        <span className="text-[8px] uppercase opacity-75 tracking-wider font-bold leading-none">
          {lang === 'pt' ? 'Compasso' : 'Mesure'}
        </span>
        <span
          ref={labelSpanRef}
          className={`text-xs font-cactus font-bold leading-tight mt-0.5 transition-colors tabular-nums ${isArmed ? 'text-[var(--vu-level-clip)]' : ''}`}
        >
          {`${displayMeasure} / ${displayTotal}`}
        </span>
      </div>
      <button
        type="button"
        onClick={(e) => { e.stopPropagation(); navigateStep(1); }}
        className={`${stepBtnCls} rounded-none border border-[var(--cordel-paper-ink)] bg-[var(--cordel-paper-surface)] text-[var(--cordel-paper-ink)] font-bold text-xs flex items-center justify-center cursor-pointer hover:bg-[var(--cordel-paper-ink)] hover:text-[var(--cordel-paper-surface)] transition-colors shrink-0 active:scale-95`}
        title={lang === 'pt' ? 'Próximo compasso' : 'Mesure suivante'}
      >
        <ChevronRight size={14} />
      </button>
    </div>
  );
};
