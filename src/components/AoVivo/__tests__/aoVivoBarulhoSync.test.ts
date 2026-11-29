// @ts-ignore — vitest est exécuté via npx vitest hors devDependencies locales
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { evaluateAndApplyAoVivoPose } from '../../../audio/animations/aoVivoPoseEvaluator';
import { consumeBarulhoStepPlan, isBarulhoRollActive, resetBarulhoRollState } from '../../../audio/animations/barulhoRollPlanner';
import { buildPreviewAoVivoTimeline } from '../aoVivoHitTable';
import { computeAoVivoHitLeadMs } from '../aoVivoHitTiming';
import { createAoVivoDomWriteCache } from '../aoVivoTimelineTypes';

function makeMockSvg() {
  const mk = () => ({ style: { transform: '', opacity: '' }, setAttribute: vi.fn(), getAttribute: () => '1', isConnected: true });
  const nodeMap = new Map<string, any>();
  return {
    style: { transform: '', transition: '', transformOrigin: '' },
    animate: vi.fn(),
    querySelector: (sel: string) => { if (!nodeMap.has(sel)) nodeMap.set(sel, mk()); return nodeMap.get(sel); },
    querySelectorAll: () => [],
  } as unknown as SVGSVGElement;
}

describe('Ao Vivo — Synchronisation Temporelle hitTime & Continuité Analytique du Barulho (B, b, /, .)', () => {
  beforeEach(() => {
    resetBarulhoRollState();
  });

  it('computes exact compensated leadMs from lookahead + outputLatency + bluetoothVisualOffsetSec without post-impact lag', () => {
    expect(computeAoVivoHitLeadMs({ time: 10.2 }, 0, 10.1, 0.05, 0)).toBe(150);
    expect(computeAoVivoHitLeadMs({ time: 10.2 }, 0, 10.1, 0.05, 0.12)).toBe(270);
    expect(computeAoVivoHitLeadMs({ time: 10.2 }, 0, 10.26, 0.05, 0)).toBe(0);
  });

  it('plans start -> continue (ramp & weak b) -> stop across B / / b . and bounded 1-step on B 0', () => {
    const seq = ['B', '/', 'b', '.'];
    const p0 = consumeBarulhoStepPlan('alfaia', 'B', seq, 0, false);
    expect(p0).toMatchObject({ action: 'start', sustain: true, amplitude: 1 });
    expect(isBarulhoRollActive('alfaia')).toBe(true);

    const p1 = consumeBarulhoStepPlan('alfaia', '/', seq, 1, false);
    expect(p1.action).toBe('continue');
    expect(p1.sustain).toBe(true);
    expect(p1.amplitude).toBeGreaterThan(0.6);
    expect(p1.amplitude).toBeLessThan(1);

    const p2 = consumeBarulhoStepPlan('alfaia', 'b', seq, 2, false);
    expect(p2).toMatchObject({ action: 'continue', sustain: true, amplitude: 0.6 });

    const p3 = consumeBarulhoStepPlan('alfaia', '.', seq, 3, false);
    expect(p3.action).toBe('stop');
    expect(isBarulhoRollActive('alfaia')).toBe(false);

    const single = consumeBarulhoStepPlan('caixa', 'B', ['B', '0'], 0, false);
    expect(single).toMatchObject({ action: 'start', sustain: false, amplitude: 1 });
    expect(isBarulhoRollActive('caixa')).toBe(false);
  });

  it('évalue le roulement analytique continu B / b . sur les 7 familles avec 0 appel el.animate()', () => {
    const steps = ['B', '/', 'b', '.'];
    for (const fam of ['alfaia', 'caixa', 'tarol', 'timbal', 'agbe', 'mineiro', 'gongue'] as const) {
      const left = makeMockSvg(), right = makeMockSvg(), gongue = makeMockSvg(), agbe = makeMockSvg() as unknown as SVGGElement, mineiro = makeMockSvg();
      const tl = buildPreviewAoVivoTimeline({ family: fam, activeTrack: null, isLeftHanded: false, steps, startHitSec: 2.0, stepDurMs: 150 });
      const refs = { leftStickEl: left, rightStickEl: right, gongueStickEl: gongue, agbeWholeEl: agbe, mineiroStickEl: mineiro, haloEl: null, geometry: { targetX: 100, targetY: 100, width: 200, height: 200 } };
      const cache = createAoVivoDomWriteCache();

      // Oscillation harmonique continue pendant B (2.02s), / (2.18s) et b (2.33s), puis relâchement sur . (2.46s -> 2.70s)
      const w1 = evaluateAndApplyAoVivoPose(2.02, tl, refs, cache);
      const w2 = evaluateAndApplyAoVivoPose(2.045, tl, refs, cache);
      const w3 = evaluateAndApplyAoVivoPose(2.18, tl, refs, cache);
      const w4 = evaluateAndApplyAoVivoPose(2.70, tl, refs, cache);
      expect(w1 + w2 + w3 + w4).toBeGreaterThan(0);
      expect(evaluateAndApplyAoVivoPose(2.75, tl, refs, cache)).toBe(0);
      expect((left as any).animate).not.toHaveBeenCalled();
      expect((right as any).animate).not.toHaveBeenCalled();
    }
  });
});
