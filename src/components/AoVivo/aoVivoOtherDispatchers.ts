/**
 * aoVivoOtherDispatchers.ts — Réinitialisation au repos Gonguê, Agbê & Mineiro (< 40 L, `0` WAAPI).
 */
import { CONFIG_AGBE_LAB, getAgbeRestTransform, resetAgbePostureMemory } from '../../audio/animations/agbeKeyframes';
import { resetBarulhoRollState } from '../../audio/animations/barulhoRollPlanner';
import { stopGongueTwoNodeAnimation } from '../../audio/animations/gongueKinematics';
import { getMineiroRestTransform, resetMineiroPostureMemory } from '../../audio/animations/mineiroKeyframes';
import { getGongueStaticPoseState, updateGongueStickGeometry } from './GongueStickSvg';

export function resetGongueStickAndShadow(isLeftHanded: boolean, gongueStickEl: SVGSVGElement | null): void {
  resetBarulhoRollState();
  stopGongueTwoNodeAnimation();
  updateGongueStickGeometry(gongueStickEl, getGongueStaticPoseState(), isLeftHanded);
}

export function resetAgbeAndMineiroRest(agbeWholeEl: SVGGElement | null, mineiroStickEl: SVGSVGElement | null): void {
  resetBarulhoRollState();
  resetAgbePostureMemory();
  resetMineiroPostureMemory();
  if (agbeWholeEl) {
    agbeWholeEl.style.transition = 'none';
    agbeWholeEl.style.transformOrigin = `50% ${CONFIG_AGBE_LAB.pivotYPercent}%`;
    agbeWholeEl.style.transform = getAgbeRestTransform();
  }
  if (mineiroStickEl) {
    mineiroStickEl.style.transition = 'none';
    mineiroStickEl.style.transform = getMineiroRestTransform();
  }
}
