/**
 * Badge Cordel discret signalant des modifications éditoriales non enregistrées.
 * Abonné directement à `useUnsavedChangesStore` pour éviter tout re-render du Header.
 */

import React from 'react';
import { useUnsavedChangesStore } from '../../stores/useUnsavedChangesStore';
import { tUnsaved } from '../../i18n/unsavedChangesTranslations';

interface UnsavedIndicatorBadgeProps {
  lang: 'fr' | 'pt';
  onCloudSave?: () => void;
  compact?: boolean;
}

export const UnsavedIndicatorBadge: React.FC<UnsavedIndicatorBadgeProps> = ({
  lang,
  onCloudSave,
  compact = false,
}) => {
  const isDirty = useUnsavedChangesStore((s) => s.isDirty);
  const canEditActive = useUnsavedChangesStore((s) => s.canEditActive);

  if (!canEditActive || !isDirty) return null;

  return (
    <button
      type="button"
      data-testid="unsaved-indicator-badge"
      onClick={onCloudSave}
      title={tUnsaved(lang, 'badgeTooltip')}
      className={`inline-flex items-center gap-1.5 border border-[var(--cordel-border-strong)] bg-[var(--cordel-surface)] hover:bg-[var(--cordel-surface-elevated)] text-[var(--cordel-text)] rounded-none font-cactus font-bold uppercase tracking-wide shrink-0 cursor-pointer transition-colors shadow-[1.5px_1.5px_0_var(--cordel-shadow-color)] ${
        compact ? 'px-1.5 py-0.5 text-[9.5px]' : 'px-2 h-[30px] text-[10px]'
      }`}
    >
      <span
        aria-hidden="true"
        className="w-2 h-2 rounded-full bg-[var(--cordel-accent)] shrink-0"
      />
      <span className="whitespace-nowrap">{tUnsaved(lang, 'badgeLabel')}</span>
    </button>
  );
};
