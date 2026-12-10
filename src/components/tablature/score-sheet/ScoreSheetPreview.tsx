/**
 * Aperçu scrollable des pages A4 SVG générées par le graveur solfégique.
 */
import React from 'react';
import { tScoreSheet } from '../../../i18n/scoreSheetTranslations';

interface ScoreSheetPreviewProps {
  lang: 'fr' | 'pt';
  svgPages: string[];
  hasSelectedTracks: boolean;
}

export const ScoreSheetPreview: React.FC<ScoreSheetPreviewProps> = ({
  lang,
  svgPages,
  hasSelectedTracks,
}) => {
  if (!hasSelectedTracks) {
    return (
      <div className="flex-1 min-h-[260px] flex items-center justify-center p-6 border-2 border-[var(--cordel-border)] bg-[var(--cordel-surface-muted)] text-[var(--cordel-text-muted)] font-cactus text-sm text-center">
        {tScoreSheet(lang, 'emptySelectionHint')}
      </div>
    );
  }

  if (svgPages.length === 0) {
    return (
      <div className="flex-1 min-h-[260px] flex items-center justify-center p-6 border-2 border-[var(--cordel-border)] bg-[var(--cordel-surface-muted)] text-[var(--cordel-text-muted)] font-cactus text-sm text-center">
        {tScoreSheet(lang, 'emptyScoreHint')}
      </div>
    );
  }

  return (
    <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain custom-scrollbar bg-[var(--cordel-surface-muted)] p-3 sm:p-4 border-2 border-[var(--cordel-border)]">
      <div className="flex flex-col items-center gap-4">
        {svgPages.map((svg, idx) => (
          <div
            key={idx}
            className="w-full max-w-[794px] border border-[var(--cordel-border-strong)] shadow-[4px_4px_0px_var(--cordel-shadow-color)] overflow-hidden"
            dangerouslySetInnerHTML={{ __html: svg }}
          />
        ))}
      </div>
    </div>
  );
};
