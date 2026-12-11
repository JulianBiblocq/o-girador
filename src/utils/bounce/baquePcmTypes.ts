/**
 * baquePcmTypes.ts — Structures de données Zéro-DAG pour le mixeur PCM Float32Array
 * de la Passe 1 Batuque et pré-cuisson Barulho pure en Float32 (< 115 lignes utiles).
 */
import {
  type BarulhoLoopRegion,
  bakeBarulhoChannelPcm,
  resolveBarulhoLoopRegion,
} from '../../audio/barulho/barulhoLoopRegionAnalyzer';
import { getLoopRegistryVersion } from '../../audio/engine/barulhoLoopRegistry';

export interface PcmSampleView {
  ch0: Float32Array;
  ch1: Float32Array | null;
  sampleRate: number;
  length: number;
}

export interface PcmBakedBarulhoView {
  sample: PcmSampleView;
  region: BarulhoLoopRegion;
}

export interface PcmHitEvent {
  kind: 'hit';
  seq: number;
  startFrame: number;
  trackId: number;
  instId: string;
  strokeSymbol: string;
  playerIdx: number;
  sample: PcmSampleView;
  playbackRate: number;
  peakGain: number;
  gainL: number;
  gainR: number;
  holdSec: number;
  releaseSec: number;
  isFullBuffer: boolean;
  expectedEndSec: number;
  velocityToneHz: number;
  skipVoiceGuard?: boolean;
}

export interface PcmBarulhoSpawnEvent {
  kind: 'barulho_spawn';
  seq: number;
  startFrame: number;
  trackId: number;
  instId: string;
  symbol: 'B' | 'b';
  playerIdx: number;
  partnerRank: number;
  baked: PcmBakedBarulhoView;
  playbackRate: number;
  targetGain: number;
  gainL: number;
  gainR: number;
  originCoord: number;
  rampSec: number;
}

export interface PcmBarulhoControlEvent {
  kind: 'barulho_control';
  seq: number;
  startFrame: number;
  trackId: number;
  symbol: '/' | '.';
  rampSec: number;
}

export type PcmTrackEvent = PcmHitEvent | PcmBarulhoSpawnEvent | PcmBarulhoControlEvent;

export interface PcmActiveVoice {
  trackId: number;
  instId: string;
  strokeSymbol: string;
  playerIdx: number;
  startFrame: number;
  isBarulho: boolean;
  originCoord: number;
  sample: PcmSampleView;
  readPos: number;
  readStep: number;
  loopResume: number;
  loopWrap: number;
  gainL: number;
  gainR: number;
  elapsed: number;
  holdFrames: number;
  midRelFrames: number;
  relEndFrames: number;
  endFrames: number;
  isFullBuffer: boolean;
  peakGain: number;
  gain: number;
  linStep1: number;
  expMul: number;
  linStep2: number;
  rampFramesLeft: number;
  rampDelta: number;
  autoFreeAfterRamp: boolean;
  choking: boolean;
  chokeFramesLeft: number;
  chokeMul: number;
  chokeDelta: number;
  duckFramesLeft: number;
  duckMul: number;
  duckTarget: number;
  duckDelta: number;
  isDucked: boolean;
  velAlpha: number;
  velL: number;
  velR: number;
  lpActive: boolean;
  lpAlpha: number;
  lpMix: number;
  lpMixFramesLeft: number;
  lpMixDelta: number;
  lpL1: number;
  lpL2: number;
  lpR1: number;
  lpR2: number;
  finished: boolean;
}

const pcmViewCache = new WeakMap<AudioBuffer, PcmSampleView>();
const bakedPcmCache = new WeakMap<Float32Array, Map<string, { version: number; baked: PcmBakedBarulhoView }>>();

/** Convertit un AudioBuffer en vue Float32Array directe (mise en cache par référence). */
export function audioBufferToPcmView(buffer: AudioBuffer): PcmSampleView {
  const existing = pcmViewCache.get(buffer);
  if (existing) return existing;
  const ch0 = buffer.getChannelData(0);
  const ch1 = buffer.numberOfChannels > 1 ? buffer.getChannelData(1) : null;
  const view: PcmSampleView = { ch0, ch1, sampleRate: buffer.sampleRate > 0 ? buffer.sampleRate : 44100, length: buffer.length };
  pcmViewCache.set(buffer, view);
  return view;
}

/** Pré-cuit la boucle constant-power crossfade Barulho directement sur des Float32Array. */
export function bakeBarulhoPcmView(raw: PcmSampleView, pathOrInstId = ''): PcmBakedBarulhoView {
  const ver = getLoopRegistryVersion();
  let subMap = bakedPcmCache.get(raw.ch0);
  const existing = subMap?.get(pathOrInstId);
  if (existing && existing.version === ver) return existing.baked;

  const region = resolveBarulhoLoopRegion(raw.ch0, raw.sampleRate, pathOrInstId);
  const ch0 = bakeBarulhoChannelPcm(raw.ch0, region);
  const ch1 = raw.ch1 ? bakeBarulhoChannelPcm(raw.ch1, region) : null;
  const baked: PcmBakedBarulhoView = {
    sample: { ch0, ch1, sampleRate: raw.sampleRate, length: ch0.length },
    region,
  };
  if (!subMap) {
    subMap = new Map();
    bakedPcmCache.set(raw.ch0, subMap);
  }
  subMap.set(pathOrInstId, { version: ver, baked });
  return baked;
}
