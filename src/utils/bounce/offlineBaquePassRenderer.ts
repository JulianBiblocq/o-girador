/**
 * offlineBaquePassRenderer.ts — Passe 1 Offline : Percussions Studio, Stems de Bus compressés & Départs Aux (< 105 lignes).
 */
import { EngineRoundRobin } from '../../audio/engine/engineRoundRobin';
import { EngineVirtualStrokes } from '../../audio/engine/engineVirtualStrokes';
import { computeSectionTemperamentMap } from '../../audio/groove/sectionTemperament';
import { resolveAudibleSympathySnareTrack } from '../../audio/groove/snareSympathyPlanner';
import { instrumentsConfig } from '../../data';
import { instrumentAudioConfigs } from '../../data/audioConfig';
import { getEffectiveRodaBreathingAmount, useSequencerStore } from '../../stores/useSequencerStore';
import { resolveTrackFromPackedData } from '../../workers/compiler/compiledTrackIdResolver';
import { buildFlatSongSchedule } from '../../workers/compiler/flatScheduleBuilder';
import { OfflineBarulhoPhraseTracker } from '../baqueBounceBarulhoRenderer';
import { buildOfflineBounceLookaheadPoints } from '../baqueBounceBarulhoHelpers';
import { applyBusCompressorInPlace, applyBusInsertEqInPlace, sumBusStemWithPanInto } from '../baqueBounceBusInsertDsp';
import { planBounceBusStems, resolveBusStemReturn } from '../baqueBounceBusStems';
import { scheduleOfflineBounceStroke } from '../baqueBounceStrokeScheduler';
import { scheduleOfflineSnareSympathyIfEligible } from '../baqueBounceSympathyHelper';
import { resolveBounceNoteTrigger } from '../baqueBounceTiming';
import { buildOfflineTrackGraph } from '../baqueBounceTrackGraph';
import type { FullSongUnrolledTimeline } from './fullSongBounceTiming';
import { accumulateBusAuxSendsIntoBuffers, attachOfflineTrackAuxSends } from './offlineAuxSendsHelper';
import { maybeYieldTimeSlice, nowPerfMs, renderOfflineContextWithProgress, yieldBrowserFrame } from './offlineProgressHelper';

export interface OfflineBaquePassBuffers {
  instDryL: Float32Array;
  instDryR: Float32Array;
  revSendL: Float32Array;
  revSendR: Float32Array;
  distSendL: Float32Array;
  distSendR: Float32Array;
}

export async function renderOfflineBaquePass(params: {
  OfflineCtx: typeof OfflineAudioContext;
  rawTracks: any[];
  unrolledTracks: any[];
  baqueTracks: any[];
  timeline: FullSongUnrolledTimeline;
  globalSwing: any;
  chorusAmount: number;
  breathingAmount?: number;
  isEcoMode: boolean;
  disableEq: boolean;
  disableFx: boolean;
  globalBypass: any;
  onProgress?: (pct: number, fr: string, pt: string) => void;
}): Promise<OfflineBaquePassBuffers> {
  const { OfflineCtx, rawTracks, unrolledTracks, baqueTracks, timeline, globalSwing, chorusAmount, isEcoMode, disableEq, disableFx, globalBypass, onProgress } = params;
  const nSamples = timeline.totalSamples, sr = timeline.timing.sampleRate;
  const instDryL = new Float32Array(nSamples), instDryR = new Float32Array(nSamples);
  const revSendL = new Float32Array(nSamples), revSendR = new Float32Array(nSamples);
  const distSendL = new Float32Array(nSamples), distSendR = new Float32Array(nSamples);
  if (baqueTracks.length === 0) return { instDryL, instDryR, revSendL, revSendR, distSendL, distSendR };

  onProgress?.(20, 'Synthèse hors-ligne du Batuque Studio...', 'Síntese offline do Batuque Studio...');
  const temperamentMap = computeSectionTemperamentMap(rawTracks);
  const schedule = buildFlatSongSchedule(unrolledTracks, timeline.timing.totalMeasures, timeline.unrolledTimeSigs, instrumentsConfig, null, null, false);
  const baqueIdSet = new Set(baqueTracks.map((t) => t.id));
  const stemPlan = planBounceBusStems(rawTracks, baqueTracks, disableFx);
  const hasAuxCh = stemPlan.totalChannels + 4 <= 32 && !disableFx;
  const pass1Ch = hasAuxCh ? stemPlan.totalChannels + 4 : stemPlan.totalChannels;
  const pass1Ctx = new OfflineCtx(pass1Ch, nSamples, sr);
  const graph = buildOfflineTrackGraph(pass1Ctx, rawTracks, baqueTracks, timeline.timing, 0, stemPlan);

  if (hasAuxCh) {
    const auxMerger = pass1Ctx.createChannelMerger(pass1Ch); auxMerger.connect(pass1Ctx.destination);
    const makeAuxIn = (chOff: number) => {
      const g = pass1Ctx.createGain(); g.channelCount = 2; g.channelCountMode = 'explicit';
      const sp = pass1Ctx.createChannelSplitter(2); g.connect(sp);
      sp.connect(auxMerger, 0, chOff); sp.connect(auxMerger, 1, chOff + 1); return g;
    };
    attachOfflineTrackAuxSends(pass1Ctx, rawTracks, baqueTracks, graph.trackInputs, makeAuxIn(stemPlan.totalChannels), makeAuxIn(stemPlan.totalChannels + 2), timeline.timing, disableFx, globalBypass);
  }

  const strokesMaps = EngineVirtualStrokes.buildStrokesMaps(instrumentAudioConfigs);
  const configMap = new Map(instrumentAudioConfigs.map((c) => [c.id, c]));
  const sampleCache = new Map<string, AudioBuffer>(), offlineRR = new EngineRoundRobin();
  const lookaheadPts = buildOfflineBounceLookaheadPoints(schedule, unrolledTracks, baqueIdSet, timeline.timing, globalSwing, temperamentMap);
  const barulhoTracker = new OfflineBarulhoPhraseTracker(lookaheadPts, timeline.totalDurationSec);
  const breathingAmount = params.breathingAmount ?? getEffectiveRodaBreathingAmount(useSequencerStore.getState());
  const snareCandidate = resolveAudibleSympathySnareTrack(rawTracks, breathingAmount, null);
  const lastBuzzTimeSecRef = { value: -10 }, sliceRef = { value: nowPerfMs() };

  for (let i = 0; i < schedule.length / 4; i++) {
    const absTick = schedule[i * 4], packed = schedule[i * 4 + 1], stepVol = schedule[i * 4 + 2], microPct = schedule[i * 4 + 3];
    const tr = resolveTrackFromPackedData(packed, unrolledTracks, schedule), inst = tr ? instrumentsConfig[tr.instrumentIdx] : null;
    if (!tr || !inst || !baqueIdSet.has(tr.id)) continue;
    const strokeSymbol = String.fromCharCode((packed >>> 9) & 0x7F);
    const { mIdx, circleStepIdx, triggerSec, isBeatHead, partnerRank, measureBpm } = resolveBounceNoteTrigger(absTick, packed, microPct, tr, unrolledTracks, inst.id, timeline.timing, globalSwing, temperamentMap);
    await scheduleOfflineBounceStroke({
      offlineCtx: pass1Ctx, graph, track: tr, allTracks: rawTracks, chorusAmount, isEcoMode,
      globalAutomationBypass: globalBypass, instId: inst.id, instCfg: configMap.get(inst.id)!, strokesMaps,
      sampleCache, offlineRR, barulhoTracker, packed, strokeSymbol, mIdx, circleStepIdx, triggerSec, stepVol, totalDurationSec: timeline.totalDurationSec,
      isBeatHead, partnerRank, measureBpm,
    });
    await scheduleOfflineSnareSympathyIfEligible({
      offlineCtx: pass1Ctx, graph, alfaiaTrackId: tr.id, alfaiaInstId: inst.id, strokeSymbol, stepVol,
      stepSeed: mIdx * 64 + circleStepIdx * 2 + (packed & 1), triggerSec, totalDurationSec: timeline.totalDurationSec,
      breathingAmount, snareCandidate, lastBuzzTimeSecRef, lookaheadPoints: barulhoTracker.lookahead,
      allTracks: rawTracks, configMap, strokesMaps, sampleCache, offlineRR,
    });
    if ((i & 255) === 0) await maybeYieldTimeSlice(sliceRef, 30);
  }
  barulhoTracker.finalizeAll(timeline.totalDurationSec);

  await yieldBrowserFrame();
  const p1Out = await renderOfflineContextWithProgress({
    offlineCtx: pass1Ctx, totalDurationSec: timeline.totalDurationSec,
    pctStart: 25, pctEnd: 58, durationRatioStart: 0, durationRatioEnd: 0.75, onProgress,
  });
  sliceRef.value = nowPerfMs();
  if (hasAuxCh) {
    revSendL.set(p1Out.getChannelData(stemPlan.totalChannels)); revSendR.set(p1Out.getChannelData(stemPlan.totalChannels + 1));
    distSendL.set(p1Out.getChannelData(stemPlan.totalChannels + 2)); distSendR.set(p1Out.getChannelData(stemPlan.totalChannels + 3));
  }
  for (const busId of stemPlan.busOrder) {
    const s = stemPlan.stemIndexByBus.get(busId), bus = rawTracks.find((t) => String(t.id) === busId);
    if (s === undefined || !bus || 2 * s + 1 >= p1Out.numberOfChannels) continue;
    const bL = p1Out.getChannelData(2 * s), bR = p1Out.getChannelData(2 * s + 1);
    applyBusInsertEqInPlace(bL, bR, sr, bus, disableEq);
    applyBusCompressorInPlace(bL, bR, sr, bus, disableFx);
    accumulateBusAuxSendsIntoBuffers(bL, bR, bus, rawTracks, revSendL, revSendR, distSendL, distSendR, disableFx);
    const ret = resolveBusStemReturn(busId, rawTracks, stemPlan);
    if (ret.gain * ret.sign !== 0) sumBusStemWithPanInto(bL, bR, p1Out.getChannelData(2 * ret.targetStem), p1Out.getChannelData(2 * ret.targetStem + 1), ret.gain * ret.sign, bus.panVal ?? bus.pan);
    await maybeYieldTimeSlice(sliceRef, 30);
  }
  instDryL.set(p1Out.getChannelData(0)); instDryR.set(p1Out.getChannelData(1));
  return { instDryL, instDryR, revSendL, revSendR, distSendL, distSendR };
}
