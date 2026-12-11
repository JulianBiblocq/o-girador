/**
 * baquePcmEventPlanner.ts — Phase 1.A : pré-planification chronologique globale
 * des événements percussifs, Barulho et Snare Buzz par piste (< 115 lignes utiles).
 */
import { APITO_NATURAL_STOP_FADE_SEC, planApitoBreathCutsFromLookahead } from '../../audio/barulho/apitoBreathCutPlanner';
import {
  DEFAULT_BARULHO_DOT_STOP_SEC,
  DEFAULT_BARULHO_FADEOUT_SEC,
  findBarulhoLookaheadIndex,
  resolveSlashFadeOutRampSec,
} from '../../audio/barulho/barulhoRampPlanner';
import { EngineRoundRobin } from '../../audio/engine/engineRoundRobin';
import { ALFAIA_INSTRUMENTS } from '../../audio/engine/engineTypes';
import { EngineVirtualStrokes } from '../../audio/engine/engineVirtualStrokes';
import { computeSectionTemperamentMap } from '../../audio/groove/sectionTemperament';
import { resolveAudibleSympathySnareTrack } from '../../audio/groove/snareSympathyPlanner';
import { resolveTrackSectionSpatialProfile } from '../../audio/spatial/sectionSpatialAcoustics';
import { instrumentsConfig } from '../../data';
import { instrumentAudioConfigs } from '../../data/audioConfig';
import { resolveTrackFromPackedData } from '../../workers/compiler/compiledTrackIdResolver';
import { buildFlatSongSchedule } from '../../workers/compiler/flatScheduleBuilder';
import { isAutomationBypassed } from '../automationBypassHelper';
import { hasActiveTrackAutomation } from '../automationDetectHelper';
import { buildOfflineBounceLookaheadPoints } from '../baqueBounceBarulhoHelpers';
import { decodeSampleForOffline } from '../baqueBounceStrokeScheduler';
import { resolveBounceNoteTrigger } from '../baqueBounceTiming';
import { throwIfBounceAborted } from '../bounceAbortController';
import type { FullSongUnrolledTimeline } from './fullSongBounceTiming';
import { planOfflinePcmSympathyHit } from './baquePcmHitBuilder';
import { pushTrackPcmEvent, resolveAndPushStrokeEvents } from './baquePcmStrokeResolver';
import type { PcmTrackEvent } from './baquePcmTypes';
import { maybeYieldTimeSlice } from './offlineProgressHelper';

/** Planifie chronologiquement tous les événements PCM de Passe 1 puis trie par piste. */
export async function planOfflineBaquePcmEvents(params: {
  OfflineCtx: typeof OfflineAudioContext;
  rawTracks: any[];
  unrolledTracks: any[];
  baqueTracks: any[];
  timeline: FullSongUnrolledTimeline;
  globalSwing: any;
  chorusAmount: number;
  breathingAmount: number;
  isEcoMode: boolean;
  globalBypass: any;
  sliceRef: { value: number };
  signal?: AbortSignal;
}): Promise<Map<number, PcmTrackEvent[]>> {
  const {
    OfflineCtx, rawTracks, unrolledTracks, baqueTracks, timeline, globalSwing,
    chorusAmount, breathingAmount, isEcoMode, globalBypass, sliceRef, signal,
  } = params;

  const eventsByTrack = new Map<number, PcmTrackEvent[]>();
  const sr = timeline.timing.sampleRate;
  const totalDur = timeline.totalDurationSec;
  const baqueIdSet = new Set(baqueTracks.map((t) => t.id));
  const temperamentMap = computeSectionTemperamentMap(rawTracks);
  const schedule = buildFlatSongSchedule(unrolledTracks, timeline.timing.totalMeasures, timeline.unrolledTimeSigs, instrumentsConfig, null, null, false);
  const baseLookahead = buildOfflineBounceLookaheadPoints(schedule, unrolledTracks, baqueIdSet, timeline.timing, globalSwing, temperamentMap);
  const lookahead = [...baseLookahead];
  if (totalDur > 0.05) {
    for (let i = 0; i < baseLookahead.length; i++) {
      lookahead.push({ ...baseLookahead[i], timeSec: baseLookahead[i].timeSec + totalDur, seqId: (baseLookahead[i].seqId ?? 0) + 10000 });
    }
  }
  lookahead.sort((a, b) => a.timeSec - b.timeSec);
  const apitoCuts = planApitoBreathCutsFromLookahead(lookahead);

  const strokesMaps = EngineVirtualStrokes.buildStrokesMaps(instrumentAudioConfigs);
  const configMap = new Map(instrumentAudioConfigs.map((c) => [c.id, c]));
  const sampleCache = new Map<string, AudioBuffer>();
  const offlineRR = new EngineRoundRobin();
  const snareCandidate = resolveAudibleSympathySnareTrack(rawTracks, breathingAmount, null);
  const lastBuzzTimeSecRef = { value: -10 };
  const decodeCtx = new OfflineCtx(1, 1, sr);
  const seqRef = { value: 0 };

  try {
    for (let i = 0; i < schedule.length / 4; i++) {
      const absTick = schedule[i * 4], packed = schedule[i * 4 + 1], stepVol = schedule[i * 4 + 2], microPct = schedule[i * 4 + 3];
      const tr = resolveTrackFromPackedData(packed, unrolledTracks, schedule);
      const inst = tr ? instrumentsConfig[tr.instrumentIdx] : null;
      if (!tr || !inst || !baqueIdSet.has(tr.id)) continue;

      const strokeSymbol = String.fromCharCode((packed >>> 9) & 0x7F);
      const { mIdx, circleStepIdx, triggerSec, isBeatHead, partnerRank, measureBpm } = resolveBounceNoteTrigger(
        absTick, packed, microPct, tr, unrolledTracks, inst.id, timeline.timing, globalSwing, temperamentMap
      );

      if (strokeSymbol === '/' || strokeSymbol === '.') {
        const t = Math.max(0, triggerSec);
        if (t < totalDur - 0.001) {
          const ptIdx = strokeSymbol === '/' ? findBarulhoLookaheadIndex(lookahead, tr.id, t, '/') : -1;
          const rampSec = inst.id === 'apito'
            ? APITO_NATURAL_STOP_FADE_SEC
            : (strokeSymbol === '.' ? DEFAULT_BARULHO_DOT_STOP_SEC : (ptIdx >= 0 ? resolveSlashFadeOutRampSec(lookahead, ptIdx) : DEFAULT_BARULHO_FADEOUT_SEC));
          pushTrackPcmEvent(eventsByTrack, tr.id, { kind: 'barulho_control', seq: seqRef.value++, startFrame: Math.round(t * sr), trackId: tr.id, symbol: strokeSymbol, rampSec });
        }
        continue;
      }

      let stroke = EngineVirtualStrokes.resolveStroke(strokesMaps, inst.id, strokeSymbol);
      if (!stroke || !stroke.files.length) continue;
      const hasPanAuto = !isAutomationBypassed(tr, 'pan', globalBypass) && hasActiveTrackAutomation(tr, 'pan') && Boolean(tr.measurePans?.length);
      const spatial = resolveTrackSectionSpatialProfile(tr, inst.id, isEcoMode, hasPanAuto ? 0 : (tr.panVal ?? tr.pan ?? 0));
      const rawCount = spatial.isNeutralSolo ? 1 : spatial.synthesizedCount;
      let synthCount = stroke.isBarulho ? rawCount : Math.min(rawCount, Math.max(1, stroke.files.length));
      const instCfg = configMap.get(inst.id)!;
      let squadIdx = offlineRR.selectSquadFileIndices(inst.id, stroke, triggerSec, synthCount, tr.id);
      let firstBuf = await decodeSampleForOffline(decodeCtx, stroke.files[squadIdx[0]] || stroke.files[0], sampleCache);
      let forceShort80ms = false;
      if (!firstBuf && ALFAIA_INSTRUMENTS.has(inst.id) && (strokeSymbol === 'A' || strokeSymbol === 'a')) {
        const fbE = EngineVirtualStrokes.resolveStroke(strokesMaps, inst.id, 'e');
        if (fbE) {
          stroke = fbE; forceShort80ms = true;
          synthCount = Math.min(rawCount, Math.max(1, fbE.files.length));
          squadIdx = offlineRR.selectSquadFileIndices(inst.id, fbE, triggerSec, synthCount, tr.id);
          firstBuf = await decodeSampleForOffline(decodeCtx, fbE.files[squadIdx[0]] || fbE.files[0], sampleCache);
        }
      }
      if (!firstBuf) continue;

      const isSecond = (packed & 1) === 1;
      await resolveAndPushStrokeEvents({
        eventsByTrack, decodeCtx, sr, totalDur, tr, rawTracks, instId: inst.id, instCfg, strokesMaps,
        stroke, strokeSymbol, forceShort80ms, spatial, synthCount, squadIdx, firstBuf, sampleCache,
        offlineRR, lookahead, apitoCuts, chorusAmount, mIdx, circleStepIdx, isSecond, isBeatHead,
        partnerRank, measureBpm, triggerSec, stepVol, packed, seqRef,
      });

      if (!stroke.isBarulho) {
        const stepSeed = mIdx * 64 + circleStepIdx * 2 + (isSecond ? 1 : 0);
        const symHit = await planOfflinePcmSympathyHit({
          decodeCtx, sr, seq: seqRef.value++, alfaiaTrackId: tr.id, alfaiaInstId: inst.id, strokeSymbol, stepVol, stepSeed,
          triggerSec, totalDurationSec: totalDur, breathingAmount, snareCandidate, lastBuzzTimeSecRef,
          lookaheadPoints: lookahead, allTracks: rawTracks, configMap, strokesMaps, sampleCache, offlineRR, baqueIdSet,
        });
        if (symHit) pushTrackPcmEvent(eventsByTrack, symHit.trackId, symHit);
      }

      if ((i & 255) === 0) await maybeYieldTimeSlice(sliceRef, 32, signal);
    }

    throwIfBounceAborted(signal);
    eventsByTrack.forEach((list) => list.sort((a, b) => (a.startFrame - b.startFrame) || (a.seq - b.seq)));
    return eventsByTrack;
  } finally {
    sampleCache.clear();
  }
}
