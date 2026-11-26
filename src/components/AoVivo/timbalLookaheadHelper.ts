/**
 * timbalLookaheadHelper.ts — Réinitialisation au repos Timbal & ré-export lookahead (< 35 L, `0` WAAPI).
 */
import { CONFIG_TIMBAL_HANDS, getTimbalHandRestTransform, getTimbalShadowRestTransform } from '../../audio/animations/timbalKinematics';
import { applyTimbalSlapBiomechanics } from './TimbalHandSvgs';
import { findTimbalSameHandLookahead, TimbalLookaheadResult } from './timbalSameHandLookahead';

export { findTimbalSameHandLookahead };
export type { TimbalLookaheadResult };

export function resetTimbalHandsAndShadows(leftStickEl: SVGSVGElement | null, rightStickEl: SVGSVGElement | null): void {
  [leftStickEl, rightStickEl].forEach((el, idx) => {
    if (!el) return;
    const isLeft = idx === 0;
    el.style.transition = 'none';
    el.style.transform = getTimbalHandRestTransform(isLeft);
    applyTimbalSlapBiomechanics(el, CONFIG_TIMBAL_HANDS.posePreview === 'slap');
    const shEl = el.querySelector('[data-hand-shadow]') as SVGGElement | null;
    if (shEl) shEl.style.transform = getTimbalShadowRestTransform(isLeft);
  });
}
