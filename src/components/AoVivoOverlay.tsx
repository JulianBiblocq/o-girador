import React, { useSyncExternalStore } from 'react';
import { useSequencerStore } from '../stores/useSequencerStore';
import { getIsAoVivoLabOpen, subscribeAoVivoLabOpen } from '../audio/animations/aoVivoConfigStorage';
import { AoVivoOverlayInner } from './AoVivo/AoVivoOverlayInner';

/**
 * Calque analytique `Ao Vivo` : affiché systématiquement dès que l'utilisateur a activé `AO VIVO`
 * (`activeAoVivoTrackId !== null`) ou ouvert le laboratoire (`isLabOpen`), y compris en Mode Éco.
 */
export const AoVivoOverlay: React.FC = () => {
  const activeAoVivoTrackId = useSequencerStore((state) => state.activeAoVivoTrackId);
  const isLabOpen = useSyncExternalStore(subscribeAoVivoLabOpen, getIsAoVivoLabOpen);

  if (activeAoVivoTrackId === null && !isLabOpen) {
    return null;
  }

  return <AoVivoOverlayInner activeAoVivoTrackId={activeAoVivoTrackId} />;
};
