/**
 * O Girador - Vocal Engine Audio Types & Active Vocal Cache Map (Zéro GrainPlayer — AudioBufferSourceNode / Tone.Player natif uniquement)
 */

import * as Tone from 'tone';

export interface ActiveVocal {
  mainPlayer: Tone.Player;
  mainGain: Tone.Gain;
  currentBuffer: AudioBuffer | null;
  busyUntilSec?: number;
  haasNodes?: {
    input: GainNode;
    delay: DelayNode;
    filter: BiquadFilterNode;
    sideGainLeft: GainNode;
    sideGainRight: GainNode;
    merger: ChannelMergerNode;
  };
}

export const activeVocals = new Map<string, ActiveVocal>();
