import React from 'react';
import { Clipboard, X } from 'lucide-react';
import { SongSection, Language } from '../../types';
import { DEFAULT_SUBSECTION_COLOR } from '../../constants/cordelPalette';
import { getSectionBounds } from '../../utils/timeline/timelineMeasureWidths';
import { getContrastTextColor, isDarkContrastText, resolveColorToHex } from '../../utils/contrastHelpers';
import { TimelineSectionsPasteOverlay } from './TimelineSectionsPasteOverlay';

export interface TimelineSectionsBannersProps {
  songSections: SongSection[]; totalMeasures: number; visibleRange: { start: number; end: number };
  measureWidths: number[]; measureLeftPositions: number[]; measureWidth: number; isPanningActive?: boolean;
  copiedSection: any; lang: Language;
  onSectionBlockPointerDown: (e: React.PointerEvent<HTMLDivElement>, section: SongSection) => void;
  onResizePointerDown: (e: React.PointerEvent<HTMLDivElement>, section: SongSection, edge: 'left' | 'right') => void;
  onEditSection: (section: SongSection) => void; onDeleteSection: (id: string) => void;
  onCopySection?: (section: SongSection) => void; onPasteSection: (mIdx: number) => void;
}

export const TimelineSectionsBanners = React.memo<TimelineSectionsBannersProps>(({
  songSections, totalMeasures, visibleRange, measureWidths, measureLeftPositions,
  measureWidth, isPanningActive, copiedSection, lang, onSectionBlockPointerDown,
  onResizePointerDown, onEditSection, onDeleteSection, onCopySection, onPasteSection,
}) => {
  const maxLevel = Math.max(1, ...songSections.map((s) => s.level || 0));
  const safeBaseW = measureWidth > 0 ? measureWidth : 120;

  return (
    <>
      {songSections.map((section) => {
        const { left: startX, width } = getSectionBounds(section.startMeasure, section.endMeasure, measureLeftPositions, measureWidths);
        const leftRatio = startX / safeBaseW;
        const widthRatio = width / safeBaseW;
        const topOffset = (maxLevel - (section.level || 0)) * 26 + 4;
        const bg = resolveColorToHex(section.color) || section.color || DEFAULT_SUBSECTION_COLOR;
        const textColor = getContrastTextColor(bg);
        const isLightBg = isDarkContrastText(textColor);
        const gripClass = isLightBg ? 'w-[1px] h-2 bg-[var(--cordel-ink-dark)]/45' : 'w-[1px] h-2 bg-[var(--cordel-parchment-bg)]/70';
        const actionBtnHover = isLightBg ? 'hover:bg-[var(--cordel-ink-dark)]/15' : 'hover:bg-[var(--cordel-parchment-bg)]/20';

        return (
          <div
            key={section.id}
            data-testid={`section-block-${section.name}`}
            data-section-id={section.id}
            className={`absolute flex items-center justify-between px-2 text-xs font-extrabold rounded-none select-none shadow-[2px_2px_0px_0px_rgba(0,0,0,0.25)] cursor-grab active:cursor-grabbing hover:brightness-105 transition-[background-color] ${
              isPanningActive ? 'pointer-events-none' : ''
            }`}
            onPointerDown={(e) => onSectionBlockPointerDown(e, section)}
            onDoubleClick={(e) => { e.stopPropagation(); onEditSection(section); }}
            style={{
              left: `calc(var(--measure-width, 120px) * ${leftRatio})`,
              width: `calc(var(--measure-width, 120px) * ${widthRatio} - 8px)`,
              marginLeft: '4px',
              top: `${topOffset}px`,
              height: '24px',
              backgroundColor: bg,
              color: textColor,
              textShadow: 'none',
              borderColor: 'var(--cordel-ink-dark)',
              borderWidth: '1.5px',
              borderStyle: 'solid',
              zIndex: 10,
            }}
          >
            <div
              data-testid={`section-resize-right-${section.id}`}
              className="absolute right-0 top-0 bottom-0 w-2.5 cursor-ew-resize flex items-center justify-center hover:bg-black/15 select-none z-20"
              onPointerDown={(e) => onResizePointerDown(e, section, 'right')}
              title={lang === 'fr' ? 'Étendre à droite' : 'Estender para direita'}
            >
              <div className="flex gap-[0.5px]">
                <div className={gripClass} /><div className={gripClass} /><div className={gripClass} />
              </div>
            </div>

            <div
              onDoubleClick={(e) => { e.stopPropagation(); onEditSection(section); }}
              onPointerDown={(e) => e.stopPropagation()}
              style={{ color: textColor }}
              className="flex items-center gap-1.5 min-w-0 max-w-[75%] cursor-pointer hover:underline z-10 overflow-hidden"
              title={lang === 'fr' ? 'Double-cliquez pour modifier' : 'Duplo clique para editar'}
            >
              <span className="truncate font-cactus font-extrabold uppercase tracking-wider">{section.name}</span>
              <span className="text-[10px] font-sans font-bold tabular-nums opacity-85 shrink-0">
                {section.startMeasure + 1}-{section.endMeasure + 1}
              </span>
            </div>

            <div className="flex gap-1 shrink-0 z-10 pr-1">
              {onCopySection && (
                <button
                  type="button"
                  onClick={(e) => { e.stopPropagation(); onCopySection(section); }}
                  style={{ color: textColor, borderColor: textColor }}
                  className={`text-[9px] p-1 rounded-none border cursor-pointer flex items-center justify-center transition-colors opacity-85 hover:opacity-100 ${actionBtnHover}`}
                  title={lang === 'fr' ? 'Copier la section' : 'Copiar seção'}
                >
                  <Clipboard size={10} className="shrink-0" />
                </button>
              )}
              <button
                type="button"
                onClick={(e) => { e.stopPropagation(); onDeleteSection(section.id); }}
                style={{ color: textColor, borderColor: textColor }}
                className={`text-[9px] p-0.5 px-1 rounded-none border cursor-pointer flex items-center justify-center transition-colors opacity-85 hover:opacity-100 ${actionBtnHover}`}
                title={lang === 'fr' ? 'Supprimer' : 'Excluir'}
              >
                <X size={9} strokeWidth={2.5} />
              </button>
            </div>
          </div>
        );
      })}

      <TimelineSectionsPasteOverlay
        copiedSection={copiedSection}
        totalMeasures={totalMeasures}
        visibleRange={visibleRange}
        measureWidths={measureWidths}
        measureLeftPositions={measureLeftPositions}
        measureWidth={measureWidth}
        lang={lang}
        onPasteSection={onPasteSection}
      />
    </>
  );
});
