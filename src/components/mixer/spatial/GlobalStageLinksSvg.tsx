/**
 * GlobalStageLinksSvg.tsx — Fond polaire 140° (via `StagePolarGridSvg` partagé) et fils de liaison SVG Maître <-> Esclaves (< 70 lignes).
 */
import React from 'react';
import { StagePolarGridSvg } from './StagePolarGridSvg';
import type { GlobalStagePawnItem } from './globalStagePawnModel';

export interface VisualStagePawn extends GlobalStagePawnItem {
  visualX: number;
  visualY: number;
}

interface GlobalStageLinksSvgProps {
  visualPawns: readonly VisualStagePawn[];
  activeId: string | null;
  widthPx: number;
  heightPx: number;
  lang: string;
}

export const GlobalStageLinksSvg: React.FC<GlobalStageLinksSvgProps> = ({
  visualPawns, activeId, widthPx: W, heightPx: H, lang,
}) => {
  const byId = new Map<string, VisualStagePawn>();
  for (let i = 0; i < visualPawns.length; i++) byId.set(visualPawns[i].id, visualPawns[i]);

  const activePawn = activeId ? byId.get(activeId) : undefined;
  const activeAnchorId = activePawn ? (activePawn.linkAnchorPawnId || activePawn.id) : null;

  return (
    <svg className="absolute inset-0 pointer-events-none text-[var(--cordel-text)]" width={W} height={H}>
      <StagePolarGridSvg widthPx={W} heightPx={H} lang={lang} />

      {visualPawns.map((p) => {
        if (!p.linkAnchorPawnId) return null;
        const anchor = byId.get(p.linkAnchorPawnId);
        if (!anchor) return null;
        const isHighlighted = activeAnchorId !== null && (p.linkAnchorPawnId === activeAnchorId || p.id === activeAnchorId);
        const isLinkedTrackPair = p.roleKind === 'slave';
        return (
          <line
            key={`link-${p.id}`}
            data-testid={`stage-link-${anchor.id}-${p.id}`}
            x1={anchor.visualX}
            y1={anchor.visualY}
            x2={p.visualX}
            y2={p.visualY}
            stroke={isHighlighted || isLinkedTrackPair ? 'var(--cordel-wood)' : 'currentColor'}
            strokeWidth={isHighlighted ? '2.2' : isLinkedTrackPair ? '1.6' : '1.2'}
            strokeOpacity={isHighlighted ? '0.92' : isLinkedTrackPair ? '0.62' : '0.38'}
            strokeDasharray={isLinkedTrackPair ? '4 3' : '2 3'}
          />
        );
      })}
    </svg>
  );
};
