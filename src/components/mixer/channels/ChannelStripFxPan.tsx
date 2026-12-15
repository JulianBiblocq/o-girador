/**
 * Section Pan et Effets de tranche de console avec pastilles [ A ] (< 130 lignes).
 */
import React from 'react';
import { DragNumberBox } from '../../DragNumberBox';
import { PanKnob } from '../../PanKnob';
import { SectionSquadTriggerBadge } from '../spatial/SectionSquadTriggerBadge';
import { reverbSends, distortionSends } from '../../../hooks/useAudioSync';
import { previewTrackAuxSendDrag } from '../../../audio/effectsChain';
import { useSequencerStore } from '../../../stores/useSequencerStore';
import { TrackGroup } from '../../../types';

interface ChannelStripFxPanProps {
  track: TrackGroup;
  isRevActive: boolean;
  hasRevAuto: boolean;
  isPanActive: boolean;
  hasPanAuto: boolean;
  reverbGaugeRef: React.RefObject<HTMLDivElement | null>;
  reverbTextRef: React.RefObject<HTMLSpanElement | null>;
  panKnobRef: React.RefObject<SVGGElement | null>;
}

export const ChannelStripFxPan: React.FC<ChannelStripFxPanProps> = ({
  track, isRevActive, hasRevAuto, isPanActive, hasPanAuto,
  reverbGaugeRef, reverbTextRef, panKnobRef,
}) => {
  const lang = useSequencerStore((s) => s.lang) || 'fr';
  const isPt = lang === 'pt';
  const trackId = track.id;

  const handleDistortionAudioDrag = (val: number) => {
    previewTrackAuxSendDrag(distortionSends[trackId], val);
  };

  const handleReverbAudioDrag = (val: number) => {
    previewTrackAuxSendDrag(reverbSends[trackId], val);
  };

  return (
    <>
      <div className="w-full flex flex-col gap-1.5 px-0.5 shrink-0">
        <DragNumberBox
          label="Dst"
          value={track.fxSends?.distortion ?? 0}
          onChange={(val) => useSequencerStore.getState().setTrackFxSend(trackId, 'distortion', val)}
          onAudioDrag={handleDistortionAudioDrag}
          fillColor="var(--disto-color)"
          className="w-full text-[8px] px-1 py-0.5 shrink"
        />
        <div className="relative w-full">
          <DragNumberBox
            label="Rev"
            value={track.fxSends?.reverb ?? track.reverbVal ?? 0}
            onChange={(val) => useSequencerStore.getState().setTrackFxSend(trackId, 'reverb', val)}
            onAudioDrag={handleReverbAudioDrag}
            disabled={isRevActive}
            gaugeRef={reverbGaugeRef}
            valueTextRef={reverbTextRef}
            fillColor="var(--reverb-color)"
            className={`w-full text-[8px] px-1 py-0.5 shrink transition-opacity ${isRevActive ? 'opacity-50 pointer-events-none' : ''}`}
          />
          {hasRevAuto && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                useSequencerStore.getState().toggleTrackAutomationBypass(track.id, 'reverb');
              }}
              className={`absolute right-1 top-1/2 -translate-y-1/2 z-10 w-[18px] h-[18px] rounded-[3px] flex items-center justify-center font-bold text-[10px] cursor-pointer transition-all ${
                isRevActive
                  ? 'bg-[var(--cordel-wood)] text-[var(--cordel-parchment-bg)] border border-[var(--cordel-border)]'
                  : 'opacity-45 line-through bg-black/40 text-gray-400 border border-dashed border-gray-600'
              }`}
              title={
                isRevActive
                  ? (isPt ? 'Automação de Reverb ativa (Clique: desativar)' : 'Automation Réverbe active (Clic: débrayer)')
                  : (isPt ? 'Automação de Reverb desativada (Clique: reativar)' : 'Automation Réverbe débrayée (Clic: réactiver)')
              }
            >
              A
            </button>
          )}
        </div>
      </div>

      <div className="w-full flex flex-col items-center shrink-0">
        <div className="w-full border-t border-[var(--cordel-border)]/20 my-0.5 shrink-0" />
        <div className="flex flex-col items-center justify-center w-full">
          <div className="flex items-center justify-center gap-1 w-full mb-0.5">
            <span className="text-[9px] font-bold uppercase tracking-wider text-[var(--cordel-text)]/60 cursor-default">PAN</span>
            <SectionSquadTriggerBadge trackId={trackId} compact={true} />
            {hasPanAuto && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  useSequencerStore.getState().toggleTrackAutomationBypass(track.id, 'pan');
                }}
                className={`w-[16px] h-[16px] rounded-[2px] flex items-center justify-center font-bold text-[9px] cursor-pointer transition-all ${
                  isPanActive
                    ? 'bg-[var(--cordel-wood)] text-[var(--cordel-parchment-bg)] border border-[var(--cordel-border)]'
                    : 'opacity-45 line-through bg-black/40 text-gray-400 border border-dashed border-gray-600'
                }`}
                title={
                  isPanActive
                    ? (isPt ? 'Automação de Pan ativa (Clique: desativar)' : 'Automation Pan active (Clic: débrayer)')
                    : (isPt ? 'Automação de Pan desativada (Clique: reativar)' : 'Automation Pan débrayée (Clic: réactiver)')
                }
              >
                A
              </button>
            )}
          </div>
          <div className={`transition-opacity ${isPanActive ? 'opacity-50 pointer-events-none' : ''}`}>
            <PanKnob
              trackId={trackId}
              value={track.panVal ?? track.pan ?? 0}
              onChange={(val) => useSequencerStore.getState().setTrackPan(trackId, val)}
              label=""
              showLabels={false}
              panKnobRef={panKnobRef}
            />
          </div>
        </div>
      </div>
    </>
  );
};
