/**
 * SectionStageBackdropPawns.tsx — Filigrane doux (~25 % d'opacité, non interactif) des autres pupitres de la Roda
 * dans le cône du Mini-Mixeur : situe le pupitre actif dans l'orchestre sans gêner le glisser (< 55 lignes).
 */
import React, { useMemo } from 'react';
import { ASSETS_BASE_URL } from '../../../data';
import { parseSquadBackdropKey } from './squadStageBackdrop';

interface SectionStageBackdropPawnsProps {
  backdropKey: string;
  widthPx: number;
  heightPx: number;
}

export const SectionStageBackdropPawns: React.FC<SectionStageBackdropPawnsProps> = React.memo(({
  backdropKey, widthPx, heightPx,
}) => {
  const pawns = useMemo(() => parseSquadBackdropKey(backdropKey, widthPx, heightPx), [backdropKey, widthPx, heightPx]);
  if (pawns.length === 0) return null;
  return (
    <div data-testid="section-stage-backdrop" aria-hidden="true" className="absolute inset-0 pointer-events-none z-10 opacity-25">
      {pawns.map((p) => (
        <div
          key={p.id}
          data-testid={`section-stage-backdrop-${p.id}`}
          style={{ left: 0, top: 0, transform: `translate3d(${p.pxX}px, ${p.pxY}px, 0) translate(-50%, -50%)` }}
          className="absolute w-[22px] h-[22px] rounded-full border border-[var(--cordel-border-strong)] bg-[var(--cordel-surface-elevated)] text-[var(--cordel-text)] flex flex-col items-center justify-center"
        >
          <img src={`${ASSETS_BASE_URL}icones/${p.instId}.svg`} alt="" className="w-2.5 h-2.5 object-contain" />
          <span className="font-mono text-[5px] font-black leading-none">{p.code}</span>
        </div>
      ))}
    </div>
  );
});

SectionStageBackdropPawns.displayName = 'SectionStageBackdropPawns';
