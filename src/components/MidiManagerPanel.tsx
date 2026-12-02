import React from 'react';
import { MidiConnectionBanner } from './midi-manager/MidiConnectionBanner';
import { MidiLearnKitMatrix } from './midi-manager/MidiLearnKitMatrix';
import { MidiPadsSection } from './midi-manager/MidiPadsSection';
import { MidiTransportSection } from './midi-manager/MidiTransportSection';

export const MidiManagerPanel: React.FC = () => {
  return (
    <div data-testid="midi-manager-panel" className="flex flex-col gap-2.5 text-left font-sans">
      <MidiConnectionBanner />
      <MidiLearnKitMatrix />
      <MidiPadsSection />
      <MidiTransportSection />
    </div>
  );
};
