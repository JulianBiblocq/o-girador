import React from 'react';
import { Pattern } from '../../types';
import { Check, Mic } from 'lucide-react';

interface TimelinePatternPickerListProps {
  patternsList: Pattern[];
  activePatternId: number | null | undefined;
  activePatternIds?: Set<string>;
  isToadaMode?: boolean;
  roleByPatternId?: Record<string, 'puxador' | 'coro'>;
  tempoMismatchByPatternId?: Record<string, string>;
  isSlave: boolean;
  isFollowingMaster: boolean;
  instColor: string;
  lang: string;
  onSelect: (patternId: number | null | undefined) => void;
}

export const TimelinePatternPickerList: React.FC<TimelinePatternPickerListProps> = ({
  patternsList,
  activePatternId,
  activePatternIds,
  isToadaMode = false,
  roleByPatternId,
  tempoMismatchByPatternId,
  isSlave,
  isFollowingMaster,
  instColor,
  lang,
  onSelect,
}) => {
  const isSilenceSelected = isToadaMode
    ? (!isFollowingMaster && (!activePatternIds || activePatternIds.size === 0))
    : (activePatternId === null && !isFollowingMaster);
  return (
    <div className="flex flex-col gap-1 max-h-[240px] overflow-y-auto px-1 py-1">
      {isSlave && (
        <button
          type="button"
          onMouseDown={(e) => { e.preventDefault(); e.stopPropagation(); onSelect(undefined); }}
          onClick={() => onSelect(undefined)}
          style={isFollowingMaster ? { backgroundColor: '#1a1a1a', color: '#f4ecd8' } : { backgroundColor: '#f4ecd8', color: '#1a1a1a' }}
          className={`w-full text-left px-2 py-1.5 rounded-none font-bold text-xs flex items-center justify-between transition-colors cursor-pointer ${
            isFollowingMaster ? 'bg-[#1a1a1a] text-[#f4ecd8]' : 'hover:bg-[#e6dac3] text-[#1a1a1a]'
          }`}
        >
          <span className="truncate" style={{ color: isFollowingMaster ? '#f4ecd8' : '#1a1a1a' }}>
            {lang === 'fr' ? 'Suivre le maître' : 'Seguir mestre'}
          </span>
          {isFollowingMaster && <Check size={12} className="shrink-0 ml-1" style={{ color: '#f4ecd8' }} />}
        </button>
      )}

      <button
        type="button"
        onMouseDown={(e) => { e.preventDefault(); e.stopPropagation(); onSelect(null); }}
        onClick={() => onSelect(null)}
        style={isSilenceSelected ? { backgroundColor: '#1a1a1a', color: '#f4ecd8' } : { backgroundColor: '#f4ecd8', color: '#1a1a1a' }}
        className={`w-full text-left px-2 py-1.5 rounded-none font-bold text-xs flex items-center justify-between transition-colors cursor-pointer ${
          isSilenceSelected ? 'bg-[#1a1a1a] text-[#f4ecd8]' : 'hover:bg-[#e6dac3] text-[#1a1a1a]'
        }`}
      >
        <span className="truncate" style={{ color: isSilenceSelected ? '#f4ecd8' : '#1a1a1a' }}>
          — {isToadaMode ? (lang === 'fr' ? 'Vider la mesure vocale' : 'Limpar compasso vocal') : (lang === 'fr' ? 'Silence' : 'Silêncio')}
        </span>
        {isSilenceSelected && <Check size={12} className="shrink-0 ml-1" style={{ color: '#f4ecd8' }} />}
      </button>

      {patternsList.map((p, idx) => {
        const pKey = String(p.id);
        const isCurrent = !isFollowingMaster && (
          isToadaMode
            ? Boolean(activePatternIds?.has(pKey))
            : (activePatternId !== null && activePatternId !== undefined && String(activePatternId) === pKey)
        );
        const role = roleByPatternId?.[pKey];
        const dotColor = role === 'coro' ? 'var(--vu-level-nominal)' : role === 'puxador' ? 'var(--cordel-wood)' : instColor;
        const mismatchTitle = tempoMismatchByPatternId?.[pKey];
        return (
          <button
            key={p.id}
            type="button"
            title={mismatchTitle || undefined}
            onMouseDown={(e) => { e.preventDefault(); e.stopPropagation(); onSelect(p.id); }}
            onClick={() => onSelect(p.id)}
            style={isCurrent ? { backgroundColor: 'var(--cordel-ink-dark)', color: 'var(--cordel-paper-surface)' } : { backgroundColor: 'var(--cordel-paper-surface)', color: 'var(--cordel-paper-ink)' }}
            className={`w-full text-left px-2 py-1.5 rounded-none font-bold text-xs flex items-center justify-between gap-1 transition-colors cursor-pointer ${
              isCurrent ? 'bg-[var(--cordel-ink-dark)] text-[var(--cordel-paper-surface)]' : 'hover:bg-[var(--cordel-parchment-panel)] text-[var(--cordel-paper-ink)]'
            }`}
          >
            <div className="flex items-center gap-1.5 min-w-0 flex-1">
              <span
                className="w-2 h-2 rounded-full shrink-0"
                style={{ backgroundColor: dotColor }}
              />
              {isToadaMode && role && (
                <span
                  className="px-1 py-0.2 text-[9px] font-sans font-black uppercase tracking-tight shrink-0 border"
                  style={{
                    borderColor: dotColor,
                    color: isCurrent ? 'var(--cordel-paper-surface)' : dotColor,
                  }}
                >
                  {role === 'puxador' ? 'Puxador' : 'Coro'}
                </span>
              )}
              <span className="truncate flex items-center gap-1">
                {p.vocalMode === 'micro' && <Mic size={10} className="shrink-0 text-[var(--cordel-wood)]" />}
                <span className="truncate" style={{ color: isCurrent ? 'var(--cordel-paper-surface)' : 'var(--cordel-paper-ink)' }}>
                  {p.name || `${lang === 'fr' ? 'Motif' : 'Padrão'} ${idx + 1}`}
                </span>
              </span>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              {mismatchTitle && (
                <span className="inline-flex items-center gap-0.5 px-1 py-0.2 bg-[var(--vu-level-warn)] text-[var(--cordel-ink-dark)] text-[9px] font-sans font-black border border-[var(--cordel-ink-dark)]">
                  <svg viewBox="0 0 12 12" className="w-2.5 h-2.5 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
                    <path d="M6 1.5L11 10.5H1L6 1.5Z" />
                    <line x1="6" y1="4.8" x2="6" y2="7.5" />
                    <circle cx="6" cy="9" r="0.5" fill="currentColor" />
                  </svg>
                  <span>BPM</span>
                </span>
              )}
              {isCurrent && <Check size={12} className="shrink-0" style={{ color: 'var(--cordel-paper-surface)' }} />}
            </div>
          </button>
        );
      })}
    </div>
  );
};
