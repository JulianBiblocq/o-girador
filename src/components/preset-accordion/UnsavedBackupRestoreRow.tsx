/**
 * Bandeau Cordel de récupération du dernier brouillon ignoré (`last_unsaved_backup`).
 * Deux boutons frères (zéro bouton imbriqué) et lecture mémoire avant interception A <-> B.
 */

import React, { useState } from 'react';
import { RotateCcw, X } from 'lucide-react';
import { useAudio } from '../../contexts/AudioContext';
import { useUnsavedChangesStore } from '../../stores/useUnsavedChangesStore';
import { usePaperVigilanceStore } from '../../stores/usePaperVigilanceStore';
import { requestProtectedAction } from '../../hooks/useUnsavedChangesTracker';
import { resetActiveCloudPresetId, setActiveCloudPresetId } from '../../utils/cloudPresetState';
import { clearLastUnsavedBackup, getLastUnsavedBackup } from '../../utils/unsavedBackupIdb';
import { tUnsaved } from '../../i18n/unsavedChangesTranslations';

interface UnsavedBackupRestoreRowProps {
  lang: 'pt' | 'fr';
  canEdit: boolean;
  onCloseMenu?: () => void;
}

function formatBackupTime(timestamp: number): string {
  const date = new Date(timestamp);
  if (Number.isNaN(date.getTime())) return '--:--';
  const hours = String(date.getHours()).padStart(2, '0');
  const minutes = String(date.getMinutes()).padStart(2, '0');
  return `${hours}:${minutes}`;
}

export const UnsavedBackupRestoreRow: React.FC<UnsavedBackupRestoreRowProps> = ({
  lang,
  canEdit,
  onCloseMenu,
}) => {
  const audio = useAudio();
  const lastBackupMeta = useUnsavedChangesStore((s) => s.lastBackupMeta);
  const setLastBackupMeta = useUnsavedChangesStore((s) => s.setLastBackupMeta);
  const [isRestoring, setIsRestoring] = useState(false);

  if (!canEdit || !lastBackupMeta) return null;

  const displayTitle = lastBackupMeta.title.trim() || tUnsaved(lang, 'backupUntitled');
  const subtitle = `${displayTitle} • ${lastBackupMeta.totalMeasures} ${tUnsaved(lang, 'backupMeasuresShort')} • ${formatBackupTime(lastBackupMeta.updatedAt)}`;

  const handleRestore = async () => {
    if (isRestoring || !audio?.applyPreset) return;
    setIsRestoring(true);
    try {
      // Lire en mémoire locale AVANT requestProtectedAction pour sécuriser l'échange A <-> B.
      const record = await getLastUnsavedBackup();
      if (!record) {
        setLastBackupMeta(null);
        return;
      }

      requestProtectedAction(canEdit, async () => {
        await audio.applyPreset(record.data);

        if (record.activeCloudPresetId) {
          setActiveCloudPresetId(record.activeCloudPresetId);
        } else {
          resetActiveCloudPresetId();
        }

        if (Array.isArray(record.vigilancePoints)) {
          const restoredPoints = record.vigilancePoints.map((pt) => ({ ...pt }));
          const restoredScoreId =
            restoredPoints.length > 0
              ? (restoredPoints[0]?.scoreId || record.activeCloudPresetId || record.title || null)
              : null;
          usePaperVigilanceStore.setState({
            points: restoredPoints,
            activeFocusPoint: null,
            activeSequencerScoreId: restoredScoreId,
          });
        }

        useUnsavedChangesStore.getState().markRestoredAsDirty();
        onCloseMenu?.();
      });
    } finally {
      setIsRestoring(false);
    }
  };

  const handleDismiss = async (e: React.MouseEvent<HTMLButtonElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (isRestoring) return;
    await clearLastUnsavedBackup();
    setLastBackupMeta(null);
  };

  return (
    <div
      data-testid="unsaved-backup-restore-row"
      className="flex items-stretch gap-1 w-full cordel-border-sm bg-[var(--cordel-surface)] p-1"
    >
      <button
        type="button"
        disabled={isRestoring}
        onClick={() => { void handleRestore(); }}
        className="group flex-1 min-w-0 flex items-center justify-between gap-2 px-2 py-1.5 text-left bg-[var(--cordel-bg)] text-[var(--cordel-text)] hover:bg-[var(--cordel-wood)] hover:text-[var(--cordel-on-accent)] transition-colors cursor-pointer disabled:opacity-50"
      >
        <span className="flex items-center gap-2 min-w-0 flex-1">
          <RotateCcw
            size={14}
            className="shrink-0 text-[var(--cordel-accent-readable)] group-hover:text-[var(--cordel-on-accent)]"
          />
          <span className="flex flex-col min-w-0">
            <span className="text-[11px] font-cactus font-bold leading-tight truncate">
              {tUnsaved(lang, 'backupBannerTitle')}
            </span>
            <span className="text-[10px] opacity-80 font-sans truncate">
              {subtitle}
            </span>
          </span>
        </span>
        <span className="shrink-0 px-1.5 py-0.5 text-[10px] font-cactus font-bold uppercase border border-[var(--cordel-border-strong)] bg-[var(--cordel-surface-elevated)] text-[var(--cordel-text)] group-hover:bg-[var(--cordel-bg)]">
          {tUnsaved(lang, 'backupRestoreAction')}
        </span>
      </button>

      <button
        type="button"
        disabled={isRestoring}
        onClick={(e) => { void handleDismiss(e); }}
        aria-label={tUnsaved(lang, 'backupDismissAria')}
        title={tUnsaved(lang, 'backupDismissAria')}
        className="w-7 shrink-0 flex items-center justify-center bg-[var(--cordel-bg)] text-[var(--cordel-text)] opacity-70 hover:opacity-100 hover:bg-[var(--cordel-status-danger)] hover:text-[var(--cordel-on-accent)] transition-colors cursor-pointer disabled:opacity-40"
      >
        <X size={14} className="shrink-0" />
      </button>
    </div>
  );
};
