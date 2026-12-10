/**
 * vocalPhaseVocoderPitchShift.test.ts
 * Suite Vitest de validation de la Passe T-A ter (`Signalsmith Stretch` C++/WASM MIT + zéro double-découpage) :
 * 1. Court-circuit `0 st` bit-exact, longueur exacte `out.length === rawPcm.length`, justesse `< 5 cents`
 *    et dérive d'attaque `< 0.5 ms` sur `t1OffsetSec` à `-4, -2, -1, +1, +2, +4` demi-tons.
 * 2. Activation effective de `wantBypass === true` (`voice.pitchRatio === 1.0`, `totalHops === 0`, zéro découpage WSOLA)
 *    à tempo nominal sur un asset transposé, continuité live par `residualSemitones`, et étirement WSOLA pur à `102 BPM`.
 * 3. Préservation formantique (`formantCompensation = true`, `formantBaseHz = 170`, `tonalityHz = 7000`) sur
 *    `Puxador` baryton nasal (zéro chevrotement `< 0.1 dB`) et propreté d'accord 3 voix `Coro`.
 * 4. Annulation FIFO `generationId` sur rafale `+1..+4`, propagation `bakedSemitones` et `track.tuning` sans `* 12`.
 */
// @ts-ignore
import { afterEach, describe, expect, it } from 'vitest';
import { computeVocalTranspositionDelta } from '../../../music/score/scoreVocalStepsHelper';
import {
  shouldSkipObsoleteElasticJob,
  type PrepareElasticVocalAssetRequest,
} from '../../../workers/vocalDsp.worker';
import {
  advanceElasticVocalGeneration,
  clearElasticVocalAssetCache,
  getCachedElasticVocalAsset,
  getCurrentElasticVocalGeneration,
  getLatestCachedElasticVocalAssetForPattern,
  registerElasticAssetCallbacks,
  requestElasticVocalAssetAsync,
  setElasticWorkerFactoryForTests,
} from '../elasticVocalAssetCache';
import { buildElasticVocalAssetAsync } from '../elasticVocalAssetBuilder';
import { pitchShiftVocalWithSignalsmithAsync } from '../signalsmithStretchWasm';
import {
  makeFakeAudioBuffer,
  makeHeldMaleNasalGlottalSignal,
  makeThreeVoiceCoroTriad,
  makeTransientAndVowelSignal,
  measureDftPeakFreqHz,
  measureEnvelopeFlutterDb,
  measureEnvelopeStability,
  measureSpectralCentroidHz,
  measureTransientEnvelopeLagMs,
  renderSignalsmithTransposedVoice,
} from './vocalPhaseVocoderTestHelpers';

const SR = 48000;

describe('Passe T-A ter — Signalsmith Stretch WASM (DSP-2) + Zéro Double-Découpage (pitchRatio = 1.0)', () => {
  afterEach(() => {
    setElasticWorkerFactoryForTests(null);
    clearElasticVocalAssetCache();
  });

  it('garantit court-circuit 0 st, longueur exacte, justesse < 5 cents et dérive < 0.5 ms sur -4, -2, -1, +1, +2, +4 st', async () => {
    const t1Sec = 0.25;
    const raw = makeTransientAndVowelSignal(SR, 1.2, t1Sec, 260);

    // Court-circuit 0 st bit-exact (`0` WASM)
    const zeroOut = await pitchShiftVocalWithSignalsmithAsync(raw, SR, 0.01);
    expect(zeroOut.length).toBe(raw.length);
    expect(zeroOut[18000]).toBe(raw[18000]);

    for (const st of [-4, -2, -1, 1, 2, 4]) {
      const shifted = await pitchShiftVocalWithSignalsmithAsync(raw, SR, st, { isPolyphonic: false });
      expect(shifted.length).toBe(raw.length);

      // Alignement temporel exact sur l'attaque transitoire t1OffsetSec (< 0.5 ms)
      const lagMs = measureTransientEnvelopeLagMs(raw, shifted, SR, t1Sec + 0.001, 0.012, 6);
      expect(Math.abs(lagMs)).toBeLessThan(0.5);

      // Justesse vocale < 5 cents (harmoniques vocales H2 = 520 Hz & H3 = 780 Hz)
      const ratio = Math.pow(2, st / 12);
      const expH2 = 520 * ratio;
      const expH3 = 780 * ratio;
      const gotH2 = measureDftPeakFreqHz(shifted, SR, t1Sec + 0.14, t1Sec + 0.85, expH2);
      const gotH3 = measureDftPeakFreqHz(shifted, SR, t1Sec + 0.14, t1Sec + 0.85, expH3);
      expect(Math.abs(1200 * Math.log2(gotH2 / expH2))).toBeLessThan(5);
      expect(Math.abs(1200 * Math.log2(gotH3 / expH3))).toBeLessThan(5);
    }
  });

  it('active wantBypass === true (pitchRatio === 1.0, 0 découpage WSOLA) à tempo nominal et gère le résidu live + 102 BPM', async () => {
    const raw = makeTransientAndVowelSignal(SR, 1.1, 0.25, 260);

    // Régime établi à tempo nominal (`liveBpm === recordedBpm`) sur un asset cuit `+3 st` :
    // `bakedSemitones === 3` => `pitchRatio === 1.0` => `bypassBlend === 1` et `totalHops === 0` !
    const steady = await renderSignalsmithTransposedVoice({
      rawPcm: raw,
      sampleRate: SR,
      recordedBpm: 88,
      liveBpm: 88,
      deltaSemitones: 3,
      isPolyphonic: false,
    });
    expect(steady.asset.bakedSemitones).toBe(3);
    expect(steady.pitchRatio).toBe(1.0);
    expect(steady.bypassBlendEnd).toBe(1);
    expect(steady.totalHops).toBe(0);

    // Changement de tempo en direct (`88 -> 102 BPM`) sur le même asset `+3 st` :
    // WSOLA tourne exclusivement sur le tempo (`pitchRatio === 1.0`, zéro déformation de hauteur).
    const spedUp = await renderSignalsmithTransposedVoice({
      rawPcm: raw,
      sampleRate: SR,
      recordedBpm: 88,
      liveBpm: 102,
      deltaSemitones: 3,
      isPolyphonic: false,
      overrideAsset: steady.asset,
    });
    expect(spedUp.pitchRatio).toBe(1.0);
    expect(spedUp.totalHops).toBeGreaterThan(10);
    const expH2 = 520 * Math.pow(2, 3 / 12);
    const gotH2 = measureDftPeakFreqHz(spedUp.pcm, SR, 0.32, 0.80, expH2);
    expect(Math.abs(1200 * Math.log2(gotH2 / expH2))).toBeLessThan(5);

    // Continuité live pendant calcul Worker : asset brut (`bakedSemitones === 0`) déclenché à `+2 st`
    // applique le résidu `pitchRatio = 2^(2/12)` afin de chanter juste immédiatement sans coupure.
    const rawAsset = await buildElasticVocalAssetAsync({
      assetKey: 'fallback_0st',
      patternKey: '10_1',
      rawPcm: raw,
      sampleRate: SR,
      deltaSemitones: 0,
    });
    expect(rawAsset.bakedSemitones).toBe(0);
    const fallback = await renderSignalsmithTransposedVoice({
      rawPcm: raw,
      sampleRate: SR,
      recordedBpm: 88,
      liveBpm: 88,
      deltaSemitones: 2,
      overrideAsset: rawAsset,
    });
    expect(fallback.pitchRatio).toBeCloseTo(Math.pow(2, 2 / 12), 5);
    const expFallbackH2 = 520 * Math.pow(2, 2 / 12);
    const gotFallbackH2 = measureDftPeakFreqHz(fallback.pcm, SR, 0.40, 0.90, expFallbackH2);
    expect(Math.abs(1200 * Math.log2(gotFallbackH2 / expFallbackH2))).toBeLessThan(5);
  });

  it('préserve formants & propreté sans chevrotement (< 0.1 dB) sur Puxador nasal et accord 3 voix Coro', async () => {
    const rawPux = makeHeldMaleNasalGlottalSignal(SR, 1.5, 150);
    const rawCentroid = measureSpectralCentroidHz(rawPux, SR, 0.25, 1.20);

    for (const st of [-4, -1, 1, 4]) {
      const shifted = await pitchShiftVocalWithSignalsmithAsync(rawPux, SR, st, { isPolyphonic: false });
      const flutterDb = measureEnvelopeFlutterDb(shifted, SR, 0.25, 1.20, 10, 40);
      expect(flutterDb).toBeLessThan(0.1);
      const centroid = measureSpectralCentroidHz(shifted, SR, 0.25, 1.20);
      // Préservation formantique étroite autour du centroïde vocal naturel (`±12 %` même à ±4 st)
      expect(Math.abs(centroid - rawCentroid) / rawCentroid).toBeLessThan(0.12);
    }

    // Coro polyphonique 3 voix (D4-F#4-A4) à -3, +2, +4 st : stabilité élevée & justesse studio
    const triad: [number, number, number] = [293.66, 369.99, 440.0];
    const rawCoro = makeThreeVoiceCoroTriad(SR, 1.3, triad);
    for (const st of [-3, 2, 4]) {
      const coroShifted = await pitchShiftVocalWithSignalsmithAsync(rawCoro, SR, st, { isPolyphonic: true });
      const ratio = Math.pow(2, st / 12);
      for (const baseHz of triad) {
        const expHz = baseHz * ratio;
        const gotHz = measureDftPeakFreqHz(coroShifted, SR, 0.20, 1.10, expHz);
        expect(Math.abs(1200 * Math.log2(gotHz / expHz))).toBeLessThan(8);
        const expH2 = expHz * 2;
        const gotH2 = measureDftPeakFreqHz(coroShifted, SR, 0.20, 1.10, expH2);
        expect(Math.abs(1200 * Math.log2(gotH2 / expH2))).toBeLessThan(5);
      }
      expect(measureEnvelopeStability(coroShifted, SR, 0.20, 1.10, 45)).toBeGreaterThan(0.85);
    }
  });

  it('annule immédiatement les jobs obsolètes sur rafale +1..+4 (generationId), propage bakedSemitones et respecte track.tuning', async () => {
    const postedRequests: PrepareElasticVocalAssetRequest[] = [];
    const generationMsgs: number[] = [];
    let workerOnMessage: ((ev: { data: any }) => void) | null = null;

    const fakeWorker = {
      set onmessage(fn: any) {
        workerOnMessage = fn;
      },
      postMessage(msg: any) {
        if (msg.type === 'SET_ELASTIC_GENERATION') generationMsgs.push(msg.generationId);
        else if (msg.type === 'PREPARE_ELASTIC_VOCAL_ASSET') postedRequests.push(msg);
      },
    } as unknown as Worker;

    setElasticWorkerFactoryForTests(() => fakeWorker);
    const uploadedKeys: string[] = [];
    const unsub = registerElasticAssetCallbacks({ onReady: (asset) => uploadedKeys.push(asset.assetKey) });

    const buf = makeFakeAudioBuffer(48000, 0.12);
    const patterns = ['10_1', '10_2', '10_3', '10_4', '11_1', '11_2'];

    const wavePromises: Array<Promise<any>> = [];
    for (const st of [1, 2, 3, 4]) {
      const gen = advanceElasticVocalGeneration();
      patterns.forEach((pk, idx) => {
        const priority = idx === 2 ? 0 : idx === 3 ? 1 : idx + 2;
        wavePromises.push(
          requestElasticVocalAssetAsync(pk, buf, st, undefined, 100, pk.startsWith('11_'), { priority, generationId: gen })
        );
      });
    }

    const finalGen = getCurrentElasticVocalGeneration();
    expect(postedRequests.length).toBe(1);
    expect(postedRequests[0].deltaSemitones).toBe(1);
    expect(generationMsgs[generationMsgs.length - 1]).toBe(finalGen);
    expect(shouldSkipObsoleteElasticJob(postedRequests[0].generationId, finalGen)).toBe(true);

    const emitReady = (req: PrepareElasticVocalAssetRequest) => {
      workerOnMessage?.({
        data: {
          type: 'ELASTIC_VOCAL_ASSET_READY',
          requestId: req.requestId,
          assetKey: req.assetKey,
          patternKey: req.patternKey,
          sampleRate: req.sampleRate,
          deltaSemitones: req.deltaSemitones,
          bakedSemitones: req.deltaSemitones,
          pcm: new Float32Array(req.rawPcm),
          epochs: new Float32Array(0),
          epochPeriods: new Float32Array(0),
          epochVoiced: new Uint8Array(0),
          protectedSpanStarts: new Int32Array(0),
          protectedSpanEnds: new Int32Array(0),
          isPolyphonic: Boolean(req.isPolyphonic),
          generationId: req.generationId ?? 0,
        },
      });
    };

    emitReady(postedRequests[0]);
    expect(uploadedKeys.length).toBe(0);
    expect(getCachedElasticVocalAsset('10_1', 48000, 1, false)).toBeUndefined();

    for (let cursor = 1; cursor < postedRequests.length; cursor++) {
      emitReady(postedRequests[cursor]);
    }
    await Promise.all(wavePromises);

    const wave4Requests = postedRequests.slice(1);
    expect(wave4Requests.length).toBe(6);
    expect(wave4Requests.every((r) => r.deltaSemitones === 4)).toBe(true);
    expect(wave4Requests[0].patternKey).toBe('10_3');
    expect(wave4Requests[1].patternKey).toBe('10_4');
    expect(uploadedKeys.length).toBe(6);

    const latest = getLatestCachedElasticVocalAssetForPattern('10_3', 48000, false);
    expect(latest?.deltaSemitones).toBe(4);
    expect(latest?.bakedSemitones).toBe(4);
    expect(computeVocalTranspositionDelta({ packTranspositionSemitones: 0 }, { tuning: 2 }, 1)).toBe(3);

    unsub();
  });
});
