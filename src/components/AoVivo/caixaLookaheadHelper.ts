/**
 * caixaLookaheadHelper.ts — Réinitialisation au repos Caixa/Tarol & ré-export lookahead (< 35 L, `0` WAAPI).
 */
import { getCaixaShadowRestTransform, getCaixaStickRestTransform, resolveCaixaActiveFamily } from '../../audio/animations/caixaKinematics';
import { findCaixaSameHandLookahead } from './caixaSameHandLookahead';

export { findCaixaSameHandLookahead };

export function resetCaixaSticksAndShadows(
  instId: string, leftStickEl: SVGSVGElement | null, rightStickEl: SVGSVGElement | null
): void {
  const family = resolveCaixaActiveFamily(instId);
  [leftStickEl, rightStickEl].forEach((el, idx) => {
    if (!el) return;
    const isLeft = idx === 0;
    el.style.transition = 'none';
    el.style.transform = getCaixaStickRestTransform(isLeft, family);
    const sh = el.querySelector('[data-stick-shadow]') as SVGGElement | null;
    if (sh) sh.style.transform = getCaixaShadowRestTransform(isLeft, family);
  });
}
