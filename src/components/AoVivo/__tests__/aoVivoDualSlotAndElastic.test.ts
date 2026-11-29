// @ts-ignore — vitest est exécuté via npx vitest hors devDependencies locales
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { generateAgbeKeyframes, resetAgbePostureMemory } from '../../../audio/animations/agbeKeyframes';
import { generateAlfaiaPredictiveKeyframes, getAlfaiaImpactPoseTransform, getHandMemory, resetHandPostureMemory } from '../../../audio/animations/alfaiaKinematics';
import { computeElasticImpactTiming } from '../../../audio/animations/aoVivoBallisticMath';
import { evaluateAndApplyAoVivoPose } from '../../../audio/animations/aoVivoPoseEvaluator';
import { generateMineiroKeyframes, resetMineiroPostureMemory } from '../../../audio/animations/mineiroKeyframes';
import { generateTimbalPredictiveKeyframes } from '../../../audio/animations/timbalKinematics';
import { buildPreviewAoVivoTimeline } from '../aoVivoHitTable';
import { createAoVivoDomWriteCache } from '../aoVivoTimelineTypes';

function makeStickSvg() {
  const child = () => ({ style: { transform: '', opacity: '' }, getAttribute: () => '1', isConnected: true });
  const sh = child(), tip = child(), f0 = child();
  return {
    style: { transform: '', transformOrigin: '' },
    animate: vi.fn(),
    querySelector: (sel: string) => (sel.includes('shadow') ? sh : sel.includes('bacalhau') ? tip : child()),
    querySelectorAll: (sel: string) => (sel.includes('finger') ? [f0] : []),
  } as unknown as SVGSVGElement;
}

describe('Ao Vivo — Évaluateur Analytique Zéro-Écriture au Repos & Fidélité Biomécanique 7 Familles', () => {
  beforeEach(() => {
    resetHandPostureMemory();
    resetMineiroPostureMemory();
    resetAgbePostureMemory();
  });

  it('évalue la pose exacte à t === hitSec sans el.animate(), maintient Abafado A pressé et effectue 0 écriture DOM au repos', () => {
    const leftEl = makeStickSvg(), rightEl = makeStickSvg();
    const pRing = { style: { transform: '', opacity: '0' }, isConnected: true };
    const sRing = { style: { transform: '', opacity: '0' }, isConnected: true };
    const haloEl = {
      style: { transform: '' },
      querySelector: (s: string) => (s.includes('primary') ? pRing : sRing),
    } as unknown as HTMLDivElement;

    const tl = buildPreviewAoVivoTimeline({
      family: 'alfaia', activeTrack: null, isLeftHanded: false, steps: ['D', 'A', 0, 'D'], startHitSec: 1.0, stepDurMs: 200,
    });
    const refs = { leftStickEl: leftEl, rightStickEl: rightEl, mineiroStickEl: null, agbeWholeEl: null, gongueStickEl: null, haloEl, geometry: { targetX: 120, targetY: 140, width: 300, height: 300 } };
    const cache = createAoVivoDomWriteCache();

    // À t === 1.000s exact (frappe D main droite) : pose d'impact exacte + shockwave actif !
    evaluateAndApplyAoVivoPose(1.0, tl, refs, cache);
    expect(rightEl.style.transform).toBe(getAlfaiaImpactPoseTransform('D', false, 'macaneta'));
    expect(Number(pRing.style.opacity)).toBeGreaterThan(0.4);
    expect((rightEl as any).animate).not.toHaveBeenCalled();

    // Après la fin de toute la séquence (t = 3.0s) : 1re passe pose le repos + éteint le halo, 2e passe = 0 écriture DOM !
    evaluateAndApplyAoVivoPose(3.0, tl, refs, cache);
    expect(pRing.style.opacity).toBe('0');
    expect(evaluateAndApplyAoVivoPose(3.1, tl, refs, cache)).toBe(0);
    expect(evaluateAndApplyAoVivoPose(3.2, tl, refs, cache)).toBe(0);
  });

  it('préserve la biomécanique Timbal S/P, Alfaia Abafado A, Mineiro bipolaire et Agbê Volta V', () => {
    const t = computeElasticImpactTiming(200);
    expect(t.tCushionMs).toBeGreaterThan(t.tImpactMs);

    const alfaiaOpen = generateAlfaiaPredictiveKeyframes('D', false, 'macaneta', 'strong', 225);
    const impIdx = alfaiaOpen.findIndex((k) => k.offset === computeElasticImpactTiming(225).impactOff);
    expect(alfaiaOpen[impIdx].transform).not.toBe(alfaiaOpen[impIdx + 1].transform);

    const abafado = generateAlfaiaPredictiveKeyframes('A', true, 'bacalhau', 'strong', 225, false);
    expect(abafado[abafado.length - 1].transform).toBe(abafado[abafado.length - 2].transform);
    expect(getHandMemory(true).posture).toBe('pressed_skin');

    const timbalSlap = generateTimbalPredictiveKeyframes('S', false, 'aberto', 225, 'none', 'a', true, 160);
    const endYMatch = String(timbalSlap[timbalSlap.length - 1].transform).match(/translate3d\([^,]+,\s*(-?\d+)px/);
    expect(Number(endYMatch?.[1])).toBeGreaterThan(300);

    const timbalPreso = generateTimbalPredictiveKeyframes('P', false, 'aberto', 240, 'none', 'A', false, 240);
    expect(timbalPreso[1].transform).toBe(timbalPreso[2].transform);

    const minP = generateMineiroKeyframes('P', 'backWeak', false, 200);
    const minNext = generateMineiroKeyframes('p', 'frontStrong', false, 160);
    expect(minNext[0].transform).toBe(minP[minP.length - 1].transform);

    const agbeVolta = generateAgbeKeyframes('V', 100, 'D', false, 225);
    expect(agbeVolta[1].transform).not.toBe(agbeVolta[2].transform);
  });
});
