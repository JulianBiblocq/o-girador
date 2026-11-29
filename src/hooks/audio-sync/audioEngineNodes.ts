import { AudioEngine } from '../../AudioEngine';
import { InputManager } from '../../InputManager';
import {
  masterVolumeNode,
  masterVocalInputNode,
  masterBusWorkletManager,
  masterEQNode,
  masterCompressorNode,
  masterPostLimiterTap,
  masterMeterNode,
  masterLeftMeterNode,
  masterRightMeterNode,
  masterReverbVolumeNode,
  reverbNode,
  distortionNode,
  masterDistortionVolumeNode,
  reverbBusReceive,
  distortionBusReceive,
  metroChannel,
  channels,
  meters,
  reverbSends,
  distortionSends,
  trackInputs,
  busInputs,
  busChannels,
  busMeters,
  busReverbSendVca,
  busDistoSendVca
} from '../../audio/effectsChain';
import {
  activeNativeOscillators,
  playNativeMetroClick,
  playNativeVoiceSynth,
  stopAllNativeOscillators
} from '../../audio/nativeSynths';

export const voiceSynths: { [id: string]: any } = {};
export let audioEngine: AudioEngine | null = null;
export let inputManager: InputManager | null = null;
let audioInitPromise: Promise<AudioEngine | null> | null = null;
let resolveAudioInit: ((eng: AudioEngine | null) => void) | null = null;

export function beginAudioInitBarrier(): (eng: AudioEngine | null) => void {
  if (!audioInitPromise) audioInitPromise = new Promise<AudioEngine | null>((r) => { resolveAudioInit = r; });
  return (eng: AudioEngine | null) => {
    resolveAudioInit?.(eng);
    resolveAudioInit = null;
    audioInitPromise = null;
  };
}

export function getAudioInitPromise(): Promise<AudioEngine | null> | null {
  return audioInitPromise;
}

export function setAudioEngine(engine: AudioEngine | null): void {
  audioEngine = engine;
}

export function setInputManager(manager: InputManager | null): void {
  inputManager = manager;
}

export function getAudioEngine(): AudioEngine | null {
  return audioEngine;
}

export function getInputManager(): InputManager | null {
  return inputManager;
}

export {
  masterVolumeNode,
  masterVocalInputNode,
  masterBusWorkletManager,
  masterEQNode as masterEQ,
  masterEQNode,
  masterCompressorNode as masterCompressor,
  masterCompressorNode,
  masterPostLimiterTap,
  masterMeterNode,
  masterLeftMeterNode,
  masterRightMeterNode,
  masterReverbVolumeNode,
  reverbNode,
  distortionNode,
  masterDistortionVolumeNode,
  reverbBusReceive,
  distortionBusReceive,
  metroChannel,
  channels,
  meters,
  reverbSends,
  distortionSends,
  trackInputs,
  busInputs,
  busChannels,
  busMeters,
  busReverbSendVca,
  busDistoSendVca,
  activeNativeOscillators,
  playNativeMetroClick,
  playNativeVoiceSynth,
  stopAllNativeOscillators
};
