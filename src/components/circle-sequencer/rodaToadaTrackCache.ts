/**
 * rodaToadaTrackCache.ts — Cache O(1) 3-slots (`curr | next | prev`) des syllabes et rubans `Toada` (< 120 L).
 */
import { InstrumentConfig, Pattern } from '../../types';
import { extractVoiceSteps, VoiceStepData } from './voiceStepExtraction';
import { buildVoiceBlocks, VoiceBlock } from './voiceBlockHelpers';

export interface CachedToadaGeometry {
  puxSteps: VoiceStepData[];
  coroSteps: VoiceStepData[];
  puxBlocks: VoiceBlock[];
  coroBlocks: VoiceBlock[];
}

interface ToadaCacheEntry {
  effectiveStepCount: number;
  hasSeparateVoiceTracks: boolean;
  puxPattern: Pattern | null;
  coroPattern: Pattern | null;
  nextPuxPattern: Pattern | null;
  nextCoroPattern: Pattern | null;
  prevPuxPattern: Pattern | null;
  prevCoroPattern: Pattern | null;
  activePattern: Pattern | null;
  instId: string;
  puxPlayingSteps: any;
  coroPlayingSteps: any;
  activePlayingSteps: any;
  soloPlayId: number | null | undefined;
  inTailWindow: boolean;
  stepsInFirstBeat: number;
  stepsInLastBeat: number;
  result: CachedToadaGeometry;
}

type ToadaSlotTuple = [ToadaCacheEntry | null, ToadaCacheEntry | null, ToadaCacheEntry | null];
const toadaCacheByTrack = new Map<number, ToadaSlotTuple>();

export function clearRodaToadaTrackCache(): void {
  toadaCacheByTrack.clear();
}

export function resolveCachedToadaStepsAndBlocks(params: {
  slotIdx?: 0 | 1 | 2;
  trackId: number;
  effectiveStepCount: number;
  hasSeparateVoiceTracks: boolean;
  puxPattern: Pattern | null;
  coroPattern: Pattern | null;
  nextPuxPattern: Pattern | null;
  nextCoroPattern: Pattern | null;
  prevPuxPattern: Pattern | null;
  prevCoroPattern: Pattern | null;
  activePattern: Pattern | null;
  currentInst: InstrumentConfig;
  puxPlayingSteps: any;
  coroPlayingSteps: any;
  activePlayingSteps: any;
  soloPlayId: number | null | undefined;
  currentStep: number;
  stepsInFirstBeat: number;
  stepsInLastBeat: number;
}): CachedToadaGeometry {
  const { slotIdx = 0, trackId, effectiveStepCount, currentStep } = params;
  const tailWindow = Math.max(1, params.stepsInFirstBeat);
  const inTailWindow = currentStep >= 0 && currentStep < tailWindow && (params.soloPlayId === undefined || params.soloPlayId === null);
  let slots = toadaCacheByTrack.get(trackId);
  if (!slots) {
    if (toadaCacheByTrack.size > 16) toadaCacheByTrack.clear();
    slots = [null, null, null];
    toadaCacheByTrack.set(trackId, slots);
  }
  const prev = slots[slotIdx];

  if (
    prev &&
    prev.effectiveStepCount === effectiveStepCount &&
    prev.hasSeparateVoiceTracks === params.hasSeparateVoiceTracks &&
    prev.puxPattern === params.puxPattern &&
    prev.coroPattern === params.coroPattern &&
    prev.nextPuxPattern === params.nextPuxPattern &&
    prev.nextCoroPattern === params.nextCoroPattern &&
    prev.prevPuxPattern === params.prevPuxPattern &&
    prev.prevCoroPattern === params.prevCoroPattern &&
    prev.activePattern === params.activePattern &&
    prev.instId === params.currentInst.id &&
    prev.puxPlayingSteps === params.puxPlayingSteps &&
    prev.coroPlayingSteps === params.coroPlayingSteps &&
    prev.activePlayingSteps === params.activePlayingSteps &&
    prev.soloPlayId === params.soloPlayId &&
    prev.inTailWindow === inTailWindow &&
    prev.stepsInFirstBeat === params.stepsInFirstBeat &&
    prev.stepsInLastBeat === params.stepsInLastBeat
  ) {
    return prev.result;
  }

  const { puxSteps, coroSteps } = extractVoiceSteps(
    effectiveStepCount, params.hasSeparateVoiceTracks, params.puxPattern, params.coroPattern,
    params.nextPuxPattern, params.nextCoroPattern, params.activePattern as any, params.currentInst,
    params.puxPlayingSteps, params.coroPlayingSteps, params.activePlayingSteps, params.soloPlayId,
    params.prevPuxPattern, params.prevCoroPattern, currentStep, params.stepsInFirstBeat, params.stepsInLastBeat
  );
  const result: CachedToadaGeometry = {
    puxSteps, coroSteps,
    puxBlocks: buildVoiceBlocks(puxSteps, effectiveStepCount),
    coroBlocks: buildVoiceBlocks(coroSteps, effectiveStepCount),
  };
  slots[slotIdx] = {
    effectiveStepCount, hasSeparateVoiceTracks: params.hasSeparateVoiceTracks,
    puxPattern: params.puxPattern, coroPattern: params.coroPattern,
    nextPuxPattern: params.nextPuxPattern, nextCoroPattern: params.nextCoroPattern,
    prevPuxPattern: params.prevPuxPattern, prevCoroPattern: params.prevCoroPattern,
    activePattern: params.activePattern, instId: params.currentInst.id,
    puxPlayingSteps: params.puxPlayingSteps, coroPlayingSteps: params.coroPlayingSteps,
    activePlayingSteps: params.activePlayingSteps, soloPlayId: params.soloPlayId,
    inTailWindow, stepsInFirstBeat: params.stepsInFirstBeat, stepsInLastBeat: params.stepsInLastBeat,
    result,
  };
  return result;
}
