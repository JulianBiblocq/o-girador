/**
 * SectionStageConeCanvas.tsx — Cône 140° interactif « La Place » EMBARQUÉ dans le Mini-Mixeur de Pupitre (< 125 lignes).
 * Pupitre actif net et déplaçable (#1 ★..#N), rayon d'axe = Pan Global de la tranche, autres pupitres en filigrane 25 %.
 * Géométrie 100 % partagée avec la modale globale (`StagePolarGridSvg` + `stagePlaceBidirectionalMath`), 0 duplication.
 */
import React, { useCallback, useMemo, useRef } from 'react';
import { useHostElementSize } from '../../../hooks/useHostElementSize';
import { useSequencerStore } from '../../../stores/useSequencerStore';
import type { SectionPlayerPlacement, TrackGroup } from '../../../types';
import { resolveRestVisualPositions } from '../../../utils/stagePlaceBidirectionalMath';
import { SectionStageBackdropPawns } from './SectionStageBackdropPawns';
import { SectionStagePawn } from './SectionStagePawn';
import { StagePolarGridSvg } from './StagePolarGridSvg';
import {
  formatSquadOffset, formatSquadOutput, isSquadPanAtCeiling, resolveOwnPan, squadPlayerStagePoint,
} from './sectionSquadStageMath';
import { buildSquadBackdropKey } from './squadStageBackdrop';
import { useSquadStageDrag, type SquadStageMoveHandler } from './useSquadStageDrag';

interface SectionStageConeCanvasProps {
  trackId: number;
  players: SectionPlayerPlacement[];
  trackPanVal: number;
  trackVolumeVal: number;
  isFr: boolean;
  onDragStart: () => void;
  onMovePlayer: SquadStageMoveHandler;
}

const MIN_SEP_PX = 26;
const FALLBACK_SIZE = { width: 356, height: 0 };

export const SectionStageConeCanvas: React.FC<SectionStageConeCanvasProps> = ({
  trackId, players, trackPanVal, trackVolumeVal, isFr, onDragStart, onMovePlayer,
}) => {
  const lang = isFr ? 'fr' : 'pt';
  const wrapRef = useRef<HTMLDivElement>(null);
  const { width } = useHostElementSize(wrapRef, FALLBACK_SIZE);
  const W = Math.max(240, Math.min(560, width)), H = Math.round(W * 0.56);

  const selectBackdrop = useCallback(
    (s: { tracks: TrackGroup[]; globalAutomationBypass: unknown }) => buildSquadBackdropKey(s.tracks, trackId, s.globalAutomationBypass),
    [trackId]
  );
  const backdropKey = useSequencerStore(selectBackdrop);

  const points = useMemo(
    () => players.map((p) => squadPlayerStagePoint(p, trackPanVal, trackVolumeVal, W, H)),
    [players, trackPanVal, trackVolumeVal, W, H]
  );
  const rest = useMemo(
    () => resolveRestVisualPositions(points.map((p, i) => ({ id: String(i), pxX: p.pxX, pxY: p.pxY })), MIN_SEP_PX, W, H),
    [points, W, H]
  );
  const restPoints = useMemo(() => rest.map((r) => ({ pxX: r.visualX, pxY: r.visualY })), [rest]);

  const drag = useSquadStageDrag({ widthPx: W, heightPx: H, minSepPx: MIN_SEP_PX, restPoints, onDragStart, onMove: onMovePlayer });
  const describe = (p: SectionPlayerPlacement, idx: number): string => {
    const db = points[idx].effDb;
    return `#${idx + 1} • ${isFr ? 'Écart' : 'Desvio'} ${formatSquadOffset(resolveOwnPan(p))} • ${isFr ? 'Sortie' : 'Saída'} ${formatSquadOutput(p, trackPanVal, lang)} • ${db >= 0 ? '+' : ''}${db.toFixed(1)} dB`;
  };
  const active = drag.activeIdx !== null ? players[drag.activeIdx] : null;
  const leaderRest = rest[0];

  return (
    <div ref={wrapRef} className="w-full flex justify-center" style={{ minHeight: H }}>
      <div
        ref={drag.boxRef} data-testid="section-stage-cone-canvas" style={{ width: W, height: H }}
        className="relative bg-[var(--cordel-surface)] text-[var(--cordel-text)] border-2 border-[var(--cordel-border-strong)] rounded-xs overflow-hidden select-none touch-none shrink-0"
      >
        <svg className="absolute inset-0 pointer-events-none text-[var(--cordel-text)]" width={W} height={H}>
          <StagePolarGridSvg widthPx={W} heightPx={H} lang={lang} compact sectionAxisPanVal={trackPanVal} />
          {leaderRest && rest.slice(1).map((r) => (
            <line key={r.id} x1={leaderRest.visualX} y1={leaderRest.visualY} x2={r.visualX} y2={r.visualY}
              stroke="var(--cordel-wood)" strokeWidth="1.1" strokeOpacity="0.6" strokeDasharray="2.5 2.5" />
          ))}
        </svg>

        <SectionStageBackdropPawns backdropKey={backdropKey} widthPx={W} heightPx={H} />

        {active && drag.activeIdx !== null && (
          <div data-testid="section-player-readout-tooltip" className="absolute top-1.5 left-1/2 -translate-x-1/2 z-30 px-2 py-0.5 border border-[var(--cordel-border-strong)] bg-[var(--cordel-parchment-bg)] text-[var(--cordel-ink-dark)] font-mono text-[10px] font-bold pointer-events-none whitespace-nowrap">
            {describe(active, drag.activeIdx)}
          </div>
        )}

        {players.map((p, idx) => (
          <SectionStagePawn
            key={p.id || idx} idx={idx} pxX={rest[idx]?.visualX ?? points[idx].pxX} pxY={rest[idx]?.visualY ?? points[idx].pxY}
            isLeader={idx === 0} isCurrent={drag.activeIdx === idx} isCeiling={isSquadPanAtCeiling(p, trackPanVal)} title={describe(p, idx)}
            onEnter={() => drag.hoverOn(idx)} onLeave={drag.hoverOff}
            onDown={(e) => drag.down(e, idx)} onMove={(e) => drag.move(e, idx)} onUp={(e) => drag.up(e, idx)}
          />
        ))}

        <div data-testid="section-stage-mestre-anchor" style={{ left: '50%', top: '100%', transform: 'translate(-50%, -50%)' }}
          className="absolute px-2 py-0.5 pb-2.5 rounded-full border-2 border-[var(--cordel-wood)] bg-[var(--cordel-paper-surface)] text-[var(--cordel-paper-ink)] text-[8px] font-cactus font-bold uppercase tracking-wider pointer-events-none select-none z-10">
          Mestre
        </div>
      </div>
    </div>
  );
};
