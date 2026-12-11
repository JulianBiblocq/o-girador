/**
 * Bandeau Cordel de déverrouillage volontaire en 1 clic pour les morceaux officiels
 * verrouillés ou sanctuarisés dans `SavePresetModal` (zéro emoji Unicode, Lucide monochrome).
 */
import React from 'react';
import { Lock, LockOpen } from 'lucide-react';

interface SavePresetLockedUnlockBannerProps {
  presetName: string;
  isUnlocked: boolean;
  onToggleUnlock: () => void;
  disabled?: boolean;
  lang: 'fr' | 'pt';
}

export const SavePresetLockedUnlockBanner: React.FC<SavePresetLockedUnlockBannerProps> = ({
  presetName,
  isUnlocked,
  onToggleUnlock,
  disabled = false,
  lang,
}) => {
  const isFr = lang === 'fr';

  return (
    <div
      data-testid="save-preset-locked-unlock-banner"
      className={`p-2.5 bg-[var(--cordel-surface)] text-[var(--cordel-text)] border-2 text-xs font-bold flex items-center justify-between gap-3 ${
        isUnlocked
          ? 'border-[var(--cordel-accent-readable)]'
          : 'border-[var(--cordel-gold)]'
      }`}
    >
      <div className="flex items-start gap-2 min-w-0">
        {isUnlocked ? (
          <LockOpen size={16} className="shrink-0 mt-0.5 text-[var(--cordel-accent-readable)]" />
        ) : (
          <Lock size={16} className="shrink-0 mt-0.5 text-[var(--cordel-gold)]" />
        )}
        <span className="leading-snug">
          {isUnlocked
            ? isFr
              ? `Mise à jour déverrouillée pour « ${presetName} ». Cliquez sur Mettre à jour pour confirmer.`
              : `Atualização desbloqueada para « ${presetName} ». Clique em Atualizar para confirmar.`
            : isFr
              ? `Morceau officiel verrouillé (« ${presetName} »). Déverrouillez le cadenas pour autoriser sa mise à jour.`
              : `Música oficial bloqueada (« ${presetName} »). Desbloqueie o cadeado para autorizar a atualização.`}
        </span>
      </div>

      <button
        type="button"
        data-testid="save-preset-unlock-toggle-btn"
        disabled={disabled}
        onClick={onToggleUnlock}
        className={`shrink-0 px-2.5 py-1.5 border-2 font-cactus font-bold text-[11px] uppercase cursor-pointer transition-colors disabled:opacity-40 whitespace-nowrap flex items-center gap-1.5 ${
          isUnlocked
            ? 'border-[var(--cordel-border-strong)] bg-[var(--cordel-surface-elevated)] text-[var(--cordel-text)] hover:bg-[var(--cordel-bg)]'
            : 'border-[var(--cordel-border-strong)] bg-[var(--cordel-gold)] text-[var(--cordel-text)] hover:opacity-90 shadow-[2px_2px_0px_var(--cordel-shadow-color)]'
        }`}
      >
        {isUnlocked ? <Lock size={13} /> : <LockOpen size={13} />}
        <span>
          {isUnlocked
            ? isFr ? 'Reverrouiller' : 'Bloquear'
            : isFr ? 'Déverrouiller' : 'Desbloquear'}
        </span>
      </button>
    </div>
  );
};
