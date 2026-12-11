/**
 * Encadrés contextuels d'information et d'erreur de la modale Cordel d'interception.
 */

import React from 'react';
import { XiloInfo, XiloLock } from '../XiloIcons';
import { tUnsaved } from '../../i18n/unsavedChangesTranslations';
import type { CloudPreset } from '../../types';

interface UnsavedChangesModalNoticeProps {
  lang: 'fr' | 'pt';
  activePreset: CloudPreset | null;
  canMutateActive: boolean;
  isUpdateInPlace: boolean;
  isTitleDivergentFromActive?: boolean;
  matchedLockedPreset?: CloudPreset | null;
  hasTitle: boolean;
  hasMestreNameConflict: boolean;
  saveError: string | null;
}

export const UnsavedChangesModalNotice: React.FC<UnsavedChangesModalNoticeProps> = ({
  lang,
  activePreset,
  canMutateActive,
  isUpdateInPlace,
  isTitleDivergentFromActive = false,
  matchedLockedPreset = null,
  hasTitle,
  hasMestreNameConflict,
  saveError,
}) => {
  return (
    <>
      {isTitleDivergentFromActive && (
        <div
          data-testid="unsaved-title-divergence-notice"
          className="p-2.5 bg-[var(--cordel-surface)] border-2 border-[var(--cordel-border-strong)] text-xs font-bold flex items-start gap-2 rounded-none"
        >
          <XiloInfo size={16} className="shrink-0 mt-0.5 text-[var(--cordel-accent-readable)]" />
          <span>{tUnsaved(lang, 'titleDivergenceNotice')}</span>
        </div>
      )}

      {matchedLockedPreset && (
        <div
          data-testid="unsaved-locked-preset-notice"
          className="p-2.5 bg-[var(--cordel-surface)] border-2 border-[var(--cordel-gold)] text-xs font-bold flex items-start gap-2 rounded-none"
        >
          <XiloLock size={16} className="shrink-0 mt-0.5 text-[var(--cordel-gold)]" />
          <span>
            {tUnsaved(lang, 'lockedPresetNoticePrefix')}
            {matchedLockedPreset.name}
            {tUnsaved(lang, 'lockedPresetNoticeSuffix')}
          </span>
        </div>
      )}

      {activePreset && !canMutateActive && !matchedLockedPreset && (
        <div
          data-testid="unsaved-coauthor-notice"
          className="p-3 bg-[var(--cordel-surface)] border-2 border-[var(--cordel-border)] text-xs font-bold flex items-start gap-2 rounded-none"
        >
          <XiloInfo size={16} className="shrink-0 mt-0.5 text-[var(--cordel-accent-readable)]" />
          <span>
            {tUnsaved(lang, 'coauthorNoticePrefix')}
            {activePreset.name}
            {tUnsaved(lang, 'coauthorNoticeSuffix')}
          </span>
        </div>
      )}

      {!activePreset && !isTitleDivergentFromActive && !matchedLockedPreset && (
        <div className="p-3 bg-[var(--cordel-surface)] border-2 border-[var(--cordel-border)] text-xs font-semibold flex items-start gap-2 rounded-none">
          <XiloInfo size={16} className="shrink-0 mt-0.5 text-[var(--cordel-accent-readable)]" />
          <span>{tUnsaved(lang, 'newSongNotice')}</span>
        </div>
      )}

      {canMutateActive && !isUpdateInPlace && !matchedLockedPreset && hasTitle && (
        <div className="p-2.5 bg-[var(--cordel-surface)] border-2 border-[var(--cordel-border)] text-xs font-semibold flex items-start gap-2 rounded-none">
          <XiloInfo size={15} className="shrink-0 mt-0.5 text-[var(--cordel-accent-readable)]" />
          <span>{tUnsaved(lang, 'renameCopyNotice')}</span>
        </div>
      )}

      {hasMestreNameConflict && (
        <div
          data-testid="unsaved-homonym-conflict"
          className="p-2.5 bg-[var(--cordel-surface-elevated)] text-[var(--cordel-status-danger)] border-2 border-[var(--cordel-status-danger)] text-xs font-bold flex items-start gap-2 rounded-none"
        >
          <XiloLock size={15} className="shrink-0 mt-0.5 text-[var(--cordel-status-danger)]" />
          <span>{tUnsaved(lang, 'homonymConflict')}</span>
        </div>
      )}

      {saveError && (
        <div
          data-testid="unsaved-save-error"
          className="p-2.5 bg-[var(--cordel-surface-elevated)] text-[var(--cordel-status-danger)] border-2 border-[var(--cordel-status-danger)] text-xs font-bold rounded-none"
        >
          {saveError}
        </div>
      )}
    </>
  );
};
