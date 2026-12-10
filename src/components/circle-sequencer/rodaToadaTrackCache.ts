/**
 * rodaToadaTrackCache.ts — Cache O(1) 3-slots (`curr | next | prev`) des syllabes et rubans `Toada`.
 * Intègre `puxStepOffset`, `coroStepOffset` et les frontières multi-mesures pour éliminer tout faux cache-hit.
 */
import { InstrumentConfig, Pattern } from '../../types';
import { useSequencerStore } from '../../stores/useSequencerStore';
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
  stepsInFirstBeat: number;
  stepsInLastBeat: number;
  puxStepOffset: number;
  coroStepOffset: number;
  nextPuxIsBlockStart: boolean;
  nextCoroIsBlockStart: boolean;
  prevPuxIsBlockEnd: boolean;
  prevCoroIsBlockEnd: boolean;
  vocalTransposeSteps: number;
  troupeKey: string;
  packTranspositionSemitones: number;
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
  puxStepOffset?: number;
  coroStepOffset?: number;
  nextPuxIsBlockStart?: boolean;
  nextCoroIsBlockStart?: boolean;
  prevPuxIsBlockEnd?: boolean;
  prevCoroIsBlockEnd?: boolean;
}): CachedToadaGeometry {
  const { slotIdx = 0, trackId, effectiveStepCount, currentStep } = params;
  const puxStepOffset = params.puxStepOffset ?? 0;
  const coroStepOffset = params.coroStepOffset ?? 0;
  const nextPuxIsBlockStart = params.nextPuxIsBlockStart ?? Boolean(params.nextPuxPattern);
  const nextCoroIsBlockStart = params.nextCoroIsBlockStart ?? Boolean(params.nextCoroPattern);
  const prevPuxIsBlockEnd = params.prevPuxIsBlockEnd ?? Boolean(params.prevPuxPattern);
  const prevCoroIsBlockEnd = params.prevCoroIsBlockEnd ?? Boolean(params.prevCoroPattern);
  const seqState = useSequencerStore.getState();
  const vocalTransposeSteps = seqState.vocalTransposeSteps ?? 0;
  const troupeKey = seqState.metadata?.troupeKey || '';
  const packTranspositionSemitones = Number(seqState.metadata?.packTranspositionSemitones ?? 0);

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
    prev.stepsInFirstBeat === params.stepsInFirstBeat &&
    prev.stepsInLastBeat === params.stepsInLastBeat &&
    prev.puxStepOffset === puxStepOffset &&
    prev.coroStepOffset === coroStepOffset &&
    prev.nextPuxIsBlockStart === nextPuxIsBlockStart &&
    prev.nextCoroIsBlockStart === nextCoroIsBlockStart &&
    prev.prevPuxIsBlockEnd === prevPuxIsBlockEnd &&
    prev.prevCoroIsBlockEnd === prevCoroIsBlockEnd &&
    prev.vocalTransposeSteps === vocalTransposeSteps &&
    prev.troupeKey === troupeKey &&
    prev.packTranspositionSemitones === packTranspositionSemitones
  ) {
    return prev.result;
  }

  const { puxSteps, coroSteps } = extractVoiceSteps(
    effectiveStepCount,
    params.hasSeparateVoiceTracks,
    params.puxPattern,
    params.coroPattern,
    params.nextPuxPattern,
    params.nextCoroPattern,
    params.activePattern as any,
    params.currentInst,
    params.puxPlayingSteps,
    params.coroPlayingSteps,
    params.activePlayingSteps,
    params.soloPlayId,
    params.prevPuxPattern,
    params.prevCoroPattern,
    currentStep,
    params.stepsInFirstBeat,
    params.stepsInLastBeat,
    {
      puxStepOffset,
      coroStepOffset,
      nextPuxIsBlockStart,
      nextCoroIsBlockStart,
      prevPuxIsBlockEnd,
      prevCoroIsBlockEnd,
      vocalTransposeSteps,
      troupeKey: troupeKey || undefined,
      packTranspositionSemitones,
    }
  );
  const result: CachedToadaGeometry = {
    puxSteps,
    coroSteps,
    puxBlocks: buildVoiceBlocks(puxSteps, effectiveStepCount),
    coroBlocks: buildVoiceBlocks(coroSteps, effectiveStepCount),
  };
  slots[slotIdx] = {
    effectiveStepCount,
    hasSeparateVoiceTracks: params.hasSeparateVoiceTracks,
    puxPattern: params.puxPattern,
    coroPattern: params.coroPattern,
    nextPuxPattern: params.nextPuxPattern,
    nextCoroPattern: params.nextCoroPattern,
    prevPuxPattern: params.prevPuxPattern,
    prevCoroPattern: params.prevCoroPattern,
    activePattern: params.activePattern,
    instId: params.currentInst.id,
    puxPlayingSteps: params.puxPlayingSteps,
    coroPlayingSteps: params.coroPlayingSteps,
    activePlayingSteps: params.activePlayingSteps,
    soloPlayId: params.soloPlayId,
    stepsInFirstBeat: params.stepsInFirstBeat,
    stepsInLastBeat: params.stepsInLastBeat,
    puxStepOffset,
    coroStepOffset,
    nextPuxIsBlockStart,
    nextCoroIsBlockStart,
    prevPuxIsBlockEnd,
    prevCoroIsBlockEnd,
    vocalTransposeSteps,
    troupeKey,
    packTranspositionSemitones,
    result,
  };
  return result;
}
