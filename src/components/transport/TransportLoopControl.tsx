
import React, { useRef, useState, useEffect } from 'react';
import { Repeat, ArrowRightToLine } from 'lucide-react';
import { useSequencerStore } from '../../stores/useSequencerStore';
import { subscribeToTick, unsubscribeFromTick } from '../../audio/visualTickBuffer';

interface TransportLoopControlProps {
  isLooping: boolean;
  setIsLooping: (val: boolean) => void;
  isPlaying: boolean;
  loopMode: any;
  currentLoopIteration: number;
  isLoopBypassed: boolean;
  isLoopExitRequested: boolean;
  lang: string;
}

export const TransportLoopControl: React.FC<TransportLoopControlProps> = ({
  isLooping, setIsLooping, isPlaying, loopMode, currentLoopIteration, isLoopBypassed, isLoopExitRequested, lang,
}) => {
  const [showLoopMenu, setShowLoopMenu] = useState(false);
  const loopBtnRef = useRef<HTMLButtonElement>(null);
  const loopMenuRef = useRef<HTMLDivElement>(null);
  const loopCountRef = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    if (!isPlaying || loopMode === 'infinite' || typeof loopMode !== 'number') return;
    let lastIter = currentLoopIteration;
    const handleTick = (evt: any) => {
      if (!evt || evt.step < 0 || evt.isPreRoll) return;
      const iter = evt.loopIteration ?? 1;
      if (iter !== lastIter && loopCountRef.current) {
        lastIter = iter;
        loopCountRef.current.textContent = `${Math.max(0, loopMode - iter + 1)}x`;
      }
    };
    subscribeToTick(handleTick);
    return () => unsubscribeFromTick(handleTick);
  }, [isPlaying, loopMode, currentLoopIteration]);

  useEffect(() => {
    let prev = useSequencerStore.getState().isLoopExitRequested;
    const unsub = useSequencerStore.subscribe((state) => {
      const isRequested = state.isLoopExitRequested;
      if (isRequested === prev) return;
      prev = isRequested;
      if (loopBtnRef.current) {
        if (isRequested) {
          loopBtnRef.current.classList.add('animate-pulse', 'bg-[var(--cordel-accent)]/70', 'text-[var(--cordel-on-accent)]');
          loopBtnRef.current.classList.remove('bg-[var(--cordel-wood)]', 'text-[var(--cordel-on-accent)]', 'bg-[var(--cordel-bg)]', 'text-[var(--cordel-text)]');
          loopBtnRef.current.querySelector('.icon-repeat')?.classList.add('hidden');
          loopBtnRef.current.querySelector('.icon-arrow')?.classList.remove('hidden');
          loopBtnRef.current.querySelector('.loop-count')?.classList.add('hidden');
        } else {
          loopBtnRef.current.classList.remove('animate-pulse', 'bg-[var(--cordel-accent)]/70', 'text-[var(--cordel-on-accent)]');
          loopBtnRef.current.querySelector('.icon-repeat')?.classList.remove('hidden');
          loopBtnRef.current.querySelector('.icon-arrow')?.classList.add('hidden');
          loopBtnRef.current.querySelector('.loop-count')?.classList.remove('hidden');
          const isLp = useSequencerStore.getState().isLooping;
          loopBtnRef.current.classList.add(isLp ? 'bg-[var(--cordel-wood)]' : 'bg-[var(--cordel-bg)]', isLp ? 'text-[var(--cordel-on-accent)]' : 'text-[var(--cordel-text)]');
        }
      }
    });
    return unsub;
  }, []);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent | TouchEvent) => {
      if (loopMenuRef.current && !loopMenuRef.current.contains(e.target as Node)) setShowLoopMenu(false);
    };
    if (showLoopMenu) {
      window.addEventListener('mousedown', handleClickOutside);
      window.addEventListener('touchstart', handleClickOutside);
    }
    return () => {
      window.removeEventListener('mousedown', handleClickOutside);
      window.removeEventListener('touchstart', handleClickOutside);
    };
  }, [showLoopMenu]);

  return (
    <div className="relative flex items-center shrink-0" ref={loopMenuRef}>
      <button
        type="button"
        ref={loopBtnRef}
        onClick={() => {
          const s = useSequencerStore.getState();
          if (isPlaying && isLooping && !s.isLoopExitRequested) s.requestLoopExit();
          else { setIsLooping(!isLooping); if (s.isLoopExitRequested) s.clearLoopExitRequest(); }
        }}
        className={`h-8 px-1.5 sm:px-2 min-w-[32px] sm:min-w-[38px] rounded-none border-2 border-[var(--cordel-border-strong)] shadow-[2px_2px_0px_var(--cordel-shadow-color)] active:translate-y-[1px] flex items-center justify-center gap-1 cursor-pointer transition-all relative shrink-0 ${
          isLoopBypassed ? 'bg-[var(--cordel-accent)] text-[var(--cordel-on-accent)] shadow-[inset_0_2px_4px_var(--cordel-shadow-color)]' : isLooping ? (isLoopExitRequested ? 'bg-[var(--cordel-accent)]/70 text-[var(--cordel-on-accent)] animate-pulse' : 'bg-[var(--cordel-wood)] text-[var(--cordel-on-accent)]') : 'bg-[var(--cordel-bg)] text-[var(--cordel-text)] opacity-80 hover:opacity-100 hover:bg-[var(--cordel-text)] hover:text-[var(--cordel-bg)]'
        }`}
        title={lang === 'fr' ? 'Activer / désactiver la boucle' : 'Ativar / desativar loop'}
      >
        <Repeat className={`w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0 icon-repeat ${(!isLooping || isLoopBypassed || isLoopExitRequested) ? 'hidden' : ''}`} />
        <ArrowRightToLine className={`w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0 icon-arrow ${(isLooping && !isLoopBypassed && !isLoopExitRequested) ? 'hidden' : ''}`} />
        <span ref={loopCountRef} className={`text-[9px] sm:text-[10px] font-bold leading-none loop-count ${(!isLooping || isLoopBypassed || isLoopExitRequested) ? 'hidden' : ''}`}>
          {loopMode === 'infinite' ? '∞' : Math.max(0, loopMode - currentLoopIteration + 1) + 'x'}
        </span>
      </button>
      <button
        type="button"
        onClick={() => setShowLoopMenu(!showLoopMenu)}
        className="w-4 sm:w-5 h-8 rounded-none border-2 border-[var(--cordel-border-strong)] shadow-[2px_2px_0px_var(--cordel-shadow-color)] active:translate-y-[1px] flex items-center justify-center bg-[var(--cordel-bg)] text-[var(--cordel-text)] hover:bg-[var(--cordel-text)] hover:text-[var(--cordel-bg)] ml-0.5 shrink-0 cursor-pointer transition-colors"
        title={lang === 'fr' ? 'Paramètres de boucle' : 'Configurar loop'}
      >
        <svg viewBox="0 0 12 12" className="w-2.5 h-2.5 fill-current" aria-hidden="true">
          <polygon points="2,4 10,4 6,9" />
        </svg>
      </button>
      {showLoopMenu && (
        <div className="absolute bottom-[calc(100%+8px)] right-0 sm:left-1/2 sm:-translate-x-1/2 w-48 bg-[var(--cordel-bg)] cordel-border z-50 shadow-[4px_4px_0_var(--cordel-shadow-color)] flex flex-col text-[var(--cordel-text)]">
          <button onClick={() => { useSequencerStore.getState().setLoopMode(1); setShowLoopMenu(false); }} className={`px-3 py-2 text-left text-xs font-bold border-b border-[var(--cordel-border)] hover:bg-[var(--cordel-text)] hover:text-[var(--cordel-bg)] transition-colors ${loopMode === 1 ? 'bg-[var(--cordel-wood)] text-[var(--cordel-on-accent)]' : 'text-[var(--cordel-text)]'}`}>
            {lang === 'fr' ? '1x (Lecture simple)' : '1x (Leitura simples)'}
          </button>
          <div className="grid grid-cols-3 border-b border-[var(--cordel-border)] bg-[var(--cordel-bg)]">
            {([2, 4, 8] as const).map((count) => (
              <button key={count} onClick={() => { useSequencerStore.getState().setLoopMode(count); setShowLoopMenu(false); }} className={`py-1.5 text-center text-xs font-bold border-r border-[var(--cordel-border)] last:border-r-0 hover:bg-[var(--cordel-text)] hover:text-[var(--cordel-bg)] transition-colors ${loopMode === count ? 'bg-[var(--cordel-wood)] text-[var(--cordel-on-accent)]' : 'text-[var(--cordel-text)]'}`}>
                {`${count}x`}
              </button>
            ))}
          </div>
          <button onClick={() => { useSequencerStore.getState().setLoopMode('infinite'); setShowLoopMenu(false); }} className={`px-3 py-2 text-left text-xs font-bold border-b border-[var(--cordel-border)] hover:bg-[var(--cordel-text)] hover:text-[var(--cordel-bg)] transition-colors ${loopMode === 'infinite' ? 'bg-[var(--cordel-wood)] text-[var(--cordel-on-accent)]' : 'text-[var(--cordel-text)]'}`}>
            {lang === 'fr' ? '∞ Infini (Boucle)' : '∞ Infinito (Loop)'}
          </button>
          <div className="flex items-center justify-between gap-2 px-3 py-2 bg-[var(--cordel-bg)] text-[var(--cordel-text)]">
            <span className="text-[11px] font-bold">{lang === 'fr' ? 'Personnalisé :' : 'Personalizado :'}</span>
            <div className="flex items-center gap-1">
              <input type="number" min={1} max={99} value={loopMode === 'infinite' ? 4 : loopMode} onChange={(e) => { const val = parseInt(e.target.value); if (!isNaN(val) && val > 0) useSequencerStore.getState().setLoopMode(val); }} onKeyDown={(e) => { if (e.key === 'Enter') setShowLoopMenu(false); }} className="w-11 text-xs font-bold border-2 border-[var(--cordel-border)] px-1 py-0.5 bg-[var(--cordel-bg)] text-[var(--cordel-text)] outline-none text-center" />
              <span className="text-[10px] font-bold">x</span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
