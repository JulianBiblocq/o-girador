/**
 * baquePcmStrokeResolver.ts — Résolution d'un événement de frappe ou Barulho d'escouade
 * pour `baquePcmEventPlanner.ts` (< 120 lignes utiles).
 */
import type { ApitoPlannedCutEvent } from '../../audio/barulho/apitoBreathCutPlanner';
import {
  type BarulhoLookaheadPoint,
  DEFAULT_BARULHO_FADEIN_SEC,
  findBarulhoLookaheadIndex,
  packBarulhoOriginCoord,
  resolveSoftBarulhoRampSpec,
} from '../../audio/barulho/barulhoRampPlanner';
import { EngineRoundRobin } from '../../audio/engine/engineRoundRobin';
import { computeEnginePeakGain } from '../../audio/engine/engineStrokePlayback';
import { EngineTuning } from '../../audio/engine/engineTuning';
import { TUNEABLE_INSTRUMENTS } from '../../audio/engine/engineTypes';
import { EngineVirtualStrokes } from '../../audio/engine/engineVirtualStrokes';
import { computeLivePlayerVelocityBreathing } from '../../audio/groove/strokeHumanizationDsp';
import { computeBarulhoPartnerEntrySpreadSec } from '../../audio/spatial/sectionBarulhoPhaseHelper';
import {
  computeDeterministicStrokeJitterSec,
  type SectionSpatialProfile,
} from '../../audio/spatial/sectionSpatialAcoustics';
import { COMPOSITE_RIM_LAYER_VELOCITY_SCALE } from '../../audio/worklet/horizon/workletCompositeStrokeHelper';
import type { InstrumentAudioConfig, StrokeMapping } from '../../data/audioConfig';
import { PendingStudioInstrumentId, STUDIO_BANK_ENABLED } from '../../universes/maracatu/instruments/studioBankRegistry';
import { decodeSampleForOffline } from '../baqueBounceStrokeScheduler';
import { buildPcmHitEvent } from './baquePcmHitBuilder';
import { audioBufferToPcmView, bakeBarulhoPcmView, type PcmTrackEvent } from './baquePcmTypes';

export function pushTrackPcmEvent(map: Map<number, PcmTrackEvent[]>, trackId: number, evt: PcmTrackEvent | null): void {
  if (!evt) return;
  let list = map.get(trackId);
  if (!list) {
    list = [];
    map.set(trackId, list);
  }
  list.push(evt);
}

/** Planifie les événements PCM d'un coup Barulho (`B` / `b`) ou d'une frappe d'escouade (+ rim). */
export async function resolveAndPushStrokeEvents(params: {
  eventsByTrack: Map<number, PcmTrackEvent[]>;
  decodeCtx: BaseAudioContext;
  sr: number;
  totalDur: number;
  tr: any;
  rawTracks: any[];
  instId: string;
  instCfg: InstrumentAudioConfig;
  strokesMaps: Map<string, Map<string, StrokeMapping>>;
  stroke: StrokeMapping;
  strokeSymbol: string;
  forceShort80ms: boolean;
  spatial: SectionSpatialProfile;
  synthCount: number;
  squadIdx: number[];
  firstBuf: AudioBuffer;
  sampleCache: Map<string, AudioBuffer>;
  offlineRR: EngineRoundRobin;
  lookahead: readonly BarulhoLookaheadPoint[];
  apitoCuts: readonly ApitoPlannedCutEvent[];
  chorusAmount: number;
  mIdx: number;
  circleStepIdx: number;
  isSecond: boolean;
  isBeatHead: boolean;
  partnerRank: number;
  measureBpm: number | undefined;
  triggerSec: number;
  stepVol: number;
  packed: number;
  seqRef: { value: number };
}): Promise<void> {
  const {
    eventsByTrack, decodeCtx, sr, totalDur, tr, rawTracks, instId, instCfg, strokesMaps, stroke,
    strokeSymbol, forceShort80ms, spatial, synthCount, squadIdx, firstBuf, sampleCache, offlineRR,
    lookahead, apitoCuts, chorusAmount, mIdx, circleStepIdx, isSecond, isBeatHead, partnerRank,
    measureBpm, triggerSec, stepVol, packed, seqRef,
  } = params;

  const isCalibrated = Boolean(instCfg?.calibratedStudioBank);
  const basePitch = EngineTuning.calculatePitch(instId, instCfg, tr as any, undefined, rawTracks as any, chorusAmount);
  const stepSeed = mIdx * 64 + circleStepIdx * 2 + (isSecond ? 1 : 0);

  if (stroke.isBarulho) {
    const coord = packBarulhoOriginCoord(mIdx, circleStepIdx, isSecond);
    const softSym: 'B' | 'b' = strokeSymbol === 'b' || (instId === 'apito' && strokeSymbol === 'l') ? 'b' : 'B';
    const baked = bakeBarulhoPcmView(audioBufferToPcmView(firstBuf), instId);
    for (let k = 0; k < synthCount; k++) {
      const pSpec = spatial.isNeutralSolo ? undefined : spatial.players[k];
      const spread = pSpec
        ? pSpec.baseDelaySec + computeBarulhoPartnerEntrySpreadSec(k, synthCount)
        : (softSym === 'B' && partnerRank > 0 ? computeBarulhoPartnerEntrySpreadSec(partnerRank, partnerRank + 1) : 0);
      const trigK = Math.max(0, triggerSec + spread);
      if (trigK >= totalDur - 0.001) continue;
      const adjVel = stepVol > 3 ? stepVol / 100 : stepVol;
      const ptIdx = softSym === 'b' ? findBarulhoLookaheadIndex(lookahead, tr.id, trigK, strokeSymbol) : -1;
      const spec = ptIdx >= 0 ? resolveSoftBarulhoRampSpec(lookahead, ptIdx) : { rampSec: DEFAULT_BARULHO_FADEIN_SEC, targetVelocity: adjVel };
      const targetGain = computeEnginePeakGain(softSym === 'b' ? spec.targetVelocity : adjVel, stroke.baseGain ?? 1.0, isCalibrated, false);
      pushTrackPcmEvent(eventsByTrack, tr.id, {
        kind: 'barulho_spawn', seq: seqRef.value++, startFrame: Math.round(trigK * sr), trackId: tr.id, instId,
        symbol: softSym, playerIdx: k, partnerRank: softSym === 'B' ? partnerRank : 0, baked,
        playbackRate: TUNEABLE_INSTRUMENTS.has(instId) ? basePitch * (pSpec?.pitchMul ?? 1.0) : 1.0,
        targetGain, gainL: pSpec ? pSpec.gainL : 1, gainR: pSpec ? pSpec.gainR : 1, originCoord: coord, rampSec: spec.rampSec,
      });
      if (instId === 'apito') {
        const cut = apitoCuts.find((c) => c.trackId === tr.id && c.fadeStartSec > trigK + 0.002 && c.fadeStartSec < totalDur - 0.001);
        if (cut) {
          pushTrackPcmEvent(eventsByTrack, tr.id, { kind: 'barulho_control', seq: seqRef.value++, startFrame: Math.round(cut.fadeStartSec * sr), trackId: tr.id, symbol: '/', rampSec: cut.fadeDurationSec });
        }
      }
    }
    return;
  }

  const isLegRuf = strokeSymbol === 'r' && !STUDIO_BANK_ENABLED[instId as PendingStudioInstrumentId];
  const headNuance = isLegRuf ? 0.985 : (stroke.compositeRimSymbol && strokeSymbol === 'a' ? 0.992 : 1.0);
  const finalStepVol = isLegRuf ? stepVol * 0.88 : stepVol;
  const decayNorm = ((packed >>> 2) & 0x7F) / 100;
  const rimStroke = stroke.compositeRimSymbol ? EngineVirtualStrokes.resolveStroke(strokesMaps, instId, stroke.compositeRimSymbol) : null;
  const rimIdx = rimStroke ? offlineRR.selectSquadFileIndices(instId, rimStroke, triggerSec, synthCount, tr.id) : null;

  for (let k = 0; k < synthCount; k++) {
    const fileK = stroke.files[squadIdx[k] ?? squadIdx[0]] || stroke.files[0];
    const bufK = k === 0 ? firstBuf : (await decodeSampleForOffline(decodeCtx, fileK, sampleCache) || firstBuf);
    const pSpec = spatial.isNeutralSolo ? undefined : spatial.players[k];
    const jitter = pSpec ? computeDeterministicStrokeJitterSec(tr.id, k, stepSeed, synthCount, instId) : 0;
    const trigK = Math.max(0, triggerSec + (pSpec ? pSpec.baseDelaySec + jitter : 0));
    const pitchMul = pSpec?.pitchMul ?? 1.0;
    const velK = computeLivePlayerVelocityBreathing(finalStepVol, mIdx + 1, tr.id, k, stepSeed, Boolean(isBeatHead));
    const gainL = pSpec ? pSpec.gainL : 1, gainR = pSpec ? pSpec.gainR : 1;

    pushTrackPcmEvent(eventsByTrack, tr.id, buildPcmHitEvent({
      seq: seqRef.value++, sr, trackId: tr.id, instId, strokeSymbol, playerIdx: k, sample: audioBufferToPcmView(bufK),
      pitchRate: basePitch * headNuance * pitchMul, triggerSec: trigK, velocity: velK, stepDecayNorm: decayNorm,
      trackDecay: tr.trackDecay, measureBpm, totalDurationSec: totalDur, strokeBaseGain: stroke.baseGain ?? 1.0,
      isStudioCalibrated: isCalibrated, forceShort80ms, gainL, gainR,
    }));
    if (rimStroke && rimIdx) {
      const rimBuf = await decodeSampleForOffline(decodeCtx, rimStroke.files[rimIdx[k] ?? rimIdx[0]] || rimStroke.files[0], sampleCache);
      if (rimBuf) {
        pushTrackPcmEvent(eventsByTrack, tr.id, buildPcmHitEvent({
          seq: seqRef.value++, sr, trackId: tr.id, instId, strokeSymbol: rimStroke.symbol, playerIdx: k, sample: audioBufferToPcmView(rimBuf),
          pitchRate: basePitch * pitchMul, triggerSec: trigK, velocity: velK * COMPOSITE_RIM_LAYER_VELOCITY_SCALE, stepDecayNorm: decayNorm,
          trackDecay: tr.trackDecay, measureBpm, totalDurationSec: totalDur, strokeBaseGain: rimStroke.baseGain ?? 1.0,
          isStudioCalibrated: isCalibrated, forceShort80ms: false, gainL, gainR,
        }));
      }
    }
  }
}
