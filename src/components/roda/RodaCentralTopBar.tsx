import React, { useRef, useState, useEffect } from 'react';
import { ArrowUpDown } from 'lucide-react';
import { useSequencerStore } from '../../stores/useSequencerStore';
import { getLastAudibleTick, subscribeToTick, unsubscribeFromTick } from '../../audio/visualTickBuffer';
import { CompassoSelector } from '../CompassoSelector';
import { RodaSectionRibbon } from './RodaSectionRibbon';
import { PistasMestreSignalBadge } from './PistasMestreSignalBadge';
import { RodaSweepModeToggle } from './RodaSweepModeToggle';

interface RodaCentralTopBarProps {
  className?: string;
  isPistasOpen?: boolean;
  isActive?: boolean;
  showReverseTracksBtn?: boolean;
  rightAction?: React.ReactNode;
}

export const RodaCentralTopBar: React.FC<RodaCentralTopBarProps> = ({
  className = '',
  isPistasOpen = false,
  isActive = true,
  showReverseTracksBtn = false,
  rightAction,
}) => {
  const lang = useSequencerStore((s) => s.lang);
  const timeSig = useSequencerStore((s) => s.timeSig);
  const currentMeasure = useSequencerStore((s) => s.currentMeasure);
  const measureTimeSigs = useSequencerStore((s) => s.measureTimeSigs);
  const isPlaying = useSequencerStore((s) => s.isPlaying);
  const handleReverseRodaTracks = useSequencerStore((s) => s.handleReverseRodaTracks);
  const activeTimeSig = (measureTimeSigs && measureTimeSigs[currentMeasure]) || timeSig;

  const containerRef = useRef<HTMLDivElement>(null);
  const formulaSpanRef = useRef<HTMLSpanElement>(null);
  const [isNarrow, setIsNarrow] = useState(false);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || !isActive) return;
    const ro = new ResizeObserver((entries) => {
      if (entries[0]) setIsNarrow(entries[0].contentRect.width < 640);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [isActive]);

  useEffect(() => {
    if (!isActive || !isPlaying) return;
    let lastM = -1;
    const syncFormula = (m: number) => {
      if (m === lastM) return;
      lastM = m;
      const st = useSequencerStore.getState();
      const sig = (st.measureTimeSigs && st.measureTimeSigs[m]) || st.timeSig || '4/4';
      if (formulaSpanRef.current && formulaSpanRef.current.textContent !== sig) {
        formulaSpanRef.current.textContent = sig;
      }
    };
    const last = getLastAudibleTick();
    if (last && last.step >= 0 && !last.isPreRoll) syncFormula(last.measure);
    const onTick = (evt: any) => {
      if (evt && evt.step >= 0 && !evt.isPreRoll) syncFormula(evt.measure ?? 0);
    };
    subscribeToTick(onTick);
    return () => unsubscribeFromTick(onTick);
  }, [isActive, isPlaying]);

  const borderBgClass = isPistasOpen
    ? 'bg-[var(--cordel-bg)] border-b border-[var(--cordel-border)]/20 shadow-sm'
    : 'bg-transparent';
  const reverseTitle = lang === 'pt'
    ? 'Inverter ordem das pistas (Topo ↔ Base / Exterior ↔ Centro)'
    : "Inverser l'ordre des pistes (Haut ↔ Bas / Extérieur ↔ Centre)";

  const renderLeftControls = (compact: boolean) => (
    <div className={`flex items-center ${compact ? 'gap-2' : 'gap-2.5'} shrink-0 z-30`}>
      {showReverseTracksBtn && (
        <button
          type="button"
          onClick={() => handleReverseRodaTracks()}
          title={reverseTitle}
          aria-label={reverseTitle}
          className={`${compact ? 'w-[32px] h-[32px]' : 'w-[38px] h-[38px]'} rounded-none bg-[var(--cordel-paper-surface)] text-[var(--cordel-paper-ink)] border-2 border-[var(--cordel-paper-ink)] shadow-[2px_2px_0px_var(--cordel-shadow-color)] hover:bg-[var(--cordel-wood)] hover:text-[var(--cordel-on-accent)] flex items-center justify-center transition-colors cursor-pointer shrink-0 active:translate-y-[1px]`}
        >
          <ArrowUpDown size={compact ? 14 : 15} strokeWidth={2.2} />
        </button>
      )}
      <CompassoSelector className="shrink-0" isActive={isActive} compact={compact} />
      <PistasMestreSignalBadge isPistasOpen={isPistasOpen} isActive={isActive} />
    </div>
  );

  const renderRightControls = (compact: boolean) => (
    <div className="flex items-center gap-1.5 shrink-0 z-30">
      <RodaSweepModeToggle compact={compact} />
      <div className={`${compact ? 'h-[32px] min-h-[32px] max-h-[32px] px-2 min-w-[65px]' : 'h-[38px] min-h-[38px] max-h-[38px] px-2.5 min-w-[75px]'} rounded-none bg-[var(--cordel-paper-surface)] text-[var(--cordel-paper-ink)] border-2 border-[var(--cordel-paper-ink)] shadow-[2px_2px_0px_var(--cordel-shadow-color)] box-border flex flex-col items-center justify-center select-none shrink-0`}>
        <span className={`${compact ? 'text-[7px]' : 'text-[8px]'} uppercase opacity-75 tracking-wider font-bold leading-none`}>{lang === 'pt' ? 'Fórmula' : 'Rythme'}</span>
        <span ref={formulaSpanRef} className={`${compact ? 'text-[11px]' : 'text-xs'} font-cactus font-bold leading-tight mt-0.5`}>{activeTimeSig}</span>
      </div>
      {rightAction}
    </div>
  );

  if (isNarrow) {
    return (
      <div
        ref={containerRef}
        data-tour-id="roda-topbar"
        className={`relative w-full px-3 flex flex-col gap-1.5 py-1 z-30 pointer-events-auto select-none transition-colors duration-300 ${borderBgClass} ${className}`}
      >
        <div className="flex items-center justify-between w-full gap-2">
          {renderLeftControls(true)}
          {renderRightControls(true)}
        </div>
        <div className="flex justify-center w-full pointer-events-auto">
          <RodaSectionRibbon compact isActive={isActive} />
        </div>
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      data-tour-id="roda-topbar"
      className={`relative w-full px-3 flex items-center justify-between gap-2.5 z-30 pointer-events-auto select-none transition-colors duration-300 h-[52px] min-h-[52px] max-h-[52px] ${borderBgClass} ${className}`}
    >
      {renderLeftControls(false)}
      <div className="flex-1 min-w-0 flex justify-center overflow-hidden pointer-events-auto z-20">
        <RodaSectionRibbon isActive={isActive} />
      </div>
      {renderRightControls(false)}
    </div>
  );
};
