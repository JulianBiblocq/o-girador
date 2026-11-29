/**
 * alfaiaLookaheadHelper.ts — Réinitialisation au repos Alfaia & ré-export lookahead (< 40 L, `0` WAAPI).
 */
import { AlfaiaSecondaryStickFamily, getAlfaiaShadowRestTransform, getAlfaiaStickRestTransform } from '../../audio/animations/alfaiaKinematics';
import { resetAlfaiaMuffleState } from './alfaiaMuffleReleaseHelper';
import { findSameHandLookahead } from './alfaiaSameHandLookahead';
import { resolveAlfaiaSecondaryFamily } from './AlfaiaSticksOverlay';

export { findSameHandLookahead };

export function resetAlfaiaSticksAndShadows(
  activeTrack: any, isLeftHanded: boolean, leftStickEl: SVGSVGElement | null, rightStickEl: SVGSVGElement | null
): void {
  resetAlfaiaMuffleState();
  const secFamily = resolveAlfaiaSecondaryFamily(activeTrack);
  const applyRest = (el: SVGSVGElement | null, isLeftSide: boolean, fam: AlfaiaSecondaryStickFamily) => {
    if (!el) return;
    el.style.transition = 'none';
    el.style.transform = getAlfaiaStickRestTransform(isLeftSide, fam);
    const tipEl = el.querySelector('[data-bacalhau-tip]') as SVGGElement | null;
    if (tipEl) tipEl.style.transform = 'rotateZ(0deg) skewX(0deg) scaleX(1)';
    const shadowEl = el.querySelector('[data-stick-shadow]') as SVGGElement | null;
    if (shadowEl) shadowEl.style.transform = getAlfaiaShadowRestTransform(isLeftSide);
  };
  applyRest(leftStickEl, true, isLeftHanded ? 'macaneta' : secFamily);
  applyRest(rightStickEl, false, isLeftHanded ? secFamily : 'macaneta');
}
