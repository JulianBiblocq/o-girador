/**
 * offlineBaquePassRenderer.ts — Passe 1 Offline PCM directe (O(T), zéro DAG pass1Ctx) :
 * Percussions Studio, Sous-Bus Spectraux Roda, Stems de Bus compressés & Départs Aux (< 140 lignes utiles).
 */
import {
  isSpectralBreathingRole,
  solveRodaSpectralBreathing,
  type SpectralBreathingRole,
} from '../../audio/effects/rodaSpectralBreathingSolver';
import { instrumentsConfig } from '../../data';
import { getEffectiveRodaBreathingAmount, getEffectiveVolume, useSequencerStore } from '../../stores/useSequencerStore';
import { applyBusCompressorInPlace, applyBusInsertEqInPlace, sumBusStemWithPanInto } from '../baqueBounceBusInsertDsp';
import { type OfflineTrackRouting, planBounceBusStems, resolveBusStemReturn, resolveOfflineTrackRouting } from '../baqueBounceBusStems';
import { throwIfBounceAborted } from '../bounceAbortController';
import type { FullSongUnrolledTimeline } from './fullSongBounceTiming';
import { planOfflineBaquePcmEvents } from './baquePcmEventPlanner';
import { applyRodaSpectralSubBusInPlace, processPcmTrackStripIntoSubBus } from './baquePcmTrackStripDsp';
import { renderPcmTrackVoicesAsync } from './baquePcmVoiceSynth';
import { accumulateBusAuxSendsIntoBuffers } from './offlineAuxSendsHelper';
import { maybeYieldTimeSlice, nowPerfMs } from './offlineProgressHelper';

export interface OfflineBaquePassBuffers {
  instDryL: Float32Array;
  instDryR: Float32Array;
  revSendL: Float32Array;
  revSendR: Float32Array;
  distSendL: Float32Array;
  distSendR: Float32Array;
}

interface RoutedTrackEntry {
  track: any;
  instId: string;
  route: OfflineTrackRouting;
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
  signal?: AbortSignal;
}): Promise<OfflineBaquePassBuffers> {
  const {
    OfflineCtx, rawTracks, unrolledTracks, baqueTracks, timeline, globalSwing,
    chorusAmount, isEcoMode, disableEq, disableFx, globalBypass, onProgress, signal,
  } = params;

  throwIfBounceAborted(signal);
  const nSamples = timeline.totalSamples;
  const sr = timeline.timing.sampleRate;
  const instDryL = new Float32Array(nSamples), instDryR = new Float32Array(nSamples);
  const revSendL = new Float32Array(nSamples), revSendR = new Float32Array(nSamples);
  const distSendL = new Float32Array(nSamples), distSendR = new Float32Array(nSamples);
  if (baqueTracks.length === 0) return { instDryL, instDryR, revSendL, revSendR, distSendL, distSendR };

  onProgress?.(20, 'Synthèse hors-ligne du Batuque Studio...', 'Síntese offline do Batuque Studio...');
  const breathingAmount = params.breathingAmount ?? getEffectiveRodaBreathingAmount(useSequencerStore.getState());
  const sliceRef = { value: nowPerfMs() };
  const eventsByTrack = await planOfflineBaquePcmEvents({
    OfflineCtx, rawTracks, unrolledTracks, baqueTracks, timeline, globalSwing,
    chorusAmount, breathingAmount, isEcoMode, globalBypass, sliceRef, signal,
  });

  const stemPlan = planBounceBusStems(rawTracks, baqueTracks, disableFx);
  const spectralPlan = solveRodaSpectralBreathing(rawTracks, breathingAmount, disableEq);
  const byStemAndSubBus = new Map<number, Map<string, RoutedTrackEntry[]>>();

  for (const track of baqueTracks) {
    const instId = instrumentsConfig[track.instrumentIdx]?.id ?? '';
    const route = resolveOfflineTrackRouting(track, rawTracks, stemPlan);
    const subKey = isSpectralBreathingRole(instId) ? instId : '__direct';
    let subMap = byStemAndSubBus.get(route.stemIndex);
    if (!subMap) { subMap = new Map(); byStemAndSubBus.set(route.stemIndex, subMap); }
    let list = subMap.get(subKey);
    if (!list) { list = []; subMap.set(subKey, list); }
    list.push({ track, instId, route });
  }

  const stemL = new Float32Array(nSamples), stemR = new Float32Array(nSamples);
  const subBusL = new Float32Array(nSamples), subBusR = new Float32Array(nSamples);
  const trackL = new Float32Array(nSamples), trackR = new Float32Array(nSamples);
  const nestedParentBuffers = new Map<number, { L: Float32Array; R: Float32Array }>();

  const safeTotalSec = Math.max(1, Math.round(timeline.totalDurationSec));
  const totalTracks = Math.max(1, baqueTracks.length);
  let completedTracks = 0;
  let lastReportedPct = -1;
  const emitTrackRatio = (trackRatio: number) => {
    if (!onProgress || signal?.aborted) return;
    const ratio = Math.min(1, Math.max(0, (completedTracks + trackRatio) / totalTracks));
    const pct = Math.round(22 + 24 * ratio);
    if (pct === lastReportedPct) return;
    lastReportedPct = pct;
    const renderedSec = Math.min(safeTotalSec, Math.floor(0.75 * ratio * safeTotalSec));
    onProgress(pct, `Mixage audio du morceau (${renderedSec} s / ${safeTotalSec} s)...`, `Mixagem de áudio da música (${renderedSec} s / ${safeTotalSec} s)...`);
  };

  emitTrackRatio(0);
  const stemPassOrder: Array<{ stemIndex: number; busId: string | null }> = stemPlan.busOrder.map((busId) => ({
    stemIndex: stemPlan.stemIndexByBus.get(busId)!,
    busId,
  }));
  stemPassOrder.push({ stemIndex: 0, busId: null });

  try {
    for (const { stemIndex, busId } of stemPassOrder) {
      throwIfBounceAborted(signal);
      let dstL = stemIndex === 0 ? instDryL : stemL;
      let dstR = stemIndex === 0 ? instDryR : stemR;
      if (stemIndex > 0) {
        const pre = nestedParentBuffers.get(stemIndex);
        if (pre) { dstL.set(pre.L); dstR.set(pre.R); nestedParentBuffers.delete(stemIndex); }
        else { dstL.fill(0); dstR.fill(0); }
      }

      const subMap = byStemAndSubBus.get(stemIndex);
      if (subMap) {
        for (const [subKey, entries] of subMap.entries()) {
          subBusL.fill(0); subBusR.fill(0);
          for (const { track, route } of entries) {
            await renderPcmTrackVoicesAsync({
              events: eventsByTrack.get(track.id) || [], trackL, trackR, nSamples, sampleRate: sr,
              sliceRef, signal, onChunkProgress: emitTrackRatio,
            });
            processPcmTrackStripIntoSubBus({
              trackL, trackR, subBusL, subBusR, revSendL, revSendR, distSendL, distSendR,
              track, allTracks: rawTracks, route, timing: timeline.timing, sr, nSamples,
              disableEq, disableFx, globalBypass, effectiveVolumePos: getEffectiveVolume(rawTracks, track.id),
            });
            completedTracks++;
          }
          if (subKey !== '__direct') applyRodaSpectralSubBusInPlace(subBusL, subBusR, sr, spectralPlan[subKey as SpectralBreathingRole]);
          for (let i = 0; i < nSamples; i++) { dstL[i] += subBusL[i]; dstR[i] += subBusR[i]; }
        }
      }

      if (busId !== null) {
        const bus = rawTracks.find((t) => String(t.id) === busId);
        if (bus) {
          applyBusInsertEqInPlace(dstL, dstR, sr, bus, disableEq);
          applyBusCompressorInPlace(dstL, dstR, sr, bus, disableFx);
          accumulateBusAuxSendsIntoBuffers(dstL, dstR, bus, rawTracks, revSendL, revSendR, distSendL, distSendR, disableFx);
          const ret = resolveBusStemReturn(busId, rawTracks, stemPlan);
          if (ret.gain * ret.sign !== 0) {
            if (ret.targetStem === 0) {
              sumBusStemWithPanInto(dstL, dstR, instDryL, instDryR, ret.gain * ret.sign, bus.panVal ?? bus.pan);
            } else {
              let pBuf = nestedParentBuffers.get(ret.targetStem);
              if (!pBuf) { pBuf = { L: new Float32Array(nSamples), R: new Float32Array(nSamples) }; nestedParentBuffers.set(ret.targetStem, pBuf); }
              sumBusStemWithPanInto(dstL, dstR, pBuf.L, pBuf.R, ret.gain * ret.sign, bus.panVal ?? bus.pan);
            }
          }
        }
      }
      await maybeYieldTimeSlice(sliceRef, 32, signal);
    }

    if (!signal?.aborted) {
      const finalSec = Math.min(safeTotalSec, Math.round(0.75 * safeTotalSec));
      onProgress?.(46, `Mixage audio du morceau (${finalSec} s / ${safeTotalSec} s)...`, `Mixagem de áudio da música (${finalSec} s / ${safeTotalSec} s)...`);
    }
    return { instDryL, instDryR, revSendL, revSendR, distSendL, distSendR };
  } finally {
    nestedParentBuffers.clear();
  }
}
