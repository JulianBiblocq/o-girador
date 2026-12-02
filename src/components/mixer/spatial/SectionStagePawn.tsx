/**
 * SectionStagePawn.tsx — Pion d'un musicien (`#1 ★` Meneur, `#2..#N`) sur le cône 140° du Mini-Mixeur (< 70 lignes).
 * Position par `transform: translate3d` (GPU, 0 propriété géométrique animée) ; alerte douce si plafond stéréo atteint.
 */
import React from 'react';

export interface SectionStagePawnProps {
  idx: number;
  pxX: number;
  pxY: number;
  isLeader: boolean;
  isCurrent: boolean;
  isCeiling: boolean;
  title: string;
  onEnter: () => void;
  onLeave: () => void;
  onDown: (e: React.PointerEvent<HTMLDivElement>) => void;
  onMove: (e: React.PointerEvent<HTMLDivElement>) => void;
  onUp: (e: React.PointerEvent<HTMLDivElement>) => void;
}

export const SectionStagePawn: React.FC<SectionStagePawnProps> = React.memo(({
  idx, pxX, pxY, isLeader, isCurrent, isCeiling, title, onEnter, onLeave, onDown, onMove, onUp,
}) => (
  <div
    data-testid={`section-stage-pion-${idx + 1}`}
    data-ceiling={isCeiling ? 'true' : 'false'}
    title={title}
    onPointerEnter={onEnter} onPointerLeave={onLeave}
    onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}
    style={{ left: 0, top: 0, transform: `translate3d(${pxX}px, ${pxY}px, 0) translate(-50%, -50%)` }}
    className={`absolute w-7 h-7 rounded-full border-2 flex items-center justify-center font-mono text-[11px] font-black cursor-grab active:cursor-grabbing select-none touch-none z-20 shadow-[1px_1px_0_var(--cordel-shadow-color)] ${
      isLeader ? 'ring-2 ring-[var(--cordel-wood)]' : ''
    } ${
      isCeiling ? 'border-dashed border-[var(--cordel-accent)]' : 'border-[var(--cordel-ink-dark)]'
    } ${
      isCurrent
        ? 'bg-[var(--cordel-wood)] text-[var(--cordel-on-accent)]'
        : 'bg-[var(--cordel-parchment-bg)] text-[var(--cordel-ink-dark)]'
    }`}
  >
    {idx + 1}
    {isLeader && (
      <svg className="absolute -top-1.5 -right-1.5 w-3 h-3 text-[var(--cordel-wood)] pointer-events-none" viewBox="0 0 12 12" aria-hidden="true">
        <polygon points="6,0.8 7.6,4.2 11.2,4.7 8.6,7.2 9.2,10.8 6,9.0 2.8,10.8 3.4,7.2 0.8,4.7 4.4,4.2" fill="currentColor" stroke="var(--cordel-parchment-bg)" strokeWidth="0.8" />
      </svg>
    )}
  </div>
));

SectionStagePawn.displayName = 'SectionStagePawn';
