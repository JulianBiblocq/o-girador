/**
 * RightSidebarKaraokeViewer.tsx — Folheto chronologique pleine page sur parchemin Cordel :
 * - Phrases continues en vrais mots naturels (zéro syllabe détachée).
 * - Regroupement intelligent `×K` des boucles consécutives solo ou Appel/Réponse.
 * - Lisibilité permanente à 100 % sur toutes les strophes (`var(--cordel-folheto-*)`).
 */
import React, { useEffect, useMemo } from 'react';
import { useSequencerStore } from '../../stores/useSequencerStore';
import type { Language, TrackGroup } from '../../types';
import {
  buildChronologicalFolheto,
  type FolhetoLineEntry,
} from '../../utils/vocalFolhetoBuilder';

interface RightSidebarFolhetoProps {
  tracks: TrackGroup[];
  lang: Language;
  fallbackLyrics?: string;
  containerRef: React.RefObject<HTMLDivElement | null>;
}

function getLineInkColor(role: FolhetoLineEntry['role']): string {
  if (role === 'puxador') return 'var(--cordel-folheto-puxador-ink)';
  if (role === 'coro') return 'var(--cordel-folheto-coro-ink)';
  return 'var(--cordel-folheto-ink)';
}

export const RightSidebarKaraokeViewer: React.FC<RightSidebarFolhetoProps> = ({
  tracks,
  lang,
  fallbackLyrics = '',
  containerRef,
}) => {
  const totalMeasures = useSequencerStore((s) => s.totalMeasures || 1);
  const timeSig = useSequencerStore((s) => s.timeSig || '4/4');
  const measureTimeSigs = useSequencerStore((s) => s.measureTimeSigs);
  const toadaTitle = useSequencerStore((s) => s.metadata?.toada || '');

  const cleanFallback = fallbackLyrics.trim();
  const referenceText = useMemo(
    () => [cleanFallback, toadaTitle].filter(Boolean).join('\n'),
    [cleanFallback, toadaTitle]
  );

  const stanzaGroups = useMemo(
    () =>
      buildChronologicalFolheto({
        tracks,
        totalMeasures,
        timeSig,
        measureTimeSigs,
        referenceText,
      }),
    [tracks, totalMeasures, timeSig, measureTimeSigs, referenceText]
  );

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const seq = useSequencerStore.getState();
    if (!seq.isPlaying && (seq.currentMeasure ?? 0) === 0) {
      el.scrollTop = 0;
    }
  }, [stanzaGroups, containerRef]);

  if (stanzaGroups.length === 0) {
    if (cleanFallback) {
      return (
        <div className="relative flex-1 min-h-0 flex flex-col">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute top-0 left-0 right-1.5 h-3.5 z-10"
            style={{
              background: 'linear-gradient(to bottom, var(--cordel-folheto-bg) 15%, transparent 100%)',
            }}
          />
          <div
            ref={containerRef}
            className="flex-1 min-h-0 overflow-y-auto pr-1.5 cordel-folheto-scroll"
          >
            <pre className="whitespace-pre-wrap font-sans text-sm font-semibold leading-relaxed text-[var(--cordel-folheto-ink)] px-1 pt-3 pb-2">
              {cleanFallback}
            </pre>
          </div>
        </div>
      );
    }
    return (
      <div
        ref={containerRef}
        className="flex-1 min-h-0 flex items-center justify-center text-center px-3"
      >
        <p className="text-[var(--cordel-folheto-muted)] font-sans font-semibold text-xs italic leading-relaxed">
          {lang === 'fr'
            ? 'Ajoutez des paroles sur Puxador ou Coro pour afficher la Letra.'
            : 'Adicione letras no Puxador ou no Coro para exibir a Letra.'}
        </p>
      </div>
    );
  }

  return (
    <div className="relative flex-1 min-h-0 flex flex-col">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute top-0 left-0 right-1.5 h-3.5 z-10"
        style={{
          background: 'linear-gradient(to bottom, var(--cordel-folheto-bg) 15%, transparent 100%)',
        }}
      />
      <div
        ref={containerRef}
        className="flex-1 min-h-0 overflow-y-auto pr-1.5 cordel-folheto-scroll relative"
      >
        <div className="flex flex-col gap-2.5 pt-3 pb-3">
        {stanzaGroups.map((group) => (
          <div
            key={group.id}
            className="flex items-start justify-between gap-2"
          >
            <div className="flex-1 min-w-0 flex flex-col gap-1">
              {group.lines.map((line) => (
                <div
                  key={line.id}
                  data-folheto-line="true"
                  data-line-id={line.id}
                  data-role={line.role}
                  data-measures={line.measures.join(',')}
                  data-pattern-ids={line.patternIds.join(',')}
                  className="border-l-[3px] border-transparent pl-2.5 pr-1.5 py-1 rounded-r-xs transition-colors duration-150"
                  style={{ backgroundColor: 'transparent', borderLeftColor: 'transparent' }}
                >
                  {line.role === 'both' && line.secondaryText ? (
                    <div className="flex flex-col gap-0.5">
                      <p
                        className="text-[13.5px] font-sans font-bold leading-snug break-words"
                        style={{ color: 'var(--cordel-folheto-puxador-ink)' }}
                      >
                        {line.text}
                      </p>
                      <p
                        className="text-[13.5px] font-sans font-bold leading-snug break-words"
                        style={{ color: 'var(--cordel-folheto-coro-ink)' }}
                      >
                        {line.secondaryText}
                      </p>
                    </div>
                  ) : line.role === 'both' ? (
                    <p className="text-[13.5px] font-sans font-bold leading-snug break-words text-[var(--cordel-folheto-ink)]">
                      <span
                        className="inline-block mr-1.5 text-[10px] font-cactus uppercase tracking-wider px-1 py-0.2 rounded-xs align-middle"
                        style={{
                          backgroundColor: 'var(--cordel-folheto-bg-alt)',
                          color: 'var(--cordel-folheto-muted)',
                        }}
                      >
                        P+C
                      </span>
                      <span>{line.text}</span>
                    </p>
                  ) : (
                    <p
                      className="text-[13.5px] font-sans font-bold leading-snug break-words"
                      style={{ color: getLineInkColor(line.role) }}
                    >
                      {line.text}
                    </p>
                  )}
                </div>
              ))}
            </div>

            {group.repeatCount > 1 && (
              <span
                className="text-[11px] font-mono font-bold pt-1 shrink-0 select-none"
                style={{ color: 'var(--cordel-folheto-muted)' }}
                aria-label={`×${group.repeatCount}`}
              >
                ×{group.repeatCount}
              </span>
            )}
          </div>
        ))}
        </div>
      </div>
    </div>
  );
};
