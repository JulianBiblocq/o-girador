/**
 * MobileLetraDrawer.tsx — Tiroir mobile Letra synchronisé via `subscribeToVisualFrame`
 * (`VisualTimelineCursor` / `audibleSec`, découpage par sous-mesure sans duplication 32 pas, 100 % jetons Cordel).
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { X, BookOpen, Info } from 'lucide-react';
import type { VisualTimelineCursor } from '../../audio/clock/measureTimeline';
import { subscribeToVisualFrame, unsubscribeFromVisualFrame } from '../../audio/visualTickBuffer';
import { instrumentsConfig } from '../../data';
import { useSequencerStore } from '../../stores/useSequencerStore';
import { useTransportStore } from '../../stores/useTransportStore';
import { resolveActiveBeatResolutions } from '../../utils/rodaTimeSigGeometry';
import { buildSubMeasureLetraLine } from '../../utils/vocalLetraWordBuilder';
import { resolveLetraVoiceStateAtVisualFrame } from '../circle-sequencer/letraVisualFrameResolver';
import { resolvePatternForMeasure } from '../circle-sequencer/measurePatternHelpers';
import { computeVoicePatternStepOffset } from '../circle-sequencer/voiceMultiMeasureHelpers';
import { MobileSongInfoTab } from './MobileSongInfoTab';

interface Props {
  onClose: () => void;
  lang?: 'fr' | 'pt';
  initialTab?: 'lyrics' | 'info';
}

export const MobileLetraDrawer: React.FC<Props> = ({ onClose, lang = 'pt', initialTab = 'lyrics' }) => {
  const [activeTab, setActiveTab] = useState<'lyrics' | 'info'>(initialTab);
  const containerRef = useRef<HTMLDivElement>(null);
  const lastMeasureKeyRef = useRef<string>('');

  useEffect(() => {
    if (initialTab) setActiveTab(initialTab);
  }, [initialTab]);

  const tracks = useSequencerStore((s) => s.tracks);
  const totalMeasures = useSequencerStore((s) => s.totalMeasures || 1);
  const timeSig = useSequencerStore((s) => s.timeSig || '4/4');
  const measureTimeSigs = useSequencerStore((s) => s.measureTimeSigs);
  const globalLetras = useSequencerStore((s) => s.letras);

  useEffect(() => {
    const syncRows = (ctxTimeSec: number, cursor?: VisualTimelineCursor | null) => {
      const snap = resolveLetraVoiceStateAtVisualFrame(ctxTimeSec, cursor);
      const nextKey = `${snap.measureIdx}:${snap.isPlayheadActive ? 1 : 0}`;
      if (nextKey === lastMeasureKeyRef.current) return;
      lastMeasureKeyRef.current = nextKey;

      const rows = containerRef.current?.querySelectorAll<HTMLElement>('[data-measure-row]');
      rows?.forEach((row) => {
        const m = parseInt(row.getAttribute('data-measure-row') || '-1', 10);
        const isCurrent = m === snap.measureIdx;
        row.style.borderLeftColor = isCurrent ? 'var(--cordel-accent)' : 'transparent';
        row.style.backgroundColor = isCurrent
          ? 'color-mix(in srgb, var(--cordel-accent) 16%, transparent)'
          : 'transparent';
      });
    };

    syncRows(0, null);
    subscribeToVisualFrame(syncRows);
    const unsubSeq = useSequencerStore.subscribe((st, prev) => {
      if (st.isPlaying !== prev.isPlaying || st.currentMeasure !== prev.currentMeasure) syncRows(0, null);
    });
    const unsubTr = useTransportStore.subscribe((st, prev) => {
      if (st.isPlaying !== prev.isPlaying) syncRows(0, null);
    });
    return () => {
      unsubscribeFromVisualFrame(syncRows);
      unsubSeq();
      unsubTr();
    };
  }, []);

  const measureRows = useMemo(() => {
    const puxTrack = tracks.find((t) => instrumentsConfig[t.instrumentIdx]?.id === 'puxador');
    const coroTrack = tracks.find((t) => instrumentsConfig[t.instrumentIdx]?.id === 'coro');
    const rows: Array<{ measure: number; pux: string; coro: string }> = [];

    for (let m = 0; m < totalMeasures; m++) {
      const localSig = measureTimeSigs?.[m] || timeSig || '4/4';
      const pPat = resolvePatternForMeasure(puxTrack, m, null);
      const cPat = resolvePatternForMeasure(coroTrack, m, null);

      const pCells = resolveActiveBeatResolutions(localSig, pPat).reduce((a, b) => a + b, 0);
      const cCells = resolveActiveBeatResolutions(localSig, cPat).reduce((a, b) => a + b, 0);
      const pOffset = computeVoicePatternStepOffset(puxTrack, pPat, m, pCells, null);
      const cOffset = computeVoicePatternStepOffset(coroTrack, cPat, m, cCells, null);

      const pText = buildSubMeasureLetraLine(pPat, pOffset, pCells, { includePreRoll: pOffset === 0, includeTail: true });
      const cText = buildSubMeasureLetraLine(cPat, cOffset, cCells, { includePreRoll: cOffset === 0, includeTail: true });
      if (pText || cText) rows.push({ measure: m, pux: pText, coro: cText });
    }
    return rows;
  }, [tracks, totalMeasures, timeSig, measureTimeSigs]);

  return (
    <div className="absolute inset-0 z-30 bg-[var(--cordel-bg)] text-[var(--cordel-text)] flex flex-col overflow-hidden select-none border-t border-[var(--cordel-border)]">
      <div className="h-10 px-2 bg-[var(--cordel-surface)] border-b border-[var(--cordel-border)] flex items-center justify-between shrink-0 gap-2">
        <div className="flex items-center gap-1 min-w-0">
          <button
            onClick={() => setActiveTab('lyrics')}
            className={`px-2 py-1 font-cactus font-bold text-xs uppercase flex items-center gap-1 border transition-colors cursor-pointer truncate ${
              activeTab === 'lyrics'
                ? 'bg-[var(--cordel-accent)] text-[var(--cordel-on-accent)] border-[var(--cordel-border-strong)] shadow-xs'
                : 'bg-[var(--cordel-card-btn-bg)] text-[var(--cordel-card-btn-text)] border-[var(--cordel-border)] hover:border-[var(--cordel-accent)]'
            }`}
          >
            <BookOpen size={12} className="shrink-0" />
            <span className="truncate">{lang === 'pt' ? 'Letra da Toada' : 'Paroles (Letra)'}</span>
          </button>
          <button
            onClick={() => setActiveTab('info')}
            className={`px-2 py-1 font-cactus font-bold text-xs uppercase flex items-center gap-1 border transition-colors cursor-pointer truncate ${
              activeTab === 'info'
                ? 'bg-[var(--cordel-accent)] text-[var(--cordel-on-accent)] border-[var(--cordel-border-strong)] shadow-xs'
                : 'bg-[var(--cordel-card-btn-bg)] text-[var(--cordel-card-btn-text)] border-[var(--cordel-border)] hover:border-[var(--cordel-accent)]'
            }`}
          >
            <Info size={12} className="shrink-0" />
            <span className="truncate">{lang === 'pt' ? 'Infos & Vídeo' : 'Infos & Vidéo'}</span>
          </button>
        </div>

        <button
          onClick={onClose}
          className="px-2 py-1 bg-[var(--cordel-accent)] text-[var(--cordel-on-accent)] font-cactus font-bold text-xs uppercase cordel-border-sm flex items-center gap-1 active:translate-y-0.5 cursor-pointer shrink-0"
        >
          <X size={13} />
          <span>{lang === 'pt' ? 'Faders' : 'Fermer'}</span>
        </button>
      </div>

      {activeTab === 'lyrics' ? (
        <div ref={containerRef} className="flex-1 overflow-y-auto p-3 flex flex-col gap-2 custom-scrollbar">
          {measureRows.length > 0 ? (
            measureRows.map((row) => (
              <div
                key={row.measure}
                data-measure-row={row.measure}
                className="px-2 py-1.5 border-l-4 border-transparent transition-colors flex flex-col gap-0.5 rounded-xs"
              >
                <span className="font-mono text-[9px] text-[var(--cordel-text-muted)]">M{row.measure + 1}</span>
                {row.pux && (
                  <div className="text-sm font-bold text-[var(--cordel-voice-puxador)] font-sans leading-snug">
                    {row.pux}
                  </div>
                )}
                {row.coro && (
                  <div className="text-sm font-bold text-[var(--cordel-voice-coro)] font-sans leading-snug">
                    [{row.coro}]
                  </div>
                )}
              </div>
            ))
          ) : globalLetras ? (
            <pre className="whitespace-pre-wrap font-sans text-xs text-[var(--cordel-text)] leading-relaxed opacity-90 p-2">
              {globalLetras}
            </pre>
          ) : (
            <div className="text-center italic text-[var(--cordel-text-muted)] text-xs py-8 font-sans">
              {lang === 'pt' ? 'Nenhuma letra disponível para este arranjo.' : 'Aucune parole disponible pour ce morceau.'}
            </div>
          )}
        </div>
      ) : (
        <MobileSongInfoTab lang={lang} />
      )}
    </div>
  );
};
