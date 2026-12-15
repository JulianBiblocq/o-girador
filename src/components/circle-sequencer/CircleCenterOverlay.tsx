import React from 'react';
import { useSequencerStore } from '../../stores/useSequencerStore';

interface CircleCenterOverlayProps {
  centerOverlayRef: React.RefObject<HTMLDivElement | null>;
  centerAfficheurRef: React.RefObject<HTMLDivElement | null>;
  centerOverlayImgRef: React.RefObject<HTMLImageElement | null>;
  centerOverlayTintRef: React.RefObject<HTMLDivElement | null>;
  centerOverlayTextRef: React.RefObject<HTMLSpanElement | null>;
  isLetraActive?: boolean;
}

export const CircleCenterOverlay: React.FC<CircleCenterOverlayProps> = ({
  centerOverlayRef,
  centerAfficheurRef,
  centerOverlayImgRef,
  centerOverlayTintRef,
  centerOverlayTextRef,
  isLetraActive,
}) => {
  const lang = useSequencerStore((s) => s.lang);
  const centerLabel = lang === 'pt' ? 'Indicador central da Roda' : 'Afficheur central de la Roda';

  return (
    <div
      ref={centerOverlayRef}
      aria-label={centerLabel}
      className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none z-10"
      style={{
        opacity: 0,
        display: isLetraActive ? 'none' : undefined,
        transition: 'opacity 0.6s ease',
      }}
    >
      <div
        id="center-afficheur"
        ref={centerAfficheurRef}
        className="roda-skin-scope w-[20%] aspect-square rounded-full border-4 border-[var(--cordel-border)] shadow-[inset_0_0_0_2px_rgba(26,26,26,0.42),0_4px_12px_rgba(0,0,0,0.5)] relative overflow-hidden flex items-center justify-center text-center p-1.5 md:p-2.5 select-none"
      >
        <img
          id="center-overlay-img"
          ref={centerOverlayImgRef}
          alt=""
          className="absolute inset-0 w-full h-full object-cover"
          style={{ display: 'none' }}
        />
        <div
          id="center-overlay-tint"
          ref={centerOverlayTintRef}
          className="absolute inset-0 bg-black/30"
          style={{ display: 'none' }}
        />
        <span
          id="center-overlay-text"
          ref={centerOverlayTextRef}
          className="relative z-10 font-cactus font-bold uppercase tracking-wide select-none break-words w-full text-center px-1"
          style={{
            textShadow: '0 2px 4px rgba(0,0,0,0.8)',
            fontSize: 'var(--dynamic-font-size, clamp(12px, 1.8vw, 15px))',
            whiteSpace: 'pre-line',
            lineHeight: 1.15,
          }}
        />
      </div>
    </div>
  );
};
