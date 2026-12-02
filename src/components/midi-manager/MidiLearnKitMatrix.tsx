import React, { useMemo } from 'react';
import * as Tone from 'tone';
import { Radio } from 'lucide-react';
import { instrumentsConfig, isDarkText } from '../../data';
import { audioEngine } from '../../hooks/useAudioSync';
import { useMidiStore } from '../../stores/useMidiStore';
import { useSequencerStore } from '../../stores/useSequencerStore';
import { useInstrumentLabel } from '../../stores/useNomenclatureStore';
import { applyCordelInkedPatina } from '../../utils/colorHelpers';
import { getStrokesForInstrument } from '../../utils/instrumentStrokes';

export const MidiLearnKitMatrix: React.FC = () => {
  const lang = useSequencerStore((state) => state.lang) || 'fr';
  const isLeftHanded = useSequencerStore((state) => Boolean(state.isLeftHanded));
  const tracks = useSequencerStore((state) => state.tracks);
  const getInstrumentLabel = useInstrumentLabel();
  const { isMidiLearnActive, waitingForMidiStroke, mappings, setMidiLearnActive, setWaitingForMidiStroke } = useMidiStore();
  const isFr = lang !== 'pt';

  const percussionTracks = useMemo(
    () =>
      tracks.filter((t) => {
        if (t.isBusFolder || t.isLinkFolder || t.instrumentIdx === undefined) return false;
        const conf = instrumentsConfig[t.instrumentIdx];
        return Boolean(conf && conf.type !== 'voice');
      }),
    [tracks]
  );

  const mappedTargetKeys = useMemo(() => {
    const set = new Set<string>();
    Object.values(mappings).forEach((m) => {
      if (m) set.add(`${m.trackId}:${m.symbol}`);
    });
    return set;
  }, [mappings]);

  return (
    <div className="border-2 border-[var(--cordel-border-strong)] p-2.5 bg-[var(--cordel-surface)] text-[var(--cordel-text)] shadow-[2px_2px_0px_var(--cordel-shadow-color)] flex flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--cordel-border)] pb-1.5">
        <div className="flex flex-col">
          <h3 className="font-cactus font-bold text-xs uppercase text-[var(--cordel-text)]">
            {isFr ? 'Assignation des Frappes aux Pads (MIDI Learn)' : 'Associação de Toques aos Pads (MIDI Learn)'}
          </h3>
          <span className="text-[9.5px] text-[var(--cordel-text-muted)] font-semibold">
            {isMidiLearnActive
              ? (waitingForMidiStroke
                  ? (isFr ? `Frappe [${waitingForMidiStroke.symbol}] sélectionnée : jouez un pad ou une touche MIDI...` : `Toque [${waitingForMidiStroke.symbol}] selecionado : bata num pad ou tecla MIDI...`)
                  : (isFr ? 'Cliquez sur une lettre ci-dessous puis frappez le pad souhaité.' : 'Clique numa letra abaixo e bata no pad ou tecla desejada.'))
              : (isFr ? 'Activez Apprentissage MIDI pour lier vos pads, ou cliquez une frappe pour l’écouter.' : 'Ative Aprendizado MIDI para vincular seus pads, ou clique num toque para ouvir.')}
          </span>
        </div>

        <button
          type="button"
          data-testid="midi-learn-toggle-btn"
          onClick={() => setMidiLearnActive(!isMidiLearnActive)}
          className={`px-2.5 py-1 border-2 border-[var(--cordel-border-strong)] font-cactus font-bold text-[11px] uppercase flex items-center gap-1.5 cursor-pointer transition-colors shadow-[1.5px_1.5px_0px_var(--cordel-shadow-color)] ${
            isMidiLearnActive
              ? 'bg-[var(--cordel-wood)] text-[var(--cordel-on-accent)]'
              : 'bg-[var(--cordel-bg)] text-[var(--cordel-text)] hover:bg-[var(--cordel-surface-elevated)]'
          }`}
        >
          <Radio size={12} className="shrink-0" />
          <span>{isFr ? 'Apprentissage MIDI' : 'Aprendizado MIDI'}</span>
        </button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-1.5">
        {percussionTracks.map((track) => {
          const inst = instrumentsConfig[track.instrumentIdx];
          if (!inst) return null;
          const seen = new Set<string>();
          const strokes = getStrokesForInstrument(inst.id, inst.type, lang, isLeftHanded).filter((s) => {
            if (s.symbol === '/' || s.symbol === '.' || s.symbol === 'b' || seen.has(s.symbol)) return false;
            seen.add(s.symbol);
            return true;
          });
          const trackName = track.customName || getInstrumentLabel(inst.id) || inst.name;

          return (
            <div key={track.id} className="border border-[var(--cordel-border)] bg-[var(--cordel-bg)] px-2 py-1.5 flex items-center justify-between gap-2 min-w-0">
              <span className="font-cactus font-bold text-[10px] uppercase text-[var(--cordel-accent-readable)] truncate shrink-0 max-w-[76px]">
                {trackName}
              </span>
              <div className="flex flex-wrap justify-end gap-1">
                {strokes.map((st) => {
                  const sym = st.symbol;
                  const isWaiting = Boolean(waitingForMidiStroke && String(waitingForMidiStroke.trackId) === String(track.id) && waitingForMidiStroke.symbol === sym);
                  const isMapped = mappedTargetKeys.has(`${track.id}:${sym}`);
                  const rawBg = inst.colors?.[sym] || 'var(--cordel-surface-elevated)';
                  const bg = rawBg.startsWith('var(') ? rawBg : applyCordelInkedPatina(rawBg);
                  const fg = isDarkText(inst.id, sym) ? 'var(--cordel-ink-dark)' : 'var(--cordel-on-accent)';

                  return (
                    <button
                      key={sym}
                      type="button"
                      data-midi-target={`${inst.id}-${sym}`}
                      data-testid={`midi-kit-stroke-${inst.id}-${sym}`}
                      title={`${sym} : ${st.label}`}
                      onClick={() => {
                        if (isMidiLearnActive) {
                          setWaitingForMidiStroke(isWaiting ? null : { trackId: String(track.id), instrumentId: inst.id, symbol: sym });
                        } else if (audioEngine) {
                          audioEngine.playNote(track.id, sym, Tone.now(), 1.0, 1.0);
                        }
                      }}
                      className={`w-5 h-5 font-mono font-bold text-[10px] normal-case flex items-center justify-center border border-[var(--cordel-border-strong)] cursor-pointer select-none transition-transform hover:scale-105 ${isWaiting ? 'animate-pulse scale-110' : ''}`}
                      style={{
                        backgroundColor: bg,
                        color: fg,
                        outline: isWaiting ? '2px solid var(--cordel-gold)' : (isMapped ? '1.5px solid var(--cordel-accent-readable)' : 'none'),
                        outlineOffset: isWaiting || isMapped ? '1px' : '0px',
                      }}
                    >
                      {sym}
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
