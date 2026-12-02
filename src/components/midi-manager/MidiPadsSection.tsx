import React from 'react';
import { X } from 'lucide-react';
import { useMidiStore } from '../../stores/useMidiStore';
import { useSequencerStore } from '../../stores/useSequencerStore';
import { useSequencer } from '../../contexts/SequencerContext';
import { formatMidiKey } from './midiFormatters';

export const MidiPadsSection: React.FC = () => {
  const lang = useSequencerStore((state) => state.lang) || 'fr';
  const { mappings, removeMidiMapping, clearMidiMappings } = useMidiStore();
  const { confirmAsync } = useSequencer();

  const t = (fr: string, pt: string) => (lang === 'pt' ? pt : fr);
  const entries = Object.entries(mappings);

  const handleClearAll = async () => {
    const ok = await confirmAsync(t('Effacer toutes les assignations MIDI ?', 'Limpar todas as associações MIDI?'));
    if (ok) clearMidiMappings();
  };

  return (
    <div
      data-testid="midi-patchbay-section"
      className="border-2 border-[var(--cordel-border-strong)] p-2.5 bg-[var(--cordel-surface)] text-[var(--cordel-text)] shadow-[2px_2px_0px_var(--cordel-shadow-color)]"
    >
      <h3 className="font-cactus font-bold text-xs uppercase text-[var(--cordel-text)] mb-2 flex flex-wrap items-center justify-between gap-2 border-b border-[var(--cordel-border)] pb-1">
        <span>{t('Patchbay — Mappage des Instruments (Note MIDI -> Frappe)', 'Patchbay — Mapeamento de Instrumentos (Nota MIDI -> Toque)')}</span>
        {entries.length > 0 && (
          <button
            type="button"
            data-testid="midi-clear-all-btn"
            onClick={handleClearAll}
            className="text-[9.5px] border border-[var(--cordel-status-danger)] text-[var(--cordel-status-danger)] bg-[var(--cordel-bg)] hover:bg-[var(--cordel-status-danger)] hover:text-[var(--cordel-on-accent)] px-2 py-0.5 font-bold font-mono transition-colors cursor-pointer"
          >
            {t('Effacer toutes les assignations', 'Limpar todas as associações')}
          </button>
        )}
      </h3>

      {entries.length === 0 ? (
        <p className="text-[10px] text-[var(--cordel-text-muted)] font-semibold italic py-1">
          {t(
            'Aucune note MIDI associée pour le moment. Activez Apprentissage MIDI ci-dessus ou cliquez sur [ Learn ] dans le Détail Instrument.',
            'Nenhuma nota MIDI associada no momento. Ative Aprendizado MIDI acima ou clique em [ Learn ] no Detalhe do Instrumento.'
          )}
        </p>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-1.5 max-h-[130px] overflow-y-auto custom-scrollbar pr-1">
          {entries.map(([noteStr, target]) => {
            const note = Number(noteStr);
            return (
              <div
                key={note}
                data-testid={`midi-patchbay-row-${note}`}
                className="flex items-center justify-between border border-[var(--cordel-border)] bg-[var(--cordel-bg)] px-2 py-1 text-[10px]"
              >
                <div className="flex items-center gap-1.5 min-w-0">
                  <span className="font-bold bg-[var(--cordel-wood)] text-[var(--cordel-on-accent)] px-1.5 py-0.5 font-mono border border-[var(--cordel-border-strong)] shrink-0">
                    {formatMidiKey(note)}
                  </span>
                  <span className="font-mono text-[var(--cordel-text-muted)]">-&gt;</span>
                  <span className="font-cactus font-bold uppercase tracking-wider text-[var(--cordel-accent-readable)] truncate">
                    {target.instrumentId}
                  </span>
                  <span className="font-mono font-bold text-[var(--cordel-text)] normal-case shrink-0">
                    ({target.symbol})
                  </span>
                </div>
                <button
                  type="button"
                  data-testid={`midi-unmap-note-${note}`}
                  onClick={() => removeMidiMapping(note)}
                  className="w-5 h-5 flex items-center justify-center border border-[var(--cordel-status-danger)] text-[var(--cordel-status-danger)] hover:bg-[var(--cordel-status-danger)] hover:text-[var(--cordel-on-accent)] font-bold cursor-pointer transition-colors shrink-0"
                  title={t('Effacer cette ligne', 'Remover esta linha')}
                >
                  <X size={11} />
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
