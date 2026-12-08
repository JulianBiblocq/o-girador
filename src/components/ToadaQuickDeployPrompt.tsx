/**
 * ToadaQuickDeployPrompt.tsx
 * Bandeau d'action rapide proposant d'insérer la suite du tour de Toada
 * depuis la phrase placée (y compris depuis un refrain répété), avec arrêt sur frontière BPM.
 */
import React, { useEffect, useState } from 'react';
import { useSequencerStore } from '../stores/useSequencerStore';
import { Music, ArrowRight, X } from 'lucide-react';

export const ToadaQuickDeployPrompt: React.FC = () => {
  const pending = useSequencerStore((state) => state.pendingToadaQuickDeploy);
  const clearPrompt = useSequencerStore((state) => state.setPendingToadaQuickDeploy);
  const deploy = useSequencerStore((state) => state.deployToadaCycleAtMeasure);
  const lang = useSequencerStore((state) => state.lang);

  const [selectedSlotIdx, setSelectedSlotIdx] = useState<number>(0);
  const [isPaused, setIsPaused] = useState<boolean>(false);
  const [interactionTick, setInteractionTick] = useState<number>(0);

  useEffect(() => {
    if (!pending) return;
    setSelectedSlotIdx(pending.selectedSlotIdx);
    setIsPaused(false);
  }, [pending]);

  useEffect(() => {
    if (!pending || isPaused) return;
    const timer = setTimeout(() => {
      clearPrompt(null);
    }, 8500);
    return () => clearTimeout(timer);
  }, [pending, isPaused, interactionTick, clearPrompt]);

  if (!pending || pending.candidates.length === 0) return null;

  const activeCandidate =
    pending.candidates.find((c) => c.slotIdx === selectedSlotIdx) || pending.candidates[0];
  const mNum = pending.measureIdx + 1;

  const handleApply = () => {
    const res = deploy(pending.measureIdx, activeCandidate.slotIdx);
    clearPrompt(null);
    let msg: string;
    if (res.stoppedAtTempoBoundary && res.stoppedMeasureIdx !== null) {
      msg = lang === 'fr'
        ? `Suite de la Toada insérée dès M${mNum} — arrêt avant M${res.stoppedMeasureIdx + 1} (tempo incompatible > 30 %)`
        : `Restante da Toada inserido a partir de M${mNum} — parada antes de M${res.stoppedMeasureIdx + 1} (andamento incompatível > 30 %)`;
    } else {
      msg = lang === 'fr'
        ? `Suite de la Toada insérée dès M${mNum} (${res.deployedMeasures} mes.)`
        : `Restante da Toada inserido a partir de M${mNum} (${res.deployedMeasures} comp.)`;
    }
    window.dispatchEvent(new CustomEvent('app-toast', { detail: { type: 'success', message: msg } }));
  };

  const handleSelectCandidate = (slotIdx: number) => {
    setSelectedSlotIdx(slotIdx);
    setInteractionTick((n) => n + 1);
  };

  return (
    <div
      role="alert"
      onMouseEnter={() => setIsPaused(true)}
      onMouseLeave={() => setIsPaused(false)}
      className="fixed bottom-24 left-1/2 -translate-x-1/2 z-[90] flex flex-wrap items-center gap-2.5 px-3.5 py-2.5 bg-[var(--cordel-bg,#f4ecd8)] text-[var(--cordel-text,#1a1a1a)] border-2 border-[var(--cordel-border,#1a1a1a)] shadow-[4px_4px_0px_var(--cordel-border,#1a1a1a)] font-cactus animate-in fade-in slide-in-from-bottom-3 duration-150 select-none max-w-[94vw]"
    >
      <Music className="w-4 h-4 text-[var(--cordel-wood)] shrink-0" />
      <div className="flex flex-col gap-0.5 min-w-0">
        <span className="text-xs font-bold leading-tight">
          {lang === 'fr'
            ? `Insérer toute la suite du tour de chant depuis cette phrase (M${mNum}) ?`
            : `Inserir toda a sequência do canto a partir desta frase (M${mNum})?`}
        </span>
        {(activeCandidate.hasOverwriteConflict || activeCandidate.stopsAtTempoBoundary) && (
          <span className="text-[10px] font-sans font-semibold opacity-80">
            {activeCandidate.hasOverwriteConflict && (
              lang === 'fr'
                ? `Remplacera le chant présent sur ${activeCandidate.deployMeasures} mes. `
                : `Substituirá o canto existente em ${activeCandidate.deployMeasures} comp. `
            )}
            {activeCandidate.stopsAtTempoBoundary && activeCandidate.stoppedMeasureIdx !== null && (
              lang === 'fr'
                ? `(arrêt automatique avant M${activeCandidate.stoppedMeasureIdx + 1}, tempo > 30 %)`
                : `(parada automática antes de M${activeCandidate.stoppedMeasureIdx + 1}, andamento > 30 %)`
            )}
          </span>
        )}
      </div>

      {pending.candidates.length > 1 && (
        <div className="flex items-center gap-1 shrink-0">
          {pending.candidates.map((cand) => {
            const isSel = cand.slotIdx === activeCandidate.slotIdx;
            return (
              <button
                key={cand.slotIdx}
                type="button"
                onClick={() => handleSelectCandidate(cand.slotIdx)}
                className={`px-2 py-0.5 text-[10px] font-sans font-bold border border-[var(--cordel-border,#1a1a1a)] cursor-pointer transition-colors ${
                  isSel
                    ? 'bg-[var(--cordel-ink-dark,#1a1a1a)] text-[var(--cordel-parchment-bg,#f4ecd8)]'
                    : 'bg-transparent hover:bg-[var(--cordel-border,#1a1a1a)]/10'
                }`}
              >
                {cand.label}
              </button>
            );
          })}
        </div>
      )}

      <button
        type="button"
        onClick={handleApply}
        className="px-2.5 py-1 bg-[var(--cordel-wood)] text-[var(--cordel-on-accent)] text-xs font-bold flex items-center gap-1.5 border border-[var(--cordel-border,#1a1a1a)] shadow-[2px_2px_0px_var(--cordel-border,#1a1a1a)] active:translate-y-[1px] active:shadow-none cursor-pointer transition-all shrink-0"
      >
        <ArrowRight className="w-3.5 h-3.5" />
        <span>{lang === 'fr' ? 'Appliquer' : 'Aplicar'}</span>
      </button>

      <button
        type="button"
        onClick={() => clearPrompt(null)}
        title={lang === 'fr' ? 'Ignorer' : 'Ignorar'}
        className="p-1 hover:bg-[var(--cordel-border,#1a1a1a)]/10 text-[var(--cordel-text,#1a1a1a)] transition-colors cursor-pointer shrink-0"
      >
        <X className="w-3.5 h-3.5" />
      </button>
    </div>
  );
};
