import React from 'react';
import { BookOpen, Landmark, User, Music, Edit3, X } from 'lucide-react';
import { Language, PresetMetadata } from '../../types';

interface HeaderProps {
  metadata: PresetMetadata;
  lang: Language;
  activeTextLang: 'pt' | 'fr';
  setActiveTextLang: (l: 'pt' | 'fr') => void;
  isEditing: boolean;
  setIsEditing: (e: boolean) => void;
  isPlaying: boolean;
  onClose: () => void;
}

export const DescriptionModalHeader: React.FC<HeaderProps> = ({
  metadata,
  lang,
  activeTextLang,
  setActiveTextLang,
  isEditing,
  setIsEditing,
  isPlaying,
  onClose,
}) => {
  return (
    <div className="p-4 sm:p-5 border-b-3 border-[var(--cordel-border-strong)] bg-[var(--cordel-surface)] flex flex-col gap-2 shrink-0">
      <div className="flex items-start justify-between gap-3">
        <div className="flex flex-col gap-1 min-w-0">
          <span className="text-[10px] sm:text-xs uppercase font-cactus font-bold tracking-wider text-[var(--cordel-accent-readable)] flex items-center gap-1.5">
            <BookOpen className="w-3.5 h-3.5 shrink-0 text-[var(--cordel-accent-readable)]" />
            <span>{lang === 'fr' ? 'Histoire & Contexte' : 'História & Contexto'}</span>
          </span>
          <h2 className="font-cactus font-bold text-lg sm:text-2xl uppercase tracking-wide truncate leading-tight text-[var(--cordel-text)]">
            {metadata.toada || (lang === 'fr' ? 'Toada sans titre' : 'Toada sem título')}
          </h2>
        </div>

        <button
          onClick={onClose}
          type="button"
          aria-label={lang === 'fr' ? 'Fermer (Échap)' : 'Fechar (Esc)'}
          className="text-[var(--cordel-text)] hover:text-[var(--cordel-on-accent)] hover:bg-[var(--cordel-wood)] bg-[var(--cordel-bg)] w-8 h-8 flex items-center justify-center border-2 border-[var(--cordel-border-strong)] rounded-[3px] transition-colors shrink-0 cursor-pointer shadow-[2px_2px_0px_var(--cordel-shadow-color)]"
          title={lang === 'fr' ? 'Fermer (Échap)' : 'Fechar (Esc)'}
        >
          <X className="w-4 h-4 stroke-[2.5]" />
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-bold">
        {metadata.nacao && (
          <span className="px-2 py-0.5 bg-[var(--cordel-surface-elevated)] border border-[var(--cordel-border-strong)] rounded-xs shadow-[1px_1px_0px_var(--cordel-shadow-color)] flex items-center gap-1 text-[var(--cordel-text)]">
            <Landmark className="w-3 h-3 shrink-0 opacity-75" />
            <span>{metadata.nacao}</span>
          </span>
        )}
        {metadata.compositor && (
          <span className="px-2 py-0.5 bg-[var(--cordel-surface-elevated)] border border-[var(--cordel-border-strong)] rounded-xs shadow-[1px_1px_0px_var(--cordel-shadow-color)] flex items-center gap-1 text-[var(--cordel-text)]">
            <User className="w-3 h-3 shrink-0 opacity-75" />
            <span>{metadata.compositor}</span>
          </span>
        )}
        {metadata.ritmo && (
          <span className="px-2 py-0.5 bg-[var(--cordel-surface-elevated)] border border-[var(--cordel-border-strong)] rounded-xs shadow-[1px_1px_0px_var(--cordel-shadow-color)] flex items-center gap-1 text-[var(--cordel-text)]">
            <Music className="w-3 h-3 shrink-0 opacity-75" />
            <span>{metadata.ritmo}</span>
          </span>
        )}
      </div>

      <div className="flex items-center justify-between gap-2 mt-2 pt-2 border-t border-[var(--cordel-border)]/40">
        <div className="inline-flex border-2 border-[var(--cordel-border-strong)] bg-[var(--cordel-bg)] shadow-[2px_2px_0px_var(--cordel-shadow-color)] overflow-hidden">
          <button
            type="button"
            onClick={() => setActiveTextLang('fr')}
            className={`px-3 py-1 text-xs font-cactus font-bold uppercase transition-colors cursor-pointer ${
              activeTextLang === 'fr'
                ? 'bg-[var(--cordel-wood)] text-[var(--cordel-on-accent)]'
                : 'text-[var(--cordel-text)] hover:bg-[var(--cordel-surface-elevated)]'
            }`}
          >
            FR
          </button>
          <button
            type="button"
            onClick={() => setActiveTextLang('pt')}
            className={`px-3 py-1 text-xs font-cactus font-bold uppercase border-l-2 border-[var(--cordel-border-strong)] transition-colors cursor-pointer ${
              activeTextLang === 'pt'
                ? 'bg-[var(--cordel-wood)] text-[var(--cordel-on-accent)]'
                : 'text-[var(--cordel-text)] hover:bg-[var(--cordel-surface-elevated)]'
            }`}
          >
            BR
          </button>
        </div>

        {!isEditing ? (
          <button
            type="button"
            disabled={isPlaying}
            onClick={() => setIsEditing(true)}
            title={
              isPlaying
                ? (lang === 'fr' ? 'Mettre en pause pour éditer' : 'Pausar para editar')
                : (lang === 'fr' ? 'Modifier le texte' : 'Editar texto')
            }
            className={`px-3 py-1 text-xs font-cactus font-bold uppercase border-2 transition-all flex items-center gap-1.5 rounded-xs ${
              isPlaying
                ? 'bg-[var(--cordel-surface-muted)] text-[var(--cordel-text-muted)] border-[var(--cordel-border)] opacity-55 cursor-not-allowed'
                : 'bg-[var(--cordel-wood)] hover:bg-[var(--cordel-accent)] text-[var(--cordel-on-accent)] border-[var(--cordel-border-strong)] cursor-pointer shadow-[2px_2px_0px_var(--cordel-shadow-color)]'
            }`}
          >
            <Edit3 className="w-3 h-3 shrink-0" />
            <span>{lang === 'fr' ? 'Modifier' : 'Editar'}</span>
          </button>
        ) : (
          <span className="text-[11px] font-bold text-[var(--cordel-accent-readable)] uppercase font-cactus flex items-center gap-1">
            <Edit3 className="w-3 h-3 shrink-0" />
            <span>{lang === 'fr' ? 'Mode Édition' : 'Modo Edição'}</span>
          </span>
        )}
      </div>
    </div>
  );
};
