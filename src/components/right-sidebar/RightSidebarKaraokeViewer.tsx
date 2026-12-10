/**
 * RightSidebarKaraokeViewer.tsx — Vue Letra du panneau latéral :
 * - Reconstruit les mots via `vocalLetraWordBuilder.ts` (Grammaire Vocale v2 + soudure trans-frontières).
 * - 100 % jetons Cordel (`var(--cordel-voice-*)`, zéro hex en dur).
 */
import React from 'react';
import { instrumentsConfig } from '../../data';
import type { Language, TrackGroup } from '../../types';
import { buildUnifiedPatternLetraWords } from '../../utils/vocalLetraWordBuilder';

interface LetraDomToken {
  trackId: number;
  patternId: number;
  stepIdx: number;
  endStepIdx: number;
  displayText: string;
  hasSpace: boolean;
  instIdx: number;
  role: 'puxador' | 'coro';
  isBreak?: boolean;
}

function extractRoleWords(track: TrackGroup | undefined, role: 'puxador' | 'coro'): LetraDomToken[][] {
  if (!track) return [];
  const wordsOut: LetraDomToken[][] = [];

  track.patterns.forEach((ptn) => {
    const unifiedWords = buildUnifiedPatternLetraWords(ptn, 16);
    if (unifiedWords.length === 0) return;

    unifiedWords.forEach((word) => {
      const toks: LetraDomToken[] = word.syllables.map((syl, idx) => ({
        trackId: track.id,
        patternId: ptn.id,
        stepIdx: syl.step,
        endStepIdx: syl.endStep,
        displayText: syl.cleanText,
        hasSpace: idx === word.syllables.length - 1,
        instIdx: track.instrumentIdx,
        role,
      }));
      if (toks.length > 0) wordsOut.push(toks);
    });

    wordsOut.push([
      {
        trackId: track.id,
        patternId: ptn.id,
        stepIdx: -9999,
        endStepIdx: -9999,
        displayText: '',
        hasSpace: false,
        instIdx: track.instrumentIdx,
        role,
        isBreak: true,
      },
    ]);
  });

  return wordsOut;
}

export const RightSidebarKaraokeViewer: React.FC<{
  tracks: TrackGroup[];
  lang: Language;
  containerRef: React.RefObject<HTMLDivElement | null>;
}> = ({ tracks, lang, containerRef }) => {
  const voiceTracks = tracks.filter((t) => instrumentsConfig[t.instrumentIdx]?.type === 'voice' && !t.isMute);
  if (voiceTracks.length === 0) {
    return (
      <div className="text-[var(--cordel-text)] font-sans font-bold text-xs text-center mt-6 italic opacity-70">
        {lang === 'fr'
          ? 'Ajoutez une piste de voix (non mutée) pour voir la Letra.'
          : 'Adicione uma faixa de Voz/Coro (não mutada) para ver a Letra.'}
      </div>
    );
  }

  const puxWords = extractRoleWords(voiceTracks.find((t) => instrumentsConfig[t.instrumentIdx]?.id === 'puxador'), 'puxador');
  const coroWords = extractRoleWords(voiceTracks.find((t) => instrumentsConfig[t.instrumentIdx]?.id === 'coro'), 'coro');

  if (puxWords.length === 0 && coroWords.length === 0) {
    return (
      <div className="text-[var(--cordel-text)] font-sans font-bold text-xs text-center mt-6 italic opacity-70">
        {lang === 'fr' ? 'Saisissez des paroles sur le Puxador ou le Coro.' : 'Digite letras no Puxador ou no Coro.'}
      </div>
    );
  }

  const renderBlock = (words: LetraDomToken[][], role: 'puxador' | 'coro', label: string) => {
    if (words.length === 0) return null;
    const accentVar = role === 'puxador' ? 'var(--cordel-voice-puxador)' : 'var(--cordel-voice-coro)';
    return (
      <div
        data-role-block={role}
        className="transition-opacity duration-150 border border-[var(--cordel-border)] bg-[var(--cordel-surface)] text-[var(--cordel-text)] p-2.5 rounded-sm flex flex-col gap-1.5 mb-2.5 cordel-shadow-sm"
        style={{ borderLeftWidth: '3px', borderLeftColor: accentVar }}
      >
        <div className="flex items-center justify-between border-b border-[var(--cordel-border)] pb-1">
          <span
            className="text-[9px] font-cactus font-bold uppercase px-2 py-0.5 rounded-xs tracking-wider shadow-xs"
            style={{ backgroundColor: accentVar, color: 'var(--cordel-voice-ink-on-fill)' }}
          >
            {label}
          </span>
          <span className="text-[9px] font-cactus font-bold uppercase text-[var(--cordel-text-muted)]">
            {role === 'puxador' ? 'Solo' : (lang === 'fr' ? 'Chœur' : 'Coro')}
          </span>
        </div>
        <div className="flex flex-wrap gap-y-1.5 gap-x-1.5 text-sm md:text-base font-bold font-sans leading-relaxed text-[var(--cordel-text)]">
          {words.map((w, wIdx) =>
            w[0].isBreak ? (
              <div key={`b-${role}-${wIdx}`} className="w-full h-1" />
            ) : (
              <span key={`w-${role}-${wIdx}`} className="inline">
                {w.map((tok, i) => (
                  <span
                    key={`${tok.trackId}-${tok.patternId}-${tok.stepIdx}-${i}`}
                    data-karaoke-token="true"
                    data-role={tok.role}
                    data-inst-idx={tok.instIdx}
                    data-pattern-id={tok.patternId}
                    data-step-idx={tok.stepIdx}
                    data-end-step-idx={tok.endStepIdx}
                    className="transition-transform duration-75 font-bold rounded-xs px-0.5 inline-block text-[var(--cordel-text)] opacity-85"
                    style={{
                      backgroundColor: 'transparent',
                      color: 'var(--cordel-text)',
                      marginRight: tok.hasSpace ? '5px' : '0px',
                    }}
                  >
                    {tok.displayText}
                  </span>
                ))}
              </span>
            )
          )}
        </div>
      </div>
    );
  };

  return (
    <div ref={containerRef} className="flex-grow overflow-y-auto min-h-0 pr-1 custom-scrollbar">
      <div className="bg-[var(--cordel-bg)] text-[var(--cordel-text)] cordel-border-sm p-2 font-sans flex flex-col gap-1">
        {renderBlock(puxWords, 'puxador', 'PUXADOR')}
        {renderBlock(coroWords, 'coro', 'CORO')}
      </div>
    </div>
  );
};
