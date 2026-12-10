/**
 * Barre d'options d'affichage et de mise en page A4 pour l'onglet Partition Solfège & MuseScore.
 * Aucune couleur hexadécimale en dur, aucun ternaire de langue en dur.
 */
import React from 'react';
import { tScoreSheet, type ScoreSheetI18nKey } from '../../../i18n/scoreSheetTranslations';
import type { ScoreCompressionMode, ScoreMeasuresPerLine } from '../../../music/score/scoreTypes';

const MEASURES_PER_LINE_CHOICES: readonly ScoreMeasuresPerLine[] = ['auto', 1, 2, 3, 4];

interface ScoreSheetLayoutOptionsProps {
  lang: 'fr' | 'pt';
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
  chipCls: (active: boolean) => string;
}

export const ScoreSheetLayoutOptions: React.FC<ScoreSheetLayoutOptionsProps> = ({
  lang,
  compressionMode,
  onChangeCompressionMode,
  measuresPerLine,
  onChangeMeasuresPerLine,
  showBula,
  onToggleShowBula,
  alfaiaUnison,
  onToggleAlfaiaUnison,
  leftHanded,
  onToggleLeftHanded,
  chipCls,
}) => {
  const t = (key: ScoreSheetI18nKey) => tScoreSheet(lang, key);

  const toggles: Array<{ key: ScoreSheetI18nKey; active: boolean; onClick: () => void }> = [
    { key: 'optionShowBula', active: showBula, onClick: onToggleShowBula },
    { key: 'optionAlfaiaUnison', active: alfaiaUnison, onClick: onToggleAlfaiaUnison },
    { key: 'optionLeftHanded', active: leftHanded, onClick: onToggleLeftHanded },
  ];

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <span className="font-cactus font-bold uppercase text-[10px] tracking-wider opacity-80 mr-1">
        {t('displaySectionLabel')}
      </span>
      {(['condensed', 'unfolded'] as const).map((mode) => (
        <button
          key={mode}
          type="button"
          onClick={() => onChangeCompressionMode(mode)}
          className={`px-2.5 py-1 border-2 font-cactus font-bold text-[10px] uppercase cursor-pointer ${chipCls(compressionMode === mode)}`}
        >
          {t(mode === 'condensed' ? 'modeCondensed' : 'modeUnfolded')}
        </button>
      ))}
      <div
        className="flex items-center gap-0.5 pl-1.5 ml-0.5 border-l border-[var(--cordel-border)]/40"
        role="group"
        aria-label={t('measuresPerLineLabel')}
      >
        <span className="font-cactus font-bold uppercase text-[10px] tracking-wider opacity-80 mr-1">
          {t('measuresPerLineLabel')} :
        </span>
        {MEASURES_PER_LINE_CHOICES.map((choice) => {
          const active = measuresPerLine === choice;
          const label = choice === 'auto' ? t('measuresPerLineAuto') : String(choice);
          return (
            <button
              key={String(choice)}
              type="button"
              data-testid={`score-measures-per-line-${choice}`}
              aria-pressed={active}
              onClick={() => onChangeMeasuresPerLine(choice)}
              className={`px-2 py-1 border-2 font-cactus font-bold text-[10px] uppercase cursor-pointer transition-colors ${chipCls(active)}`}
            >
              {label}
            </button>
          );
        })}
      </div>
      {toggles.map((tg) => (
        <button
          key={tg.key}
          type="button"
          onClick={tg.onClick}
          className={`px-2.5 py-1 border-2 font-cactus font-bold text-[10px] uppercase cursor-pointer ${chipCls(tg.active)}`}
        >
          {tg.active ? '✓ ' : ''}{t(tg.key)}
        </button>
      ))}
    </div>
  );
};
