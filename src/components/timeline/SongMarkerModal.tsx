import React, { useState, useEffect } from 'react';
import { Trash2 } from 'lucide-react';
import { SongMarker, Language } from '../../types';
import { DEFAULT_MARKER_COLOR } from '../../constants/cordelPalette';
import { getContrastTextColor, resolveColorToHex } from '../../utils/contrastHelpers';
import { CordelColorPalettePicker } from './CordelColorPalettePicker';

interface SongMarkerModalProps {
  isOpen: boolean;
  onClose: () => void;
  editingMarker: SongMarker | null;
  editingMarkerIdx?: number;
  defaultMeasure: number;
  totalMeasures: number;
  lang: Language;
  onCreateMarker: (name: string, measure: number, color: string) => void;
  onUpdateMarker: (id: string, name: string, measure: number, color: string, fallbackIdx?: number) => void;
  onDeleteMarker?: (marker: SongMarker, fallbackIdx?: number) => void;
}

export const SongMarkerModal: React.FC<SongMarkerModalProps> = ({
  isOpen, onClose, editingMarker, editingMarkerIdx, defaultMeasure,
  totalMeasures, lang, onCreateMarker, onUpdateMarker, onDeleteMarker,
}) => {
  const [markerFormName, setMarkerFormName] = useState<string>('');
  const [markerFormMeasure, setMarkerFormMeasure] = useState<number | string>(1);
  const [markerFormColor, setMarkerFormColor] = useState<string>(DEFAULT_MARKER_COLOR);

  useEffect(() => {
    if (!isOpen) return;
    if (editingMarker) {
      setMarkerFormName(editingMarker.name);
      setMarkerFormMeasure(editingMarker.measure + 1);
      setMarkerFormColor(resolveColorToHex(editingMarker.color) || DEFAULT_MARKER_COLOR);
    } else {
      setMarkerFormName(lang === 'fr' ? 'Repère' : 'Marcador');
      setMarkerFormMeasure(defaultMeasure);
      setMarkerFormColor(DEFAULT_MARKER_COLOR);
    }
  }, [isOpen, editingMarker, defaultMeasure, lang]);

  const handleSubmit = () => {
    if (!markerFormName.trim()) return;
    const val = Math.max(1, Math.min(totalMeasures, parseInt(String(markerFormMeasure), 10) || 1));
    if (editingMarker) onUpdateMarker(editingMarker.id, markerFormName, val - 1, markerFormColor, editingMarkerIdx);
    else onCreateMarker(markerFormName, val - 1, markerFormColor);
    onClose();
  };

  const handleDelete = () => {
    if (!editingMarker || !onDeleteMarker) return;
    onDeleteMarker(editingMarker, editingMarkerIdx);
    onClose();
  };

  if (!isOpen) return null;
  const submitTextColor = getContrastTextColor(markerFormColor);

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-[var(--cordel-ink-dark)]/65 backdrop-blur-xs p-4">
      <div className="w-full max-w-[460px] bg-[var(--cordel-bg)] text-[var(--cordel-text)] p-5 cordel-border-sm cordel-shadow flex flex-col gap-4 font-cactus">
        <h3 className="text-xl font-bold uppercase border-b border-[var(--cordel-border)] pb-2 text-[var(--cordel-text)]">
          {editingMarker ? (lang === 'fr' ? 'Modifier le Repère' : 'Editar Marcador') : (lang === 'fr' ? 'Créer un Repère' : 'Criar Marcador')}
        </h3>

        <div className="flex flex-col gap-1.5">
          <label className="text-xs font-bold uppercase text-[var(--cordel-text)]">{lang === 'fr' ? 'Nom du repère' : 'Nome do marcador'}</label>
          <textarea
            rows={2}
            value={markerFormName}
            onChange={(e) => setMarkerFormName(e.target.value)}
            onKeyDown={(e) => { e.stopPropagation(); if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); handleSubmit(); } }}
            placeholder={lang === 'fr' ? 'Ex: Convenção\nSolo Alfaia' : 'Ex: Convenção\nSolo Alfaia'}
            className="w-full bg-[var(--cordel-bg)] border-2 border-[var(--cordel-border)] px-3 py-1.5 text-sm font-bold outline-none rounded-none focus:bg-[var(--cordel-border)]/10 text-[var(--cordel-text)] resize-none"
          />
        </div>

        <div className="flex flex-col gap-1.5">
          <label className="text-xs font-bold uppercase text-[var(--cordel-text)]">{lang === 'fr' ? 'Mesure' : 'Compasso'}</label>
          <input
            type="number"
            min={1}
            max={totalMeasures}
            value={markerFormMeasure}
            onChange={(e) => setMarkerFormMeasure(e.target.value)}
            onBlur={() => setMarkerFormMeasure(Math.max(1, Math.min(totalMeasures, parseInt(String(markerFormMeasure), 10) || 1)))}
            className="w-full bg-[var(--cordel-bg)] border-2 border-[var(--cordel-border)] px-2 py-1.5 text-sm font-bold outline-none rounded-none text-center text-[var(--cordel-text)]"
          />
        </div>

        <div className="flex flex-col gap-1.5">
          <label className="text-xs font-bold uppercase text-[var(--cordel-text)]">{lang === 'fr' ? 'Couleur' : 'Cor'}</label>
          <CordelColorPalettePicker value={markerFormColor} onChange={setMarkerFormColor} lang={lang} />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2.5 mt-2 border-t border-[var(--cordel-border)]/30 pt-3">
          <div>
            {editingMarker && onDeleteMarker && (
              <button
                type="button"
                onClick={handleDelete}
                className="px-3 py-1.5 bg-[var(--cordel-status-danger)] text-[var(--cordel-on-accent)] border-2 border-[var(--cordel-ink-dark)] font-bold text-xs uppercase rounded-none cursor-pointer hover:opacity-90 flex items-center gap-1.5"
              >
                <Trash2 size={13} className="shrink-0" />
                <span>{lang === 'fr' ? 'Supprimer' : 'Excluir'}</span>
              </button>
            )}
          </div>
          <div className="flex items-center gap-2.5">
            <button type="button" onClick={onClose} className="px-3 py-1.5 bg-[var(--cordel-bg)] text-[var(--cordel-text)] border-2 border-[var(--cordel-border)] font-bold text-xs rounded-none cursor-pointer hover:bg-[var(--cordel-text)] hover:text-[var(--cordel-bg)]">
              {lang === 'fr' ? 'Annuler' : 'Cancelar'}
            </button>
            <button
              type="button"
              onClick={handleSubmit}
              style={{ backgroundColor: markerFormColor, color: submitTextColor }}
              className="px-4 py-1.5 border-2 border-[var(--cordel-ink-dark)] shadow-[2px_2px_0px_var(--cordel-ink-dark)] font-bold text-xs rounded-none cursor-pointer hover:brightness-105 transition-all"
            >
              {lang === 'fr' ? 'Valider' : 'Confirmar'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
