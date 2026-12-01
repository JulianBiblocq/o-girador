import React, { useState } from 'react';
import { Clipboard } from 'lucide-react';
import { Language } from '../../types';
import { DEFAULT_MARKER_COLOR } from '../../constants/cordelPalette';
import { getSectionBounds } from '../../utils/timeline/timelineMeasureWidths';
import { getContrastTextColor, resolveColorToHex } from '../../utils/contrastHelpers';

interface TimelineSectionsPasteOverlayProps {
  copiedSection: any;
  totalMeasures: number;
  visibleRange: { start: number; end: number };
  measureWidths: number[];
  measureLeftPositions: number[];
  measureWidth: number;
  lang: Language;
  onPasteSection: (mIdx: number) => void;
}

export const TimelineSectionsPasteOverlay: React.FC<TimelineSectionsPasteOverlayProps> = ({
  copiedSection,
  totalMeasures,
  visibleRange,
  measureWidths,
  measureLeftPositions,
  measureWidth,
  lang,
  onPasteSection,
}) => {
  const [hoveredPasteMeasure, setHoveredPasteMeasure] = useState<number | null>(null);
  if (!copiedSection) return null;

  const previewBounds = hoveredPasteMeasure !== null
    ? getSectionBounds(
        hoveredPasteMeasure,
        hoveredPasteMeasure + (copiedSection.length || 1) - 1,
        measureLeftPositions,
        measureWidths
      )
    : null;
  const previewBg = resolveColorToHex(copiedSection.color) || copiedSection.color || DEFAULT_MARKER_COLOR;
  const previewText = getContrastTextColor(previewBg);

  return (
    <>
      {Array.from({ length: totalMeasures })
        .map((_, mIdx) => ({ mIdx }))
        .filter(({ mIdx }) => mIdx >= visibleRange.start && mIdx <= visibleRange.end)
        .map(({ mIdx }) => (
          <button
            key={`paste-sec-${mIdx}`}
            type="button"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => { e.stopPropagation(); onPasteSection(mIdx); }}
            onMouseEnter={() => setHoveredPasteMeasure(mIdx)}
            onMouseLeave={() => setHoveredPasteMeasure(null)}
            className="absolute inset-y-0.5 bg-[var(--cordel-status-success)]/25 hover:bg-[var(--cordel-status-success)]/40 text-[var(--cordel-text)] font-sans font-bold text-[9px] px-1 border-x border-y border-dashed border-[var(--cordel-status-success)] flex items-center justify-center gap-1 cursor-pointer z-20 transition-all"
            style={{
              left: `${measureLeftPositions[mIdx] ?? mIdx * measureWidth}px`,
              width: `${measureWidths[mIdx] ?? measureWidth}px`,
            }}
            title={lang === 'fr' ? `Coller à la mesure ${mIdx + 1}` : `Colar no compasso ${mIdx + 1}`}
          >
            <Clipboard size={10} className="shrink-0" />
            <span>{lang === 'fr' ? `Coller M.${mIdx + 1}` : `Colar C.${mIdx + 1}`}</span>
          </button>
        ))}

      {previewBounds && (
        <div
          className="absolute top-1 bottom-1 flex items-center justify-between px-3 text-xs font-extrabold rounded-none border border-dashed pointer-events-none opacity-65 z-20 animate-pulse"
          style={{
            left: `${previewBounds.left}px`,
            width: `${Math.max(0, previewBounds.width - 8)}px`,
            marginLeft: '4px',
            backgroundColor: previewBg,
            color: previewText,
            borderColor: 'var(--cordel-ink-dark)',
            borderWidth: '1.5px',
          }}
        >
          <span className="truncate max-w-[80%] font-cactus uppercase tracking-wider">
            {copiedSection.name} ({lang === 'fr' ? 'Aperçu' : 'Prévia'})
          </span>
        </div>
      )}
    </>
  );
};
