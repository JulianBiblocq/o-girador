/**
 * aoVivoCaixaTimbalCompiler.ts — Compilation analytique des frappes Caixa/Tarol & Timbal (< 138 L).
 */
import { compileKeyframesToCurve, CompiledCurve } from '../../audio/animations/aoVivoCurveSampler';
import { computeBallisticDurationMs, computeImpactHoldTiming, isFastRepeatCompactPrep } from '../../audio/animations/aoVivoBallisticMath';
import { consumeBarulhoStepPlan } from '../../audio/animations/barulhoRollPlanner';
import {
  CaixaStickFamily, generateCaixaBarulhoLoopFrames, generateCaixaPredictiveKeyframes,
  generateCaixaShadowKeyframes, getActiveCaixaSticksConfig, getCaixaShadowRestTransform, getCaixaStickRestTransform,
} from '../../audio/animations/caixaKinematics';
import { resolveStickStartAndEndTransforms } from '../../audio/animations/handTransitionEngine';
import {
  CONFIG_TIMBAL_HANDS, generateTimbalBarulhoLoopFrames, generateTimbalPredictiveKeyframes,
  getTimbalShadowRestTransform, resolveTimbalBarulhoBounds,
} from '../../audio/animations/timbalKinematics';
import { DualCompilerRollState, pushAnalyticalStickRoll } from './aoVivoAlfaiaCompiler';
import { AoVivoShockEvent, AoVivoStickChannel } from './aoVivoTimelineTypes';
import { findCaixaSameHandLookahead } from './caixaSameHandLookahead';
import { findTimbalSameHandLookahead, TimbalLookaheadResult } from './timbalSameHandLookahead';

const TIMBAL_FINGER_MULTS = [-1.4, -0.45, 0.45, 1.4];

export function compileCaixaStrokeEvents(params: {
  family: CaixaStickFamily; stroke: string; isVibrate: boolean; isSubStep: boolean; isLeftHanded: boolean;
  hitSec: number; stepDurMs: number; steps: any[]; stepDursMs: number[]; stepIdx: number;
  leftCh: AoVivoStickChannel; rightCh: AoVivoStickChannel; shockwaves: AoVivoShockEvent[]; state: DualCompilerRollState;
}): number {
  const { family, stroke, isVibrate, isSubStep, isLeftHanded, hitSec, stepDurMs, steps, stepDursMs, stepIdx, leftCh, rightCh, shockwaves, state } = params;
  const norm = (stroke || '').trim(), sUp = norm.toUpperCase(), c = getActiveCaixaSticksConfig(family);
  const domLook = findCaixaSameHandLookahead(steps, stepIdx, stepDurMs, true, isSubStep, stepDursMs);
  const secLook = findCaixaSameHandLookahead(steps, stepIdx, stepDurMs, false, isSubStep, stepDursMs);
  const domCh = isLeftHanded ? leftCh : rightCh, secCh = isLeftHanded ? rightCh : leftCh;
  let maxEnd = hitSec;

  const plan = consumeBarulhoStepPlan(family, isVibrate ? '~' : norm, steps, stepIdx, isSubStep);
  if (plan.action !== 'none') {
    if (plan.action === 'start') state.rollOriginSec = hitSec;
    const rollDur = isSubStep ? Math.max(40, Math.round(stepDurMs * 0.5)) : stepDurMs, cycleMs = Math.max(52, Math.round(82 / c.speedMultiplier));
    const pushSide = (ch: AoVivoStickChannel, isLeft: boolean, nextK: any) => {
      const lf = generateCaixaBarulhoLoopFrames(isLeft, family, plan.amplitude || 0.7);
      const { startTransform, endTransform } = resolveStickStartAndEndTransforms(isLeft, c[family].scale, c.restOffsetY, getCaixaStickRestTransform(isLeft, family), c.transitions, plan.amplitude >= 0.85, nextK);
      maxEnd = Math.max(maxEnd, pushAnalyticalStickRoll({
        ch, hitSec, stepDurMs: rollDur, cycleMs, startTr: startTransform, loopFrames: lf, endTr: endTransform, plan, rollOriginSec: state.rollOriginSec,
        shContactTr: 'translate(0px, -3px) scale(0.99)', shContactOp: String(+c.shadowOpacity.toFixed(2)), shRestTr: getCaixaShadowRestTransform(isLeft, family), shRestOp: String(+(c.shadowOpacity * 0.42).toFixed(2)),
      }));
    };
    pushSide(domCh, isLeftHanded, domLook.nextKind); pushSide(secCh, !isLeftHanded, secLook.nextKind);
    if (plan.action === 'start' || norm === 'B') shockwaves.push({ hitSec, isRoll: true, isRimshot: false });
    return maxEnd;
  }
  if (!norm || norm === '0' || norm === '-' || norm === '.' || norm === '/') return maxEnd;

  const pushHand = (ch: AoVivoStickChannel, st: string, isLeft: boolean, nextK: any, realMs: number, flaRole: 'none' | 'main' | 'grace' = 'none', customNom?: number) => {
    const u = st.toUpperCase(), isStrong = flaRole !== 'grace' && (st === 'D' || st === 'E' || u === 'A' || u === 'F' || st === 'S' || st === 'V' || u === 'C' || u === 'X' || u === 'R');
    const durMs = computeBallisticDurationMs(isStrong, realMs, c.speedMultiplier, customNom);
    const { impactOff } = computeImpactHoldTiming(durMs, flaRole === 'main' ? c.flaGraceDelayMs : 0);
    const effHit = flaRole === 'grace' ? hitSec - c.flaGraceDelayMs * 0.001 : hitSec;
    const durSec = durMs * 0.001, startSec = effHit - impactOff * durSec, endSec = startSec + durSec;
    const mainCurve = compileKeyframesToCurve(generateCaixaPredictiveKeyframes(st, isLeft, family, nextK, durMs, flaRole, realMs));
    const shCurve = compileKeyframesToCurve(generateCaixaShadowKeyframes(st, isLeft, nextK, family, durMs, isFastRepeatCompactPrep(realMs)));
    ch.events.push({
      kind: 'curve', startSec, hitSec: effHit, endSec, mainCurve, holdTransform: mainCurve.rawTransforms[mainCurve.rawTransforms.length - 1],
      shadowCurve: shCurve, holdShadowTransform: shCurve.rawTransforms[shCurve.rawTransforms.length - 1],
      holdShadowOpacity: shCurve.hasOpacity ? String(+shCurve.opacities[shCurve.opacities.length - 1].toFixed(3)) : undefined,
    });
    maxEnd = Math.max(maxEnd, endSec);
  };

  if (norm === 'F') { pushHand(secCh, 'e', !isLeftHanded, secLook.nextKind, secLook.msUntilNext, 'grace'); pushHand(domCh, 'D', isLeftHanded, domLook.nextKind, domLook.msUntilNext, 'main'); }
  else if (norm === 'f') { pushHand(domCh, 'd', isLeftHanded, domLook.nextKind, domLook.msUntilNext, 'grace'); pushHand(secCh, 'E', !isLeftHanded, secLook.nextKind, secLook.msUntilNext, 'main'); }
  else if (norm === 'R') pushHand(domCh, 'R', isLeftHanded, domLook.nextKind, domLook.msUntilNext, 'none', Math.max(225, stepDurMs));
  else if (norm === 'r') pushHand(secCh, 'r', !isLeftHanded, secLook.nextKind, secLook.msUntilNext, 'none', Math.max(200, stepDurMs));
  else if (norm === 'A') pushHand(domCh, 'A', isLeftHanded, domLook.nextKind, domLook.msUntilNext);
  else if (norm === 'a') pushHand(secCh, 'a', !isLeftHanded, secLook.nextKind, secLook.msUntilNext);
  else {
    if (['C', 'X', 'D', 'S'].includes(sUp)) pushHand(domCh, norm, isLeftHanded, domLook.nextKind, domLook.msUntilNext);
    if (['C', 'X', 'E', 'V'].includes(sUp)) pushHand(secCh, norm, !isLeftHanded, secLook.nextKind, secLook.msUntilNext);
  }
  if (['D', 'E', 'A', 'a', 'F', 'f', 'R'].includes(norm)) shockwaves.push({ hitSec, isRoll: norm === 'R', isRimshot: norm === 'A' || norm === 'a' });
  return maxEnd;
}

export function compileTimbalStrokeEvents(params: {
  stroke: string; isVibrate: boolean; isSubStep: boolean; isLeftHanded: boolean;
  hitSec: number; stepDurMs: number; steps: any[]; stepDursMs: number[]; stepIdx: number;
  leftCh: AoVivoStickChannel; rightCh: AoVivoStickChannel; shockwaves: AoVivoShockEvent[]; state: DualCompilerRollState;
}): number {
  const { stroke, isVibrate, isSubStep, isLeftHanded, hitSec, stepDurMs, steps, stepDursMs, stepIdx, leftCh, rightCh, shockwaves, state } = params;
  const norm = (stroke || '').trim(), sUp = norm.toUpperCase();
  const domLook = findTimbalSameHandLookahead(steps, stepIdx, stepDurMs, true, isSubStep, stepDursMs);
  const secLook = findTimbalSameHandLookahead(steps, stepIdx, stepDurMs, false, isSubStep, stepDursMs);
  const domCh = isLeftHanded ? leftCh : rightCh, secCh = isLeftHanded ? rightCh : leftCh;
  let maxEnd = hitSec;

  const plan = consumeBarulhoStepPlan('timbal', isVibrate ? '~' : norm, steps, stepIdx, isSubStep);
  if (plan.action !== 'none') {
    if (plan.action === 'start') state.rollOriginSec = hitSec;
    const rollDur = isSubStep ? Math.max(40, Math.round(stepDurMs * 0.5)) : stepDurMs, cycleMs = Math.max(55, Math.round(90 / CONFIG_TIMBAL_HANDS.speedMultiplier));
    const pushSide = (ch: AoVivoStickChannel, isLeft: boolean, look: TimbalLookaheadResult) => {
      const lf = generateTimbalBarulhoLoopFrames(isLeft, plan.amplitude || 0.7), { startTr, endTr } = resolveTimbalBarulhoBounds(isLeft, look.nextSymbol, look.isNextWeak);
      maxEnd = Math.max(maxEnd, pushAnalyticalStickRoll({ ch, hitSec, stepDurMs: rollDur, cycleMs, startTr, loopFrames: lf, endTr, plan, rollOriginSec: state.rollOriginSec }));
    };
    pushSide(domCh, isLeftHanded, domLook); pushSide(secCh, !isLeftHanded, secLook);
    if (plan.action === 'start' || norm === 'B') shockwaves.push({ hitSec, isRoll: true, isRimshot: false });
    return maxEnd;
  }
  if (!norm || norm === '0' || norm === '-' || norm === '.' || norm === '/') return maxEnd;

  const pushHand = (ch: AoVivoStickChannel, st: string, isLeft: boolean, look: TimbalLookaheadResult, flaRole: 'none' | 'main' | 'grace' = 'none') => {
    const { speedMultiplier, strokes, shadowDepthPx, shadowOpacity } = CONFIG_TIMBAL_HANDS, u = st.toUpperCase();
    const isStrong = !(['g', 'a', 's', 't', 'd', 'p', 'D'].includes(st) || flaRole === 'grace');
    const durMs = computeBallisticDurationMs(isStrong, look.msUntilNext, speedMultiplier, u === 'P' ? Math.max(225, 18 + strokes.presoHoldMs + 90) : undefined);
    const { impactOff, holdEndOff } = computeImpactHoldTiming(durMs, flaRole === 'main' ? strokes.flaGraceDelayMs : 0);
    const effHit = flaRole === 'grace' ? hitSec - strokes.flaGraceDelayMs * 0.001 : hitSec;
    const durSec = durMs * 0.001, startSec = effHit - impactOff * durSec, endSec = startSec + durSec, sign = isLeft ? -1 : 1, isClap = u === 'C' || u === 'X';
    const mainCurve = compileKeyframesToCurve(generateTimbalPredictiveKeyframes(st, isLeft, look.nextKind, durMs, flaRole, look.nextSymbol, look.isNextWeak, look.msUntilNext));
    const shCurve = compileKeyframesToCurve([
      { transform: `translate3d(${sign * 14}px, ${Math.round(shadowDepthPx * 1.25)}px, 0) scale(1.08)`, opacity: +(shadowOpacity * 0.38).toFixed(2), offset: 0 },
      { transform: isClap ? `translate3d(${sign * 26}px, ${Math.round(shadowDepthPx * 1.9)}px, 0) scale(1.22)` : `translate3d(${sign * 2}px, 3px, 0) scale(0.98)`, opacity: +(shadowOpacity * (isClap ? 0.22 : 1)).toFixed(2), offset: impactOff, easing: 'ease-out' },
      { transform: isClap ? `translate3d(${sign * 20}px, ${Math.round(shadowDepthPx * 1.55)}px, 0) scale(1.15)` : `translate3d(${sign * 5}px, ${Math.round(shadowDepthPx * 0.35)}px, 0) scale(1.01)`, opacity: +(shadowOpacity * (isClap ? 0.3 : 0.78)).toFixed(2), offset: holdEndOff },
      { transform: getTimbalShadowRestTransform(isLeft, true), opacity: +(shadowOpacity * 0.45).toFixed(2), offset: 1 },
    ]);
    const fingerCurves: CompiledCurve[] | undefined = u === 'S' || u === 'T' ? TIMBAL_FINGER_MULTS.map((m) => {
      const tr = `translateY(${+(-m * strokes.slapThumbLift * 11).toFixed(1)}px) rotate(${+(m * strokes.slapFingerSplayDeg).toFixed(2)}deg)`;
      const cush = `translateY(${+(-m * strokes.slapThumbLift * 5).toFixed(1)}px) rotate(${+(m * strokes.slapFingerSplayDeg * 0.45).toFixed(2)}deg)`;
      return compileKeyframesToCurve([{ transform: tr, offset: 0 }, { transform: tr, offset: impactOff }, { transform: cush, offset: holdEndOff }, { transform: 'translateY(0px) rotate(0deg)', offset: 1 }]);
    }) : undefined;
    ch.events.push({ kind: 'curve', startSec, hitSec: effHit, endSec, mainCurve, holdTransform: mainCurve.rawTransforms[mainCurve.rawTransforms.length - 1], shadowCurve: shCurve, holdShadowTransform: shCurve.rawTransforms[shCurve.rawTransforms.length - 1], holdShadowOpacity: String(+(shadowOpacity * 0.45).toFixed(2)), fingerCurves, isTimbalSlap: u === 'S' || u === 'T' || isClap });
    maxEnd = Math.max(maxEnd, endSec);
  };

  if (norm === 'F' || norm === 'V') { const k = norm === 'F' ? 'A' : 'S'; pushHand(secCh, k.toLowerCase(), !isLeftHanded, secLook, 'grace'); pushHand(domCh, k, isLeftHanded, domLook, 'main'); }
  else if (norm === 'f' || norm === 'v') { const k = norm === 'f' ? 'A' : 'S'; pushHand(domCh, k, isLeftHanded, domLook, 'grace'); pushHand(secCh, k.toLowerCase(), !isLeftHanded, secLook, 'main'); }
  else if (sUp === 'C' || sUp === 'X') { pushHand(domCh, 'C', isLeftHanded, domLook); pushHand(secCh, 'C', !isLeftHanded, secLook); }
  else if (['G', 'A', 'S', 'T', 'D', 'P'].includes(norm)) pushHand(domCh, norm, isLeftHanded, domLook);
  else if (['g', 'a', 's', 't', 'd', 'p'].includes(norm)) pushHand(secCh, norm, !isLeftHanded, secLook);
  if (['G', 'A', 'S', 'T', 'P', 'F', 'V'].includes(norm)) shockwaves.push({ hitSec, isRoll: false, isRimshot: false });
  return maxEnd;
}
