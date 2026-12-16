import React from 'react';
import { Globe, Users, RotateCcw } from 'lucide-react';
import type { WallpaperPattern } from './WallpaperCard';
import { getWallpaperTranslations } from '../i18n/wallpaperTranslations';

export type WallpaperScope = 'global' | 'group';

interface WallpaperScopeControlsProps {
  lang: 'fr' | 'pt';
  isSystemAdmin: boolean;
  activeGroupId: string | null;
  activeGroupName: string | null;
  scope: WallpaperScope;
  onScopeChange: (scope: WallpaperScope) => void;
  associationWallpaper: WallpaperPattern | null;
  onResetGroupOverride: () => void;
  isSaving: boolean;
}

export const WallpaperScopeControls: React.FC<WallpaperScopeControlsProps> = ({
  lang,
  isSystemAdmin,
  activeGroupId,
  activeGroupName,
  scope,
  onScopeChange,
  associationWallpaper,
  onResetGroupOverride,
  isSaving,
}) => {
  const tr = getWallpaperTranslations(lang === 'pt');
  const groupDisplay = activeGroupName || activeGroupId || '';
  const hasGroupOverride = associationWallpaper !== null;

  return (
    <div className="px-4 py-2.5 bg-[var(--cordel-surface)] border-b border-[var(--cordel-border)]/50 flex flex-wrap items-center justify-between gap-2 text-xs">
      {isSystemAdmin ? (
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-bold uppercase tracking-wide opacity-75">{tr.scopeLabel} :</span>
          <div className="inline-flex border-2 border-[var(--cordel-border)] overflow-hidden">
            <button
              type="button"
              onClick={() => onScopeChange('global')}
              className={`flex items-center gap-1.5 px-2.5 py-1 font-bold transition-colors cursor-pointer ${
                scope === 'global'
                  ? 'bg-[var(--cordel-wood)] text-[var(--cordel-on-accent)]'
                  : 'bg-[var(--cordel-bg)] text-[var(--cordel-text)] hover:bg-[var(--cordel-surface-elevated)]'
              }`}
            >
              <Globe size={13} />
              <span>{tr.scopeGlobal}</span>
            </button>
            {activeGroupId && (
              <button
                type="button"
                onClick={() => onScopeChange('group')}
                className={`flex items-center gap-1.5 px-2.5 py-1 font-bold border-l-2 border-[var(--cordel-border)] transition-colors cursor-pointer ${
                  scope === 'group'
                    ? 'bg-[var(--cordel-wood)] text-[var(--cordel-on-accent)]'
                    : 'bg-[var(--cordel-bg)] text-[var(--cordel-text)] hover:bg-[var(--cordel-surface-elevated)]'
                }`}
              >
                <Users size={13} />
                <span>{`${tr.scopeGroup} (${activeGroupId})`}</span>
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="flex items-center gap-2">
          <Users size={14} className="text-[var(--cordel-accent-readable)] shrink-0" />
          <span className="font-bold">
            {tr.scopeGroup} : {groupDisplay}
          </span>
          <span className="opacity-70 hidden sm:inline">— {tr.groupScopeInfo}</span>
        </div>
      )}

      {activeGroupId && hasGroupOverride && (
        <button
          type="button"
          onClick={onResetGroupOverride}
          disabled={isSaving}
          className="flex items-center gap-1.5 px-2.5 py-1 border border-[var(--cordel-border)] bg-[var(--cordel-bg)] text-[var(--cordel-text)] hover:bg-[var(--cordel-text)] hover:text-[var(--cordel-bg)] font-bold transition-colors cursor-pointer disabled:opacity-50"
          title={tr.overrideActiveHint}
        >
          <RotateCcw size={12} />
          <span>
            {isSystemAdmin
              ? scope === 'global'
                ? tr.resetGroupOverride
                : tr.inheritGlobal
              : tr.defaultEcosystem}
          </span>
        </button>
      )}
    </div>
  );
};
