/**
 * lot1TerBpmBurstFourClocks.test.ts
 * Validation Lot 1-ter (Volet 4 Horloges + Gardes-fous A & B) :
 * - Rafale 15 clics BPM (`88 -> 120 -> 90 BPM`) incluant clics dans les `350 ms` fin de mesure
 *   et franchissement de `midPushTick = 36`.
 * - Prouve `|t_sched(T1) - t_perc(T1)| < 1 ms`, invariance `startAbsBeats(M+1)`,
 *   continuité `C⁰` de `absBeats(anchorFrame)`, Garde-fou A (`emittedNoteFrames` 0 flam / 0 trou)
 *   et Garde-fou B (`MeasureTimeline` franchissant 12h à `< 2 ms` de `projected[0].timing.endFrame`).
 */
// @ts-ignore
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useSequencerStore } from '../../../stores/useSequencerStore';
import { attachCompiledTrackIds } from '../../../workers/compiler/compiledTrackIdResolver';
import { packNoteData } from '../../../workers/compiler/stepNotePacker';
import {
  clearMeasureTimeline,
  recordMeasureSpan,
  resolveVisualCursor,
  syncTimelineFromReanchoredHorizon,
} from '../../clock/measureTimeline';
import { EngineSchedulerClock } from '../../engine/engineSchedulerClock';
import { seedVocalHorizonAtPlayStart } from '../../vocal/vocalWorkletHorizonSync';
import {
  computeHorizonMidPushTick,
  extendWorkletHorizonMidMeasure,
  pushWorkletHorizonAtMeasureBoundary,
  rebuildWorkletHorizonFromNow,
  resetWorkletHorizonState,
} from '../horizon/percussionHorizonPusher';
import { resolveMeasureStepTickDurSec } from '../horizon/percussionHorizonTiming';
import { WorkletEventQueue } from '../processor/workletEventQueue';
import { WORKLET_SEQ_MASK, WORKLET_SEQ_SHIFT } from '../processor/workletSkinPhysics';
import { getVocalPsolaWorkletManager } from '../VocalPsolaWorkletManager';
import { evaluateTempoHorizonAtFrame } from '../vocalTempoHorizonMath';

const SR = 48000;

describe('Lot 1-ter — Rafale 15 clics BPM (88->120->90) & Soudure des 4 Horloges', () => {
  beforeEach(() => {
    resetWorkletHorizonState();
    clearMeasureTimeline();
    const mgr = getVocalPsolaWorkletManager() as any;
    mgr._isReady = true;
    mgr.nativeCtx = { sampleRate: SR };
    mgr.workletNode = { port: { postMessage: vi.fn() } };
    mgr.compiledHorizon = [];
  });

  it('soude Percussions, VocalWorklet, EngineSchedulerClock et MeasureTimeline à < 1 ms sans doublon ni perte', () => {
    const totalM = 8;
    const sigs: Record<number, string> = {};
    const bpms = Array(totalM).fill(88);
    const pat: any = {
      id: 1,
      name: 'Baque',
      steps: 16,
      activeSteps: Array(16).fill(0),
      measureAssignments: Array(totalM).fill(true),
    };
    for (const s of [0, 4, 8, 12]) pat.activeSteps[s] = 'D';
    const percTrack: any = { id: 1, instrumentIdx: 0, patterns: [pat], isMute: false, isSolo: false };
    const tuples: number[] = [];
    for (let m = 0; m < totalM; m++) {
      sigs[m] = '4/4';
      for (const s of [0, 4, 8, 12]) {
        tuples.push(m * 96 + s * 6, packNoteData(0, s, 'D'.charCodeAt(0), 100, false, false), 0.9, 0);
      }
    }
    const schedule = new Float64Array(tuples);
    attachCompiledTrackIds(schedule as any, [1]);

    useSequencerStore.setState({
      tracks: [percTrack],
      totalMeasures: totalM,
      bpm: 88,
      measureBpms: [...bpms],
      measureTimeSigs: sigs as any,
      measureBpmTransitions: [],
      isLooping: true,
      loopMode: 'infinite',
    });

    const queue = new WorkletEventQueue();
    let fakeNow = 10.0;
    const outputLatencySec = 0.04;
    const fakeCtx = { get currentTime() { return fakeNow; } } as unknown as AudioContext;
    const mgr = getVocalPsolaWorkletManager();
    const playedBySeq = new Map<number, number[]>();
    const schedT1Times = new Map<number, number>();
    let stepIdx = -1;
    let measureIdx = 0;
    const measureBpmsRef = { current: [...bpms] };

    const engine: any = {
      workletReady: true,
      configMap: new Map(),
      schedulingStep: 0,
      schedulingMeasure: 0,
      getSampleRate: () => SR,
      getCurrentTime: () => fakeNow,
      getIsPlaying: () => true,
      syncTracksToWorklet: vi.fn(),
      isTrackRoutedToWorklet: () => true,
      getTrackSlot: () => 1,
      getTrackUnisonDelaySec: () => 0,
      getTrackBalancoAdherence: () => 1,
      getTrackPitchRatio: () => 1,
      selectRoundRobinFile: () => 'm_d1.ogg',
      getSampleId: () => 1,
      strokesMaps: new Map([['marcante', new Map([['D', { symbol: 'D', keys: ['D'], caseSensitive: true, files: ['m_d1.ogg'], baseGain: 1.0 }]])]]),
      pushWorkletEvents: (data: Float64Array, count: number) => queue.pushPackedEvents(data, count),
      purgeWorkletFromFrame: (fromFrame: number) => queue.purgeFromFrame(fromFrame),
      purgeRoundRobinFromTime: vi.fn(),
      resyncClockToNextTickTime: (sec: number) => clock.resyncNextTickTime(sec),
    };

    const hCtx: any = {
      engine,
      tracksRef: { current: [percTrack] },
      totalMeasuresRef: { current: totalM },
      measureTimeSigsRef: { current: sigs },
      measureBpmsRef,
      soloPatternPlayIdRef: { current: null },
      soloPatternVariationIdRef: { current: null },
      isLoopingRef: { current: true },
      isLoopRegionActiveRef: { current: false },
      loopStartRef: { current: null },
      loopEndRef: { current: null },
      globalSwingRef: { current: { mode: 'off', customOffsets: [0, 0, 0, 0] } },
      flatCompiledScheduleRef: { current: schedule },
    };

    const clock = new EngineSchedulerClock(fakeCtx, {
      onTick: (time) => {
        stepIdx++;
        if (stepIdx >= 96) {
          stepIdx = 0;
          measureIdx = (measureIdx + 1) % totalM;
        }
        clock.schedulingStep = stepIdx;
        clock.schedulingMeasure = measureIdx;
        engine.schedulingStep = stepIdx;
        engine.schedulingMeasure = measureIdx;

        if (stepIdx === 0) {
          schedT1Times.set(measureIdx, time);
          const nextM = (measureIdx + 1) % totalM;
          const seqId = pushWorkletHorizonAtMeasureBoundary(time, measureIdx, hCtx, 0, nextM);
          recordMeasureSpan({
            seqId,
            measureIdx,
            nextMeasureIdx: nextM,
            startAudioSec: time,
            clampFloorAudioSec: time,
            totalMeasures: totalM,
            fallbackBpm: measureBpmsRef.current[0],
            measureTimeSigs: sigs,
            measureBpms: measureBpmsRef.current,
            tracks: [percTrack],
            soloPatternPlayId: null,
          });
        } else if (stepIdx === computeHorizonMidPushTick(96)) {
          extendWorkletHorizonMidMeasure(hCtx);
        }
      },
      getTickDuration: () => resolveMeasureStepTickDurSec(measureIdx, stepIdx, 96, totalM, measureBpmsRef.current, {}, measureBpmsRef.current[0]),
      getTicksPerMeasure: () => 96,
      purgeScheduledHits: vi.fn(),
    });

    seedVocalHorizonAtPlayStart({ measureIdx: 0, scheduledStartSec: 10.0, sampleRate: SR, bpm: 88, timeSig: '4/4' });
    clock.start(10.0);

    const m1BeforeSeg = mgr.getCompiledHorizon().find((s) => s.measureIdx === 1 && !s.isMidMeasureSplit)!;
    const puxadorM1AbsBeats = mgr.resolveAbsBeatsAtTimeSec(m1BeforeSeg.startFrame / SR, 1);
    expect(puxadorM1AbsBeats).toBeCloseTo(4.0, 6);

    const drainAudioTo = (targetSec: number) => {
      const targetFrame = Math.floor(targetSec * SR);
      while (queue.activeCount > 0) {
        const idx = queue.peekEarliestStorageIdx();
        if (idx < 0 || queue.triggerFrame[idx] > targetFrame) break;
        const poppedIdx = queue.popEarliest();
        const seq = (queue.flags[poppedIdx] >>> WORKLET_SEQ_SHIFT) & WORKLET_SEQ_MASK;
        const list = playedBySeq.get(seq) ?? [];
        list.push(queue.triggerFrame[poppedIdx]);
        playedBySeq.set(seq, list);
      }
    };

    const applyLiveBpmClick = (newBpm: number) => {
      const prevHorizon = mgr.getCompiledHorizon();
      const anchorFrame = Math.round(fakeNow * SR);
      const absBefore = evaluateTempoHorizonAtFrame(prevHorizon, anchorFrame, SR).absBeats;

      const nextBpms = Array(totalM).fill(newBpm);
      measureBpmsRef.current = nextBpms;
      useSequencerStore.setState({ bpm: newBpm, measureBpms: nextBpms });
      const rebuilt = rebuildWorkletHorizonFromNow('bpm')!;
      expect(rebuilt).not.toBeNull();

      // Continuité C0 exacte sur absBeats(anchorFrame)
      const absAfter = evaluateTempoHorizonAtFrame(mgr.getCompiledHorizon(), anchorFrame, SR).absBeats;
      expect(Math.abs(absAfter - absBefore)).toBeLessThan(1e-6);

      // Garde-fou B : MeasureTimeline recalé sur projected[0] + purge du futur M+1
      const nowAud = fakeNow - outputLatencySec;
      syncTimelineFromReanchoredHorizon(nowAud, {
        seqId: rebuilt.audibleMeasure.seqId,
        measureIdx: rebuilt.audibleMeasure.measureIdx,
        nextMeasureIdx: rebuilt.nextMeasure ? rebuilt.nextMeasure.measureIdx : null,
        startAudioSec: rebuilt.audibleMeasure.timing.startTimeSec,
        overrides: { fallbackBpm: newBpm, measureBpms: nextBpms },
      });

      const cur = resolveVisualCursor(nowAud);
      expect(cur.valid).toBe(true);
      expect(Math.abs((cur.endAudioSec ?? 0) - rebuilt.audibleMeasure.timing.endFrame / SR)).toBeLessThan(0.002);
    };

    // 15 clics rapides (88 -> 120 BPM) traversant midPushTick ET les 350 dernières ms de M0
    const upBpms = [90, 92, 95, 98, 100, 102, 105, 108, 110, 112, 115, 117, 118, 119, 120];
    let hitEndWindowClick = false;
    for (let c = 0; c < upBpms.length; c++) {
      fakeNow += 0.145;
      drainAudioTo(fakeNow);
      clock.scheduler();
      if (measureIdx === 1 && fakeNow < (schedT1Times.get(1) ?? 0)) hitEndWindowClick = true;
      applyLiveBpmClick(upBpms[c]);
    }
    expect(hitEndWindowClick).toBe(true);

    // Coro résout M1 APRÈS les 15 clics : strictement égal au targetT1AbsBeats de Puxador
    const m1AfterSeg = mgr.getCompiledHorizon().find((s) => s.measureIdx === 1 && !s.isMidMeasureSplit)!;
    expect(Math.abs(mgr.resolveAbsBeatsAtTimeSec(m1AfterSeg.startFrame / SR, 1) - puxadorM1AbsBeats)).toBeLessThan(1e-6);

    // Traversée de M1 (midPushTick = 36) puis redescente vers 90 BPM et lecture stable M3..M5
    for (let step = 0; step < 30; step++) {
      fakeNow += 0.08;
      drainAudioTo(fakeNow);
      clock.scheduler();
    }
    for (const downBpm of [112, 104, 96, 90]) {
      fakeNow += 0.1;
      drainAudioTo(fakeNow);
      clock.scheduler();
      applyLiveBpmClick(downBpm);
    }
    for (let step = 0; step < 110; step++) {
      fakeNow += 0.08;
      drainAudioTo(fakeNow);
      clock.scheduler();
    }
    clock.stop();

    // Soudure < 1 ms sur toutes les mesures suivantes stables (M2..M5)
    for (const seg of mgr.getCompiledHorizon()) {
      if (seg.isMidMeasureSplit || seg.measureIdx === undefined || seg.measureIdx < 2) continue;
      const schedT1 = schedT1Times.get(seg.measureIdx);
      if (schedT1 !== undefined) {
        expect(Math.abs(schedT1 - seg.startFrame / SR)).toBeLessThan(0.001);
        expect(mgr.resolveAbsBeatsAtTimeSec(schedT1, seg.measureIdx)).toBeCloseTo(seg.startAbsBeats, 6);
      }
    }

    // Garde-fou A : exactement 4 frappes jouées sur M0 (seqId 1) et M1 (seqId 2) — 0 flam, 0 trou
    expect(playedBySeq.get(1)?.length).toBe(4);
    expect(playedBySeq.get(2)?.length).toBe(4);
  });
});
