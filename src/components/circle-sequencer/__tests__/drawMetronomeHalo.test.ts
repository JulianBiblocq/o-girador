// @ts-ignore
import { beforeEach, describe, expect, it } from 'vitest';
import {
  clearMeasureTimeline,
  recordMeasureSpan,
  resolveVisualCursor,
} from '../../../audio/clock/measureTimeline';
import { isCompoundTimeSig } from '../../../utils/rodaTimeSigGeometry';
import {
  computeAnticipatedHaloEnvelope,
  CREST_HOLD_MS,
  DISPLAY_LEAD_MS,
  IMPACT_INNER_STROKE_WIDTH,
  IMPACT_OUTER_STROKE_WIDTH,
  IMPACT_PEAK_OPACITY,
  PRE_GLOW_MAX_OPACITY,
  PRE_INNER_STROKE_WIDTH,
  PRE_OUTER_STROKE_WIDTH,
} from '../drawMetronomeHalo';

function evalBeat(
  audibleSec: number,
  currBeatAudioSec: number,
  nextBeatAudioSec: number,
  isCompoundMeter = false,
  hasNextBeat = true
) {
  return computeAnticipatedHaloEnvelope({
    audibleSec,
    currBeatAudioSec,
    nextBeatAudioSec,
    beatDurationSec: nextBeatAudioSec - currBeatAudioSec,
    isCompoundMeter,
    hasNextBeat,
  });
}

describe('drawMetronomeHalo — Pistes B + C & Bornes MeasureTimeline', () => {
  beforeEach(() => {
    clearMeasureTimeline();
  });

  it('calcule proportionnellement Piste C (binaire vs ternaire) et garantit >= 20 % en phase off à 60/100/160/220 BPM', () => {
    const envBin100 = evalBeat(1.3, 1.0, 1.6, false, true);
    expect(envBin100.leadMs).toBeCloseTo(150, 5);
    expect(envBin100.decayMs).toBeCloseTo(190, 5);
    expect(envBin100.phase).toBe('off');
    expect(envBin100.opacity).toBe(0);

    const envTern100 = evalBeat(1.45, 1.0, 1.9, true, true);
    expect(envTern100.leadMs).toBe(160);
    expect(envTern100.phase).toBe('off');

    const envTern200 = evalBeat(1.2, 1.0, 1.45, true, true);
    expect(envTern200.leadMs).toBeCloseTo(150, 5);

    const bpm220BeatSec = 60 / 220;
    const env220 = evalBeat(1.0 + bpm220BeatSec * 0.52, 1.0, 1.0 + bpm220BeatSec, false, true);
    expect(env220.leadMs).toBeLessThanOrEqual(bpm220BeatSec * 1000 * 0.34 + 1e-6);
    expect(env220.leadMs + env220.decayMs).toBeLessThanOrEqual(bpm220BeatSec * 1000 * 0.80 + 1e-6);
    expect(env220.phase).toBe('off');

    for (const bpm of [60, 100, 160, 220]) {
      for (const compound of [false, true]) {
        const durSec = compound ? 90 / bpm : 60 / bpm;
        let offSamples = 0;
        const samples = 100;
        for (let i = 0; i < samples; i++) {
          const res = evalBeat(10.0 + ((i + 0.5) / samples) * durSec, 10.0, 10.0 + durSec, compound, true);
          if (res.phase === 'off' && res.opacity === 0) offSamples++;
        }
        expect(offSamples / samples).toBeGreaterThanOrEqual(0.20);
        const probe = evalBeat(10.0 + durSec * 0.5, 10.0, 10.0 + durSec, compound, true);
        expect(probe.leadMs + probe.decayMs).toBeLessThanOrEqual(durSec * 1000 * 0.80 + 1e-6);
      }
    }
  });

  it('applique la double détente Piste B (pré-lueur <= 0.35, saut à 0.92 à -12 ms, continuité C⁰ à 0 ms, plateau 18 ms)', () => {
    const currBeat = 2.0;
    const nextBeat = 2.6;
    const afterNext = 3.2;

    const envPreStart = evalBeat(nextBeat - 0.160, currBeat, nextBeat);
    expect(envPreStart.phase).toBe('pre');
    expect(envPreStart.outerWidth).toBe(PRE_OUTER_STROKE_WIDTH);
    expect(envPreStart.innerWidth).toBe(PRE_INNER_STROKE_WIDTH);
    expect(envPreStart.opacity).toBeGreaterThan(0);

    const envPreEnd = evalBeat(nextBeat - (DISPLAY_LEAD_MS + 0.01) / 1000, currBeat, nextBeat);
    expect(envPreEnd.phase).toBe('pre');
    expect(envPreEnd.opacity).toBeLessThanOrEqual(PRE_GLOW_MAX_OPACITY);
    expect(envPreEnd.opacity).toBeGreaterThan(0.34);

    const envJump = evalBeat(nextBeat - DISPLAY_LEAD_MS / 1000, currBeat, nextBeat);
    expect(envJump.phase).toBe('impact');
    expect(envJump.opacity).toBe(IMPACT_PEAK_OPACITY);
    expect(envJump.outerWidth).toBe(IMPACT_OUTER_STROKE_WIDTH);
    expect(envJump.innerWidth).toBe(IMPACT_INNER_STROKE_WIDTH);

    const envBefore = evalBeat(nextBeat - 0.0001, currBeat, nextBeat);
    const envAfter = evalBeat(nextBeat + 0.0001, nextBeat, afterNext);
    expect(envBefore.phase).toBe('impact');
    expect(envAfter.phase).toBe('impact');
    expect(envBefore.opacity).toBe(IMPACT_PEAK_OPACITY);
    expect(envAfter.opacity).toBe(IMPACT_PEAK_OPACITY);

    const crestEndSec = nextBeat + (CREST_HOLD_MS - DISPLAY_LEAD_MS) / 1000;
    expect(evalBeat(crestEndSec - 0.0001, nextBeat, afterNext).opacity).toBe(IMPACT_PEAK_OPACITY);

    const envPostDecay = evalBeat(crestEndSec + 0.05, nextBeat, afterNext);
    expect(envPostDecay.phase).toBe('impact');
    expect(envPostDecay.opacity).toBeLessThan(IMPACT_PEAK_OPACITY);
    expect(envPostDecay.opacity).toBeGreaterThan(0);

    const envEndDecay = evalBeat(nextBeat + (190 - DISPLAY_LEAD_MS + 0.1) / 1000, nextBeat, afterNext);
    expect(envEndDecay.phase).toBe('off');
    expect(envEndDecay.opacity).toBe(0);
  });

  it('supprime toute pré-lueur quand hasNextBeat est faux et reste uniforme entre tous les temps', () => {
    const envNoNextPre = evalBeat(1.55, 1.0, 1.6, false, false);
    const envNoNextLead = evalBeat(1.595, 1.0, 1.6, false, false);
    expect(envNoNextPre.phase).toBe('off');
    expect(envNoNextLead.phase).toBe('off');

    expect(evalBeat(10.02, 10.0, 10.6)).toEqual(evalBeat(10.62, 10.6, 11.2));
    expect(isCompoundTimeSig('6/8')).toBe(true);
    expect(isCompoundTimeSig('9/8')).toBe(true);
    expect(isCompoundTimeSig('12/8')).toBe(true);
    expect(isCompoundTimeSig('4/4')).toBe(false);
  });

  it('expose currBeatAudioSec, nextBeatAudioSec et beatDurationSec sur resolveVisualCursor (tempo constant et rampe)', () => {
    recordMeasureSpan({
      seqId: 1,
      measureIdx: 0,
      nextMeasureIdx: 1,
      startAudioSec: 10.0,
      totalMeasures: 2,
      fallbackBpm: 100,
      measureTimeSigs: { 0: '4/4', 1: '6/8' },
    });

    const curLastBeat = resolveVisualCursor(12.1);
    expect(curLastBeat.valid).toBe(true);
    expect(curLastBeat.beatIdx).toBe(3);
    expect(curLastBeat.currBeatAudioSec).toBeCloseTo(11.8, 6);
    expect(curLastBeat.nextBeatAudioSec).toBeCloseTo(curLastBeat.endAudioSec!, 6);
    expect(curLastBeat.beatDurationSec).toBeCloseTo(0.6, 6);

    const curNext68 = resolveVisualCursor(12.5);
    expect(curNext68.currTimeSig).toBe('6/8');
    expect(curNext68.beatsCount).toBe(2);
    expect(curNext68.currBeatAudioSec).toBeCloseTo(12.4, 6);
    expect(curNext68.nextBeatAudioSec).toBeCloseTo(13.3, 6);
    expect(curNext68.beatDurationSec).toBeCloseTo(0.9, 6);

    clearMeasureTimeline();
    recordMeasureSpan({
      seqId: 2,
      measureIdx: 0,
      nextMeasureIdx: 1,
      startAudioSec: 20.0,
      totalMeasures: 2,
      fallbackBpm: 100,
      measureBpms: [100, 140],
      measureBpmTransitions: { 0: 'linear' },
      measureTimeSigs: { 0: '4/4', 1: '4/4' },
    });

    const rampBeat0 = resolveVisualCursor(20.1);
    const rampBeat3 = resolveVisualCursor(21.75);
    expect(rampBeat0.hasRamp).toBe(true);
    expect(rampBeat0.currBeatAudioSec).toBeCloseTo(20.0, 6);
    expect(rampBeat3.nextBeatAudioSec).toBeCloseTo(rampBeat3.endAudioSec!, 6);
    expect(rampBeat3.beatDurationSec).toBeLessThan(rampBeat0.beatDurationSec);
  });
});
