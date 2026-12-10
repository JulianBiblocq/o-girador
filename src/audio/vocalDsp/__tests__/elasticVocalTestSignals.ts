/**
 * elasticVocalTestSignals.ts
 * Générateurs de signaux vocaux synthétiques, analyseurs acoustiques (F0, énergie HF/LF)
 * et pilotes de rendu kernel/Worklet pour la suite `elasticVocalWorkletAndAnchors.test.ts`.
 */
import assert from 'node:assert/strict';
import { VocalPsolaEngineProcessor } from '../../worklet/vocalPsolaEngineProcessor';
import type { VocalTempoHorizonSegment } from '../../worklet/vocalPsolaWorkletTypes';
import { createElasticPsolaVoiceState, renderElasticTdPsolaFrames } from '../elasticTdPsolaKernel';
import { buildElasticVocalAssetAsync, type ElasticVocalAsset } from '../elasticVocalAssetBuilder';

/**
 * Génère une voyelle synthétique réaliste à `f0Hz` avec H2 dominant H1 de `+12 dB` (`ampH2 = 4 * ampH1`).
 */
export function makeH2DominantVowelSignal(
  sampleRate: number,
  durationSec: number,
  f0Hz = 220
): Float32Array {
  const len = Math.max(1, Math.round(sampleRate * durationSec));
  const out = new Float32Array(len);
  const w1 = (2 * Math.PI * f0Hz) / sampleRate;
  const w2 = 2 * w1;
  const w3 = 3 * w1;
  for (let i = 0; i < len; i++) {
    const raw = 0.14 * Math.sin(w1 * i) + 0.56 * Math.sin(w2 * i) + 0.12 * Math.sin(w3 * i);
    out[i] = raw;
  }
  return out;
}

/**
 * Génère un signal composite `[pré-voyelle/silence 0..0.120s] + [consonne HF 0.120..0.200s] + [voyelle 220Hz 0.200..durationSec]`.
 */
export function makeConsonantPlusVowelSignal(
  sampleRate: number,
  durationSec = 1.2,
  f0Hz = 220
): Float32Array {
  const len = Math.max(1, Math.round(sampleRate * durationSec));
  const out = new Float32Array(len);
  const consStart = Math.round(0.12 * sampleRate);
  const consEnd = Math.round(0.20 * sampleRate);

  for (let i = 0; i < len; i++) {
    if (i < consStart) {
      out[i] = 0.18 * Math.sin((2 * Math.PI * f0Hz * i) / sampleRate);
    } else if (i < consEnd) {
      // Consonne non voisée riche en hautes fréquences (> 3 kHz)
      const hf =
        Math.sin((2 * Math.PI * 3300 * i) / sampleRate) +
        0.8 * Math.sin((2 * Math.PI * 4700 * i) / sampleRate) +
        0.6 * Math.sin((2 * Math.PI * 6100 * i) / sampleRate);
      out[i] = 0.28 * hf;
    } else {
      const k = i - consEnd;
      out[i] =
        0.14 * Math.sin((2 * Math.PI * f0Hz * k) / sampleRate) +
        0.56 * Math.sin((2 * Math.PI * 2 * f0Hz * k) / sampleRate);
    }
  }
  return out;
}

/**
 * Estime la fréquence fondamentale F0 par autocorrélation normalisée sur un segment stationnaire.
 */
export function estimateF0ByAutocorrelation(
  pcm: Float32Array,
  sampleRate: number,
  startSec: number,
  endSec: number,
  minHz = 90,
  maxHz = 500
): number {
  const s0 = Math.max(0, Math.round(startSec * sampleRate));
  const s1 = Math.min(pcm.length, Math.round(endSec * sampleRate));
  const minLag = Math.max(8, Math.floor(sampleRate / maxHz));
  const maxLag = Math.min(Math.floor((s1 - s0) / 2), Math.ceil(sampleRate / minHz));
  if (maxLag <= minLag) return 0;

  let bestLag = minLag;
  let bestNcc = -Infinity;
  const nccs = new Float64Array(maxLag + 2);

  for (let lag = minLag; lag <= maxLag; lag++) {
    let dot = 0;
    let e1 = 0;
    let e2 = 0;
    const win = s1 - s0 - lag;
    for (let i = 0; i < win; i++) {
      const a = pcm[s0 + i];
      const b = pcm[s0 + i + lag];
      dot += a * b;
      e1 += a * a;
      e2 += b * b;
    }
    const ncc = e1 * e2 > 1e-12 ? dot / Math.sqrt(e1 * e2) : 0;
    nccs[lag] = ncc;
    if (ncc > bestNcc) {
      bestNcc = ncc;
      bestLag = lag;
    }
  }

  // Choix du premier pic local atteignant >= 95 % du maximum global (évite la confusion sous-harmonique 2*T0)
  const threshold = bestNcc * 0.95;
  for (let lag = minLag + 1; lag < maxLag; lag++) {
    if (nccs[lag] >= threshold && nccs[lag] >= nccs[lag - 1] && nccs[lag] >= nccs[lag + 1]) {
      bestLag = lag;
      break;
    }
  }

  let refinedLag = bestLag;
  if (bestLag > minLag && bestLag < maxLag) {
    const ym1 = nccs[bestLag - 1];
    const y0 = nccs[bestLag];
    const yp1 = nccs[bestLag + 1];
    const denom = ym1 - 2 * y0 + yp1;
    if (Math.abs(denom) > 1e-9) {
      refinedLag += Math.max(-0.5, Math.min(0.5, (0.5 * (ym1 - yp1)) / denom));
    }
  }
  return sampleRate / refinedLag;
}

/**
 * Détecte la plage `[startSec, endSec]` de la tête consonantique haute-fréquence dans le signal rendu.
 */
export function measureHighFreqConsonantSpanSec(
  pcm: Float32Array,
  sampleRate: number,
  winMs = 1
): { startSec: number; endSec: number } {
  const winLen = Math.max(8, Math.round((winMs / 1000) * sampleRate));
  const numWins = Math.floor(pcm.length / winLen);
  const hfEnergies = new Float64Array(numWins);
  let maxHf = 0;

  for (let w = 0; w < numWins; w++) {
    const base = w * winLen;
    let diffSq = 0;
    for (let i = 1; i < winLen; i++) {
      const d = pcm[base + i] - pcm[base + i - 1];
      diffSq += d * d;
    }
    const rmsHf = Math.sqrt(diffSq / Math.max(1, winLen - 1));
    hfEnergies[w] = rmsHf;
    if (rmsHf > maxHf) maxHf = rmsHf;
  }

  const thresh = maxHf * 0.48;
  let firstWin = -1;
  let lastWin = -1;
  for (let w = 0; w < numWins; w++) {
    if (hfEnergies[w] >= thresh) {
      if (firstWin < 0) firstWin = w;
      lastWin = w;
    }
  }
  return {
    startSec: (firstWin * winLen) / sampleRate,
    endSec: ((lastWin + 1) * winLen) / sampleRate,
  };
}

export function makeTestAudioBuffer(pcm: Float32Array, sampleRate: number): AudioBuffer {
  return {
    sampleRate,
    length: pcm.length,
    duration: pcm.length / sampleRate,
    numberOfChannels: 1,
    getChannelData: () => pcm,
    copyFromChannel: (dst: Float32Array, _c: number, start = 0) => dst.set(pcm.subarray(start, start + dst.length)),
    copyToChannel: (src: Float32Array, _c: number, start = 0) => pcm.set(src, start),
  } as unknown as AudioBuffer;
}

export function renderElasticKernelConstantBpm(
  asset: ElasticVocalAsset,
  sampleRate: number,
  recordedBpm: number,
  liveBpm: number,
  durationSec: number
): Float32Array {
  const totalFrames = Math.ceil(durationSec * sampleRate);
  const out = new Float32Array(totalFrames);
  const voice = createElasticPsolaVoiceState(
    { recordedBpm, t1OffsetSec: 0, trimStartSec: 0, trimEndSec: asset.durationSec },
    asset,
    sampleRate
  );
  const block = 128;
  const relBeats = new Float64Array(block);
  const liveBpms = new Float32Array(block);
  const scratch = new Float32Array(block);

  for (let pos = 0; pos < totalFrames && !voice.finished; pos += block) {
    const len = Math.min(block, totalFrames - pos);
    for (let i = 0; i < len; i++) {
      relBeats[i] = (((pos + i) / sampleRate) * liveBpm) / 60;
      liveBpms[i] = liveBpm;
    }
    scratch.fill(0);
    renderElasticTdPsolaFrames(voice, asset, scratch, relBeats, liveBpms, len, sampleRate, 1.0);
    out.set(scratch.subarray(0, len), pos);
  }
  return out;
}

export function createLoadedWorkletProcessor(
  asset: ElasticVocalAsset,
  sampleRate: number,
  horizon: VocalTempoHorizonSegment[]
): VocalPsolaEngineProcessor {
  const proc = new VocalPsolaEngineProcessor();
  const spanStarts = new Int32Array(asset.protectedSpans.map((s) => s.startSample));
  const spanEnds = new Int32Array(asset.protectedSpans.map((s) => s.endSample));
  proc.handleMessage(
    {
      type: 'LOAD_ASSET',
      assetKey: asset.assetKey,
      sampleRate: asset.sampleRate,
      pcm: asset.pcm,
      epochs: asset.epochs,
      epochPeriods: asset.epochPeriods,
      epochVoiced: asset.epochVoiced,
      protectedSpanStarts: spanStarts,
      protectedSpanEnds: spanEnds,
      isPolyphonic: asset.isPolyphonic,
    },
    sampleRate
  );
  proc.handleMessage({ type: 'SET_TEMPO_HORIZON', segments: horizon }, sampleRate);
  return proc;
}

/**
 * Valide le contrat WSOLA pur (`useWsolaBlend === 1`), `bakedSemitones` Signalsmith
 * et l'ancrage exact de `t1OffsetSec` (`0.00 ms` de dérive) sur un asset vocal.
 */
export async function assertPureWsolaBakedAndAnchorContract(
  asset: ElasticVocalAsset,
  rawPcm: Float32Array,
  sampleRate: number
): Promise<void> {
  assert.equal(asset.epochs.length, 0);
  assert.equal(asset.epochPeriods.length, 0);
  assert.equal(asset.bakedSemitones, 0);
  assert.equal(asset.pcm.length, rawPcm.length);

  const baked = await buildElasticVocalAssetAsync({
    assetKey: `${asset.assetKey}_plus2`,
    patternKey: asset.patternKey,
    rawPcm,
    sampleRate,
    deltaSemitones: 2,
  });
  assert.equal(baked.bakedSemitones, 2);
  assert.equal(baked.pcm.length, rawPcm.length);

  const t1OffsetSec = 0.25;
  const voice = createElasticPsolaVoiceState(
    { recordedBpm: 100, t1OffsetSec, trimStartSec: 0, trimEndSec: baked.durationSec },
    baked,
    sampleRate
  );
  renderElasticTdPsolaFrames(voice, baked, new Float32Array(1), new Float64Array([0]), new Float32Array([115]), 1, sampleRate);
  assert.equal(voice.useWsolaBlend, 1);
  assert.equal(voice.srcCursorSample, t1OffsetSec * sampleRate);
}
