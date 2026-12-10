/**
 * Conteneur principal de l'onglet « Partition Solfège & MuseScore » dans La Presse et `ExportMenuModal`.
 */
import React from 'react';
import { FileCode2, Printer } from 'lucide-react';
import { tScoreSheet } from '../../../i18n/scoreSheetTranslations';
import { guardFeatureWithModal } from '../../../utils/cloudWriteGuard';
import { downloadMusicXmlFile, printScoreSheetA4 } from './printScoreSheetA4';
import { ScoreSheetPreview } from './ScoreSheetPreview';
import { ScoreSheetToolbar } from './ScoreSheetToolbar';
import { useScoreSheetState } from './useScoreSheetState';

interface ScoreSheetContainerProps {
  lang: 'fr' | 'pt';
  onClose?: () => void;
}

export const ScoreSheetContainer: React.FC<ScoreSheetContainerProps> = ({ lang, onClose }) => {
  const s = useScoreSheetState(lang);

  return (
    <div className="flex flex-col flex-1 min-h-0 gap-3 overflow-hidden">
      <ScoreSheetToolbar
        lang={lang}
        selectableTracks={s.selectableTracks}
        selectedTrackIds={s.selectedTrackIds}
        onToggleTrack={s.handleToggleTrack}
        onSelectPreset={s.handleSelectPreset}
        compressionMode={s.compressionMode}
        onChangeCompressionMode={s.setCompressionMode}
        measuresPerLine={s.measuresPerLine}
        onChangeMeasuresPerLine={s.setMeasuresPerLine}
        showBula={s.showBula}
        onToggleShowBula={s.toggleShowBula}
        alfaiaUnison={s.alfaiaUnison}
        onToggleAlfaiaUnison={s.toggleAlfaiaUnison}
        leftHanded={s.leftHanded}
        onToggleLeftHanded={s.toggleLeftHanded}
        hasPickup={Boolean(s.scoreDoc?.hasPickup)}
        isLoopRegionActive={s.isLoopRegionActive}
        loopRangeLabel={s.loopRangeLabel}
        hasPreRoll={s.hasPreRoll}
        pageCount={s.svgPages.length}
      />
      <ScoreSheetPreview
        lang={lang}
        svgPages={s.svgPages}
        hasSelectedTracks={s.selectedTrackIds.size > 0}
      />
      <div className="flex flex-wrap items-center justify-between gap-2 pt-1 shrink-0">
        {onClose ? (
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-sm border-2 border-[var(--cordel-border)] hover:bg-[var(--cordel-border)] hover:text-[var(--cordel-bg)] transition-colors font-bold cursor-pointer font-cactus"
          >
            {tScoreSheet(lang, 'btnClose')}
          </button>
        ) : <div />}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            data-testid="score-sheet-export-musicxml-btn"
            disabled={!s.scoreDoc || s.scoreDoc.parts.length === 0}
            onClick={() => {
              if (!s.scoreDoc || !guardFeatureWithModal('pdf_press')) return;
              downloadMusicXmlFile(s.buildMusicXml(), s.scoreDoc.title);
            }}
            className="px-4 py-2 text-sm bg-[var(--cordel-surface-elevated)] text-[var(--cordel-text)] hover:bg-[var(--cordel-accent)] hover:text-[var(--cordel-on-accent)] border-2 border-[var(--cordel-border-strong)] shadow-[2px_2px_0px_var(--cordel-shadow-color)] font-bold transition-colors cursor-pointer font-cactus flex items-center gap-2 disabled:opacity-50"
          >
            <FileCode2 size={16} />
            <span>{tScoreSheet(lang, 'btnExportMusicXml')}</span>
          </button>
          <button
            type="button"
            data-testid="score-sheet-print-a4-btn"
            disabled={!s.scoreDoc || s.svgPages.length === 0}
            onClick={() => {
              if (!s.scoreDoc || !guardFeatureWithModal('pdf_press')) return;
              printScoreSheetA4(s.svgPages, s.scoreDoc.title);
            }}
            className="px-5 py-2 text-sm bg-[var(--cordel-wood)] text-[var(--cordel-on-accent)] border-2 border-[var(--cordel-border-strong)] shadow-[2px_2px_0px_var(--cordel-shadow-color)] font-bold hover:brightness-110 transition-all cursor-pointer font-cactus flex items-center gap-2 disabled:opacity-50"
          >
            <Printer size={16} />
            <span>{tScoreSheet(lang, 'btnPrintA4')}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
