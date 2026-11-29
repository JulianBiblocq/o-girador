/**
 * aoVivoAlfaiaCompiler.ts — Compilation analytique des frappes Alfaia & helper Barulho commun (< 130 L).
 */
import { getAlfaiaAbafadoPoseTransform } from '../../audio/animations/alfaiaAbafadoKinematics';
import {
  AlfaiaSecondaryStickFamily, CONFIG_ALFAIA_STICKS, generateAlfaiaBarulhoLoopFrames,
  generateAlfaiaPredictiveKeyframes, generateAlfaiaShadowKeyframes,
  generateBacalhauAbafadoTipKeyframes, generateBacalhauTipKeyframes,
  getAlfaiaShadowRestTransform, getAlfaiaStickRestTransform, getHandMemory, getProfileScale,
} from '../../audio/animations/alfaiaKinematics';
import { compileKeyframesToCurve } from '../../audio/animations/aoVivoCurveSampler';
import { computeBallisticDurationMs, computeImpactHoldTiming, isFastRepeatCompactPrep } from '../../audio/animations/aoVivoBallisticMath';
import { BarulhoStepPlan, consumeBarulhoStepPlan } from '../../audio/animations/barulhoRollPlanner';
import { buildTuckedLowTransform, resolveStickStartAndEndTransforms, setHandMemory } from '../../audio/animations/handTransitionEngine';
import { findAlfaiaCrossHandLookahead } from './alfaiaMuffleReleaseHelper';
import { findSameHandLookahead } from './alfaiaSameHandLookahead';
import { resolveAlfaiaSecondaryFamily } from './AlfaiaSticksOverlay';
import { AoVivoRollStickEvent, AoVivoShockEvent, AoVivoStickChannel } from './aoVivoTimelineTypes';

export interface DualCompilerRollState {
  rollOriginSec: number;
  isMuffling: boolean;
}

export function pushAnalyticalStickRoll(params: {
  ch: AoVivoStickChannel; hitSec: number; stepDurMs: number; cycleMs: number;
  startTr: string; loopFrames: Keyframe[]; endTr: string; plan: BarulhoStepPlan;
  rollOriginSec: number; shContactTr?: string; shContactOp?: string; shRestTr?: string; shRestOp?: string;
}): number {
  const { ch, hitSec, stepDurMs, cycleMs, startTr, loopFrames, endTr, plan, rollOriginSec, shContactTr, shContactOp, shRestTr, shRestOp } = params;
  const contactTr = String(loopFrames[0]?.transform || startTr);
  const loopCurve = compileKeyframesToCurve(loopFrames.length >= 2 ? [loopFrames[0], loopFrames[1]] : [loopFrames[0]]);
  const cycleSec = Math.max(0.04, cycleMs * 0.001), stepDurSec = Math.max(0.04, stepDurMs * 0.001);
  if (plan.action === 'stop') {
    const relDur = Math.min(0.115, Math.max(0.06, cycleSec * 1.2));
    const ev: AoVivoRollStickEvent = {
      kind: 'roll', startSec: hitSec, hitSec, rollOriginSec, rollEndSec: hitSec, endSec: hitSec + relDur, cycleSec,
      loopCurve, releaseCurve: compileKeyframesToCurve([{ transform: contactTr, offset: 0, easing: 'ease-out' }, { transform: endTr, offset: 1 }]),
      holdTransform: endTr, shadowContactTransform: shContactTr, shadowContactOpacity: shContactOp, holdShadowTransform: shRestTr, holdShadowOpacity: shRestOp,
    };
    ch.events.push(ev);
    return ev.endSec;
  }
  const appSec = plan.action === 'start' ? Math.min(0.055, stepDurSec * 0.45) : 0;
  const origin = plan.action === 'start' ? hitSec : rollOriginSec;
  const rollSpanSec = plan.sustain ? stepDurSec + 0.015 : Math.max(0.06, stepDurSec * 0.78);
  const relSec = plan.sustain ? 0 : 0.110;
  const ev: AoVivoRollStickEvent = {
    kind: 'roll', startSec: hitSec - appSec, hitSec, rollOriginSec: origin, rollEndSec: hitSec + rollSpanSec, endSec: hitSec + rollSpanSec + relSec, cycleSec,
    approachCurve: appSec > 0 ? compileKeyframesToCurve([{ transform: startTr, offset: 0, easing: 'ease-in' }, { transform: contactTr, offset: 1 }]) : undefined,
    loopCurve,
    releaseCurve: relSec > 0 ? compileKeyframesToCurve([{ transform: contactTr, offset: 0, easing: 'ease-out' }, { transform: endTr, offset: 1 }]) : undefined,
    holdTransform: plan.sustain ? contactTr : endTr,
    shadowContactTransform: shContactTr, shadowContactOpacity: shContactOp,
    holdShadowTransform: plan.sustain ? shContactTr : shRestTr, holdShadowOpacity: plan.sustain ? shContactOp : shRestOp,
  };
  ch.events.push(ev);
  return ev.endSec;
}

export function compileAlfaiaStrokeEvents(params: {
  activeTrack: any; stroke: string; isVibrate: boolean; isSubStep: boolean; isLeftHanded: boolean;
  hitSec: number; stepDurMs: number; steps: any[]; stepDursMs: number[]; stepIdx: number;
  leftCh: AoVivoStickChannel; rightCh: AoVivoStickChannel; shockwaves: AoVivoShockEvent[]; state: DualCompilerRollState;
}): number {
  const { activeTrack, stroke, isVibrate, isSubStep, isLeftHanded, hitSec, stepDurMs, steps, stepDursMs, stepIdx, leftCh, rightCh, shockwaves, state } = params;
  const secFamily: AlfaiaSecondaryStickFamily = resolveAlfaiaSecondaryFamily(activeTrack);
  const norm = (stroke || '').trim(), sUp = norm.toUpperCase(), c = CONFIG_ALFAIA_STICKS, spd = c.speedMultiplier;
  const domLook = findSameHandLookahead(steps, stepIdx, stepDurMs, true, isSubStep, stepDursMs);
  const secLook = findSameHandLookahead(steps, stepIdx, stepDurMs, false, isSubStep, stepDursMs);
  const domCh = isLeftHanded ? leftCh : rightCh, secCh = isLeftHanded ? rightCh : leftCh, secSide = !isLeftHanded;
  let maxEnd = hitSec;

  const plan = consumeBarulhoStepPlan('alfaia', isVibrate ? '~' : norm, steps, stepIdx, isSubStep);
  if (plan.action !== 'none') {
    state.isMuffling = false;
    if (plan.action === 'start') state.rollOriginSec = hitSec;
    const rollStepDurMs = isSubStep ? Math.max(40, Math.round(stepDurMs * 0.5)) : stepDurMs, cycleMs = Math.max(55, Math.round(90 / spd));
    const pushSide = (ch: AoVivoStickChannel, isLeft: boolean, fam: AlfaiaSecondaryStickFamily, nextK: any) => {
      const lf = generateAlfaiaBarulhoLoopFrames(isLeft, fam, plan.amplitude || 0.7);
      const { startTransform, endTransform } = resolveStickStartAndEndTransforms(isLeft, getProfileScale(fam), c.restOffsetY, getAlfaiaStickRestTransform(isLeft, fam), c.transitions, plan.amplitude >= 0.85, nextK);
      maxEnd = Math.max(maxEnd, pushAnalyticalStickRoll({
        ch, hitSec, stepDurMs: rollStepDurMs, cycleMs, startTr: startTransform, loopFrames: lf, endTr: endTransform, plan, rollOriginSec: state.rollOriginSec,
        shContactTr: 'translate(0px, -4px) scale(0.99)', shContactOp: String(+c.shadowOpacity.toFixed(2)), shRestTr: getAlfaiaShadowRestTransform(isLeft), shRestOp: String(+(c.shadowOpacity * 0.45).toFixed(2)),
      }));
    };
    pushSide(domCh, isLeftHanded, 'macaneta', domLook.nextKind);
    pushSide(secCh, secSide, secFamily, secLook.nextKind);
    if (plan.action === 'start' || norm === 'B') shockwaves.push({ hitSec, isRoll: true, isRimshot: false });
    return maxEnd;
  }
  if (!norm || norm === '0' || norm === '-' || norm === '.' || norm === '/') return maxEnd;

  const pushAlfaiaHand = (ch: AoVivoStickChannel, st: string, isLeft: boolean, fam: AlfaiaSecondaryStickFamily, nextK: any, realMs: number, autoLift = false) => {
    const isAb = st.toUpperCase() === 'A';
    const isStrong = st === 'D' || st === 'E' || st === 'I' || st === 'S' || st === 'V' || st.toUpperCase() === 'C' || st.toUpperCase() === 'X';
    const durMs = isAb ? Math.max(85, Math.round(realMs / spd)) : computeBallisticDurationMs(isStrong, realMs, spd);
    const wasPressed = getHandMemory(isLeft).posture === 'pressed_skin';
    const { impactOff } = computeImpactHoldTiming(durMs, wasPressed && !isAb ? Math.min(12, durMs * 0.08) : 0);
    const mainKf = generateAlfaiaPredictiveKeyframes(st, isLeft, fam, nextK, durMs, autoLift, realMs);
    const shKf = generateAlfaiaShadowKeyframes(st, isLeft, nextK, wasPressed, autoLift, durMs, isFastRepeatCompactPrep(realMs));
    const tipKf = fam === 'bacalhau' && !['C', 'X'].includes(st.toUpperCase())
      ? (isAb ? generateBacalhauAbafadoTipKeyframes(isLeft, autoLift) : generateBacalhauTipKeyframes(isLeft, durMs)) : undefined;
    const durSec = durMs * 0.001, startSec = hitSec - (isAb ? 0.2 : impactOff) * durSec, endSec = startSec + durSec;
    const shCurve = compileKeyframesToCurve(shKf), mainCurve = compileKeyframesToCurve(mainKf), tipCurve = tipKf ? compileKeyframesToCurve(tipKf) : undefined;
    ch.events.push({
      kind: 'curve', startSec, hitSec, endSec, mainCurve, holdTransform: mainCurve.rawTransforms[mainCurve.rawTransforms.length - 1],
      shadowCurve: shCurve, holdShadowTransform: shCurve.rawTransforms[shCurve.rawTransforms.length - 1],
      holdShadowOpacity: shCurve.hasOpacity ? String(+shCurve.opacities[shCurve.opacities.length - 1].toFixed(3)) : undefined,
      tipCurve, holdTipTransform: tipCurve ? tipCurve.rawTransforms[tipCurve.rawTransforms.length - 1] : undefined,
    });
    maxEnd = Math.max(maxEnd, endSec);
  };

  const isDual = ['C', 'X', 'F', 'R'].includes(sUp);
  if ((sUp === 'D' || sUp === 'S') && (state.isMuffling || getHandMemory(secSide).posture === 'pressed_skin')) {
    state.isMuffling = false;
    const fromTr = getHandMemory(secSide).transform || getAlfaiaAbafadoPoseTransform(secSide, secFamily);
    const lowTr = buildTuckedLowTransform(secSide, getProfileScale(secFamily), c.transitions);
    setHandMemory(secSide, 'low_tucked', lowTr);
    const relDur = Math.max(0.04, Math.min(0.085, Math.round(55 / spd) * 0.001)), relStart = hitSec - 0.02;
    secCh.events.push({
      kind: 'curve', startSec: relStart, hitSec: relStart, endSec: relStart + relDur,
      mainCurve: compileKeyframesToCurve([{ transform: fromTr, offset: 0, easing: 'ease-out' }, { transform: lowTr, offset: 1 }]),
      holdTransform: lowTr, holdTipTransform: secFamily === 'bacalhau' ? 'rotateZ(0deg) skewX(0deg) scaleX(1)' : undefined,
    });
  }
  if (isDual || sUp === 'D' || sUp === 'S') pushAlfaiaHand(domCh, sUp === 'R' ? 'D' : norm, isLeftHanded, 'macaneta', domLook.nextKind, domLook.msUntilNext);
  if (sUp === 'A') {
    const cross = findAlfaiaCrossHandLookahead(steps, stepIdx, stepDurMs, isLeftHanded, isSubStep, stepDursMs);
    const autoLift = cross.nextIsOtherHand && cross.msUntilNextAnyHand !== null;
    state.isMuffling = !autoLift;
    const holdMs = autoLift && cross.msUntilNextAnyHand ? Math.max(90, cross.msUntilNextAnyHand - 22) : Math.max(140, secLook.msUntilNext);
    pushAlfaiaHand(secCh, norm, secSide, secFamily, secLook.nextKind, holdMs, autoLift);
  } else if (isDual || sUp === 'E' || sUp === 'I' || sUp === 'V') {
    state.isMuffling = false;
    pushAlfaiaHand(secCh, sUp === 'R' ? 'E' : norm, secSide, secFamily, secLook.nextKind, secLook.msUntilNext);
  }
  if (['D', 'E', 'I', 'S', 'V', 'R', 'F'].includes(norm)) shockwaves.push({ hitSec, isRoll: false, isRimshot: false });
  return maxEnd;
}
