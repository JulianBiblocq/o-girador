// @ts-ignore
import { describe, expect, it, vi } from 'vitest';
import * as assetBuilder from '../../../audio/vocalDsp/elasticVocalAssetBuilder';
import * as psolaKernel from '../../../audio/vocalDsp/elasticTdPsolaKernel';
import { renderOfflineContextWithProgress } from '../offlineProgressHelper';
import {
  buildOfflineVocalTempoHorizon,
  renderOfflineElasticVocalPhrase,
} from '../offlineVocalElasticRenderer';
import { createOfflineVocalBounceCache } from '../offlineVocalPhraseCache';
import {
  buildDeterministicVocalSignal,
  buildUniformTiming,
  computeMagnitudeSpectrumNcc,
  computeRmsEnvelope,
  computeSequenceNcc,
  makeFakeAudioBuffer,
  makeFakeBaseCtx,
  SR,
} from './offlineVocalParityFixtures';

describe('offlineVocalTrimSliceParity — Parité acoustique Trim ± 250 ms & Cache 3 niveaux', () => {
  const rawBuffer = makeFakeAudioBuffer(buildDeterministicVocalSignal(30, SR), SR);
  const pattern = {
    id: 701,
    vocalClip: { recordedBpm: 100, trimStartSec: 12.0, trimEndSec: 14.5, t1OffsetSec: 12.25 },
  };
  const ctx = makeFakeBaseCtx(SR);
  const setup108 = buildUniformTiming(9, 108, SR);
  const horizon108 = buildOfflineVocalTempoHorizon(setup108.timing, setup108.unrolledBpms, undefined, SR);
  const setup100 = buildUniformTiming(9, 100, SR);
  const horizon100 = buildOfflineVocalTempoHorizon(setup100.timing, setup100.unrolledBpms, undefined, SR);

  it('garantit la parité bit-exacte à 0 demi-ton (0 sample de dérive, maxAbsDiff < 1e-6)', async () => {
    const sliced = await renderOfflineElasticVocalPhrase({
      ctx, patternKey: '1_701', rawBuffer, pattern, measureIdx: 1, timing: setup108.timing,
      compiledHorizon: horizon108, deltaSemitones: 0, nudgeMs: 0, balancoOffsetSec: 0,
    });
    const full = await renderOfflineElasticVocalPhrase({
      ctx, patternKey: '1_701', rawBuffer, pattern, measureIdx: 1, timing: setup108.timing,
      compiledHorizon: horizon108, deltaSemitones: 0, nudgeMs: 0, balancoOffsetSec: 0, disableTrimSlice: true,
    });

    expect(sliced).not.toBeNull();
    expect(full).not.toBeNull();
    expect(sliced!.startSec).toBe(full!.startSec);
    expect(sliced!.buffer.length).toBe(full!.buffer.length);

    const a = sliced!.buffer.getChannelData(0);
    const b = full!.buffer.getChannelData(0);
    let maxAbsDiff = 0;
    for (let i = 0; i < a.length; i++) {
      const diff = Math.abs(a[i] - b[i]);
      if (diff > maxAbsDiff) maxAbsDiff = diff;
    }
    expect(maxAbsDiff).toBeLessThan(1e-6);
  });

  it('garantit la parité acoustique à +2 demi-tons avec Signalsmith WASM (enveloppe lag 0 > 0.999 & spectre > 0.985)', async () => {
    const sliced = await renderOfflineElasticVocalPhrase({
      ctx, patternKey: '1_701', rawBuffer, pattern, measureIdx: 1, timing: setup100.timing,
      compiledHorizon: horizon100, deltaSemitones: 2, nudgeMs: 0, balancoOffsetSec: 0,
    });
    const full = await renderOfflineElasticVocalPhrase({
      ctx, patternKey: '1_701', rawBuffer, pattern, measureIdx: 1, timing: setup100.timing,
      compiledHorizon: horizon100, deltaSemitones: 2, nudgeMs: 0, balancoOffsetSec: 0, disableTrimSlice: true,
    });

    expect(sliced).not.toBeNull();
    expect(full).not.toBeNull();
    expect(sliced!.startSec).toBe(full!.startSec);
    expect(sliced!.buffer.length).toBe(full!.buffer.length);

    const a = sliced!.buffer.getChannelData(0);
    const b = full!.buffer.getChannelData(0);
    const envA = computeRmsEnvelope(a, 1024, 256);
    const envB = computeRmsEnvelope(b, 1024, 256);

    let bestLag = 0;
    let bestEnvNcc = -1;
    for (let lag = -8; lag <= 8; lag++) {
      const ncc = computeSequenceNcc(envA, envB, lag);
      if (ncc > bestEnvNcc) {
        bestEnvNcc = ncc;
        bestLag = lag;
      }
    }
    const envNccAtZero = computeSequenceNcc(envA, envB, 0);
    const magSpecNcc = computeMagnitudeSpectrumNcc(a, b, 2048, 2048, 200);

    expect(bestLag).toBe(0);
    expect(envNccAtZero).toBeGreaterThan(0.999);
    expect(magSpecNcc).toBeGreaterThan(0.985);
  }, 15000);

  it('mémoïse sur 8 répétitions au même BPM (1 seul extractMono, buildAsset et WSOLA) et émet le tick final', async () => {
    const extractSpy = vi.spyOn(assetBuilder, 'extractMonoPcmFromAudioBuffer');
    const buildSpy = vi.spyOn(assetBuilder, 'buildElasticVocalAssetAsync');
    const voiceSpy = vi.spyOn(psolaKernel, 'createElasticPsolaVoiceState');
    const cache = createOfflineVocalBounceCache();

    try {
      const results: Array<{ buffer: AudioBuffer; startSec: number }> = [];
      for (let m = 1; m <= 8; m++) {
        const res = await renderOfflineElasticVocalPhrase({
          ctx, patternKey: '1_701', rawBuffer, pattern, measureIdx: m, timing: setup108.timing,
          compiledHorizon: horizon108, deltaSemitones: 2, nudgeMs: 0, balancoOffsetSec: 0, cache,
        });
        expect(res).not.toBeNull();
        results.push(res!);
      }

      expect(extractSpy).toHaveBeenCalledTimes(1);
      expect(buildSpy).toHaveBeenCalledTimes(1);
      expect(voiceSpy).toHaveBeenCalledTimes(1);
      for (let i = 1; i < results.length; i++) {
        expect(results[i].buffer).toBe(results[0].buffer);
      }

      cache.clear();
      await renderOfflineElasticVocalPhrase({
        ctx, patternKey: '1_701', rawBuffer, pattern, measureIdx: 1, timing: setup108.timing,
        compiledHorizon: horizon108, deltaSemitones: 2, nudgeMs: 0, balancoOffsetSec: 0, cache,
      });
      expect(extractSpy).toHaveBeenCalledTimes(2);
      expect(buildSpy).toHaveBeenCalledTimes(2);
      expect(voiceSpy).toHaveBeenCalledTimes(2);
    } finally {
      cache.clear();
      extractSpy.mockRestore();
      buildSpy.mockRestore();
      voiceSpy.mockRestore();
    }

    let resolveCtx!: (b: any) => void;
    const fakeOfflineCtx: any = {
      currentTime: 82,
      startRendering: () => new Promise((res) => { resolveCtx = res; }),
    };
    const events: Array<{ pct: number; fr: string }> = [];
    const p = renderOfflineContextWithProgress({
      offlineCtx: fakeOfflineCtx, totalDurationSec: 269, pctStart: 22, pctEnd: 46,
      durationRatioStart: 0, durationRatioEnd: 0.75,
      onProgress: (pct, fr) => events.push({ pct, fr }),
    });
    resolveCtx({ length: 1 });
    await p;
    expect(events.at(-1)).toEqual({
      pct: 46,
      fr: 'Mixage audio du morceau (202 s / 269 s)...',
    });
  });
});
