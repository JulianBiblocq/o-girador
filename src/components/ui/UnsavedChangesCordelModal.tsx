/**
 * Modale Cordel d'interception des modifications non enregistrées.
 * Permet une sauvegarde JSON éclair (mise à jour en place ou copie Chantier co-auteur)
 * avant de poursuivre l'action demandée, sans perdre le travail en cours.
 */

import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, Lock, Save, Trash2, X } from 'lucide-react';
import { useQuickInterceptSave } from '../../hooks/save-preset/useQuickInterceptSave';
import { tUnsaved } from '../../i18n/unsavedChangesTranslations';
import { UnsavedChangesModalNotice } from './UnsavedChangesModalNotice';

export const UnsavedChangesCordelModal: React.FC = () => {
  const {
    lang,
    isOpen,
    title,
    setTitle,
    isSaving,
    isDiscarding,
    saveError,
    activePreset,
    canMutateActive,
    isUpdateInPlace,
    hasMestreNameConflict,
    isTitleDivergentFromActive,
    matchedLockedPreset,
    requiresFullSaveModal,
    handleQuickSave,
    handleOpenFullSaveModal,
    handleDiscardAndContinue,
    handleCancel,
  } = useQuickInterceptSave();

  const isBusy = isSaving || isDiscarding;

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      e.stopImmediatePropagation();
      if (!isBusy) handleCancel();
    };
    window.addEventListener('keydown', onKeyDown, { capture: true });
    return () => window.removeEventListener('keydown', onKeyDown, { capture: true });
  }, [isOpen, isBusy, handleCancel]);

  if (!isOpen || typeof document === 'undefined') return null;

  const canSubmit = requiresFullSaveModal
    ? !isBusy
    : (Boolean(title.trim()) && !hasMestreNameConflict && !isBusy);
  const primaryLabel = isSaving
    ? tUnsaved(lang, 'saving')
    : requiresFullSaveModal
    ? tUnsaved(lang, 'openFullSaveModal')
    : isUpdateInPlace
    ? tUnsaved(lang, 'saveAndContinue')
    : tUnsaved(lang, 'saveDraftAndContinue');

  return createPortal(
    <div
      data-testid="unsaved-changes-modal-backdrop"
      className="fixed inset-0 bg-black/75 backdrop-blur-xs z-[100050] flex items-center justify-center p-4 select-none font-sans"
      onClick={() => { if (!isBusy) handleCancel(); }}
    >
      <div
        role="dialog"
        aria-modal="true"
        data-testid="unsaved-changes-cordel-modal"
        className="bg-[var(--cordel-bg)] text-[var(--cordel-text)] border-4 border-[var(--cordel-border-strong)] shadow-[8px_8px_0px_var(--cordel-shadow-color)] rounded-none p-5 md:p-6 max-w-lg w-full flex flex-col gap-4 relative"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 border-b-2 border-[var(--cordel-border-strong)] pb-3">
          <div className="flex items-center gap-2.5">
            <AlertTriangle size={22} className="shrink-0 text-[var(--cordel-accent-readable)]" />
            <div>
              <h2 className="font-cactus text-xl font-bold uppercase leading-tight">
                {tUnsaved(lang, 'modalTitle')}
              </h2>
              <p className="text-xs text-[var(--cordel-text-muted)] mt-0.5">
                {tUnsaved(lang, 'modalSubtitle')}
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={isBusy}
            onClick={handleCancel}
            aria-label={tUnsaved(lang, 'closeAria')}
            className="p-1 text-[var(--cordel-text)] hover:text-[var(--cordel-accent-readable)] transition-colors disabled:opacity-40 cursor-pointer"
          >
            <X size={20} strokeWidth={2.5} />
          </button>
        </div>

        <div className="flex flex-col gap-1.5">
          <label className="text-xs font-cactus font-bold uppercase tracking-wide">
            {tUnsaved(lang, 'titleLabel')}
          </label>
          <input
            type="text"
            autoFocus
            value={title}
            disabled={isBusy}
            onChange={(e) => setTitle(e.target.value)}
            placeholder={tUnsaved(lang, 'titlePlaceholder')}
            className="w-full bg-[var(--cordel-surface-elevated)] text-[var(--cordel-text)] border-2 border-[var(--cordel-border-strong)] rounded-none px-3 py-2 text-sm font-bold outline-none focus:border-[var(--cordel-accent-readable)] disabled:opacity-50"
          />
        </div>

        <UnsavedChangesModalNotice
          lang={lang}
          activePreset={activePreset}
          canMutateActive={canMutateActive}
          isUpdateInPlace={isUpdateInPlace}
          isTitleDivergentFromActive={isTitleDivergentFromActive}
          matchedLockedPreset={matchedLockedPreset}
          hasTitle={Boolean(title.trim())}
          hasMestreNameConflict={hasMestreNameConflict}
          saveError={saveError}
        />

        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-end gap-2 pt-3 border-t-2 border-[var(--cordel-border)]">
          <button
            type="button"
            disabled={isBusy}
            onClick={handleCancel}
            className="px-3.5 py-2 border-2 border-[var(--cordel-border)] bg-[var(--cordel-surface)] text-[var(--cordel-text)] hover:bg-[var(--cordel-surface-elevated)] font-cactus font-bold text-xs uppercase rounded-none cursor-pointer disabled:opacity-40"
          >
            {tUnsaved(lang, 'cancel')}
          </button>

          <button
            type="button"
            disabled={isBusy}
            onClick={() => { void handleDiscardAndContinue(); }}
            className="px-3.5 py-2 border-2 border-[var(--cordel-border-strong)] bg-[var(--cordel-surface-elevated)] text-[var(--cordel-text)] hover:bg-[var(--cordel-status-danger)] hover:text-[var(--cordel-on-accent)] font-cactus font-bold text-xs uppercase rounded-none flex items-center justify-center gap-1.5 cursor-pointer transition-colors disabled:opacity-40"
          >
            <Trash2 size={14} className="shrink-0" />
            <span>{tUnsaved(lang, 'discardChanges')}</span>
          </button>

          <button
            type="button"
            disabled={!canSubmit}
            onClick={() => {
              if (requiresFullSaveModal) {
                handleOpenFullSaveModal();
              } else {
                void handleQuickSave();
              }
            }}
            className="px-4 py-2 border-2 border-[var(--cordel-border-strong)] bg-[var(--cordel-wood)] hover:bg-[var(--cordel-accent)] text-[var(--cordel-on-accent)] font-cactus font-bold text-xs uppercase rounded-none shadow-[2px_2px_0px_var(--cordel-shadow-color)] flex items-center justify-center gap-1.5 cursor-pointer transition-colors disabled:opacity-45 disabled:cursor-not-allowed"
          >
            {requiresFullSaveModal ? <Lock size={14} className="shrink-0" /> : <Save size={14} className="shrink-0" />}
            <span>{primaryLabel}</span>
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};
