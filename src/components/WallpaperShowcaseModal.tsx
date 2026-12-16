import React, { useState, useEffect } from 'react';
import { X, ZoomIn, ZoomOut, Sun, Moon, Check } from 'lucide-react';
import { WallpaperCard, WallpaperPattern } from './WallpaperCard';
import { WallpaperScopeControls, WallpaperScope } from './WallpaperScopeControls';
import { getWallpaperPatternsConfig } from '../constants/wallpaperPatternsConfig';
import { getWallpaperTranslations } from '../i18n/wallpaperTranslations';

interface WallpaperShowcaseModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentWallpaper: WallpaperPattern;
  globalWallpaper?: WallpaperPattern | null;
  associationWallpaper?: WallpaperPattern | null;
  canManageWallpaper?: boolean;
  isSystemAdmin?: boolean;
  activeGroupId?: string | null;
  activeGroupName?: string | null;
  onSaveGlobalWallpaper?: (pattern: WallpaperPattern) => Promise<void>;
  onSaveGroupWallpaper?: (pattern: WallpaperPattern) => Promise<void>;
  onResetGroupWallpaper?: () => Promise<void>;
  onApplyWallpaper: (pattern: WallpaperPattern) => void;
  isDarkMode: boolean;
  onToggleDarkMode: () => void;
  lang?: 'fr' | 'pt';
}

export const WallpaperShowcaseModal: React.FC<WallpaperShowcaseModalProps> = ({
  isOpen,
  onClose,
  currentWallpaper,
  globalWallpaper = null,
  associationWallpaper = null,
  canManageWallpaper = false,
  isSystemAdmin = false,
  activeGroupId = null,
  activeGroupName = null,
  onSaveGlobalWallpaper,
  onSaveGroupWallpaper,
  onResetGroupWallpaper,
  onApplyWallpaper,
  isDarkMode,
  onToggleDarkMode,
  lang = 'fr',
}) => {
  const [scope, setScope] = useState<WallpaperScope>(isSystemAdmin ? 'global' : 'group');
  const [selected, setSelected] = useState<WallpaperPattern>(currentWallpaper);
  const [isZoomed, setIsZoomed] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    const defaultScope: WallpaperScope = isSystemAdmin ? 'global' : 'group';
    setScope(defaultScope);
    setSelected(
      defaultScope === 'global'
        ? (globalWallpaper ?? currentWallpaper)
        : (associationWallpaper ?? globalWallpaper ?? currentWallpaper)
    );
    setErrorMsg(null);
  }, [isOpen, isSystemAdmin, globalWallpaper, associationWallpaper, currentWallpaper]);

  if (!isOpen || !canManageWallpaper) return null;

  const isPt = lang === 'pt';
  const tr = getWallpaperTranslations(isPt);
  const patternsConfig = getWallpaperPatternsConfig(isPt);

  const handleScopeChange = (nextScope: WallpaperScope) => {
    setScope(nextScope);
    setSelected(
      nextScope === 'global'
        ? (globalWallpaper ?? currentWallpaper)
        : (associationWallpaper ?? globalWallpaper ?? currentWallpaper)
    );
  };

  const handleApply = async () => {
    setIsSaving(true);
    setErrorMsg(null);
    try {
      if (isSystemAdmin && scope === 'global' && onSaveGlobalWallpaper) {
        await onSaveGlobalWallpaper(selected);
      } else if (onSaveGroupWallpaper) {
        await onSaveGroupWallpaper(selected);
      } else {
        onApplyWallpaper(selected);
      }
      onClose();
    } catch {
      setErrorMsg(tr.saveError);
    } finally {
      setIsSaving(false);
    }
  };

  const handleResetOverride = async () => {
    if (!onResetGroupWallpaper) return;
    setIsSaving(true);
    setErrorMsg(null);
    try {
      await onResetGroupWallpaper();
    } catch {
      setErrorMsg(tr.saveError);
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[120] flex items-center justify-center bg-black/75 backdrop-blur-sm p-4 select-none">
      <div className="bg-[var(--cordel-bg)] text-[var(--cordel-text)] border-4 border-[var(--cordel-border)] shadow-[8px_8px_0_var(--cordel-border)] w-full max-w-2xl max-h-[92vh] flex flex-col overflow-hidden">
        <div className="p-4 border-b-2 border-[var(--cordel-border)] flex items-center justify-between">
          <div>
            <h2 className="font-cactus text-xl font-bold tracking-wide">
              {isPt ? "Papel de Parede Trompe-l'Œil" : "Papier Peint Trompe-l'Œil"}
            </h2>
            <p className="text-xs opacity-75 font-sans mt-0.5">
              {isPt ? 'Textura sutil à distância, instrumentos revelados no olhar aproximado.' : 'Trame discrète à distance normale, instruments révélés au regard attentif.'}
            </p>
          </div>
          <button type="button" onClick={onClose} aria-label={isPt ? 'Fechar' : 'Fermer'} className="w-8 h-8 flex items-center justify-center border-2 border-[var(--cordel-border)] hover:bg-[var(--cordel-text)] hover:text-[var(--cordel-bg)] transition-colors cursor-pointer">
            <X size={18} />
          </button>
        </div>

        <WallpaperScopeControls
          lang={lang}
          isSystemAdmin={isSystemAdmin}
          activeGroupId={activeGroupId}
          activeGroupName={activeGroupName}
          scope={scope}
          onScopeChange={handleScopeChange}
          associationWallpaper={associationWallpaper}
          onResetGroupOverride={() => { void handleResetOverride(); }}
          isSaving={isSaving}
        />

        <div className="px-4 py-2 bg-[var(--cordel-text)]/5 border-b border-[var(--cordel-border)]/40 flex items-center justify-between gap-3 text-xs flex-wrap">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setIsZoomed(!isZoomed)}
              className="flex items-center gap-1.5 px-2.5 py-1 border border-[var(--cordel-border)] hover:bg-[var(--cordel-text)] hover:text-[var(--cordel-bg)] font-bold transition-colors cursor-pointer"
            >
              {isZoomed ? <ZoomOut size={14} /> : <ZoomIn size={14} />}
              <span>{isZoomed ? (isPt ? 'Zoom ×1 (Normal)' : 'Zoom ×1 (Distance)') : (isPt ? 'Loupe ×2.5 (Detalhe)' : 'Loupe ×2.5 (Détails)')}</span>
            </button>
            <span className="text-[11px] opacity-60 font-mono hidden sm:inline">
              {isZoomed ? '14px 35px' : (isPt ? 'Trama 14px-20px' : 'Trame 14px-20px')}
            </span>
          </div>

          <button
            type="button"
            onClick={onToggleDarkMode}
            className="flex items-center gap-1.5 px-2.5 py-1 border border-[var(--cordel-border)] hover:bg-[var(--cordel-text)] hover:text-[var(--cordel-bg)] font-bold transition-colors cursor-pointer"
          >
            {isDarkMode ? <Sun size={14} /> : <Moon size={14} />}
            <span>{isDarkMode ? (isPt ? 'Modo Claro' : 'Mode clair') : (isPt ? 'Modo Escuro' : 'Mode sombre')}</span>
          </button>
        </div>

        {errorMsg && (
          <div className="px-4 py-2 text-xs font-bold bg-[var(--cordel-status-danger)]/15 text-[var(--cordel-status-danger)] border-b border-[var(--cordel-status-danger)]/40">
            {errorMsg}
          </div>
        )}

        <div className="p-4 overflow-y-auto flex-1 grid grid-cols-1 sm:grid-cols-2 gap-3 custom-scrollbar">
          {patternsConfig.map((item) => (
            <WallpaperCard
              key={item.id}
              id={item.id}
              title={item.title}
              subtitle={item.subtitle}
              badge={item.badge}
              isSelected={selected === item.id}
              isZoomed={isZoomed}
              lang={lang}
              onSelect={() => setSelected(item.id)}
            />
          ))}
        </div>

        <div className="p-3 border-t-2 border-[var(--cordel-border)] bg-[var(--cordel-text)]/5 flex items-center justify-between gap-3">
          <button type="button" onClick={onClose} className="px-4 py-2 border-2 border-[var(--cordel-border)] text-xs font-bold uppercase hover:bg-[var(--cordel-text)]/10 transition-colors cursor-pointer">
            {isPt ? 'Cancelar' : 'Fermer'}
          </button>
          <button
            type="button"
            onClick={() => { void handleApply(); }}
            disabled={isSaving}
            className="px-5 py-2 bg-[var(--cordel-wood)] text-[var(--cordel-on-accent)] border-2 border-[var(--cordel-border)] font-cactus font-bold text-sm tracking-wide uppercase shadow-[3px_3px_0_var(--cordel-border)] hover:brightness-110 active:translate-x-0.5 active:translate-y-0.5 transition-all flex items-center gap-2 cursor-pointer disabled:opacity-50"
          >
            <Check size={16} />
            <span>{isSaving ? tr.saving : (isPt ? 'Aplicar ao Fundo' : "Appliquer au fond de l'app")}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
