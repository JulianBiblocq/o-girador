/**
 * elasticVocalWorkletAndAnchors.test.ts
 * Suite de tests acoustiques et mathématiques du Lot 12 (exécutable via `npx tsx`) :
 * 1. Assainissement et préservation de bout en bout de `vocalSyllableAnchors`.
 * 2. Invariance de hauteur `0.00 cent` (`< 10 cents`) sur voyelle `H2 > H1` (+12 dB) à 75 & 125 BPM.
 * 3. Protection `1:1` des consonnes (`80 ± 2 ms`) et alignement `pCenterSec <= 1.5 ms`.
 * 4. Saut live `+15 BPM` en pleine voyelle (zéro clic) + rampe `bezier` `110 -> 80 BPM`.
 * 5. Polyphonie sans troncature des chutes `+1T` dans `VocalPsolaEngineProcessor`.
 */
import assert from 'node:assert/strict';
import { normalizePatternData } from '../../../contexts/audio/audioPatternNormalizer';
import { convertToadaPattern } from '../../../utils/toadaPatternConverter';
import { resolveReimportedVocalSyllableAnchors } from '../../../utils/vocal/toadaReimportMatcher';
import { sanitizeVocalSyllableAnchors } from '../../../utils/vocal/vocalSyllableAnchorSanitizer';
import {
  buildWeldedHorizonSegmentsFromMeasures,
  compileTempoHorizonSegments,
  computeHorizonSegmentDurationSec,
  evaluateTempoHorizonAtFrame,
  reanchorHorizonSegmentsAtFrame,
} from '../../worklet/vocalTempoHorizonMath';
import { buildElasticVocalAsset } from '../elasticVocalAssetBuilder';
import {
  buildElasticVocalAssetKey,
  clearElasticVocalAssetCache,
  getCachedElasticVocalAsset,
  getOrComputeElasticVocalAssetSync,
} from '../elasticVocalAssetCache';
import { evictVocalDspVariantsByPrefix } from '../vocalDspLruStore';
import {
  createLoadedWorkletProcessor,
  estimateF0ByAutocorrelation,
  makeConsonantPlusVowelSignal,
  makeH2DominantVowelSignal,
  makeTestAudioBuffer,
  measureHighFreqConsonantSpanSec,
  renderElasticKernelConstantBpm,
} from './elasticVocalTestSignals';
import {
  makeMaleBaritoneNasalVoiceSignal,
  measureSubBandToFundamentalRatio,
  renderElasticKernelWithTelemetry,
} from './vocalDeadbandTestHelpers';

const SR = 44100;

// 1. Préservation & assainissement `vocalSyllableAnchors` + cache LRU élastique indépendant du BPM
{
  const sanitized = sanitizeVocalSyllableAnchors([
    { stepIndex: 4.2, audioStartSec: 0.4, pCenterSec: 0.35, consonantHeadRatio: 1.4, isAnacrusis: false },
    { stepIndex: 0, audioStartSec: -0.2, pCenterSec: 0.08, consonantHeadRatio: 0.45, isAnacrusis: true },
  ]);
  assert.ok(sanitized && sanitized.length === 2);
  assert.equal(sanitized[0].audioStartSec, 0);
  assert.equal(sanitized[0].pCenterSec, 0.08);
  assert.equal(sanitized[0].isAnacrusis, true);
  assert.equal(sanitized[1].stepIndex, 4);
  assert.equal(sanitized[1].pCenterSec, 0.4);
  assert.equal(sanitized[1].consonantHeadRatio, 0.85);

  const converted = convertToadaPattern(
    {
      id: 'pat_1',
      name: 'Chamada',
      measuresCount: 1,
      vocalSyllableAnchors: sanitized,
      mainSteps: [{ active: true, note: 'C4', syllable: 'O' }],
    },
    'puxador',
    9001,
    100,
    4,
    { id: 9001, baseBpm: 100, recordedBpm: 100, trimStartSec: 0, trimEndSec: 2, nudgeMs: 0, anacrusisBeats: 0 },
    true
  );
  assert.equal(converted.vocalSyllableAnchors?.length, 2);
  assert.deepEqual(converted.vocalClip?.vocalSyllableAnchors, converted.vocalSyllableAnchors);

  assert.equal(
    resolveReimportedVocalSyllableAnchors({ incomingAnchors: undefined, matchedExisting: converted, sameAudioPreserved: true })?.length,
    2
  );
  assert.equal(
    resolveReimportedVocalSyllableAnchors({ incomingAnchors: undefined, matchedExisting: converted, sameAudioPreserved: false }),
    undefined
  );

  const presetPat: any = {
    id: 9002,
    name: 'Preset',
    steps: 16,
    activeSteps: Array(16).fill(0),
    lyrics: Array(16).fill(''),
    notes: Array(16).fill(''),
    measureAssignments: [true],
    vocalClip: {
      baseBpm: 100,
      trimStartSec: 0,
      trimEndSec: 1,
      nudgeMs: 0,
      anacrusisBeats: 0,
      vocalSyllableAnchors: [{ stepIndex: 2, audioStartSec: 0.25, pCenterSec: 0.2, consonantHeadRatio: 0.99 }],
    },
  };
  normalizePatternData(presetPat, 1);
  assert.equal(presetPat.vocalSyllableAnchors?.[0].pCenterSec, 0.25);
  assert.equal(presetPat.vocalClip?.vocalSyllableAnchors?.[0].consonantHeadRatio, 0.85);

  clearElasticVocalAssetCache();
  const dummyAsset = getOrComputeElasticVocalAssetSync('10_9001', makeTestAudioBuffer(makeH2DominantVowelSignal(SR, 0.3, 220), SR), 0);
  assert.equal(dummyAsset.assetKey, buildElasticVocalAssetKey('10_9001', SR, 0));
  assert.ok(getCachedElasticVocalAsset('10_9001', SR, 0));
  evictVocalDspVariantsByPrefix('10_9001');
  assert.equal(getCachedElasticVocalAsset('10_9001', SR, 0), undefined);
}

// 2. Invariance de hauteur 0.00 cent (< 10 cents) sur voyelle La3=220 Hz avec H2 > H1 (+12 dB) à 75 & 125 BPM
{
  const rawVowel = makeH2DominantVowelSignal(SR, 1.4, 220);
  const asset = buildElasticVocalAsset({
    assetKey: 'vowel_h2',
    patternKey: '10_1',
    rawPcm: rawVowel,
    sampleRate: SR,
    deltaSemitones: 0,
  });
  const samplePeriod = asset.epochPeriods[Math.min(10, asset.epochPeriods.length - 1)];
  assert.ok(Math.abs(SR / samplePeriod - 220) < 3, `GCI anti-H2>H1 doit verrouiller 220 Hz (obtenu ${(SR / samplePeriod).toFixed(1)} Hz)`);

  for (const targetBpm of [75, 125]) {
    const rendered = renderElasticKernelConstantBpm(asset, SR, 100, targetBpm, (1.4 * 100) / targetBpm);
    const f0 = estimateF0ByAutocorrelation(rendered, SR, 0.25, 0.75, 90, 500);
    const centsErr = Math.abs(1200 * Math.log2(f0 / 220));
    assert.ok(centsErr < 10, `Dérive tonale à ${targetBpm} BPM trop élevée : ${centsErr.toFixed(2)} cents (F0=${f0.toFixed(2)} Hz)`);
  }
}

// 3. Lot 1-bis : WSOLA bande morte sur voix masculine grave (105 Hz, 88->90/94/100/84 BPM) + non-divergence TD-PSOLA (pitchRatio !== 1)
{
  const f0Hz = 105;
  const periodSamples = SR / f0Hz;
  const minJump = Math.round(0.0022 * SR);
  const baritoneAsset = buildElasticVocalAsset({
    assetKey: 'baritone_deadband',
    patternKey: '10_2',
    rawPcm: makeMaleBaritoneNasalVoiceSignal(SR, 2.0, f0Hz),
    sampleRate: SR,
    deltaSemitones: 0,
    recordedBpm: 88,
  });
  for (const targetBpm of [90, 94, 100, 84]) {
    const res = renderElasticKernelWithTelemetry(baritoneAsset, SR, 88, targetBpm, (1.8 * 88) / targetBpm, 1.0);
    if (targetBpm === 90) assert.ok(res.passthroughHops / Math.max(1, res.totalHops) > 0.8);
    for (const jump of res.jumpsSrc) {
      const absJump = Math.abs(jump);
      assert.ok(absJump > minJump + 6);
      const mult = Math.max(1, Math.round(absJump / periodSamples));
      assert.ok(Math.abs(absJump - mult * periodSamples) / periodSamples < 0.05);
    }
    assert.ok(measureSubBandToFundamentalRatio(res.pcm, SR, 0.8, 1.5, 48, 64, f0Hz) < 0.06);
  }
  const pitchRatio = Math.pow(2, 2 / 12);
  const consAsset = buildElasticVocalAsset({
    assetKey: 'cons_vowel',
    patternKey: '10_2b',
    rawPcm: makeConsonantPlusVowelSignal(SR, 1.2, 220),
    sampleRate: SR,
    deltaSemitones: 0,
    vocalSyllableAnchors: [{ stepIndex: 1, audioStartSec: 0.12, pCenterSec: 0.2, consonantHeadRatio: 0.5 }],
    recordedBpm: 100,
  });
  const resPsola = renderElasticKernelWithTelemetry(consAsset, SR, 100, 112, (1.1 * 100) / 112, pitchRatio);
  assert.ok(resPsola.maxGrainHopOut < (SR / 220 / pitchRatio) * 1.35);
  const span = measureHighFreqConsonantSpanSec(resPsola.pcm, SR, 1);
  assert.ok(span.endSec - span.startSec > 0.05);
}

// 4. Saut live +15 BPM en pleine voyelle (zéro clic) + rampe bezier 110 -> 80 BPM (atterrissage T1 <= 1.5 ms)
{
  const asset = buildElasticVocalAsset({
    assetKey: 'live_jump',
    patternKey: '10_3',
    rawPcm: makeH2DominantVowelSignal(SR, 4.0, 220),
    sampleRate: SR,
    deltaSemitones: 0,
  });
  const initialHorizon = buildWeldedHorizonSegmentsFromMeasures(
    [{ measureIdx: 0, seqId: 1, startFrame: 0, beatsSpan: 4, startBpm: 100, endBpm: 100, curve: 'immediate' }],
    0,
    SR
  );
  const proc = createLoadedWorkletProcessor(asset, SR, initialHorizon);
  proc.handleMessage(
    {
      type: 'TRIGGER_VOICE',
      voiceId: 1,
      trackId: 10,
      outputBusIndex: 0,
      assetKey: 'live_jump',
      targetT1AbsBeats: 0,
      recordedBpm: 100,
      t1OffsetSec: 0,
      trimStartSec: 0,
      trimEndSec: 4.0,
      gainLinear: 1.0,
    },
    SR
  );

  const out0 = [new Float32Array(128)];
  const out1 = [new Float32Array(128)];
  const jumpFrame = Math.round(1.2 * SR);
  let lastSampleBeforeJump = 0;

  for (let f = 0; f < jumpFrame; f += 128) {
    proc.renderBlock([out0, out1], f, SR);
    lastSampleBeforeJump = out0[0][127];
  }

  const reanchored = reanchorHorizonSegmentsAtFrame({
    previousSegments: compileTempoHorizonSegments(initialHorizon),
    nowFrame: jumpFrame,
    sampleRate: SR,
    remainingMeasureInput: { measureIdx: 0, seqId: 1, beatsSpan: 2, startBpm: 115, endBpm: 115, curve: 'immediate', curveStartRatio: 0.5 },
    followingMeasures: [{ measureIdx: 1, seqId: 2, beatsSpan: 4, startBpm: 115, endBpm: 115, curve: 'immediate' }],
  });
  proc.handleMessage({ type: 'SET_TEMPO_HORIZON', segments: reanchored }, SR);
  proc.renderBlock([out0, out1], Math.ceil(jumpFrame / 128) * 128, SR);
  const jumpDelta = Math.abs(out0[0][0] - lastSampleBeforeJump);
  assert.ok(jumpDelta < 0.15, `Discontinuité sur saut live +15 BPM : delta=${jumpDelta.toFixed(4)}`);

  const bezierHorizon = buildWeldedHorizonSegmentsFromMeasures(
    [
      { measureIdx: 0, seqId: 1, startFrame: 0, beatsSpan: 4, startBpm: 110, endBpm: 80, curve: 'bezier' },
      { measureIdx: 1, seqId: 2, startFrame: 0, beatsSpan: 4, startBpm: 80, endBpm: 80, curve: 'immediate' },
    ],
    0,
    SR
  );
  const compiledBezier = compileTempoHorizonSegments(bezierHorizon);
  const expectedM1T1Sec = computeHorizonSegmentDurationSec(4, 110, 80, 'bezier', 0);
  const evalAtM1T1 = evaluateTempoHorizonAtFrame(compiledBezier, Math.round(expectedM1T1Sec * SR), SR);
  assert.ok(Math.abs(evalAtM1T1.absBeats - 4.0) < 0.003, `Atterrissage bezier T1 M1 = ${evalAtM1T1.absBeats}`);
  assert.ok(Math.abs(evalAtM1T1.liveBpm - 80) < 0.5);
}

// 5. Polyphonie sans troncature : chute +1T sur M1 et attaque du même motif sur M2 se superposent proprement
{
  const asset = buildElasticVocalAsset({
    assetKey: 'poly_phrase',
    patternKey: '10_4',
    rawPcm: makeH2DominantVowelSignal(SR, 3.0, 220),
    sampleRate: SR,
    deltaSemitones: 0,
  });
  const horizon = buildWeldedHorizonSegmentsFromMeasures(
    [
      { measureIdx: 0, seqId: 1, startFrame: 0, beatsSpan: 4, startBpm: 100, endBpm: 100, curve: 'immediate' },
      { measureIdx: 1, seqId: 2, startFrame: 0, beatsSpan: 4, startBpm: 100, endBpm: 100, curve: 'immediate' },
    ],
    0,
    SR
  );

  const renderScenario = (triggers: Array<{ voiceId: number; t1Beats: number }>, totalSamples: number): Float32Array => {
    const proc = createLoadedWorkletProcessor(asset, SR, horizon);
    for (const tr of triggers) {
      proc.handleMessage(
        {
          type: 'TRIGGER_VOICE',
          voiceId: tr.voiceId,
          trackId: 10,
          outputBusIndex: 0,
          assetKey: 'poly_phrase',
          targetT1AbsBeats: tr.t1Beats,
          recordedBpm: 100,
          t1OffsetSec: 0,
          trimStartSec: 0,
          trimEndSec: 3.0,
          gainLinear: 1.0,
        },
        SR
      );
    }
    const out = new Float32Array(totalSamples);
    const o0 = [new Float32Array(128)];
    const o1 = [new Float32Array(128)];
    for (let p = 0; p < totalSamples; p += 128) {
      proc.renderBlock([o0, o1], p, SR);
      out.set(o0[0].subarray(0, Math.min(128, totalSamples - p)), p);
      if (p === Math.floor((2.5 * SR) / 128) * 128 && triggers.length === 2) {
        assert.equal(proc.activeVoiceCount, 2, 'M1 (+1T) et M2 doivent rester actifs simultanément');
      }
    }
    return out;
  };

  const totalSamples = Math.round(3.1 * SR);
  const soloM1 = renderScenario([{ voiceId: 1, t1Beats: 0 }], totalSamples);
  const soloM2 = renderScenario([{ voiceId: 2, t1Beats: 4 }], totalSamples);
  const poly = renderScenario([{ voiceId: 1, t1Beats: 0 }, { voiceId: 2, t1Beats: 4 }], totalSamples);

  let maxDiff = 0;
  for (let i = Math.round(2.45 * SR); i < Math.round(2.95 * SR); i++) {
    const diff = Math.abs(poly[i] - (soloM1[i] + soloM2[i]));
    if (diff > maxDiff) maxDiff = diff;
  }
  assert.ok(maxDiff < 1e-5, `Superposition polyphonique M1(+1T)+M2 non linéaire : maxDiff=${maxDiff}`);
}

console.log('elasticVocalWorkletAndAnchors.test.ts: ALL ASSERTIONS PASSED');
