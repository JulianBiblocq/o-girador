/**
 * RightSidebarToadaTab.tsx — Onglet `TOADA` en Folheto Cordel pleine hauteur :
 * - Parchemin invariant Mode Clair / Mode Sombre (`var(--cordel-folheto-*)`).
 * - En-tête compact `LETRA DA TOADA` + légende discrète des deux encres (`Puxador` / `Coro`).
 */
import React from 'react';
import type { Language, TrackGroup } from '../../types';
import { VocalTonalityControlCard } from '../voice/VocalTonalityControlCard';
import { RightSidebarKaraokeViewer } from './RightSidebarKaraokeViewer';

interface RightSidebarToadaTabProps {
  lang: Language;
  fallbackLyrics?: string;
  tracks: TrackGroup[];
  karaokeContainerRef: React.RefObject<HTMLDivElement | null>;
}

export const RightSidebarToadaTab: React.FC<RightSidebarToadaTabProps> = ({
  lang,
  fallbackLyrics = '',
  tracks,
  karaokeContainerRef,
}) => {
  return (
    <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
      <div
        className="xilo-feedback-container flex-1 min-h-0 flex flex-col overflow-hidden p-3.5 gap-2 mb-1"
        style={{
          backgroundColor: 'var(--cordel-folheto-bg)',
          color: 'var(--cordel-folheto-ink)',
        }}
      >
        <div className="flex items-center justify-between gap-2 pb-2 border-b border-[var(--cordel-folheto-ink)]/20 shrink-0">
          <span className="text-[11px] font-bold uppercase tracking-wider font-cactus text-[var(--cordel-folheto-ink)]">
            LETRA DA TOADA
          </span>
          <div className="flex items-center gap-2 text-[10px] font-sans font-bold">
            <span className="inline-flex items-center gap-1 text-[var(--cordel-folheto-puxador-ink)]">
              <span
                className="w-2 h-2 rounded-full inline-block shrink-0"
                style={{ backgroundColor: 'var(--cordel-folheto-puxador-ink)' }}
              />
              <span>Puxador</span>
            </span>
            <span className="text-[var(--cordel-folheto-muted)]">·</span>
            <span className="inline-flex items-center gap-1 text-[var(--cordel-folheto-coro-ink)]">
              <span
                className="w-2 h-2 rounded-full inline-block shrink-0"
                style={{ backgroundColor: 'var(--cordel-folheto-coro-ink)' }}
              />
              <span>Coro</span>
            </span>
          </div>
        </div>

        <VocalTonalityControlCard lang={lang} tracks={tracks} variant="folheto" />

        <RightSidebarKaraokeViewer
          tracks={tracks}
          lang={lang}
          fallbackLyrics={fallbackLyrics}
          containerRef={karaokeContainerRef}
        />
      </div>
    </div>
  );
};
