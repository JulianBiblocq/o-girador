// @ts-ignore — vitest est exécuté via npx vitest hors devDependencies locales
import { beforeEach, describe, expect, it } from 'vitest';
import {
  clearMeasureTimeline, drainVisualLoopAtTime, flushVisualBuffers, getLockedOutputLatencySec,
  getLockedVisualDelaySec, lockVisualOutputLatency, purgeVisualTickBuffer, pushVisualTick,
  reanchorTimelineOnLiveTempoChange, recordMeasureSpan, resetDiscreteVisualStepKey, resetVisualAudioPll,
  resolveEffectiveMeasureBpm, resolveVisualCursor, sampleVisualAudioClock, subscribeToLookaheadTick,
  subscribeToTick, subscribeToVisualFrame, unsubscribeFromLookaheadTick, unsubscribeFromTick,
  unsubscribeFromVisualFrame, updateTimelineNextMeasure,
} from '../../../audio/visualTickBuffer';
import { clearFreeze, freezeAt } from '../../../hooks/audio-sync/frozenPlaybackState';
import { useSequencerStore } from '../../../stores/useSequencerStore';
import { resolveRodaProgressRatio } from '../../circle-sequencer/syncRodaTwinRotor';

describe('Lot 1 — PLL Audio-VSync (WebKit + Bluetooth < 1.0s), MeasureTimeline O(1) & Canal Discret', () => {
  beforeEach(() => {
    flushVisualBuffers(); clearMeasureTimeline(); resetVisualAudioPll(); resetDiscreteVisualStepKey(); clearFreeze();
    useSequencerStore.setState({ isPlaying: false, isPreRolling: false });
  });

  it('valide la tolérance Bluetooth (600 ms < 1.0 s en hw) et bascule sans saut sur la PLL EMA si rejeté (>= 1.0 s ou performanceTime=0)', () => {
    let hwLat = 0.040, curTime = 10.600, btLagSec = 0.600, tsValid = true;
    const mockCtx = {
      get outputLatency() { return hwLat; },
      get currentTime() { return curTime; },
      getOutputTimestamp: () => tsValid ? { contextTime: curTime - btLagSec, performanceTime: 4998 } : { contextTime: 0, performanceTime: 0 },
    } as unknown as AudioContext;

    expect(lockVisualOutputLatency(mockCtx)).toBeCloseTo(0.040, 5);
    hwLat = 0.075;
    expect(getLockedOutputLatencySec()).toBeCloseTo(0.040, 5);
    expect(getLockedVisualDelaySec()).toBeGreaterThanOrEqual(0.040);

    // Enceinte Bluetooth à 600 ms de tampon matériel (< 1.0 s) : accepté en mode matériel 'hw'
    const sBt = sampleVisualAudioClock(5000, mockCtx, true);
    expect(sBt.mode).toBe('hw');
    expect(sBt.audibleSec).toBeCloseTo(10.002, 3);

    // Dérive aberrante >= 1.0 s ou WebKit performanceTime === 0 : repli Quartz sans oscillation (-80..+150 ms impossible)
    btLagSec = 1.35;
    curTime = 10.610;
    const sRej = sampleVisualAudioClock(5008.333, mockCtx, true);
    expect(sRej.mode).toBe('ema');
    expect(Math.abs(sRej.audibleSec - (sBt.audibleSec + 0.008333))).toBeLessThan(0.001);
    // Trame en retard JS (execNowMs - rafNowMs = 140 ms >= 6 ms) : l'ancre ignore le pic de retard !
    curTime = 10.800;
    const sJank = sampleVisualAudioClock(5016.666, mockCtx, true, 5156.666);
    expect(sJank.audibleSec).toBeCloseTo(sRej.audibleSec + 0.008333, 4);
  });

  it('gère isPreRoll, queuedMeasure / isLoopExitRequested live, SpeedTrainer, 2/4 & 6/8 et recalage BPM à 0.00°', () => {
    expect(resolveEffectiveMeasureBpm({ measureIdx: 0, totalMeasures: 4, fallbackBpm: 76, measureBpms: [0, 0, 0, 0] })).toBe(76);
    expect(resolveEffectiveMeasureBpm({ measureIdx: 0, totalMeasures: 4, fallbackBpm: 76, measureBpms: [90], isSpeedTrainerActive: true, speedTrainerBpm: 112 })).toBe(112);

    // Précompte isPreRoll: true sur [8.0s, 10.0s[ puis transition exacte à 10.0s vers M=0
    recordMeasureSpan({
      seqId: 0, measureIdx: 0, nextMeasureIdx: 0, startAudioSec: 8.0, isPreRoll: true, preRollDurationSec: 2.0,
      totalMeasures: 4, fallbackBpm: 120, measureTimeSigs: { 0: '2/4', 1: '6/8', 3: '4/4' },
    });
    const cPre = resolveVisualCursor(9.2);
    expect(cPre.isPreRoll).toBe(true);
    expect(resolveRodaProgressRatio(true, cPre, null, 9.2).isPlayheadActive).toBe(false);
    expect(resolveVisualCursor(10.05).isPreRoll).toBe(false);

    recordMeasureSpan({
      seqId: 1, measureIdx: 0, nextMeasureIdx: 1, startAudioSec: 10.0, totalMeasures: 4,
      fallbackBpm: 120, measureTimeSigs: { 0: '2/4', 1: '6/8', 3: '4/4' }, measureBpms: [0, 0, 0, 0],
    });
    expect(resolveVisualCursor(10.50).progressRatio).toBeCloseTo(0.50, 5);
    expect(resolveVisualCursor(10.50).gridSteps).toBe(8);

    // Changement live de queuedMeasure en cours de mesure (M=0 -> saut programmé vers M=3) + sortie de boucle (null)
    updateTimelineNextMeasure(10.60, 3);
    expect(resolveVisualCursor(10.60).nextMeasureIdx).toBe(3);
    expect(resolveVisualCursor(11.10).measureIdx).toBe(3);
    updateTimelineNextMeasure(10.60, 1);

    // Changement live de BPM mi-mesure (120 -> 96 BPM à t = 10.50 s) : 0 saut de phase + projection 6/8
    reanchorTimelineOnLiveTempoChange(10.50, { fallbackBpm: 96, nextMeasureIdx: 1 });
    expect(resolveVisualCursor(10.50).progressRatio).toBeCloseTo(0.50, 5);
    const cNext = resolveVisualCursor(11.15);
    expect(cNext.measureIdx).toBe(1);
    expect(cNext.currTimeSig).toBe('6/8');
    expect(cNext.gridSteps).toBe(12);

    freezeAt({ measure: 1, step: 3, totalSteps: 12, progress: 0.25, tick: 18, maxTicks: 72 });
    expect(resolveRodaProgressRatio(false, cNext, null, 12).progressRatio).toBeCloseTo(0.25, 5);
    clearFreeze();
    expect(resolveRodaProgressRatio(false, null, { step: -1, measure: 0, maxTicks: 96, ratio: 0, iteration: 1, time: 0 }, 12).progressRatio).toBe(0);
  });

  it('émet les pas discrets PLL uniquement au changement de stepIdx et conserve Lookahead (+85ms) -> VisualFrame', () => {
    const log: string[] = [];
    const onLook = (e: any) => log.push(`look:${e.step}`), onAud = (e: any) => log.push(`aud:${e.measure}:${e.step}`), onFrame = () => log.push('frame');
    subscribeToLookaheadTick(onLook); subscribeToTick(onAud); subscribeToVisualFrame(onFrame);

    useSequencerStore.setState({ isPlaying: true, isPreRolling: false });
    recordMeasureSpan({ seqId: 1, measureIdx: 0, nextMeasureIdx: 1, startAudioSec: 5.0, totalMeasures: 2, fallbackBpm: 120 });
    pushVisualTick({ drawTime: 5.05, step: 6, measure: 0, maxTicks: 96, ratio: 6 / 96, visualStep16: 1, visualStep12: 0, time: 5.05, iteration: 1 });

    drainVisualLoopAtTime(5.04, resolveVisualCursor(5.00), 5.00);
    drainVisualLoopAtTime(5.06, resolveVisualCursor(5.02), 5.02);
    expect(log).toEqual(['look:6', 'aud:0:0', 'frame', 'frame']);

    purgeVisualTickBuffer();
    unsubscribeFromLookaheadTick(onLook); unsubscribeFromTick(onAud); unsubscribeFromVisualFrame(onFrame);
  });
});
