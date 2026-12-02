/**
 * SectionSquadPlayerStrip.tsx — Tranche individuelle (`#1 ★` Meneur + `#2..#N`) du Mini-Mixeur de Pupitre (< 120 lignes).
 * Affiche l'Écart relatif ET la Position stéréo réelle finale (`Écart : +20 -> Sortie : D45`),
 * avec alerte visuelle douce lorsque le musicien bute contre le plafond G100/E100 ou D100.
 */
import React from 'react';
import { AlertTriangle } from 'lucide-react';
import type { SectionPlayerPlacement } from '../../../types';
import { MixerVolumeFader } from '../../MixerVolumeFader';
import { PanKnob } from '../../PanKnob';
import {
  formatSquadOffset, formatSquadOutput, isSquadPanAtCeiling, resolveOwnPan,
} from './sectionSquadStageMath';

interface SectionSquadPlayerStripProps {
  player: SectionPlayerPlacement;
  playerIdx: number;
  trackPanVal: number;
  isEcoMuted: boolean;
  isFr: boolean;
  onAudioDragVol: (idx: number, volPos: number) => void;
  onCommitVol: (idx: number, volPos: number) => void;
  onCommitPan: (idx: number, panVal: number) => void;
}

export const SectionSquadPlayerStrip: React.FC<SectionSquadPlayerStripProps> = ({
  player, playerIdx, trackPanVal, isEcoMuted, isFr, onAudioDragVol, onCommitVol, onCommitPan,
}) => {
  const lang = isFr ? 'fr' : 'pt';
  const n = playerIdx + 1;
  const isLeader = playerIdx === 0;
  const ownPan = resolveOwnPan(player);
  const ownVol = typeof player.volumeVal === 'number' && Number.isFinite(player.volumeVal) ? player.volumeVal : 75;
  const outLabel = formatSquadOutput(player, trackPanVal, lang);
  const isCeiling = isSquadPanAtCeiling(player, trackPanVal);
  const ceilingHint = isFr
    ? 'Plafond stéréo atteint : recentrez la Bascule Globale ou réduisez l’écart.'
    : 'Limite estéreo atingido: centralize o Eixo Global ou reduza o desvio.';

  return (
    <div
      data-testid={`squad-player-strip-${n}`}
      className={`w-[88px] shrink-0 border-2 border-[var(--cordel-border-strong)] bg-[var(--cordel-surface)] text-[var(--cordel-text)] p-1.5 flex flex-col items-center gap-1.5 select-none ${
        isEcoMuted ? 'opacity-45' : ''
      }`}
    >
      <div
        title={isLeader ? (isFr ? 'Meneur de pupitre (#1)' : 'Líder do naipe (#1)') : undefined}
        className={`w-full flex items-center justify-between px-1 py-0.5 border border-[var(--cordel-ink-dark)] font-mono text-[9.5px] font-black ${
          isLeader ? 'bg-[var(--cordel-wood)] text-[var(--cordel-on-accent)]' : 'bg-[var(--cordel-parchment-bg)] text-[var(--cordel-ink-dark)]'
        }`}
      >
        <span className="flex items-center gap-0.5">
          <span>#{n}</span>
          {isLeader && (
            <svg className="w-2.5 h-2.5 shrink-0" viewBox="0 0 12 12" aria-hidden="true"><polygon points="6,0.8 7.6,4.2 11.2,4.7 8.6,7.2 9.2,10.8 6,9.0 2.8,10.8 3.4,7.2 0.8,4.7 4.4,4.2" fill="currentColor" /></svg>
          )}
        </span>
        <span className="text-[8.5px] opacity-90" title={isFr ? 'Position stéréo réelle (Axe + Écart)' : 'Posição estéreo real (Eixo + Desvio)'}>{outLabel}</span>
      </div>

      <PanKnob value={ownPan} defaultValue={0} label="" lang={lang} showLabels={false} onChange={(val) => onCommitPan(playerIdx, val)} />

      <div
        data-testid={`squad-strip-readout-${n}`}
        data-ceiling={isCeiling ? 'true' : 'false'}
        title={isCeiling ? ceilingHint : undefined}
        className={`w-full px-1 py-0.5 border font-mono text-[8.5px] leading-tight tabular-nums ${
          isCeiling
            ? 'border-[var(--cordel-accent)] bg-[var(--cordel-parchment-bg)] text-[var(--cordel-accent-readable)]'
            : 'border-[var(--cordel-border)] bg-[var(--cordel-bg)] text-[var(--cordel-text)]'
        }`}
      >
        <div data-testid={`squad-strip-offset-${n}`} className="flex justify-between">
          <span className="opacity-70">{isFr ? 'Écart' : 'Desvio'}</span><span className="font-black">{formatSquadOffset(ownPan)}</span>
        </div>
        <div data-testid={`squad-strip-output-${n}`} className="flex justify-between items-center gap-0.5">
          <span className="opacity-70">{isFr ? '-> Sortie' : '-> Saída'}</span>
          <span className="font-black flex items-center gap-0.5">
            {isCeiling && <AlertTriangle data-testid={`squad-strip-ceiling-${n}`} size={9} aria-label={ceilingHint} />}
            {outLabel}
          </span>
        </div>
      </div>

      <div className="w-full flex-1 flex justify-center min-h-[112px]">
        <MixerVolumeFader
          value={ownVol} defaultValue={75} height={112} thumbWidth={26} thumbHeight={16} fontSize="9px"
          onAudioDrag={(pos) => onAudioDragVol(playerIdx, pos)} onChange={(pos) => onCommitVol(playerIdx, pos)}
        />
      </div>
    </div>
  );
};
