/**
 * SectionSquadGlobalPanBar.tsx — « Bascule Globale du Pupitre (Pan Tranche) » : pilote en direct le `pan` maître de la piste,
 * bouton rapide [ Centrer (C) ] et double-clic pour remettre l'axe à 0 (< 120 lignes).
 * Zéro-Render : lecture/valeur écrites dans le DOM par refs ; audio live à 25 ms via `usePanAudioAndMidi` ;
 * écriture Zustand coalescée à 1 par trame (`requestAnimationFrame` de la fenêtre HÔTE, Écran 1 ou Satellite).
 */
import React, { useCallback, useEffect, useRef } from 'react';
import { Crosshair, Lock } from 'lucide-react';
import { useWindow } from '../../../contexts/WindowContext';
import { useSequencerStore } from '../../../stores/useSequencerStore';
import { formatPanDirectionalCartouche, getLeftPanPrefix } from '../../controls/panKnobMath';
import { usePanAudioAndMidi } from '../../controls/usePanAudioAndMidi';

interface SectionSquadGlobalPanBarProps {
  trackId: number;
  panVal: number;
  isFr: boolean;
  isLocked: boolean;
}

const snapPan = (raw: number): number => {
  const v = Math.max(-100, Math.min(100, Math.round(Number(raw) || 0)));
  return Math.abs(v) <= 2 ? 0 : v;
};

export const SectionSquadGlobalPanBar: React.FC<SectionSquadGlobalPanBarProps> = ({ trackId, panVal, isFr, isLocked }) => {
  const lang = isFr ? 'fr' : 'pt';
  const hostWin = useWindow();
  const inputRef = useRef<HTMLInputElement>(null);
  const readoutRef = useRef<HTMLSpanElement>(null);
  const isDraggingRef = useRef(false);
  const rafRef = useRef(0);
  const pendingRef = useRef<number | null>(null);

  const updateVisuals = useCallback((v: number) => {
    if (inputRef.current && inputRef.current.value !== String(v)) inputRef.current.value = String(v);
    if (readoutRef.current) readoutRef.current.textContent = formatPanDirectionalCartouche(v, lang);
  }, [lang]);
  const { updateAudio } = usePanAudioAndMidi(trackId, updateVisuals);

  const commit = useCallback((v: number) => useSequencerStore.getState().setTrackPan(trackId, v), [trackId]);
  const flush = useCallback(() => {
    if (rafRef.current) { hostWin.cancelAnimationFrame(rafRef.current); rafRef.current = 0; }
    const v = pendingRef.current; pendingRef.current = null;
    if (v !== null) commit(v);
  }, [commit, hostWin]);

  useEffect(() => { if (!isDraggingRef.current) updateVisuals(panVal); }, [panVal, updateVisuals]);
  useEffect(() => () => { if (rafRef.current) hostWin.cancelAnimationFrame(rafRef.current); }, [hostWin]);

  const handleInput = (e: React.FormEvent<HTMLInputElement>) => {
    const v = snapPan(Number(e.currentTarget.value));
    updateVisuals(v);
    updateAudio(v, false);
    pendingRef.current = v;
    if (!rafRef.current) rafRef.current = hostWin.requestAnimationFrame(() => { rafRef.current = 0; flush(); });
  };

  const handleRelease = () => {
    if (!isDraggingRef.current) return;
    isDraggingRef.current = false;
    flush();
    updateAudio(snapPan(Number(inputRef.current?.value)), true);
  };

  const handleCenter = () => {
    if (isLocked) return;
    useSequencerStore.getState().pushUndoState();
    updateVisuals(0); updateAudio(0, true); pendingRef.current = null; commit(0);
  };

  const left = getLeftPanPrefix(lang);
  return (
    <div data-testid="section-squad-global-pan-bar" className={`flex flex-col gap-1 px-1.5 py-1.5 border-2 border-[var(--cordel-border-strong)] bg-[var(--cordel-surface)] text-[var(--cordel-text)] ${isLocked ? 'opacity-60' : ''}`}>
      <div className="flex flex-col gap-1">
        <span className="text-[9.5px] font-bold uppercase tracking-wider leading-tight" title={isFr ? 'Décale tout le pupitre : chaque musicien = Axe + Écart' : 'Desloca o naipe inteiro: cada músico = Eixo + Desvio'}>
          {isFr ? 'Bascule Globale du Pupitre (Pan Tranche)' : 'Eixo Global do Naipe (Pan da Faixa)'}
        </span>
        <div className="flex items-center justify-end gap-1 shrink-0">
          <span ref={readoutRef} data-testid="section-global-pan-readout" className="min-w-[44px] px-1 py-px text-center font-mono text-[9px] font-black border border-[var(--cordel-ink-dark)] bg-[var(--cordel-parchment-bg)] text-[var(--cordel-ink-dark)] tabular-nums">
            {formatPanDirectionalCartouche(panVal, lang)}
          </span>
          <button type="button" data-testid="section-global-pan-center" disabled={isLocked} onClick={handleCenter}
            className="h-5 px-1.5 cordel-border-sm flex items-center gap-0.5 text-[9px] font-bold bg-[var(--cordel-surface-elevated)] text-[var(--cordel-text)] hover:bg-[var(--cordel-wood)] hover:text-[var(--cordel-on-accent)] disabled:opacity-40 cursor-pointer">
            {isLocked ? <Lock size={9} /> : <Crosshair size={9} />}
            <span>{isFr ? 'Centrer (C)' : 'Centralizar (C)'}</span>
          </button>
        </div>
      </div>
      <input
        ref={inputRef} type="range" min={-100} max={100} step={1} defaultValue={panVal} disabled={isLocked}
        data-testid="section-global-pan-slider" aria-label={isFr ? 'Bascule globale du pupitre' : 'Eixo global do naipe'}
        onPointerDown={() => { if (!isLocked) { isDraggingRef.current = true; useSequencerStore.getState().pushUndoState(); } }}
        onInput={handleInput} onPointerUp={handleRelease} onPointerCancel={handleRelease} onBlur={handleRelease}
        onDoubleClick={handleCenter}
        className="w-full h-3 accent-[var(--cordel-wood)] cursor-ew-resize m-0"
      />
      <div className="flex justify-between text-[7.5px] font-mono font-bold opacity-65 leading-none">
        <span>{left}100</span><span>{left}50</span><span className="text-[var(--cordel-wood)] font-black">C</span><span>D50</span><span>D100</span>
      </div>
      {isLocked && (
        <p className="text-[8.5px] leading-tight text-[var(--cordel-text-muted)]">
          {isFr ? 'Automation de Pan active : débrayez [ A ] sur la tranche pour piloter l’axe à la main.' : 'Automação de Pan ativa: desative [ A ] na faixa para controlar o eixo manualmente.'}
        </p>
      )}
    </div>
  );
};
