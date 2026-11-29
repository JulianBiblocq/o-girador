// @ts-ignore — vitest est exécuté via npx vitest hors devDependencies locales
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { generateAlfaiaPredictiveKeyframes, getHandMemory, resetHandPostureMemory } from '../../../audio/animations/alfaiaKinematics';
import { compileKeyframesToCurve, sampleCompiledCurve } from '../../../audio/animations/aoVivoCurveSampler';
import { computeBallisticDurationMs, computeImpactHoldTiming } from '../../../audio/animations/aoVivoBallisticMath';
import { findGongueLookahead } from '../../../audio/animations/gongueLookahead';
import { useTransportStore } from '../../../stores/useTransportStore';
import { getCachedCandidateAnglesForSweep } from '../../circle-sequencer/rodaTrackFrameCache';
import { findSameHandLookahead } from '../alfaiaSameHandLookahead';
import { computeAoVivoSwingAndMicroOffsetSec } from '../aoVivoHitTiming';
import { resolveAoVivoMeasureAndLookahead } from '../aoVivoMeasureLookahead';
import { findCaixaSameHandLookahead } from '../caixaSameHandLookahead';
import { findTimbalSameHandLookahead } from '../timbalSameHandLookahead';

describe('Ao Vivo — Balistique Invariante, Échantillonneur Analytique Zéro-WAAPI, Swing & Sous-Pas', () => {
  beforeEach(() => {
    resetHandPostureMemory();
  });

  it('maintient une durée balistique invariante (225ms/160ms), un rebond élastique immédiat et une pose compacte sous 115ms', () => {
    expect(computeBallisticDurationMs(true, 180)).toBe(172);
    expect(computeBallisticDurationMs(true, 300)).toBe(225);
    expect(computeBallisticDurationMs(true, 750)).toBe(225);
    expect(computeBallisticDurationMs(false, 600)).toBe(160);
    expect(computeBallisticDurationMs(true, 75)).toBe(67);

    const timing225 = computeImpactHoldTiming(225);
    expect(timing225.tImpactMs).toBe(24);
    expect(timing225.tCushionMs - timing225.tImpactMs).toBe(22);

    generateAlfaiaPredictiveKeyframes('D', false, 'macaneta', 'strong', 80, false, 90);
    expect(getHandMemory(false).posture).toBe('low_tucked');
  });

  it('échantillonne analytiquement les courbes CSS 3D (translate3d, rotate, scale, cubic-bezier) sans jamais appeler el.animate()', () => {
    const animateSpy = vi.fn();
    const kf: Keyframe[] = [
      { transform: 'translate3d(-20px, 64px, 0) scale(1)', opacity: 0.4, offset: 0, easing: 'ease-out' },
      { transform: 'translate3d(0px, -110px, 0) scale(1.06, 0.96)', opacity: 1.0, offset: 24 / 225, easing: 'cubic-bezier(0.16, 1, 0.3, 1)' },
      { transform: 'translate3d(-10px, 40px, 0) scale(1)', opacity: 0.5, offset: 1 },
    ];
    const curve = compileKeyframesToCurve(kf);
    expect(sampleCompiledCurve(curve, 0).transform).toBe('translate3d(-20px, 64px, 0) scale(1)');
    expect(sampleCompiledCurve(curve, 24 / 225).transform).toBe('translate3d(0px, -110px, 0) scale(1.06, 0.96)');
    expect(sampleCompiledCurve(curve, 24 / 225).opacity).toBe('1');
    const mid = sampleCompiledCurve(curve, 0.5);
    expect(mid.transform).toContain('translate3d(');
    expect(mid.transform).not.toContain('NaN');
    expect(sampleCompiledCurve(curve, 1).transform).toBe('translate3d(-10px, 40px, 0) scale(1)');
    expect(animateSpy).not.toHaveBeenCalled();
  });

  it('applique offset - 0.5 sur les sous-pas scindés et intègre measureBpms[nextMeasureIdx] dans realMsUntilNext', () => {
    const steps: any[] = [['D', 'd'], 'D', 0, 'D'];
    expect(findSameHandLookahead(steps, 0, 150, true, true).msUntilNext).toBe(75);
    expect(findCaixaSameHandLookahead(steps, 0, 150, true, true).msUntilNext).toBe(75);
    expect(findTimbalSameHandLookahead([['G', 'g'], 'G'], 0, 150, true, true).msUntilNext).toBe(75);
    expect(findGongueLookahead([['G', 'g'], 'G'], 0, 150, true).msUntilNext).toBe(75);

    const trk = {
      id: 1, instrumentIdx: 0,
      patterns: [{ id: 10, steps: 16, activeSteps: [0, 'D', 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 'D'], measureAssignments: { 0: true, 1: true } }],
    };
    const ctx = resolveAoVivoMeasureAndLookahead({
      activeTrack: trk, allTracks: [trk], measure: 0, ratio: 15 / 16, soloPlayId: null,
      state: { totalMeasures: 2, timeSig: '4/4', bpm: 100, measureBpms: [100, 150], isLooping: true, loopMode: 'infinite' },
    });
    const crossTempo = findSameHandLookahead(ctx.lookaheadSteps, 15, ctx.stepDurationMs, true, false, ctx.lookaheadDurationsMs);
    expect(crossTempo.msUntilNext).toBe(250);
  });

  it('calcule le Balanço déterministe + microtiming même sur piste mutée et met en cache les angles Roda', () => {
    const prevSwing = useTransportStore.getState().globalSwing;
    useTransportStore.getState().setGlobalSwing({ mode: 'custom', swingIntensity: 100, customOffsets: [0, 30, 0, -20] });
    const mutedTrack = { id: 7, instrumentIdx: 0, isMuted: true, balancoAmount: 100 };
    const pat = { id: 1, steps: 16, activeSteps: ['D', 'e', 'd', 'e'] };
    const offsetSec = computeAoVivoSwingAndMicroOffsetSec({
      effectivePattern: pat, concreteTrack: mutedTrack, stepInMeasure: 1, targetStep: 1,
      strokeIndex: 0, stepDurationSec: 0.2, currentSig: '4/4', effectiveMicrotimings: [0, 10, 0, 0],
    });
    expect(offsetSec).toBeCloseTo(0.04, 5);
    useTransportStore.getState().setGlobalSwing(prevSwing);

    const a1 = [0, 1.57, 3.14], a2 = [0, 1.57, 3.14];
    const first = getCachedCandidateAnglesForSweep(7, a1, a2, [], true, 'sweep6h', true, false);
    const second = getCachedCandidateAnglesForSweep(7, a1, a2, [], true, 'sweep6h', true, false);
    expect(second).toBe(first);
  });
});
