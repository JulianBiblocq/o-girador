/**
 * Barre d'outils Cordel de l'onglet Partition Solfège & MuseScore.
 * Aucune couleur hexadécimale en dur, aucun ternaire de langue en dur.
 */
import React from 'react';
import { tScoreSheet, type ScoreSheetI18nKey } from '../../../i18n/scoreSheetTranslations';
import type { ScoreCompressionMode, ScoreMeasuresPerLine } from '../../../music/score/scoreTypes';
import { ScoreSheetLayoutOptions } from './ScoreSheetLayoutOptions';

export interface ScoreSelectableTrack {
  id: number;
  displayName: string;
  isVoice: boolean;
}

interface ScoreSheetToolbarProps {
  lang: 'fr' | 'pt';
  selectableTracks: ScoreSelectableTrack[];
  selectedTrackIds: Set<number>;
  onToggleTrack: (trackId: number) => void;
  onSelectPreset: (preset: 'all' | 'percussion' | 'vocal') => void;
  compressionMode: ScoreCompressionMode;
  onChangeCompressionMode: (mode: ScoreCompressionMode) => void;
  measuresPerLine: ScoreMeasuresPerLine;
  onChangeMeasuresPerLine: (value: ScoreMeasuresPerLine) => void;
  showBula: boolean;
  onToggleShowBula: () => void;
  alfaiaUnison: boolean;
  onToggleAlfaiaUnison: () => void;
  leftHanded: boolean;
  onToggleLeftHanded: () => void;
  hasPickup: boolean;
  isLoopRegionActive: boolean;
  loopRangeLabel: string | null;
  hasPreRoll: boolean;
  pageCount: number;
}

export const ScoreSheetToolbar: React.FC<ScoreSheetToolbarProps> = (props) => {
  const {
    lang, selectableTracks, selectedTrackIds, onToggleTrack, onSelectPreset,
    compressionMode, onChangeCompressionMode, measuresPerLine, onChangeMeasuresPerLine,
    showBula, onToggleShowBula, alfaiaUnison, onToggleAlfaiaUnison,
    leftHanded, onToggleLeftHanded, hasPickup, isLoopRegionActive,
    loopRangeLabel, hasPreRoll, pageCount,
  } = props;

  const t = (key: ScoreSheetI18nKey) => tScoreSheet(lang, key);
  const chipCls = (active: boolean) =>
    active
      ? 'bg-[var(--cordel-wood)] text-[var(--cordel-on-accent)] border-[var(--cordel-border-strong)] shadow-[1.5px_1.5px_0px_var(--cordel-shadow-color)]'
      : 'bg-[var(--cordel-surface-elevated)] text-[var(--cordel-text)] border-[var(--cordel-border)] opacity-80 hover:opacity-100';

  const presets: Array<{ id: 'all' | 'percussion' | 'vocal'; label: ScoreSheetI18nKey }> = [
    { id: 'all', label: 'presetFullEnsemble' },
    { id: 'percussion', label: 'presetPercussionOnly' },
    { id: 'vocal', label: 'presetVocalOnly' },
  ];

  return (
    <div className="print:hidden flex flex-col gap-2.5 p-3 bg-[var(--cordel-surface)] border-2 border-[var(--cordel-border)] text-[var(--cordel-text)] text-xs select-none shrink-0">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="font-cactus font-bold uppercase text-[10px] tracking-wider opacity-80 mr-1">
            {t('tracksSectionLabel')}
          </span>
          {selectableTracks.map((tr) => {
            const active = selectedTrackIds.has(tr.id);
            return (
              <button
                key={tr.id}
                type="button"
                onClick={() => onToggleTrack(tr.id)}
                className={`px-2 py-1 border-2 font-cactus font-bold text-[10px] cursor-pointer transition-colors ${chipCls(active)}`}
              >
                {active ? '✓ ' : ''}{tr.displayName}
              </button>
            );
          })}
        </div>
        <div className="flex flex-wrap items-center gap-1">
          {presets.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => onSelectPreset(p.id)}
              className="px-2 py-1 border border-[var(--cordel-border)] bg-[var(--cordel-bg)] text-[var(--cordel-text)] font-cactus font-bold text-[10px] cursor-pointer hover:bg-[var(--cordel-surface-elevated)]"
            >
              {t(p.label)}
            </button>
          ))}
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-[var(--cordel-border)]/30">
        <ScoreSheetLayoutOptions
          lang={lang}
          compressionMode={compressionMode}
          onChangeCompressionMode={onChangeCompressionMode}
          measuresPerLine={measuresPerLine}
          onChangeMeasuresPerLine={onChangeMeasuresPerLine}
          showBula={showBula}
          onToggleShowBula={onToggleShowBula}
          alfaiaUnison={alfaiaUnison}
          onToggleAlfaiaUnison={onToggleAlfaiaUnison}
          leftHanded={leftHanded}
          onToggleLeftHanded={onToggleLeftHanded}
          chipCls={chipCls}
        />

        <div className="flex flex-wrap items-center gap-1.5 font-mono text-[10px] opacity-85">
          {hasPickup && (
            <span className="px-1.5 py-0.5 border border-[var(--cordel-border)] bg-[var(--cordel-bg)]">
              {t('pickupBadgeLabel')}
            </span>
          )}
          {hasPreRoll && (
            <span className="px-1.5 py-0.5 border border-[var(--cordel-border)] bg-[var(--cordel-bg)]">
              {t('preRollLabel')}
            </span>
          )}
          {isLoopRegionActive && loopRangeLabel && (
            <span className="px-1.5 py-0.5 border border-[var(--cordel-border)] bg-[var(--cordel-bg)]">
              {t('loopRegionLabel')}: {loopRangeLabel}
            </span>
          )}
          <span className="px-2 py-0.5 border border-[var(--cordel-border)] bg-[var(--cordel-surface-elevated)] font-bold">
            {t('pageCountLabel')}: {pageCount}
          </span>
        </div>
      </div>
    </div>
  );
};
