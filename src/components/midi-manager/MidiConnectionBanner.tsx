import React, { useEffect, useState } from 'react';
import { Cable } from 'lucide-react';
import { useSequencerStore } from '../../stores/useSequencerStore';

export const MidiConnectionBanner: React.FC = () => {
  const lang = useSequencerStore((state) => state.lang) || 'fr';
  const isFr = lang !== 'pt';
  const [portNames, setPortNames] = useState<string[]>([]);
  const [supported, setSupported] = useState<boolean>(true);

  useEffect(() => {
    if (typeof window === 'undefined' || !navigator.requestMIDIAccess) {
      setSupported(false);
      return;
    }

    let cancelled = false;
    let accessRef: MIDIAccess | null = null;

    const refreshPorts = (access: MIDIAccess) => {
      if (cancelled) return;
      const names: string[] = [];
      access.inputs.forEach((input) => {
        if (!input.state || input.state === 'connected') {
          names.push(input.name || 'MIDI USB');
        }
      });
      setPortNames(names);
    };

    navigator.requestMIDIAccess({ sysex: false }).then(
      (access) => {
        if (cancelled) return;
        accessRef = access;
        refreshPorts(access);
        const prevHandler = access.onstatechange;
        access.onstatechange = (ev) => {
          if (typeof prevHandler === 'function') prevHandler.call(access, ev);
          refreshPorts(access);
        };
      },
      () => {
        if (!cancelled) setSupported(false);
      }
    );

    return () => {
      cancelled = true;
      if (accessRef) {
        // Ne pas écraser l'écouteur global de midiAccessManager s'il est partagé
      }
    };
  }, []);

  const isConnected = portNames.length > 0;

  return (
    <div
      data-testid="midi-connection-banner"
      className="border-2 border-[var(--cordel-border-strong)] p-3 bg-[var(--cordel-surface)] text-[var(--cordel-text)] shadow-[3px_3px_0px_var(--cordel-shadow-color)] flex flex-wrap items-center justify-between gap-2"
    >
      <div className="flex items-center gap-2.5 min-w-0">
        <span
          data-testid="midi-connection-status-dot"
          data-connected={isConnected ? 'true' : 'false'}
          className="w-3 h-3 rounded-full shrink-0 border border-[var(--cordel-border-strong)]"
          style={{
            backgroundColor: isConnected ? 'var(--cordel-status-success)' : 'var(--cordel-surface-muted)',
          }}
        />
        <Cable size={14} className="shrink-0 text-[var(--cordel-accent-readable)]" />
        <div className="flex flex-col min-w-0">
          <span className="font-cactus font-bold text-xs uppercase tracking-wide text-[var(--cordel-text)] truncate">
            {!supported
              ? (isFr ? 'Web MIDI non disponible sur ce navigateur' : 'Web MIDI indisponível neste navegador')
              : isConnected
                ? portNames.join(' · ')
                : (isFr ? 'Aucun contrôleur MIDI USB détecté' : 'Nenhum controlador MIDI USB detectado')}
          </span>
          <span className="text-[10px] text-[var(--cordel-text-muted)] font-semibold">
            {isConnected
              ? (isFr ? 'Connexion active — écoute automatique tous ports & 16 canaux' : 'Conexão ativa — escuta automática em todas as portas & 16 canais')
              : (isFr ? 'Branchez un clavier maître, multipad ou surface USB pour activer l’écoute' : 'Conecte um teclado controlador ou multipad USB para ativar a escuta')}
          </span>
        </div>
      </div>

      <span className="font-mono font-bold text-[10px] uppercase px-2 py-0.5 bg-[var(--cordel-bg)] text-[var(--cordel-accent-readable)] border border-[var(--cordel-border-strong)] shrink-0">
        {isFr ? '16 CANAUX · MCU DAW' : '16 CANAIS · MCU DAW'}
      </span>
    </div>
  );
};
