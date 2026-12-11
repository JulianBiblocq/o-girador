/**
 * Modale 100 % Cordel d'actualisation de l'atelier (`F5`, `Ctrl+R`, `Cmd+R`).
 * Remplace la boîte système Chrome lorsque des modifications non enregistrées existent :
 * - `[ Sauvegarder ]` ouvre `SavePresetModal` (avec bouclier anti-écrasement complet)
 * - `[ Actualiser ]` flushe immédiatement IndexedDB, désarme `beforeunload` puis recharge
 * - `[ Annuler ]` (`Escape` ou clic extérieur) revient dans l'atelier sans recharger
 */

import React, { useCallback, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { RefreshCw, Save, X } from 'lucide-react';
import { useSequencer } from '../../contexts/SequencerContext';
import { useUnsavedChangesStore } from '../../stores/useUnsavedChangesStore';
import { tUnsaved } from '../../i18n/unsavedChangesTranslations';
import {
  allowImmediateReloadRef,
  flushAutosaveBeforeReload,
} from '../../utils/unloadProtectionRegistry';

export const ReloadWorkshopCordelModal: React.FC = () => {
  const { lang } = useSequencer();
  const isOpen = useUnsavedChangesStore((s) => s.isReloadModalOpen);
  const closeReloadModal = useUnsavedChangesStore((s) => s.closeReloadModal);
  const [isReloading, setIsReloading] = useState(false);

  const handleCancel = useCallback(() => {
    if (isReloading) return;
    closeReloadModal();
  }, [isReloading, closeReloadModal]);

  const handleSave = useCallback(() => {
    if (isReloading) return;
    closeReloadModal();
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('open-save-modal'));
    }
  }, [isReloading, closeReloadModal]);

  const handleConfirmReload = useCallback(async () => {
    if (isReloading) return;
    setIsReloading(true);
    try {
      await flushAutosaveBeforeReload();
    } finally {
      allowImmediateReloadRef.current = true;
      closeReloadModal();
      if (typeof window !== 'undefined') {
        window.location.reload();
      }
    }
  }, [isReloading, closeReloadModal]);

  useEffect(() => {
    if (!isOpen) return;
    setIsReloading(false);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      e.stopImmediatePropagation();
      handleCancel();
    };
    window.addEventListener('keydown', onKeyDown, { capture: true });
    return () => window.removeEventListener('keydown', onKeyDown, { capture: true });
  }, [isOpen, handleCancel]);

  if (!isOpen || typeof document === 'undefined') return null;

  return createPortal(
    <div
      data-testid="reload-workshop-modal-backdrop"
      className="fixed inset-0 bg-black/75 backdrop-blur-xs z-[100050] flex items-center justify-center p-4 select-none font-sans"
      onClick={handleCancel}
    >
      <div
        role="dialog"
        aria-modal="true"
        data-testid="reload-workshop-cordel-modal"
        className="bg-[var(--cordel-bg)] text-[var(--cordel-text)] border-4 border-[var(--cordel-border-strong)] shadow-[6px_6px_0px_var(--cordel-shadow-color)] rounded-none p-5 md:p-6 max-w-md w-full flex flex-col gap-4 relative"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 border-b-2 border-[var(--cordel-border-strong)] pb-3">
          <div className="flex items-center gap-2.5">
            <RefreshCw size={20} className="shrink-0 text-[var(--cordel-accent-readable)]" />
            <h2 className="font-cactus text-xl font-bold uppercase leading-tight">
              {tUnsaved(lang, 'reloadModalTitle')}
            </h2>
          </div>
          <button
            type="button"
            disabled={isReloading}
            onClick={handleCancel}
            aria-label={tUnsaved(lang, 'closeAria')}
            className="p-1 text-[var(--cordel-text)] hover:text-[var(--cordel-accent-readable)] transition-colors disabled:opacity-40 cursor-pointer"
          >
            <X size={20} strokeWidth={2.5} />
          </button>
        </div>

        <p className="text-sm leading-relaxed text-[var(--cordel-text)]">
          {tUnsaved(lang, 'reloadModalMessage')}
        </p>

        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-end gap-2 pt-3 border-t-2 border-[var(--cordel-border)]">
          <button
            type="button"
            disabled={isReloading}
            onClick={handleCancel}
            className="px-3.5 py-2 border-2 border-[var(--cordel-border)] bg-[var(--cordel-surface)] text-[var(--cordel-text)] hover:bg-[var(--cordel-surface-elevated)] font-cactus font-bold text-xs uppercase rounded-none cursor-pointer disabled:opacity-40"
          >
            {tUnsaved(lang, 'cancel')}
          </button>

          <button
            type="button"
            disabled={isReloading}
            onClick={() => { void handleConfirmReload(); }}
            className="px-3.5 py-2 border-2 border-[var(--cordel-border-strong)] bg-[var(--cordel-surface-elevated)] text-[var(--cordel-text)] hover:bg-[var(--cordel-status-danger)] hover:text-[var(--cordel-on-accent)] font-cactus font-bold text-xs uppercase rounded-none flex items-center justify-center gap-1.5 cursor-pointer transition-colors disabled:opacity-40"
          >
            <RefreshCw size={14} className={isReloading ? 'shrink-0 animate-spin' : 'shrink-0'} />
            <span>
              {isReloading
                ? tUnsaved(lang, 'reloadingAction')
                : tUnsaved(lang, 'reloadConfirmAction')}
            </span>
          </button>

          <button
            type="button"
            disabled={isReloading}
            onClick={handleSave}
            className="px-4 py-2 border-2 border-[var(--cordel-border-strong)] bg-[var(--cordel-wood)] hover:bg-[var(--cordel-accent)] text-[var(--cordel-on-accent)] font-cactus font-bold text-xs uppercase rounded-none shadow-[2px_2px_0px_var(--cordel-shadow-color)] flex items-center justify-center gap-1.5 cursor-pointer transition-colors disabled:opacity-45"
          >
            <Save size={14} className="shrink-0" />
            <span>{tUnsaved(lang, 'reloadSaveAction')}</span>
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};
