import React, { useState, useRef, useCallback, useEffect } from 'react';
import { BaqueInstrumentDef } from './landingAudio';

interface LandingInstrumentCardProps {
  instrument: BaqueInstrumentDef;
  isFr: boolean;
  onPlayStroke: (instId: string, strokeSymbol: string, strokeFile: string, strokeGain?: number) => void;
}

export const LandingInstrumentCard: React.FC<LandingInstrumentCardProps> = React.memo(({
  instrument,
  isFr,
  onPlayStroke,
}) => {
  const [activeIndex, setActiveIndex] = useState(0);
  const [hasPlayedOnce, setHasPlayedOnce] = useState(false);
  const [isHit, setIsHit] = useState(false);
  const activeIndexRef = useRef(0);
  const hasPlayedOnceRef = useRef(false);
  const hitTimeoutRef = useRef<number | null>(null);

  useEffect(() => () => {
    if (hitTimeoutRef.current) window.clearTimeout(hitTimeoutRef.current);
  }, []);

  const totalStrokes = instrument.strokes.length;
  const currentStroke = instrument.strokes[activeIndex] ?? instrument.strokes[0];

  const handleClick = useCallback(() => {
    let targetIndex = 0;
    if (!hasPlayedOnceRef.current) {
      hasPlayedOnceRef.current = true;
      setHasPlayedOnce(true);
      targetIndex = 0;
    } else {
      targetIndex = (activeIndexRef.current + 1) % totalStrokes;
      activeIndexRef.current = targetIndex;
      setActiveIndex(targetIndex);
    }

    const strokeToPlay = instrument.strokes[targetIndex];
    if (strokeToPlay) {
      onPlayStroke(instrument.id, strokeToPlay.symbol, strokeToPlay.file, strokeToPlay.gain);
    }

    setIsHit(true);
    if (hitTimeoutRef.current) window.clearTimeout(hitTimeoutRef.current);
    hitTimeoutRef.current = window.setTimeout(() => setIsHit(false), 180);
  }, [instrument, totalStrokes, onPlayStroke]);

  const activeLabel = isFr ? currentStroke.labelFr : currentStroke.labelPt;
  const tooltipHint = !hasPlayedOnce
    ? (isFr ? 'cliquez pour écouter' : 'toque para ouvir')
    : (isFr ? 'cliquez pour le coup suivant' : 'toque para o próximo toque');
  const Icon = instrument.Icon;

  return (
    <button
      type="button"
      onClick={handleClick}
      className={`cordel-instrument-card w-full max-w-[124px] flex flex-col items-center p-2 sm:p-2.5 bg-[var(--cordel-surface)] hover:bg-[var(--cordel-surface-elevated)] border-2 border-[var(--cordel-border-strong)] rounded-sm cordel-wood-shadow-sm cursor-pointer group select-none transition-all duration-100 active:scale-95 ${
        isHit ? 'ring-2 ring-[var(--cordel-accent-readable)] bg-[var(--cordel-surface-elevated)]' : ''
      }`}
      title={`${instrument.name} : ${activeLabel} (${tooltipHint})`}
    >
      <div className={`w-11 h-11 sm:w-13 sm:h-13 flex items-center justify-center text-[var(--cordel-text)] group-hover:text-[var(--cordel-accent-readable)] transition-all ${
        isHit ? 'scale-110 text-[var(--cordel-accent-readable)]' : ''
      }`}>
        <Icon />
      </div>

      <span className="font-cactus font-bold text-xs sm:text-sm mt-1 uppercase text-[var(--cordel-text)] tracking-tight">
        {instrument.name}
      </span>

      <div className="flex flex-col items-center mt-1 w-full">
        <span className="text-[10px] sm:text-[11px] text-[var(--cordel-accent-readable)] font-serif italic font-semibold leading-tight text-center truncate max-w-full px-1">
          {activeLabel}
        </span>
        <div className="flex items-center justify-center gap-1 mt-1">
          {instrument.strokes.map((_, idx) => (
            <span
              key={idx}
              className={`w-1.5 h-1.5 rounded-full transition-all ${
                idx === activeIndex ? 'bg-[var(--cordel-accent-readable)] scale-125' : 'bg-[var(--cordel-text-muted)] opacity-45'
              }`}
            />
          ))}
        </div>
      </div>
    </button>
  );
});
