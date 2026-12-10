/**
 * VocalTonalityControlCard.tsx
 * Encart unifié « Tonalité & 1re Note » + Validation Officielle Mestre (`Sequenciador -> Cantador -> Organizador`) :
 * - Affiché en haut de `RightSidebarToadaTab` (`variant="folheto"`) et dans `InspectorTuningAndTranspose` (`variant="inspector"`).
 * - Plage dynamique haute-fidélité `±2 st` autour des prises `.wav` (`[-12, +12]` en MIDI pur).
 * - 100 % jetons `var(--cordel-*)`, 0 couleur hex en dur, 0 emoji Unicode (icônes Lucide uniquement).
 */
import React from 'react';
import { Check, CloudUpload, Loader2, Minus, Music2, Plus, RotateCcw } from 'lucide-react';
import type { TrackGroup } from '../../types';
import { useVocalTonalityControl } from './useVocalTonalityControl';

interface VocalTonalityControlCardProps {
  lang: string;
  tracks: TrackGroup[];
  variant?: 'folheto' | 'inspector';
}

export const VocalTonalityControlCard: React.FC<VocalTonalityControlCardProps> = React.memo(({
  lang,
  tracks,
  variant = 'folheto',
}) => {
  const isFr = lang === 'fr';
  const isFolheto = variant === 'folheto';
  const ctrl = useVocalTonalityControl(tracks);

  const limitHint = isFr
    ? 'Plage haute-fidélité ±2 demi-tons autour de la prise vocale (ajoutez une prise ±2 tons dans Cantador pour étendre la tessiture)'
    : 'Faixa de alta fidelidade ±2 semitons em torno da gravação vocal (adicione uma tomada ±2 tons no Cantador para ampliar a tessitura)';

  const stepLabel =
    ctrl.vocalTransposeSteps > 0 ? `+${ctrl.vocalTransposeSteps} st` : `${ctrl.vocalTransposeSteps} st`;
  const cardCls = isFolheto
    ? 'rounded-xs border border-[var(--cordel-folheto-ink)]/20 bg-[var(--cordel-folheto-bg-alt)]/70 px-2.5 py-2 flex flex-col gap-1.5 shrink-0 select-none'
    : 'bg-[var(--cordel-parchment-bg)] border-2 border-[var(--cordel-ink-dark)] shadow-[2px_2px_0px_var(--cordel-ink-dark)] p-2 rounded-sm flex flex-col gap-1.5 select-none';
  const btnBase = isFolheto
    ? 'h-6 flex items-center justify-center rounded-xs border border-[var(--cordel-folheto-ink)]/35 bg-[var(--cordel-folheto-bg)] text-[var(--cordel-folheto-ink)] hover:bg-[var(--cordel-wood)] hover:text-[var(--cordel-on-accent)] disabled:opacity-35 disabled:pointer-events-none font-cactus font-bold text-xs transition-colors cursor-pointer'
    : 'h-7 flex items-center justify-center bg-[var(--cordel-parchment-bg)] hover:bg-[var(--cordel-wood)] hover:text-[var(--cordel-on-accent)] disabled:opacity-35 disabled:pointer-events-none border border-[var(--cordel-ink-dark)] shadow-[1px_1px_0px_var(--cordel-ink-dark)] font-cactus font-bold text-xs rounded transition-colors cursor-pointer';
  const mutedCls = isFolheto ? 'text-[var(--cordel-folheto-muted)]' : 'text-[var(--cordel-ink-dark)]/70';
  const inkCls = isFolheto ? 'text-[var(--cordel-folheto-ink)]' : 'text-[var(--cordel-ink-dark)]';

  return (
    <div className={cardCls} data-testid={`vocal-tonality-card-${variant}`}>
      <div className="flex items-center justify-between gap-1.5 min-w-0">
        <span className={`inline-flex items-center gap-1 text-[10px] font-cactus font-bold uppercase tracking-wider truncate ${inkCls}`}>
          <Music2 className="w-3 h-3 shrink-0 text-[var(--cordel-accent-readable)]" />
          <span className="truncate">
            {ctrl.displayTroupeKey || (isFr ? 'Tonalité' : 'Tonalidade')}
          </span>
        </span>
        {ctrl.hasOriginDiff && (
          <span className={`text-[9px] font-sans font-semibold truncate ${mutedCls}`}>
            {isFr ? `Origine : ${ctrl.sungKey}` : `Origem : ${ctrl.sungKey}`}
          </span>
        )}
      </div>

      {ctrl.firstNote && (
        <div className={`text-[10px] font-sans font-semibold flex items-center justify-between gap-1 ${mutedCls}`}>
          <span>
            {isFr ? '1re note :' : '1ª nota :'}{' '}
            <strong className={`font-mono ${inkCls}`}>{ctrl.firstNote.dualLabel}</strong>
          </span>
          {ctrl.firstNote.isAnacrusis && (
            <span className="text-[9px] italic opacity-80">
              {isFr ? 'anacrouse' : 'anacruse'}
            </span>
          )}
        </div>
      )}

      <div className="flex items-center justify-between gap-1" title={ctrl.bounds.hasVocalAudio ? limitHint : undefined}>
        {ctrl.allowFifthJump && (
          <button
            type="button"
            onClick={() => ctrl.handleStep(-7)}
            disabled={ctrl.vocalTransposeSteps - 7 < ctrl.bounds.min}
            className={`px-1.5 ${btnBase}`}
            title={isFr ? 'Transposer de -7 demi-tons' : 'Transpor -7 semitons'}
          >
            -7
          </button>
        )}
        <button
          type="button"
          onClick={() => ctrl.handleStep(-1)}
          disabled={!ctrl.canStepDown}
          aria-label={isFr ? 'Baisser d’un demi-ton' : 'Baixar um semitom'}
          title={ctrl.canStepDown ? (isFr ? 'Transposer de -1 demi-ton' : 'Transpor -1 semitom') : limitHint}
          className={`w-7 ${btnBase}`}
        >
          <Minus className="w-3 h-3" />
        </button>

        <button
          type="button"
          onClick={ctrl.handleReset}
          disabled={ctrl.vocalTransposeSteps === 0}
          title={
            ctrl.vocalTransposeSteps === 0
              ? (isFr ? 'Ton d’origine' : 'Tom original')
              : (isFr ? 'Revenir au ton d’origine (0 st)' : 'Voltar ao tom original (0 st)')
          }
          className={`flex-1 min-w-0 h-6 px-1.5 inline-flex items-center justify-center gap-1 rounded-xs font-mono font-black text-[11px] tabular-nums transition-colors ${
            ctrl.vocalTransposeSteps === 0
              ? `${mutedCls} cursor-default`
              : 'text-[var(--cordel-accent-readable)] hover:bg-[var(--cordel-wood)]/15 cursor-pointer'
          }`}
        >
          <span>{stepLabel}</span>
          {ctrl.vocalTransposeSteps !== 0 && <RotateCcw className="w-2.5 h-2.5 shrink-0 opacity-80" />}
        </button>

        <button
          type="button"
          onClick={() => ctrl.handleStep(1)}
          disabled={!ctrl.canStepUp}
          aria-label={isFr ? 'Monter d’un demi-ton' : 'Subir um semitom'}
          title={ctrl.canStepUp ? (isFr ? 'Transposer de +1 demi-ton' : 'Transpor +1 semitom') : limitHint}
          className={`w-7 ${btnBase}`}
        >
          <Plus className="w-3 h-3" />
        </button>
        {ctrl.allowFifthJump && (
          <button
            type="button"
            onClick={() => ctrl.handleStep(7)}
            disabled={ctrl.vocalTransposeSteps + 7 > ctrl.bounds.max}
            className={`px-1.5 ${btnBase}`}
            title={isFr ? 'Transposer de +7 demi-tons' : 'Transpor +7 semitons'}
          >
            +7
          </button>
        )}
      </div>

      {ctrl.showValidateButton && (
        <button
          type="button"
          onClick={ctrl.handleValidateForGroup}
          disabled={ctrl.isValidating || ctrl.showJustValidated}
          data-testid="validate-group-tonality-btn"
          className={`w-full mt-0.5 py-1 px-2 rounded-xs font-cactus font-bold text-[10px] uppercase tracking-wider inline-flex items-center justify-center gap-1.5 border transition-colors ${
            ctrl.showJustValidated
              ? 'border-[var(--cordel-folheto-coro-ink)]/40 bg-[var(--cordel-folheto-coro-ink)]/10 text-[var(--cordel-folheto-coro-ink)] cursor-default'
              : 'border-[var(--cordel-ink-dark)] bg-[var(--cordel-wood)] text-[var(--cordel-on-accent)] hover:brightness-110 cursor-pointer'
          }`}
        >
          {ctrl.isValidating ? (
            <Loader2 className="w-3 h-3 animate-spin shrink-0" />
          ) : ctrl.showJustValidated ? (
            <Check className="w-3 h-3 shrink-0" />
          ) : (
            <CloudUpload className="w-3 h-3 shrink-0" />
          )}
          <span className="truncate">
            {ctrl.showJustValidated
              ? (isFr ? 'Ton validé pour le groupe' : 'Tom validado para o grupo')
              : (isFr ? 'Valider ce ton pour le groupe' : 'Validar este tom para o grupo')}
          </span>
        </button>
      )}
    </div>
  );
});

VocalTonalityControlCard.displayName = 'VocalTonalityControlCard';
