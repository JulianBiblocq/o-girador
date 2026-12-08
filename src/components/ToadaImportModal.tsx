/**
 * ToadaImportModal.tsx
 * Modale Cordel pour choisir le placement (Banque Toada ou Timeline M1..MN)
 * et la préservation éventuelle du BPM maître lors de l'import d'une Toada.
 */
import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { Music, ArrowRight, Download, X } from 'lucide-react';
import { usePortalRoot, useWindow } from '../contexts/WindowContext';

interface ToadaImportModalProps {
  isOpen: boolean;
  toadaTitle: string;
  patternsCount: number;
  totalMeasures: number;
  hasWrittenContent?: boolean;
  onConfirm: (startMeasureIdx: number | null, preserveMasterBpm?: boolean) => void;
  onClose: () => void;
  lang?: 'fr' | 'pt';
}

export const ToadaImportModal: React.FC<ToadaImportModalProps> = ({
  isOpen,
  toadaTitle,
  patternsCount,
  totalMeasures,
  hasWrittenContent = false,
  onConfirm,
  onClose,
  lang = 'fr',
}) => {
  const hostWin = useWindow();
  const portalRoot = usePortalRoot();
  const [importMode, setImportMode] = useState<'bank' | 'timeline'>(hasWrittenContent ? 'bank' : 'timeline');
  const [startMeasure, setStartMeasure] = useState<number>(1);
  const [preserveMasterBpm, setPreserveMasterBpm] = useState<boolean>(hasWrittenContent);

  useEffect(() => {
    if (!isOpen) return;
    setImportMode(hasWrittenContent ? 'bank' : 'timeline');
    setPreserveMasterBpm(Boolean(hasWrittenContent));
  }, [isOpen, hasWrittenContent]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    hostWin.addEventListener('keydown', onKey);
    return () => hostWin.removeEventListener('keydown', onKey);
  }, [isOpen, onClose, hostWin]);

  if (!isOpen) return null;

  const maxMeasure = Math.max(totalMeasures + 1, 1);
  const handleMeasureChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = parseInt(e.target.value, 10);
    if (!isNaN(val)) {
      setStartMeasure(Math.max(1, Math.min(val, maxMeasure)));
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[450] flex items-center justify-center bg-black/60 backdrop-blur-xs select-none p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-[440px] bg-[var(--cordel-bg,#f4ecd8)] text-[var(--cordel-text,#1a1a1a)] border-2 border-[var(--cordel-border,#1a1a1a)] shadow-[6px_6px_0px_var(--cordel-border,#1a1a1a)] font-cactus p-5 animate-in fade-in zoom-in-95 duration-100"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b-2 border-[var(--cordel-border,#1a1a1a)] pb-2 mb-3">
          <div className="flex items-center gap-2">
            <Music className="w-5 h-5 text-[var(--cordel-wood)]" />
            <h2 className="text-base font-black uppercase tracking-wider">
              {lang === 'fr' ? 'Importer la Toada' : 'Importar Toada'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={lang === 'fr' ? 'Fermer' : 'Fechar'}
            className="p-1 hover:bg-[var(--cordel-border,#1a1a1a)]/10 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="mb-4 text-xs space-y-1 bg-[var(--cordel-border,#1a1a1a)]/5 p-2.5 border border-[var(--cordel-border,#1a1a1a)]/20">
          <p className="font-bold text-sm text-[var(--cordel-wood)] truncate">
            {toadaTitle || (lang === 'fr' ? 'Toada Vocale' : 'Toada Vocal')}
          </p>
          <p className="opacity-80">
            {lang === 'fr'
              ? `${patternsCount} phrases vocales (Puxador & Coro)`
              : `${patternsCount} frases vocais (Puxador & Coro)`}
          </p>
        </div>

        <div className="mb-4 flex flex-col gap-2">
          <label
            className={`flex items-start gap-2.5 p-2.5 border-2 cursor-pointer transition-colors ${
              importMode === 'bank'
                ? 'border-[var(--cordel-wood)] bg-[var(--cordel-wood)]/10'
                : 'border-[var(--cordel-border,#1a1a1a)]/40 bg-[var(--cordel-bg,#f4ecd8)]'
            }`}
          >
            <input
              type="radio"
              name="toada-import-mode"
              checked={importMode === 'bank'}
              onChange={() => setImportMode('bank')}
              className="mt-0.5 accent-[var(--cordel-wood)] cursor-pointer"
            />
            <div className="text-xs leading-snug">
              <div className="font-bold flex items-center gap-1.5">
                <Download className="w-3.5 h-3.5 text-[var(--cordel-wood)]" />
                <span>
                  {lang === 'fr'
                    ? 'Sans placer sur la grille (banque Toada)'
                    : 'Sem posicionar na grade (banco Toada)'}
                </span>
              </div>
              <p className="opacity-75 text-[11px] mt-0.5">
                {lang === 'fr'
                  ? 'Range les phrases dans le bus Toada sans écraser les mesures existantes.'
                  : 'Guarda as frases no barramento Toada sem sobrescrever os compassos atuais.'}
              </p>
            </div>
          </label>

          <label
            className={`flex items-center justify-between gap-2.5 p-2.5 border-2 cursor-pointer transition-colors ${
              importMode === 'timeline'
                ? 'border-[var(--cordel-wood)] bg-[var(--cordel-wood)]/10'
                : 'border-[var(--cordel-border,#1a1a1a)]/40 bg-[var(--cordel-bg,#f4ecd8)]'
            }`}
          >
            <div className="flex items-start gap-2.5 text-xs leading-snug">
              <input
                type="radio"
                name="toada-import-mode"
                checked={importMode === 'timeline'}
                onChange={() => setImportMode('timeline')}
                className="mt-0.5 accent-[var(--cordel-wood)] cursor-pointer"
              />
              <div>
                <div className="font-bold">
                  {lang === 'fr'
                    ? 'Dérouler sur la Timeline dès la mesure :'
                    : 'Posicionar na Timeline a partir do compasso:'}
                </div>
              </div>
            </div>
            <div className="flex items-center gap-1 shrink-0" onClick={(e) => e.stopPropagation()}>
              <span className="font-sans font-bold text-xs opacity-60">M</span>
              <input
                id="start-measure-input"
                type="number"
                min={1}
                max={maxMeasure}
                value={startMeasure}
                onFocus={() => setImportMode('timeline')}
                onChange={(e) => {
                  setImportMode('timeline');
                  handleMeasureChange(e);
                }}
                className="w-14 text-center font-sans font-black text-sm bg-[var(--cordel-parchment-panel,#fffdf7)] text-[var(--cordel-text,#1a1a1a)] border border-[var(--cordel-border,#1a1a1a)] px-1 py-0.5 outline-none"
              />
            </div>
          </label>
        </div>

        <label className="mb-5 flex items-center gap-2 text-xs font-bold cursor-pointer select-none">
          <input
            type="checkbox"
            checked={preserveMasterBpm}
            onChange={(e) => setPreserveMasterBpm(e.target.checked)}
            className="accent-[var(--cordel-wood)] cursor-pointer"
          />
          <span>
            {lang === 'fr'
              ? 'Préserver le BPM actuel du morceau'
              : 'Preservar o BPM atual da música'}
          </span>
        </label>

        <button
          type="button"
          onClick={() => onConfirm(importMode === 'bank' ? null : startMeasure - 1, preserveMasterBpm)}
          className="w-full py-2.5 px-3 bg-[var(--cordel-wood)] text-[var(--cordel-on-accent)] font-bold text-xs flex items-center justify-center gap-2 border-2 border-[var(--cordel-border,#1a1a1a)] shadow-[3px_3px_0px_var(--cordel-border,#1a1a1a)] active:translate-y-[1px] active:shadow-none cursor-pointer transition-all"
        >
          {importMode === 'bank' ? <Download className="w-4 h-4" /> : <ArrowRight className="w-4 h-4" />}
          <span>
            {importMode === 'bank'
              ? (lang === 'fr' ? 'Importer dans la banque Toada' : 'Importar no banco Toada')
              : (lang === 'fr' ? `Dérouler dès M${startMeasure}` : `Posicionar a partir de M${startMeasure}`)}
          </span>
        </button>
      </div>
    </div>,
    portalRoot
  );
};
