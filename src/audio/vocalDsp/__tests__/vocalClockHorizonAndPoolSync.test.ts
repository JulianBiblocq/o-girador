/**
 * vocalClockHorizonAndPoolSync.test.ts
 * Suite Vitest de synchronisation du Lot 1 :
 * 1. Exactitude analytique d'EngineSchedulerClock en rampe 88 -> 99 + immunité gel UI < 2.5 s (Verrou D).
 * 2. Soudure 0 sample entre horizons Percussions (`buildMeasureTimingTable`) et Voix + arrêt `stopAtFrame`.
 * 3. Alternance double-buffer A/B sans collision dans `VocalPlayerPool.acquireSlot`.
 */
// @ts-ignore
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { EngineSchedulerClock } from '../../engine/engineSchedulerClock';
import { VocalPlayerPool } from '../../vocal/vocalPlayerPool';
import { activeVocals } from '../../vocal/vocalTypes';
import { buildMeasureTimingTable, resolveMeasureStepTickDurSec } from '../../worklet/horizon/percussionHorizonTiming';
import { VocalPsolaEngineProcessor } from '../../worklet/vocalPsolaEngineProcessor';
import {
  buildWeldedHorizonSegmentsFromMeasures,
  compileTempoHorizonSegments,
  evaluateTempoHorizonAtFrame,
} from '../../worklet/vocalTempoHorizonMath';
import { buildElasticVocalAsset } from '../elasticVocalAssetBuilder';
import { makeH2DominantVowelSignal } from './elasticVocalTestSignals';

describe('Lot 1 — Horloge Rampes, Horizon 0-Sample & Pool Vocal A/B', () => {
  beforeEach(() => {
    activeVocals.clear();
  });

  it('maintient EngineSchedulerClock exact à la microseconde sur rampe 88->99 et immunisé aux gels UI < 2.5 s (Verrou D)', () => {
    for (const curve of ['ramp', 'bezier'] as const) {
      let fakeNow = 10.0;
      const fakeCtx = { get currentTime() { return fakeNow; } } as unknown as AudioContext;
      const purgeMock = vi.fn();
      const tickTimes: number[] = [];
      let stepCounter = -1;
      let measureCounter = 0;

      const clock = new EngineSchedulerClock(fakeCtx, {
        onTick: (t) => {
          stepCounter++;
          if (stepCounter >= 96) {
            stepCounter = 0;
            measureCounter++;
          }
          clock.schedulingStep = stepCounter;
          clock.schedulingMeasure = measureCounter;
          tickTimes.push(t);
        },
        getTickDuration: () =>
          resolveMeasureStepTickDurSec(measureCounter, stepCounter, 96, 2, [88, 99], { 0: curve }, 88),
        getTicksPerMeasure: () => 96,
        purgeScheduledHits: purgeMock,
      });

      clock.start(10.0);
      // Simule un gel UI de 1.8 s (< 2.5 s) en plein milieu de la mesure en rampe
      fakeNow = 11.8;
      clock.scheduler();
      fakeNow = 12.6;
      clock.scheduler();
      clock.stop();

      const expected = buildMeasureTimingTable({
        measureIdx: 0,
        startFrame: Math.round(10.0 * 48000),
        sampleRate: 48000,
        totalMeasures: 2,
        measureTimeSigs: { 0: '4/4', 1: '4/4' },
        measureBpms: [88, 99],
        measureBpmTransitions: { 0: curve },
        fallbackBpm: 88,
      });

      expect(purgeMock).not.toHaveBeenCalled();
      expect(tickTimes.length).toBeGreaterThan(96);
      expect(Math.abs((tickTimes[96] - tickTimes[0]) - expected.durationSec)).toBeLessThan(1e-5);
    }
  });

  it('soude les horizons Percussions/Voix à 0 sample près (`endFrame`) et horodate `STOP_VOICE` à `stopAtFrame`', () => {
    const sr = 48000;
    const t0 = buildMeasureTimingTable({
      measureIdx: 0,
      startFrame: 0,
      sampleRate: sr,
      totalMeasures: 2,
      measureTimeSigs: { 0: '4/4', 1: '4/4' },
      measureBpms: [88, 99],
      measureBpmTransitions: { 0: 'ramp' },
      fallbackBpm: 88,
    });
    const t1 = buildMeasureTimingTable({
      measureIdx: 1,
      startFrame: t0.endFrame,
      sampleRate: sr,
      totalMeasures: 2,
      measureTimeSigs: { 0: '4/4', 1: '4/4' },
      measureBpms: [88, 99],
      measureBpmTransitions: {},
      fallbackBpm: 99,
    });

    const segs = buildWeldedHorizonSegmentsFromMeasures(
      [
        { measureIdx: 0, seqId: 1, startFrame: t0.startFrame, endFrame: t0.endFrame, beatsSpan: 4, startBpm: 88, endBpm: 99, curve: 'ramp' },
        { measureIdx: 1, seqId: 2, startFrame: t1.startFrame, endFrame: t1.endFrame, beatsSpan: 4, startBpm: 99, endBpm: 99, curve: 'immediate' },
      ],
      0,
      sr
    );
    expect(segs[0].endFrame).toBe(t0.endFrame);
    expect(segs[1].startFrame).toBe(t1.startFrame);
    const compiled = compileTempoHorizonSegments(segs);
    expect(evaluateTempoHorizonAtFrame(compiled, t1.startFrame, sr).absBeats).toBeCloseTo(4.0, 6);

    const asset = buildElasticVocalAsset({
      assetKey: 'stop_timed',
      patternKey: '10_3',
      rawPcm: makeH2DominantVowelSignal(sr, 2.0, 220),
      sampleRate: sr,
      deltaSemitones: 0,
    });
    const proc = new VocalPsolaEngineProcessor();
    proc.handleMessage(
      {
        type: 'LOAD_ASSET',
        assetKey: asset.assetKey,
        sampleRate: sr,
        pcm: asset.pcm,
        epochs: asset.epochs,
        epochPeriods: asset.epochPeriods,
        epochVoiced: asset.epochVoiced,
        protectedSpanStarts: new Int32Array(0),
        protectedSpanEnds: new Int32Array(0),
      },
      sr
    );
    proc.handleMessage({ type: 'SET_TEMPO_HORIZON', segments: segs }, sr);
    proc.handleMessage(
      {
        type: 'TRIGGER_VOICE',
        voiceId: 7,
        trackId: 10,
        outputBusIndex: 0,
        assetKey: asset.assetKey,
        targetT1AbsBeats: 0,
        recordedBpm: 100,
        t1OffsetSec: 0,
        trimStartSec: 0,
        trimEndSec: 2.0,
        gainLinear: 1.0,
      },
      sr
    );
    const stopAtFrame = Math.round(0.5 * sr);
    proc.handleMessage({ type: 'STOP_VOICE', voiceId: 7, stopAtFrame }, sr);

    const o0 = [new Float32Array(128)];
    const o1 = [new Float32Array(128)];
    let rmsBeforeStop = 0;
    let rmsAfterFade = 0;
    for (let f = 0; f < Math.round(0.6 * sr); f += 128) {
      proc.renderBlock([o0, o1], f, sr);
      if (f >= Math.round(0.35 * sr) && f < Math.round(0.45 * sr)) {
        for (let i = 0; i < 128; i++) rmsBeforeStop += o0[0][i] * o0[0][i];
      }
      if (f >= Math.round(0.55 * sr)) {
        for (let i = 0; i < 128; i++) rmsAfterFade += o0[0][i] * o0[0][i];
      }
    }
    expect(rmsBeforeStop).toBeGreaterThan(10);
    expect(rmsAfterFade).toBe(0);
    expect(proc.activeVoiceCount).toBe(0);
  });

  it('alterne proprement les slots A/B sans collision dans VocalPlayerPool.acquireSlot', () => {
    const mkEntry = (busyUntilSec: number) =>
      ({
        mainPlayer: {
          buffer: { set: vi.fn() },
          playbackRate: 1,
          loop: false,
          onstop: () => {},
          stop: vi.fn(),
          disconnect: vi.fn(),
          dispose: vi.fn(),
        },
        mainGain: { disconnect: vi.fn(), dispose: vi.fn() },
        currentBuffer: null,
        busyUntilSec,
      }) as any;

    const fakeBuf = { duration: 4.8 } as AudioBuffer;
    const slotA = mkEntry(6.9);
    const slotB = mkEntry(0);
    activeVocals.set('10_1', slotA);
    activeVocals.set('10_1__slotB', slotB);

    const pickedB = VocalPlayerPool.acquireSlot('10_1', fakeBuf, {}, false, 10, 6.2);
    expect(pickedB).toBe(slotB);
    slotB.busyUntilSec = 11.7;

    const pickedA = VocalPlayerPool.acquireSlot('10_1', fakeBuf, {}, false, 10, 11.0);
    expect(pickedA).toBe(slotA);

    VocalPlayerPool.stopPattern(1, 10);
    expect(slotA.mainPlayer.stop).toHaveBeenCalledTimes(1);
    expect(slotB.mainPlayer.stop).toHaveBeenCalledTimes(1);
    expect(slotA.busyUntilSec).toBe(0);
    expect(slotB.busyUntilSec).toBe(0);

    VocalPlayerPool.disposePlayer(10, 1);
    expect(activeVocals.size).toBe(0);
  });
});
