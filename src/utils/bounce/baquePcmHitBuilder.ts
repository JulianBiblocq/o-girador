/**
 * baquePcmHitBuilder.ts — Construction des événements `PcmHitEvent` (enveloppe 3 phases,
 * velocity-tone) et planification du Snare Buzz sympathique (< 85 lignes utiles).
 */
import { computeEffectiveDecayNorm } from '../../audio/engine/engineExecuteStroke';
import { EngineRoundRobin } from '../../audio/engine/engineRoundRobin';
import { computeEnginePeakGain, computeProgressiveDecayEnvelope } from '../../audio/engine/engineStrokePlayback';
import { EngineTuning } from '../../audio/engine/engineTuning';
import { EngineVirtualStrokes } from '../../audio/engine/engineVirtualStrokes';
import {
  computeSympathyAirDelaySec,
  computeSympathyStrokeBaseGain,
  hasNearbySnareStrokeInWindow,
  isSympathyTriggeringAlfaiaHit,
  type SympathySnareCandidate,
} from '../../audio/groove/snareSympathyPlanner';
import {
  computeAlfaiaHighBpmDecayNorm,
  computeVelocityToneCutoffHz,
} from '../../audio/groove/strokeHumanizationDsp';
import type { BarulhoLookaheadPoint } from '../../audio/barulho/barulhoRampPlanner';
import type { InstrumentAudioConfig, StrokeMapping } from '../../data/audioConfig';
import { decodeSampleForOffline } from '../baqueBounceStrokeScheduler';
import { audioBufferToPcmView, type PcmHitEvent, type PcmSampleView } from './baquePcmTypes';

export function buildPcmHitEvent(params: {
  seq: number;
  sr: number;
  trackId: number;
  instId: string;
  strokeSymbol: string;
  playerIdx: number;
  sample: PcmSampleView;
  pitchRate: number;
  triggerSec: number;
  velocity: number;
  stepDecayNorm: number;
  trackDecay: number | undefined;
  measureBpm: number | undefined;
  totalDurationSec: number;
  strokeBaseGain: number;
  isStudioCalibrated: boolean;
  forceShort80ms: boolean;
  gainL: number;
  gainR: number;
  skipVoiceGuard?: boolean;
}): PcmHitEvent | null {
  const t = Math.max(0, params.triggerSec);
  if (t >= params.totalDurationSec - 0.001) return null;
  const adjVel = params.velocity > 3.0 ? params.velocity / 100 : params.velocity;
  const peakGain = computeEnginePeakGain(adjVel, params.strokeBaseGain, params.isStudioCalibrated, false);
  if (peakGain <= 0.0001) return null;

  const effectiveRate = Math.max(0.25, params.pitchRate);
  const realWorldDur = (params.sample.length / params.sample.sampleRate) / effectiveRate;
  const adaptedDecay = computeAlfaiaHighBpmDecayNorm(params.instId, params.trackDecay, params.measureBpm);
  const env = computeProgressiveDecayEnvelope(
    realWorldDur,
    computeEffectiveDecayNorm(params.stepDecayNorm, adaptedDecay, false),
    params.forceShort80ms
  );
  const holdEnd = t + env.holdSec;
  const releaseEnd = env.isFullBuffer ? t + realWorldDur : holdEnd + env.releaseSec;
  const expectedEnd = Math.min(params.totalDurationSec, env.isFullBuffer ? releaseEnd : releaseEnd + 0.01);
  if (expectedEnd <= t) return null;

  return {
    kind: 'hit',
    seq: params.seq,
    startFrame: Math.round(t * params.sr),
    trackId: params.trackId,
    instId: params.instId,
    strokeSymbol: params.strokeSymbol,
    playerIdx: params.playerIdx,
    sample: params.sample,
    playbackRate: effectiveRate,
    peakGain,
    gainL: params.gainL,
    gainR: params.gainR,
    holdSec: env.holdSec,
    releaseSec: env.releaseSec,
    isFullBuffer: env.isFullBuffer,
    expectedEndSec: expectedEnd - t,
    velocityToneHz: computeVelocityToneCutoffHz(adjVel),
    skipVoiceGuard: params.skipVoiceGuard,
  };
}

export async function planOfflinePcmSympathyHit(params: {
  decodeCtx: BaseAudioContext;
  sr: number;
  seq: number;
  alfaiaTrackId: number;
  alfaiaInstId: string;
  strokeSymbol: string;
  stepVol: number;
  stepSeed: number;
  triggerSec: number;
  totalDurationSec: number;
  breathingAmount: number;
  snareCandidate: SympathySnareCandidate | null;
  lastBuzzTimeSecRef: { value: number };
  lookaheadPoints: readonly BarulhoLookaheadPoint[];
  allTracks: readonly any[];
  configMap: Map<string, InstrumentAudioConfig>;
  strokesMaps: Map<string, Map<string, StrokeMapping>>;
  sampleCache: Map<string, AudioBuffer>;
  offlineRR: EngineRoundRobin;
  baqueIdSet: Set<number>;
}): Promise<PcmHitEvent | null> {
  const { snareCandidate, breathingAmount, alfaiaInstId, strokeSymbol, stepVol, triggerSec } = params;
  if (!snareCandidate || breathingAmount <= 0) return null;
  if (!isSympathyTriggeringAlfaiaHit(alfaiaInstId, strokeSymbol, stepVol)) return null;
  if (Math.abs(triggerSec - params.lastBuzzTimeSecRef.value) <= 0.020) return null;

  const snareTrack = snareCandidate.track;
  if (!params.baqueIdSet.has(snareTrack.id)) return null;
  if (hasNearbySnareStrokeInWindow(params.lookaheadPoints, snareTrack.id, triggerSec, 0.020)) return null;

  const ghostStroke = EngineVirtualStrokes.resolveStroke(params.strokesMaps, snareCandidate.instId, 'e');
  const snareCfg = params.configMap.get(snareCandidate.instId);
  if (!ghostStroke || !ghostStroke.files.length || !snareCfg) return null;

  const buzzSec = Math.max(0, triggerSec + computeSympathyAirDelaySec(params.alfaiaTrackId, params.stepSeed));
  const filePath = params.offlineRR.selectFile(snareCandidate.instId, ghostStroke, buzzSec, snareTrack.id);
  const buf = await decodeSampleForOffline(params.decodeCtx, filePath, params.sampleCache);
  if (!buf) return null;

  const { velocity: symVel, baseGain } = computeSympathyStrokeBaseGain(stepVol, breathingAmount);
  if (baseGain <= 0.00001) return null;
  params.lastBuzzTimeSecRef.value = triggerSec;
  const pitch = EngineTuning.calculatePitch(snareCandidate.instId, snareCfg, snareTrack as any, undefined, params.allTracks as any, 0);

  return buildPcmHitEvent({
    seq: params.seq,
    sr: params.sr,
    trackId: snareTrack.id,
    instId: snareCandidate.instId,
    strokeSymbol: 'e',
    playerIdx: 0,
    sample: audioBufferToPcmView(buf),
    pitchRate: pitch,
    triggerSec: buzzSec,
    velocity: symVel,
    stepDecayNorm: 1.0,
    trackDecay: snareTrack.trackDecay,
    measureBpm: undefined,
    totalDurationSec: params.totalDurationSec,
    strokeBaseGain: baseGain * (ghostStroke.baseGain ?? 1.0),
    isStudioCalibrated: Boolean(snareCfg.calibratedStudioBank),
    forceShort80ms: true,
    gainL: 1.0,
    gainR: 1.0,
    skipVoiceGuard: true,
  });
}
