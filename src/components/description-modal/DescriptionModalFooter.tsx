import React from 'react';
import { Language } from '../../types';

interface FooterProps {
  isEditing: boolean;
  lang: Language;
  onCancelEdit: () => void;
  onSave: () => void;
  onClose: () => void;
}

export const DescriptionModalFooter: React.FC<FooterProps> = ({
  isEditing,
  lang,
  onCancelEdit,
  onSave,
  onClose,
}) => {
  return (
    <div className="p-3 sm:p-4 border-t-3 border-[var(--cordel-border-strong)] bg-[var(--cordel-surface)] flex items-center justify-between gap-3 shrink-0">
      <div className="text-[10px] text-[var(--cordel-text-muted)] font-bold">
        {isEditing && (
          <span>
            {lang === 'fr' ? "Les modifications ne s'appliquent qu'au clic sur Enregistrer." : 'As alterações só são salvas ao clicar em Salvar.'}
          </span>
        )}
      </div>

      <div className="flex items-center gap-2">
        {isEditing ? (
          <>
            <button
              type="button"
              onClick={onCancelEdit}
              className="px-3 py-1.5 bg-[var(--cordel-bg)] hover:bg-[var(--cordel-surface-elevated)] text-[var(--cordel-text)] border-2 border-[var(--cordel-border-strong)] font-cactus font-bold text-xs uppercase cursor-pointer transition-colors shadow-[2px_2px_0px_var(--cordel-shadow-color)]"
            >
              {lang === 'fr' ? 'Annuler' : 'Cancelar'}
            </button>
            <button
              type="button"
              onClick={onSave}
              className="px-4 py-1.5 bg-[var(--cordel-wood)] hover:bg-[var(--cordel-accent)] text-[var(--cordel-on-accent)] border-2 border-[var(--cordel-border-strong)] font-cactus font-bold text-xs uppercase cursor-pointer transition-colors shadow-[2px_2px_0px_var(--cordel-shadow-color)]"
            >
              {lang === 'fr' ? 'Enregistrer' : 'Salvar'}
            </button>
          </>
        ) : (
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 bg-[var(--cordel-wood)] hover:bg-[var(--cordel-accent)] text-[var(--cordel-on-accent)] border-2 border-[var(--cordel-border-strong)] font-cactus font-bold text-xs uppercase cursor-pointer transition-colors shadow-[2px_2px_0px_var(--cordel-shadow-color)]"
          >
            {lang === 'fr' ? 'Fermer' : 'Fechar'}
          </button>
        )}
      </div>
    </div>
  );
};
