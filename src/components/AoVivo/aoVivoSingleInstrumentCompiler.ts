/**
 * aoVivoSingleInstrumentCompiler.ts — Compilation analytique Gonguê (2-nœuds), Agbê & Mineiro (< 130 L).
 */
import { getNextMineiroPole, MineiroPole } from '../../audio/animationGenerators';
import { buildAgbeBarulhoFrames, CONFIG_AGBE_LAB, generateAgbeKeyframes } from '../../audio/animations/agbeKeyframes';
import { compileKeyframesToCurve } from '../../audio/animations/aoVivoCurveSampler';
import { computeBallisticDurationMs, computeImpactHoldTiming } from '../../audio/animations/aoVivoBallisticMath';
import { consumeBarulhoStepPlan } from '../../audio/animations/barulhoRollPlanner';
import { findGongueLookahead, resolveGongueEndPose } from '../../audio/animations/gongueLookahead';
import { buildGonguePoseForStroke, lerpGongueState } from '../../audio/animations/gonguePoseBuilder';
import { CONFIG_GONGUE_STICK, GongueDynamicState } from '../../audio/animations/gongueStickConfig';
import { buildMineiroBarulhoFrames, CONFIG_MINEIRO_LAB, generateMineiroKeyframes } from '../../audio/animations/mineiroKeyframes';
import { pushAnalyticalStickRoll } from './aoVivoAlfaiaCompiler';
import { AoVivoGongueEvent, AoVivoShockEvent, AoVivoStickChannel } from './aoVivoTimelineTypes';

export interface SingleCompilerState {
  rollOriginSec: number;
  mineiroPole: MineiroPole;
  gongueLastPose: GongueDynamicState | null;
}

export function compileMineiroStrokeEvents(params: {
  stroke: string; isVibrate: boolean; isSubStep: boolean; isLeftHanded: boolean;
  hitSec: number; stepDurMs: number; steps: any[]; stepIdx: number;
  ch: AoVivoStickChannel; state: SingleCompilerState;
}): number {
  const { stroke, isVibrate, isSubStep, isLeftHanded, hitSec, stepDurMs, steps, stepIdx, ch, state } = params;
  const spd = CONFIG_MINEIRO_LAB.speedMultiplier, norm = (stroke || '').trim();
  const plan = consumeBarulhoStepPlan('mineiro', isVibrate ? '~' : norm, steps, stepIdx, isSubStep);
  if (plan.action !== 'none') {
    if (plan.action === 'start') state.rollOriginSec = hitSec;
    const cycleMs = Math.max(65, Math.round(105 / spd)), rollDur = isSubStep ? Math.max(40, Math.round(stepDurMs * 0.5)) : stepDurMs;
    const { startTr, loopFrames, endTr } = buildMineiroBarulhoFrames(state.mineiroPole, plan.amplitude || 0.7, !plan.sustain || plan.action === 'stop');
    return pushAnalyticalStickRoll({ ch, hitSec, stepDurMs: rollDur, cycleMs, startTr, loopFrames, endTr, plan, rollOriginSec: state.rollOriginSec });
  }
  if (!norm || norm === '0' || norm === '-' || norm === '.' || norm === '/') return hitSec;
  const availMs = isSubStep ? stepDurMs * 0.5 : stepDurMs;
  const durMs = computeBallisticDurationMs(['P', 'T', 'L', 'D', 'E', 'F'].includes(norm), availMs, spd);
  const { impactOff } = computeImpactHoldTiming(durMs);
  const durSec = durMs * 0.001, startSec = hitSec - impactOff * durSec, endSec = startSec + durSec;
  const mainCurve = compileKeyframesToCurve(generateMineiroKeyframes(norm, state.mineiroPole, isLeftHanded, durMs));
  ch.events.push({ kind: 'curve', startSec, hitSec, endSec, mainCurve, holdTransform: mainCurve.rawTransforms[mainCurve.rawTransforms.length - 1] });
  state.mineiroPole = getNextMineiroPole(norm, state.mineiroPole);
  return endSec;
}

export function compileAgbeStrokeEvents(params: {
  stroke: string; isVibrate: boolean; isSubStep: boolean; isLeftHanded: boolean; bpm: number;
  nextStroke?: string; hitSec: number; stepDurMs: number; steps: any[]; stepIdx: number;
  ch: AoVivoStickChannel; state: SingleCompilerState;
}): number {
  const { stroke, isVibrate, isSubStep, isLeftHanded, bpm, nextStroke, hitSec, stepDurMs, steps, stepIdx, ch, state } = params;
  const spd = CONFIG_AGBE_LAB.speedMultiplier, norm = (stroke || '').trim();
  const plan = consumeBarulhoStepPlan('agbe', isVibrate ? '~' : norm, steps, stepIdx, isSubStep);
  if (plan.action !== 'none') {
    if (plan.action === 'start') state.rollOriginSec = hitSec;
    const cycleMs = Math.max(70, Math.round(115 / spd)), rollDur = isSubStep ? Math.max(40, Math.round(stepDurMs * 0.5)) : stepDurMs;
    const { startTr, loopFrames, endTr } = buildAgbeBarulhoFrames(plan.amplitude || 0.7, nextStroke, !plan.sustain || plan.action === 'stop', isLeftHanded);
    return pushAnalyticalStickRoll({ ch, hitSec, stepDurMs: rollDur, cycleMs, startTr, loopFrames, endTr, plan, rollOriginSec: state.rollOriginSec });
  }
  if (!norm || norm === '0' || norm === '-' || norm === '.' || norm === '/') return hitSec;
  const availMs = isSubStep ? stepDurMs * 0.5 : stepDurMs;
  const durMs = computeBallisticDurationMs(['D', 'E', 'S', 'V'].includes(norm), availMs, spd);
  const { impactOff } = computeImpactHoldTiming(durMs);
  const durSec = durMs * 0.001, startSec = hitSec - impactOff * durSec, endSec = startSec + durSec;
  const mainCurve = compileKeyframesToCurve(generateAgbeKeyframes(norm, bpm, nextStroke, isLeftHanded, durMs));
  ch.events.push({ kind: 'curve', startSec, hitSec, endSec, mainCurve, holdTransform: mainCurve.rawTransforms[mainCurve.rawTransforms.length - 1] });
  return endSec;
}

export function compileGongueStrokeEvents(params: {
  stroke: string; isVibrate: boolean; isSubStep: boolean;
  hitSec: number; stepDurMs: number; steps: any[]; stepDursMs: number[]; stepIdx: number;
  events: AoVivoGongueEvent[]; shockwaves: AoVivoShockEvent[]; state: SingleCompilerState;
}): number {
  const { stroke, isVibrate, isSubStep, hitSec, stepDurMs, steps, stepDursMs, stepIdx, events, shockwaves, state } = params;
  const look = findGongueLookahead(steps, stepIdx, stepDurMs, isSubStep, stepDursMs);
  const norm = (stroke || '').trim(), sUp = norm.toUpperCase();
  const plan = consumeBarulhoStepPlan('gongue', isVibrate ? '~' : norm, steps, stepIdx, isSubStep);
  if (plan.action !== 'none') {
    if (plan.action === 'start') state.rollOriginSec = hitSec;
    const endPose = resolveGongueEndPose(look.nextKind);
    const startPose = state.gongueLastPose || buildGonguePoseForStroke('G', false);
    const impPose = buildGonguePoseForStroke('G', true), altPose = buildGonguePoseForStroke('A', true);
    if (plan.action === 'stop') {
      const ev: AoVivoGongueEvent = {
        kind: 'roll', startSec: hitSec, hitSec, rollOriginSec: state.rollOriginSec, rollEndSec: hitSec, endSec: hitSec + 0.125,
        cycleSec: 0.052, amp: 0, startPose: impPose, impPose, altPose, endPose,
      };
      events.push(ev); state.gongueLastPose = endPose; return ev.endSec;
    }
    const stepSec = Math.max(0.04, (isSubStep ? Math.max(40, Math.round(stepDurMs * 0.5)) : stepDurMs) * 0.001);
    const appSec = plan.action === 'start' ? Math.min(0.045, stepSec * 0.4) : 0;
    const rollSpanSec = plan.sustain ? stepSec + 0.015 : Math.max(0.075, stepSec * 0.78);
    const relSec = plan.sustain ? 0 : 0.125;
    const ev: AoVivoGongueEvent = {
      kind: 'roll', startSec: hitSec - appSec, hitSec, rollOriginSec: state.rollOriginSec,
      rollEndSec: hitSec + rollSpanSec, endSec: hitSec + rollSpanSec + relSec,
      cycleSec: 0.052, amp: plan.amplitude || 0.7, startPose, impPose, altPose, endPose,
    };
    events.push(ev);
    state.gongueLastPose = plan.sustain ? impPose : endPose;
    if (plan.action === 'start' || norm === 'B') shockwaves.push({ hitSec, isRoll: true, isRimshot: false });
    return ev.endSec;
  }
  if (!norm || norm === '0' || norm === '-' || norm === '.' || norm === '/') return hitSec;

  const startPose = state.gongueLastPose || buildGonguePoseForStroke(norm, false);
  const isAbafadoX = sUp === 'X', isStrong = norm === 'G' || norm === 'A' || isAbafadoX;
  const impPose = buildGonguePoseForStroke(norm, true);
  const rebPose = isAbafadoX ? impPose : lerpGongueState(impPose, startPose, CONFIG_GONGUE_STICK.reboundRatio);
  const endPose = resolveGongueEndPose(look.nextKind, isAbafadoX, impPose, look.msUntilNext);
  state.gongueLastPose = endPose;
  const spd = CONFIG_GONGUE_STICK.speedMultiplier;
  const totalMs = isAbafadoX ? Math.max(85, Math.round(look.msUntilNext / spd)) : computeBallisticDurationMs(isStrong, look.msUntilNext, spd);
  const strikeMs = Math.min(24, totalMs * 0.24);
  const holdMs = isAbafadoX ? Math.max(50, (totalMs - strikeMs) * 0.72) : Math.max(16, Math.min(22, totalMs * 0.46 - strikeMs));
  const retMs = Math.max(20, totalMs - strikeMs - holdMs);
  const startSec = hitSec - strikeMs * 0.001, endSec = startSec + totalMs * 0.001;
  events.push({ kind: 'curve', startSec, strikeMs, holdMs, retMs, endSec, isAbafadoX, startPose, impPose, rebPose, endPose });
  if (norm === 'G' || norm === 'A') shockwaves.push({ hitSec, isRoll: false, isRimshot: false });
  return endSec;
}
