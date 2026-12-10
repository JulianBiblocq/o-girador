/**
 * vocalPsolaWorkletTypes.ts
 * Contrats de messages et structures pures partagés entre `VocalPsolaWorkletManager`,
 * `vocalPsolaEngineProcessor.ts` et le rendu Offline Bounce (zéro DOM, zéro Tone).
 */

export const MAX_VOCAL_WORKLET_VOICES = 12;
export const VOCAL_WORKLET_RENDER_QUANTUM = 128;

export type VocalTempoCurveType = 'immediate' | 'ramp' | 'bezier';

export interface VocalTempoHorizonSegment {
  startFrame: number;
  endFrame: number;
  startAbsBeats: number;
  beatsSpan: number;
  startBpm: number;
  endBpm: number;
  curve: VocalTempoCurveType;
  curveStartRatio?: number;
  isMidMeasureSplit?: boolean;
  measureIdx?: number;
  seqId?: number;
}

export interface LoadVocalAssetMessage {
  type: 'LOAD_ASSET';
  assetKey: string;
  sampleRate: number;
  pcm: Float32Array;
  epochs: Float32Array;
  epochPeriods: Float32Array;
  epochVoiced?: Uint8Array;
  protectedSpanStarts: Int32Array;
  protectedSpanEnds: Int32Array;
  isPolyphonic?: boolean;
}

export interface EvictVocalAssetMessage {
  type: 'EVICT_ASSET';
  assetKey: string;
}

export interface SetVocalTempoHorizonMessage {
  type: 'SET_TEMPO_HORIZON';
  segments: VocalTempoHorizonSegment[];
}

export interface TriggerVocalVoiceMessage {
  type: 'TRIGGER_VOICE';
  voiceId: number;
  trackId: number;
  outputBusIndex: 0 | 1;
  assetKey: string;
  targetT1AbsBeats: number;
  recordedBpm: number;
  t1OffsetSec: number;
  trimStartSec: number;
  trimEndSec: number;
  gainLinear: number;
  pitchRatio?: number;
  timeShiftFrames?: number;
}

export interface StopVocalVoiceMessage {
  type: 'STOP_VOICE';
  voiceId: number;
  stopAtFrame?: number;
}

export interface StopVocalTrackVoicesMessage {
  type: 'STOP_TRACK_VOICES';
  trackId: number;
}

export interface StopAllVocalVoicesMessage {
  type: 'STOP_ALL_VOICES';
}

export type VocalWorkletInboundMessage =
  | LoadVocalAssetMessage
  | EvictVocalAssetMessage
  | SetVocalTempoHorizonMessage
  | TriggerVocalVoiceMessage
  | StopVocalVoiceMessage
  | StopVocalTrackVoicesMessage
  | StopAllVocalVoicesMessage;

export interface VocalVoiceFinishedMessage {
  type: 'VOICE_FINISHED';
  voiceId: number;
  trackId: number;
}

export type VocalWorkletOutboundMessage = VocalVoiceFinishedMessage;
