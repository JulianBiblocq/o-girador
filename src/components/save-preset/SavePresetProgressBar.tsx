import React, { useEffect, useId, useRef, useState } from 'react';
import { SkipForward } from 'lucide-react';

interface SavePresetProgressBarProps {
  progress: number;
  stepLabel?: string;
  lang: 'fr' | 'pt';
  sampleRateHz?: number;
  isBouncingCloud?: boolean;
  isSkippingAudio?: boolean;
  onSkipAudioAndFinish?: () => void;
}

export function formatSampleRateKhzLabel(hz = 44100): string {
  const khz = hz / 1000;
  return Number.isInteger(khz) ? `${khz} kHz` : `${khz.toFixed(1).replace('.', ',')} kHz`;
}

/** Barre de progression Cordel du rendu Cloud avec action « Passer l'audio (sauver la partition) ». */
export const SavePresetProgressBar: React.FC<SavePresetProgressBarProps> = ({
  progress,
  stepLabel,
  lang,
  sampleRateHz = 44100,
  isBouncingCloud = false,
  isSkippingAudio = false,
  onSkipAudioAndFinish,
}) => {
  const patternId = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const stripeTrackRef = useRef<HTMLDivElement | null>(null);
  const startedAtRef = useRef<number>(Date.now());
  const [rawElapsedSec, setRawElapsedSec] = useState<number>(0);

  useEffect(() => {
    startedAtRef.current = Date.now();
    setRawElapsedSec(0);
    const timer = setInterval(() => {
      const sec = Math.floor((Date.now() - startedAtRef.current) / 1000);
      setRawElapsedSec((prev) => (prev === sec ? prev : sec));
    }, 250);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    const el = stripeTrackRef.current;
    if (!el || typeof el.animate !== 'function') return;
    const anim = el.animate(
      [
        { transform: 'translateX(-16px)' },
        { transform: 'translateX(0px)' },
      ],
      { duration: 680, iterations: Infinity, easing: 'linear' }
    );
    return () => anim.cancel();
  }, []);

  const clampedPct = Math.min(100, Math.max(0, Math.round(progress)));
  const displaySec = Math.max(1, rawElapsedSec);
  const showLongTaskNote = rawElapsedSec >= 4;
  const isFr = lang === 'fr';
  const rateLabel = formatSampleRateKhzLabel(sampleRateHz);

  return (
    <div
      data-testid="save-preset-progress-bar"
      className="flex flex-col gap-1.5 p-3 bg-[var(--cordel-surface)] border-2 border-[var(--cordel-border-strong)] shadow-[2px_2px_0px_var(--cordel-shadow-color)]"
    >
      <div className="flex justify-between items-center gap-2 text-xs font-bold">
        <span className="flex items-center gap-1.5 min-w-0 truncate text-[var(--cordel-text)]">
          <svg
            className="animate-spin h-3.5 w-3.5 text-[var(--cordel-accent-readable)] shrink-0"
            xmlns="http://www.w3.org/2000/svg"
            fill="none"
            viewBox="0 0 24 24"
            aria-hidden="true"
          >
            <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
            <path className="opacity-80" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
          </svg>
          <span className="truncate">
            {stepLabel || (isFr ? 'Sauvegarde en cours...' : 'Salvando...')}
          </span>
        </span>

        <span className="flex items-center gap-1.5 shrink-0 font-mono text-xs">
          <span
            data-testid="save-preset-elapsed-sec"
            className="text-[10px] font-semibold px-1.5 py-0.5 bg-[var(--cordel-bg)] text-[var(--cordel-text-muted)] border border-[var(--cordel-border)]"
          >
            {displaySec} s
          </span>
          <span className="font-extrabold text-[var(--cordel-accent-readable)] min-w-[36px] text-right">
            {clampedPct}%
          </span>
        </span>
      </div>

      <div
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={clampedPct}
        className="relative w-full h-3.5 bg-[var(--cordel-surface-muted)] border border-[var(--cordel-border-strong)] overflow-hidden"
      >
        <div
          className="relative w-full h-full bg-[var(--cordel-wood)] overflow-hidden transition-transform duration-150 ease-out will-change-transform"
          style={{ transform: `translateX(${clampedPct - 100}%)` }}
        >
          <div
            ref={stripeTrackRef}
            aria-hidden="true"
            className="absolute inset-y-0 -left-4 w-[calc(100%+32px)] text-[var(--cordel-on-accent)] opacity-25 will-change-transform pointer-events-none"
          >
            <svg className="w-full h-full block" xmlns="http://www.w3.org/2000/svg">
              <defs>
                <pattern id={`cordel-hatch-${patternId}`} width="16" height="16" patternUnits="userSpaceOnUse">
                  <path
                    d="M-4,16 L16,-4 M0,20 L20,0 M-4,8 L8,-4 M8,20 L20,8"
                    stroke="currentColor"
                    strokeWidth="2"
                    fill="none"
                  />
                </pattern>
              </defs>
              <rect width="100%" height="100%" fill={`url(#cordel-hatch-${patternId})`} />
            </svg>
          </div>
        </div>
      </div>

      {showLongTaskNote && (
        <p
          data-testid="save-preset-sample-rate-note"
          className="text-[11px] font-semibold text-[var(--cordel-accent-readable)] leading-tight mt-0.5"
        >
          {isFr
            ? `Calcul audio ${rateLabel} en cours, veuillez patienter...`
            : `Processamento de áudio ${rateLabel} em andamento, aguarde...`}
        </p>
      )}

      <p className="text-[10px] text-[var(--cordel-text-muted)] italic leading-tight">
        {isFr
          ? "Veuillez laisser l'onglet ouvert au premier plan pendant l'enregistrement."
          : 'Por favor, mantenha esta aba aberta em primeiro plano durante a gravação.'}
      </p>

      {isBouncingCloud && onSkipAudioAndFinish && (
        <button
          type="button"
          data-testid="save-preset-skip-audio-btn"
          onClick={onSkipAudioAndFinish}
          disabled={Boolean(isSkippingAudio)}
          className="mt-1 self-start px-2.5 py-1.5 bg-[var(--cordel-bg)] text-[var(--cordel-text)] border-2 border-[var(--cordel-border)] hover:bg-[var(--cordel-surface-elevated)] transition-colors shadow-[2px_2px_0px_var(--cordel-shadow-color)] text-[11px] font-bold flex items-center gap-1.5 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
        >
          <SkipForward size={13} className="shrink-0 text-[var(--cordel-accent-readable)]" />
          <span>
            {isFr ? "Passer l'audio (sauver la partition)" : 'Pular áudio (salvar partitura)'}
          </span>
        </button>
      )}
    </div>
  );
};
