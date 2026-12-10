/**
 * offlineVocalElasticRenderer.ts
 * Rendu hors-ligne des phrases vocales Toada :
 * - Transposition studio `Signalsmith Stretch` C++/WASM (`rate = 1.0`, `formantCompensation = true`,
 *   `tonalityHz = 7000`, `bakedSemitones = deltaSemitones`) -> `pitchRatio = 1.0` sans double-découpage.
 * - Asservissement temporel exact (`immediate`, `ramp`, `bezier`) par `elasticTdPsolaKernel.ts`
 *   (bypass `1:1` continu pur à tempo nominal).
 */
import {
  createElasticPsolaVoiceState,
  renderElasticTdPsolaFrames,
} from '../../audio/vocalDsp/elasticTdPsolaKernel';
import {
  buildElasticVocalAssetAsync,
  extractMonoPcmFromAudioBuffer,
} from '../../audio/vocalDsp/elasticVocalAssetBuilder';
import type { VocalTempoCurveType, VocalTempoHorizonSegment } from '../../audio/worklet/vocalPsolaWorkletTypes';
import {
  type CompiledVocalHorizonSegment,
  compileTempoHorizonSegments,
  evaluateTempoHorizonAtFrame,
  evaluateTempoHorizonInto,
} from '../../audio/worklet/vocalTempoHorizonMath';
import type { BaqueCycleTimingResult } from '../baqueBounceTiming';

const OFFLINE_BLOCK_FRAMES = 128;

/**
 * Construit et compile la table d'horizon temporel complète pour le rendu offline.
 */
export function buildOfflineVocalTempoHorizon(
  timing: BaqueCycleTimingResult,
  unrolledBpms: readonly number[],
  unrolledBpmTransitions: readonly string[] | undefined,
  sampleRate: number
): CompiledVocalHorizonSegment[] {
  const sr = Math.max(8000, sampleRate);
  const segs: VocalTempoHorizonSegment[] = [];
  let absBeats = 0;

  for (let m = 0; m < timing.totalMeasures; m++) {
    const startSec = timing.measureStartsSec[m] ?? 0;
    const durSec = Math.max(0.05, timing.measureDurationsSec[m] ?? 2);
    const startFrame = Math.round(startSec * sr);
    const endFrame = Math.max(startFrame + 1, Math.round((startSec + durSec) * sr));
    const beatsSpan = Math.max(1, (timing.measureTicks[m] || 96) / 24);
    const startBpm = Math.max(20, Number(unrolledBpms[m] ?? timing.bpm ?? 88));
    const rawTr = unrolledBpmTransitions?.[m];
    const curve: VocalTempoCurveType =
      (rawTr === 'ramp' || rawTr === 'bezier') && m + 1 < timing.totalMeasures ? rawTr : 'immediate';
    const endBpm =
      curve !== 'immediate'
        ? Math.max(20, Number(unrolledBpms[m + 1] ?? startBpm))
        : startBpm;

    segs.push({
      startFrame,
      endFrame,
      startAbsBeats: absBeats,
      beatsSpan,
      startBpm,
      endBpm,
      curve,
      curveStartRatio: 0,
      measureIdx: m,
      seqId: m,
    });
    absBeats += beatsSpan;
  }

  return compileTempoHorizonSegments(segs);
}

/**
 * Synthétise hors-ligne une phrase vocale sur toute sa durée (anacrouse + mesures + chute +1T)
 * en suivant exactement la trajectoire BPM / courbes `compiledHorizon`.
 */
export async function renderOfflineElasticVocalPhrase(params: {
  ctx: BaseAudioContext;
  patternKey: string;
  rawBuffer: AudioBuffer;
  pattern: any;
  measureIdx: number;
  timing: BaqueCycleTimingResult;
  compiledHorizon: readonly CompiledVocalHorizonSegment[];
  deltaSemitones: number;
  nudgeMs: number;
  balancoOffsetSec: number;
  isPolyphonic?: boolean;
}): Promise<{ buffer: AudioBuffer; startSec: number } | null> {
  const {
    ctx,
    patternKey,
    rawBuffer,
    pattern,
    measureIdx,
    timing,
    compiledHorizon,
    deltaSemitones,
    nudgeMs,
    balancoOffsetSec,
    isPolyphonic,
  } = params;

  const sr = ctx.sampleRate > 0 ? ctx.sampleRate : rawBuffer.sampleRate;
  const clip = pattern.vocalClip;
  const recBpm = Math.max(20, Number(clip?.recordedBpm || clip?.sampleBpm || clip?.baseBpm || pattern.vocalBaseBpm || timing.bpm || 88));
  const rawPcm = extractMonoPcmFromAudioBuffer(rawBuffer);
  const anchors = pattern.vocalSyllableAnchors ?? clip?.vocalSyllableAnchors;

  const asset = await buildElasticVocalAssetAsync({
    assetKey: `${patternKey}_offline_${Math.round(deltaSemitones * 100)}`,
    patternKey,
    rawPcm,
    sampleRate: rawBuffer.sampleRate,
    deltaSemitones,
    vocalSyllableAnchors: anchors,
    recordedBpm: recBpm,
    isPolyphonic: Boolean(isPolyphonic),
  });

  const trimStartSec = Math.max(0, Number(clip?.trimStartSec ?? 0));
  const rawEndSec = Number(clip?.trimEndSec ?? 0);
  const trimEndSec = rawEndSec > trimStartSec ? rawEndSec : asset.durationSec;
  const t1OffsetSec = clip?.t1OffsetSec !== undefined ? Number(clip.t1OffsetSec) : trimStartSec;

  const t1Frame = Math.round((timing.measureStartsSec[measureIdx] ?? 0) * sr);
  const targetT1AbsBeats = evaluateTempoHorizonAtFrame(compiledHorizon, t1Frame, sr).absBeats;
  const startBpmAtMeasure = evaluateTempoHorizonAtFrame(compiledHorizon, t1Frame, sr).liveBpm;
  const shiftSec = (nudgeMs / 1000) + balancoOffsetSec;
  const shiftFrames = Math.round(shiftSec * sr);

  const approxStartSec =
    (timing.measureStartsSec[measureIdx] ?? 0) +
    ((trimStartSec - t1OffsetSec) * (recBpm / Math.max(20, startBpmAtMeasure))) +
    shiftSec;
  const renderStartFrame = Math.max(0, Math.floor((approxStartSec - 0.15) * sr));
  const maxFrames = Math.max(OFFLINE_BLOCK_FRAMES, Math.ceil((Math.max(1, trimEndSec - trimStartSec) * 3.0 + 1.2) * sr));

  const clampedDelta = Math.max(-12, Math.min(12, Number.isFinite(deltaSemitones) ? deltaSemitones : 0));
  const residualSemitones = clampedDelta - Number(asset.bakedSemitones ?? 0);
  const pitchRatio = Math.abs(residualSemitones) < 0.01 ? 1.0 : Math.pow(2, residualSemitones / 12);
  const voice = createElasticPsolaVoiceState(
    { recordedBpm: recBpm, t1OffsetSec, trimStartSec, trimEndSec, isPolyphonic: Boolean(isPolyphonic), pitchRatio },
    asset,
    sr
  );
  const scratchOut = new Float32Array(OFFLINE_BLOCK_FRAMES);
  const relBeats = new Float64Array(OFFLINE_BLOCK_FRAMES);
  const liveBpms = new Float32Array(OFFLINE_BLOCK_FRAMES);
  const horizonScratch = { absBeats: 0, liveBpm: recBpm };
  const chunks: Float32Array[] = [];
  let totalFrames = 0;

  for (let offset = 0; offset < maxFrames && !voice.finished; offset += OFFLINE_BLOCK_FRAMES) {
    const blockStart = renderStartFrame + offset;
    for (let i = 0; i < OFFLINE_BLOCK_FRAMES; i++) {
      evaluateTempoHorizonInto(compiledHorizon, blockStart + i - shiftFrames, sr, horizonScratch);
      relBeats[i] = horizonScratch.absBeats - targetT1AbsBeats;
      liveBpms[i] = horizonScratch.liveBpm;
    }
    scratchOut.fill(0);
    renderElasticTdPsolaFrames(voice, asset, scratchOut, relBeats, liveBpms, OFFLINE_BLOCK_FRAMES, sr, 1.0);
    chunks.push(new Float32Array(scratchOut));
    totalFrames += OFFLINE_BLOCK_FRAMES;
  }

  if (totalFrames === 0) return null;
  const outBuf = ctx.createBuffer(1, totalFrames, sr);
  const ch0 = outBuf.getChannelData(0);
  let writePos = 0;
  for (let c = 0; c < chunks.length; c++) {
    ch0.set(chunks[c], writePos);
    writePos += chunks[c].length;
  }

  return { buffer: outBuf, startSec: renderStartFrame / sr };
}
