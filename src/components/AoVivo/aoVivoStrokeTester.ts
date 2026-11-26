import React from 'react';
import { CONFIG_AGBE_LAB, getAgbeImpactPoseTransform, resetAgbePostureMemory } from '../../audio/animations/agbeKeyframes';
import { CONFIG_ALFAIA_STICKS, getAlfaiaImpactPoseTransform, getAlfaiaShadowRestTransform, getAlfaiaStickRestTransform } from '../../audio/animations/alfaiaKinematics';
import { AoVivoLabPreviewFamily, setAoVivoLabPreviewFamily, setIsAoVivoLabOpen } from '../../audio/animations/aoVivoConfigStorage';
import { resetBarulhoRollState } from '../../audio/animations/barulhoRollPlanner';
import { getCaixaImpactPoseTransform, getCaixaStickRestTransform, resolveCaixaActiveFamily } from '../../audio/animations/caixaKinematics';
import { buildGonguePoseForStroke, resetGonguePostureMemory, stopGongueTwoNodeAnimation } from '../../audio/animations/gongueKinematics';
import { resetHandPostureMemory } from '../../audio/animations/handTransitionEngine';
import { getMineiroImpactPoseTransform, resetMineiroPostureMemory } from '../../audio/animations/mineiroKeyframes';
import { getTimbalHandRestTransform, getTimbalImpactPoseTransform } from '../../audio/animations/timbalKinematics';
import { useSequencerStore } from '../../stores/useSequencerStore';
import { resetAlfaiaSticksAndShadows } from './alfaiaLookaheadHelper';
import { resetAlfaiaMuffleState } from './alfaiaMuffleReleaseHelper';
import { resolveAlfaiaSecondaryFamily } from './AlfaiaSticksOverlay';
import { resetAgbeAndMineiroRest, resetGongueStickAndShadow } from './aoVivoOtherDispatchers';
import { stopAoVivoPreviewRunner, triggerAoVivoPreviewSteps } from './aoVivoPreviewRunner';
import { cancelAoVivoShockwave } from './AoVivoShockwave';
import { TESTER_SEQUENCES, TESTER_STROKES, type TesterFamily } from './aoVivoTesterCatalog';
import { resetCaixaSticksAndShadows } from './caixaLookaheadHelper';
import { updateGongueStickGeometry } from './GongueStickSvg';
import { AoVivoResolvedFamily, findTrackForAoVivoFamily, resolveTrackAoVivoFamily } from './resolveAoVivoFamily';
import { resetTimbalHandsAndShadows } from './timbalLookaheadHelper';
import { applyTimbalSlapBiomechanics } from './TimbalHandSvgs';

export { TESTER_SEQUENCES, TESTER_STROKES, type TesterFamily };

interface TesterRefs {
  instId: string; activeTrack: any; isLeftHanded: boolean;
  leftStickRef: React.RefObject<SVGSVGElement | null>; rightStickRef: React.RefObject<SVGSVGElement | null>;
  gongueStickRef: React.RefObject<SVGSVGElement | null>; agbeWholeRef: React.RefObject<SVGGElement | null>;
  mineiroStickRef: React.RefObject<SVGSVGElement | null>; haloRef: React.RefObject<HTMLDivElement | null>;
  geometryRef: React.MutableRefObject<{ targetX: number; targetY: number; width: number; height: number }>;
}

let currentRefs: TesterRefs | null = null;
export function registerAoVivoTesterRefs(refs: TesterRefs): void { currentRefs = refs; }

function resolveTesterAoVivoFamily(fam: TesterFamily, instId: string): AoVivoResolvedFamily {
  if (fam === 'caixa') return instId === 'tarol' ? 'tarol' : 'caixa';
  return fam;
}

function getDomRefsFromTester() {
  if (!currentRefs) return null;
  return {
    leftStickEl: currentRefs.leftStickRef.current, rightStickEl: currentRefs.rightStickRef.current,
    mineiroStickEl: currentRefs.mineiroStickRef.current, agbeWholeEl: currentRefs.agbeWholeRef.current,
    gongueStickEl: currentRefs.gongueStickRef.current, haloEl: currentRefs.haloRef.current,
    geometry: currentRefs.geometryRef.current,
  };
}

export function triggerSequenceStep(fam: TesterFamily, steps: string[], stepIdx: number, stepMs = 260): void {
  if (!currentRefs || steps.length === 0) return;
  const n = steps.length, idx = stepIdx % n;
  const windowSteps = [steps[idx], steps[(idx + 1) % n]];
  triggerAoVivoPreviewSteps({
    family: resolveTesterAoVivoFamily(fam, currentRefs.instId), activeTrack: currentRefs.activeTrack,
    isLeftHanded: currentRefs.isLeftHanded, steps: windowSteps, stepDurMs: stepMs, getRefs: getDomRefsFromTester,
  });
}

export function triggerSingleTestStroke(fam: TesterFamily, stroke: string): void {
  if (!currentRefs) return;
  resetBarulhoRollState(); resetHandPostureMemory(); resetGonguePostureMemory(); resetAgbePostureMemory(); resetMineiroPostureMemory();
  triggerAoVivoPreviewSteps({
    family: resolveTesterAoVivoFamily(fam, currentRefs.instId), activeTrack: currentRefs.activeTrack,
    isLeftHanded: currentRefs.isLeftHanded, steps: [stroke, '0'], stepDurMs: 260, getRefs: getDomRefsFromTester,
  });
}

export function applyFrozenImpactPose(fam: TesterFamily, stroke: string): void {
  if (!currentRefs) return;
  stopAoVivoPreviewRunner();
  const { instId, activeTrack, isLeftHanded, leftStickRef, rightStickRef, gongueStickRef, agbeWholeRef, mineiroStickRef, haloRef } = currentRefs;
  cancelAoVivoShockwave(haloRef.current);
  const lEl = leftStickRef.current, rEl = rightStickRef.current, gEl = gongueStickRef.current, agEl = agbeWholeRef.current, mEl = mineiroStickRef.current;
  const domEl = isLeftHanded ? lEl : rEl, secEl = isLeftHanded ? rEl : lEl, sUp = stroke.toUpperCase();

  if (fam === 'alfaia') {
    const secFam = stroke === 'I' ? 'bacalhau' : resolveAlfaiaSecondaryFamily(activeTrack);
    const hitDom = ['D', 'C', 'X', 'B'].includes(sUp), hitSec = ['E', 'A', 'I', 'C', 'X', 'B'].includes(sUp);
    if (domEl) domEl.style.transform = hitDom ? getAlfaiaImpactPoseTransform(stroke, isLeftHanded, 'macaneta') : getAlfaiaStickRestTransform(isLeftHanded, 'macaneta');
    if (secEl) {
      secEl.style.transform = hitSec ? getAlfaiaImpactPoseTransform(stroke, !isLeftHanded, secFam) : getAlfaiaStickRestTransform(!isLeftHanded, secFam);
      const sh = secEl.querySelector('[data-stick-shadow]') as SVGGElement | null;
      if (sh) sh.style.transform = sUp === 'A' ? 'translate(0px, 0px) scale(1)' : getAlfaiaShadowRestTransform(!isLeftHanded);
      const tip = secEl.querySelector('[data-bacalhau-tip]') as SVGGElement | null;
      if (tip) { const b = CONFIG_ALFAIA_STICKS.bacalhau, sign = !isLeftHanded ? 1 : -1; tip.style.transform = hitSec && secFam === 'bacalhau' ? `rotateZ(${sign * b.impactBendDeg}deg) skewX(${-sign * +(b.impactBendDeg * 0.65).toFixed(1)}deg) scaleX(${b.impactSquashX})` : 'rotateZ(0deg) skewX(0deg) scaleX(1)'; }
    }
  } else if (fam === 'caixa') {
    const cf = resolveCaixaActiveFamily(instId), hitDom = ['D', 'C', 'X', 'B'].includes(sUp) || stroke === 'A' || stroke === 'R' || stroke === 'F', hitSec = ['E', 'C', 'X', 'B'].includes(sUp) || stroke === 'a' || stroke === 'r' || stroke === 'f';
    if (domEl) domEl.style.transform = hitDom ? getCaixaImpactPoseTransform(stroke, isLeftHanded, cf) : getCaixaStickRestTransform(isLeftHanded, cf);
    if (secEl) secEl.style.transform = hitSec ? getCaixaImpactPoseTransform(stroke, !isLeftHanded, cf) : getCaixaStickRestTransform(!isLeftHanded, cf);
  } else if (fam === 'gongue') {
    stopGongueTwoNodeAnimation(); updateGongueStickGeometry(gEl, buildGonguePoseForStroke(stroke, true), isLeftHanded);
  } else if (fam === 'agbe' && agEl) {
    agEl.style.transformOrigin = `50% ${CONFIG_AGBE_LAB.pivotYPercent}%`;
    agEl.style.transform = getAgbeImpactPoseTransform(stroke);
  } else if (fam === 'mineiro' && mEl) {
    mEl.style.transform = getMineiroImpactPoseTransform(stroke, isLeftHanded);
  } else {
    const hitDom = ['G', 'S', 'T', 'A', 'P', 'D'].includes(stroke) || ['F', 'V', 'C', 'X', 'B'].includes(sUp);
    const hitSec = ['g', 's', 't', 'a', 'p', 'd'].includes(stroke) || ['F', 'V', 'C', 'X', 'B'].includes(sUp);
    const isSlapOrClap = sUp === 'S' || sUp === 'T' || sUp === 'V' || sUp === 'C' || sUp === 'X';
    if (domEl) { domEl.style.transform = hitDom ? getTimbalImpactPoseTransform(stroke, isLeftHanded) : getTimbalHandRestTransform(isLeftHanded, true); applyTimbalSlapBiomechanics(domEl, hitDom && isSlapOrClap); }
    if (secEl) { secEl.style.transform = hitSec ? getTimbalImpactPoseTransform(stroke, !isLeftHanded) : getTimbalHandRestTransform(!isLeftHanded, true); applyTimbalSlapBiomechanics(secEl, hitSec && isSlapOrClap); }
  }
}

export function clearFrozenPose(fam: TesterFamily): void {
  if (!currentRefs) return;
  stopAoVivoPreviewRunner();
  resetBarulhoRollState(); resetHandPostureMemory(); resetGonguePostureMemory(); resetAgbePostureMemory(); resetMineiroPostureMemory(); resetAlfaiaMuffleState();
  const { instId, activeTrack, isLeftHanded, leftStickRef, rightStickRef, gongueStickRef, agbeWholeRef, mineiroStickRef, haloRef } = currentRefs;
  cancelAoVivoShockwave(haloRef.current);
  if (fam === 'alfaia') resetAlfaiaSticksAndShadows(activeTrack, isLeftHanded, leftStickRef.current, rightStickRef.current);
  else if (fam === 'caixa') resetCaixaSticksAndShadows(instId === 'tarol' ? 'tarol' : 'caixa', leftStickRef.current, rightStickRef.current);
  else if (fam === 'gongue') resetGongueStickAndShadow(isLeftHanded, gongueStickRef.current);
  else if (fam === 'agbe' || fam === 'mineiro') resetAgbeAndMineiroRest(agbeWholeRef.current, mineiroStickRef.current);
  else resetTimbalHandsAndShadows(leftStickRef.current, rightStickRef.current);
}

export function selectAoVivoLabInstrument(fam: AoVivoLabPreviewFamily): void {
  const st = useSequencerStore.getState(), match = findTrackForAoVivoFamily(st.tracks || [], fam);
  if (match) { st.setActiveAoVivoTrackId(match.id); if (st.isFocusActive && st.setFocusTrackId) st.setFocusTrackId(match.id); }
  setAoVivoLabPreviewFamily(fam);
}

export function openAoVivoLabWithActiveTrack(preferredTrackId?: number | string | null): void {
  const st = useSequencerStore.getState();
  setAoVivoLabPreviewFamily(null);
  if (st.activeAoVivoTrackId === null) {
    const firstPerc = (st.tracks || []).find((t: any) => !t.isBusFolder && !t.isLinkFolder && resolveTrackAoVivoFamily(t, st.tracks).family !== null);
    const fallbackId = preferredTrackId ?? st.focusTrackId ?? firstPerc?.id ?? st.tracks?.[0]?.id ?? null;
    if (fallbackId !== null && fallbackId !== undefined) st.setActiveAoVivoTrackId(Number(fallbackId));
  }
  setIsAoVivoLabOpen(true);
}
