/**
 * offlineVocalToadaRenderer.ts — Rendu hors-ligne des pistes vocales Toada (Puxador / Coro / Synthé) (< 138 lignes).
 */
import { BUTTERWORTH_Q, resolveLowCutTargetHz } from '../../audio/effects/lowCutTarget';
import { computeEffectiveAuxSendLinearGain } from '../../audio/effects/postBusSendRouter';
import { VocalRehydration } from '../../audio/vocal/vocalRehydration';
import { VocalTimingCalculator } from '../../audio/vocal/vocalTimingCalculator';
import { instrumentsConfig } from '../../data';
import { isSamplePlaybackAllowed, isVocalSamplePattern } from '../../hooks/audio-sync/vocalSampleHelpers';
import { useAudioStore } from '../../stores/useAudioStore';
import { getEffectiveMuteState, getEffectiveVolume, isToadaBus, useSequencerStore } from '../../stores/useSequencerStore';
import { resolveEffectiveVocalTransposeDelta } from '../vocal/vocalNoteProjection';
import { applyMonoCompatiblePan } from '../audio/monoCompatiblePan';
import { multiplyPolarity } from '../audio/polarityGain';
import { CONSOLE_HEADROOM_GAIN, faderPositionToDb, faderPositionToGain } from '../audioMath';
import { isAutomationBypassed } from '../automationBypassHelper';
import { hasActiveTrackAutomation } from '../automationDetectHelper';
import type { BaqueCycleTimingResult } from '../baqueBounceTiming';
import { getBeatsPerMeasure } from '../measureHelpers';
import { resolveVocalPhraseInfo } from '../vocalPhraseBlock';
import { throwIfBounceAborted } from '../bounceAbortController';
import { type BounceProgressCallback, maybeYieldTimeSlice, nowPerfMs } from './offlineProgressHelper';
import { createOfflineVocalBounceCache } from './offlineVocalPhraseCache';
import { countOfflineVocalSamplePhrases } from './offlineVocalSliceWindow';
import { buildOfflineVocalTempoHorizon, renderOfflineElasticVocalPhrase } from './offlineVocalElasticRenderer';
import { scheduleOfflineVocalSynthForMeasure } from './offlineVocalSynthRenderer';
import { connectCoroHaasIfNeeded, resolveOfflinePatternVocalBuffer } from './offlineVocalTrackStrip';

export async function scheduleOfflineVocalTracks(params: {
  fxCtx: OfflineAudioContext; allTracks: any[]; unrolledTracks: any[]; timing: BaqueCycleTimingResult;
  unrolledBpms: number[]; unrolledBpmTransitions?: ('immediate' | 'ramp' | 'bezier')[];
  unrolledTimeSigs: string[]; voxTarget: AudioNode; revSendTarget: AudioNode;
  distSendTarget: AudioNode; globalSwing: any; vocalTransposeSteps: number; disableEq: boolean;
  disableFx: boolean; globalBypass: any; referencePitchHz?: number; ignoreGlobalPitch?: boolean;
  onProgress?: BounceProgressCallback; signal?: AbortSignal;
}): Promise<void> {
  const {
    fxCtx, allTracks, unrolledTracks, timing, unrolledBpms, unrolledBpmTransitions, unrolledTimeSigs, voxTarget,
    revSendTarget, distSendTarget, globalSwing, vocalTransposeSteps, disableEq, disableFx, globalBypass,
    referencePitchHz, ignoreGlobalPitch, onProgress, signal,
  } = params;

  throwIfBounceAborted(signal);
  const voiceTracks = unrolledTracks.filter((t) => {
    if (t.isBusFolder || t.isLinkFolder || t.id === 999901 || String(t.id) === '999901') return false;
    const inst = instrumentsConfig[t.instrumentIdx];
    return Boolean(inst && inst.type === 'voice' && !getEffectiveMuteState(allTracks, t.id));
  });
  if (voiceTracks.length === 0) return;

  try { await VocalRehydration.rehydrateVocalBuffers(allTracks); } catch { /* ignore */ }
  throwIfBounceAborted(signal);
  const audioState = useAudioStore.getState(), vocalMode = audioState.vocalMode || 'audio';
  const allowSamples = isSamplePlaybackAllowed(vocalMode), presetId = audioState.vocalPreset || 'guide';
  const toadaBus = allTracks.find((b) => isToadaBus(b));
  const compiledHorizon = buildOfflineVocalTempoHorizon(timing, unrolledBpms, unrolledBpmTransitions, fxCtx.sampleRate);
  const sliceRef = { value: nowPerfMs() };
  const totalVocalPhrases = countOfflineVocalSamplePhrases(voiceTracks, unrolledTimeSigs, timing.totalMeasures, allowSamples);
  let renderedPhraseIdx = 0;
  if (totalVocalPhrases > 0) {
    onProgress?.(47, `Synthèse vocale studio (0 / ${totalVocalPhrases})...`, `Síntese vocal estúdio (0 / ${totalVocalPhrases})...`);
  }
  const bounceCache = createOfflineVocalBounceCache();

  try {
    for (const track of voiceTracks) {
    const isCoro = instrumentsConfig[track.instrumentIdx]?.id === 'coro';
    const parents = toadaBus && String(toadaBus.id) !== String(track.id) ? [toadaBus] : [];
    const input = fxCtx.createGain(); input.gain.value = CONSOLE_HEADROOM_GAIN * multiplyPolarity(track, ...parents);
    const lowCut = fxCtx.createBiquadFilter(); lowCut.type = 'highpass'; lowCut.Q.value = BUTTERWORTH_Q; lowCut.frequency.value = resolveLowCutTargetHz(track, disableEq);
    const eq = track.eqBands;
    const eqL = fxCtx.createBiquadFilter(); eqL.type = 'lowshelf'; eqL.frequency.value = eq?.low?.f ?? 100; eqL.gain.value = disableEq ? 0 : (eq?.low?.g ?? 0);
    const eqM = fxCtx.createBiquadFilter(); eqM.type = 'peaking'; eqM.frequency.value = eq?.mid?.f ?? 1000; eqM.Q.value = eq?.mid?.q === 'narrow' ? 2.5 : BUTTERWORTH_Q; eqM.gain.value = disableEq ? 0 : (eq?.mid?.g ?? 0);
    const eqH = fxCtx.createBiquadFilter(); eqH.type = 'highshelf'; eqH.frequency.value = eq?.high?.f ?? 8000; eqH.gain.value = disableEq ? 0 : (eq?.high?.g ?? 0);

    const { acousticPan, panCompensationDb } = applyMonoCompatiblePan(track.panVal ?? track.pan ?? 0);
    const panner = fxCtx.createStereoPanner(); panner.pan.value = acousticPan;
    const effDb = faderPositionToDb(getEffectiveVolume(allTracks, track.id));
    const fader = fxCtx.createGain();
    fader.gain.value = Number.isFinite(effDb) && effDb > -90 ? Math.pow(10, Math.min(12, effDb + panCompensationDb) / 20) : 0;

    if (!isAutomationBypassed(track, 'volume', globalBypass) && hasActiveTrackAutomation(track, 'volume') && track.measureVols?.length) {
      const busScale = (track.volumeVal ?? 75) > 0 ? faderPositionToGain(getEffectiveVolume(allTracks, track.id)) / Math.max(0.0001, faderPositionToGain(track.volumeVal ?? 75)) : 1;
      for (let m = 0; m < timing.totalMeasures; m++) {
        const db = faderPositionToDb(track.measureVols[m] ?? (track.volumeVal ?? 75));
        fader.gain.setValueAtTime(Number.isFinite(db) && db > -90 ? Math.pow(10, Math.min(12, db + panCompensationDb) / 20) * busScale : 0, timing.measureStartsSec[m]);
      }
    }

    input.connect(lowCut); lowCut.connect(eqL); eqL.connect(eqM); eqM.connect(eqH); eqH.connect(panner); panner.connect(fader); fader.connect(voxTarget);
    if (!disableFx) {
      const revG = computeEffectiveAuxSendLinearGain(allTracks, track.id, 'reverb', false);
      if (revG > 1e-6) { const rs = fxCtx.createGain(); rs.gain.value = revG; input.connect(rs); rs.connect(revSendTarget); }
      const distG = computeEffectiveAuxSendLinearGain(allTracks, track.id, 'distortion', false);
      if (distG > 1e-6) { const ds = fxCtx.createGain(); ds.gain.value = distG; input.connect(ds); ds.connect(distSendTarget); }
    }

    for (let m = 0; m < timing.totalMeasures; m++) {
      await maybeYieldTimeSlice(sliceRef, 32, signal);
      const ptn = track.patterns?.find((p: any) => p.measureAssignments?.[m]);
      if (!ptn) continue;
      const sig = unrolledTimeSigs[m] || '4/4', curBpm = unrolledBpms[m] || timing.bpm;
      const phrase = resolveVocalPhraseInfo({ pattern: ptn, measureIdx: m, beatsPerMeasure: getBeatsPerMeasure(sig), isSolo: false, soloMeasureCounter: 0 });
      const rawBuf = allowSamples && isVocalSamplePattern(ptn) ? await resolveOfflinePatternVocalBuffer(fxCtx, track.id, ptn) : undefined;
      throwIfBounceAborted(signal);

      if (rawBuf && phrase.isBlockStart) {
        const clip = ptn.vocalClip;
        const packTr = Number(ptn.packTranspositionSemitones ?? clip?.packTranspositionSemitones ?? 0);
        const targetTr = Math.round(Number((ptn as any).vocalTransposeSteps ?? vocalTransposeSteps ?? 0) + Math.round(track.tuning ?? 0));
        const deltaSemitones = targetTr - Math.round(packTr);
        const tCalc = VocalTimingCalculator.calculateTiming({
          clip, ptnRef: ptn, voiceTrack: track, effectiveBpm: curBpm, measureStartTime: timing.measureStartsSec[m], sequencerStore: { bpm: curBpm, measureBpms: unrolledBpms, globalSwing },
        });
        const rendered = await renderOfflineElasticVocalPhrase({
          ctx: fxCtx, patternKey: `${track.id}_${ptn.id}`, rawBuffer: rawBuf, pattern: ptn, measureIdx: m,
          timing, compiledHorizon, deltaSemitones, nudgeMs: tCalc.nudgeMs, balancoOffsetSec: tCalc.balancoOffset,
          isPolyphonic: isCoro, cache: bounceCache, signal,
        });
        if (rendered) {
          const src = fxCtx.createBufferSource(); src.buffer = rendered.buffer;
          connectCoroHaasIfNeeded(fxCtx, src, input, isCoro, disableFx);
          src.start(rendered.startSec);
        }
        if (totalVocalPhrases > 0) {
          renderedPhraseIdx = Math.min(totalVocalPhrases, renderedPhraseIdx + 1);
          const pct = Math.round(47 + (15 * renderedPhraseIdx) / totalVocalPhrases);
          onProgress?.(pct, `Synthèse vocale studio (${renderedPhraseIdx} / ${totalVocalPhrases})...`, `Síntese vocal estúdio (${renderedPhraseIdx} / ${totalVocalPhrases})...`);
        }
      }
      if (vocalMode === 'synth' || vocalMode === 'both' || !rawBuf) {
        const seqMeta = useSequencerStore.getState().metadata;
        const synthDelta = resolveEffectiveVocalTransposeDelta(
          ptn,
          track,
          Number((ptn as any).vocalTransposeSteps ?? vocalTransposeSteps ?? 0),
          seqMeta
        );
        scheduleOfflineVocalSynthForMeasure({
          ctx: fxCtx, dest: input, track, pattern: ptn, measureIdx: m, timing, timeSig: sig,
          bpm: curBpm, globalSwing, presetId, referencePitchHz, ignoreGlobalPitch,
          transposeDelta: synthDelta, targetKeyHint: seqMeta?.troupeKey,
        });
      }
    }
  }
  } finally {
    bounceCache.clear();
  }
}
