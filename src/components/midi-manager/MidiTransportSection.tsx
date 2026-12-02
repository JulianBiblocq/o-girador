import React from 'react';
import { X } from 'lucide-react';
import { useMidiStore, TransportAction } from '../../stores/useMidiStore';
import { useSequencerStore } from '../../stores/useSequencerStore';
import { formatTransportMapping } from './midiFormatters';

export const MidiTransportSection: React.FC = () => {
  const lang = useSequencerStore((state) => state.lang) || 'fr';
  const {
    transportMappings,
    waitingForTransportAction,
    setWaitingForTransportAction,
    removeTransportMapping,
  } = useMidiStore();

  const t = (fr: string, pt: string) => (lang === 'pt' ? pt : fr);

  const transportActionsList: { id: TransportAction; label: string; desc: string }[] = [
    { id: 'play', label: t('Lecture / Pause', 'Reproduzir / Pausar'), desc: t('Déclenche la lecture ou la pause (MCU 94)', 'Inicia ou pausa a reprodução (MCU 94)') },
    { id: 'stop', label: t('Arrêt / Début', 'Parar / Início'), desc: t('Arrête la lecture ou revient au début (MCU 93)', 'Para a reprodução ou volta ao início (MCU 93)') },
    { id: 'loop', label: t('Boucle', 'Repetição (Loop)'), desc: t('Active ou désactive la boucle de lecture (MCU 86)', 'Ativa ou desativa o loop de reprodução (MCU 86)') },
    { id: 'record', label: t('Enregistrer WAV', 'Gravar WAV'), desc: t('Démarre ou arrête la capture audio (REC motif : MCU 95)', 'Inicia ou para a captura de áudio (REC padrão : MCU 95)') },
    { id: 'nextMeasure', label: t('Mesure Suivante', 'Próximo Compasso'), desc: t('Avance à la mesure suivante de la Timeline (MCU 92)', 'Avança para o próximo compasso na Timeline (MCU 92)') },
    { id: 'prevMeasure', label: t('Mesure Précédente', 'Compasso Anterior'), desc: t('Recule à la mesure précédente de la Timeline (MCU 91)', 'Volta para o compasso anterior na Timeline (MCU 91)') },
  ];

  return (
    <div
      data-testid="midi-transport-section"
      className="border-2 border-[var(--cordel-border-strong)] p-2.5 bg-[var(--cordel-surface)] text-[var(--cordel-text)] shadow-[2px_2px_0px_var(--cordel-shadow-color)]"
    >
      <h3 className="font-cactus font-bold text-xs uppercase text-[var(--cordel-text)] mb-2 flex flex-wrap items-center justify-between gap-2 border-b border-[var(--cordel-border)] pb-1">
        <span>{t('Commandes de Transport & Mode DAW (MCU)', 'Controles de Transporte & Modo DAW (MCU)')}</span>
        <span className="font-mono text-[9.5px] font-bold text-[var(--cordel-text-muted)]">
          Save 80 · Undo 81 · Punch 88 · Metro 89
        </span>
      </h3>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-1.5">
        {transportActionsList.map((action) => {
          const mapping = transportMappings[action.id];
          const isWaiting = waitingForTransportAction === action.id;

          return (
            <div
              key={action.id}
              className="flex items-center justify-between border border-[var(--cordel-border)] bg-[var(--cordel-bg)] text-[var(--cordel-text)] px-2 py-1.5 gap-2"
            >
              <div className="flex flex-col min-w-0">
                <span className="text-[10.5px] font-bold text-[var(--cordel-text)] truncate">{action.label}</span>
                <span className="text-[9px] text-[var(--cordel-text-muted)] font-semibold truncate">{action.desc}</span>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                {mapping && !isWaiting && (
                  <div className="flex items-center gap-1">
                    <span className="font-mono text-[9px] bg-[var(--cordel-wood)] text-[var(--cordel-on-accent)] px-1.5 py-0.5 border border-[var(--cordel-border-strong)] font-bold">
                      {formatTransportMapping(mapping)}
                    </span>
                    <button
                      type="button"
                      onClick={() => removeTransportMapping(action.id)}
                      className="w-5 h-5 flex items-center justify-center border border-[var(--cordel-status-danger)] text-[var(--cordel-status-danger)] hover:bg-[var(--cordel-status-danger)] hover:text-[var(--cordel-on-accent)] font-bold cursor-pointer transition-colors"
                      title={t('Effacer l’assignation', 'Limpar associação')}
                    >
                      <X size={11} />
                    </button>
                  </div>
                )}

                <button
                  type="button"
                  data-testid={`midi-transport-learn-${action.id}`}
                  onClick={() => setWaitingForTransportAction(isWaiting ? null : action.id)}
                  className={`border-2 border-[var(--cordel-border-strong)] px-2 py-0.5 font-mono text-[9.5px] font-bold shadow-[1px_1px_0px_var(--cordel-shadow-color)] transition-colors cursor-pointer ${
                    isWaiting
                      ? 'bg-[var(--cordel-gold)] text-[var(--cordel-ink-dark)] animate-pulse'
                      : 'bg-[var(--cordel-surface-elevated)] text-[var(--cordel-text)] hover:bg-[var(--cordel-wood)] hover:text-[var(--cordel-on-accent)]'
                  }`}
                >
                  {isWaiting ? t('Signal...', 'Sinal...') : (mapping ? t('Réapprendre', 'Reaprender') : t('Apprendre', 'Aprender'))}
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
