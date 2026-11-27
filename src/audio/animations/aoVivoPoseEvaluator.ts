/**
 * aoVivoPoseEvaluator.ts — Évaluateur analytique sans état des poses `Ao Vivo` (`0` `el.animate()`, `0` `.cancel()`, < 140 L).
 * Écrit sur le DOM uniquement lorsque la pose évolue (`0` écriture DOM au repos).
 */
import { applyAnalyticalShockwaveDom, evaluateAnalyticalShockwave } from '../../components/AoVivo/AoVivoShockwave';
import {
  AoVivoDomRefs, AoVivoDomWriteCache, AoVivoGongueEvent, AoVivoStickChannel, AoVivoTrackTimeline,
} from '../../components/AoVivo/aoVivoTimelineTypes';
import { updateGongueStickGeometry } from '../../components/AoVivo/GongueStickSvg';
import { applyTimbalSlapBiomechanics } from '../../components/AoVivo/TimbalHandSvgs';
import { recordPerfDomWrite } from '../../utils/perfTelemetryHud';
import { sampleCompiledCurve } from './aoVivoCurveSampler';
import { lerpGongueState } from './gonguePoseBuilder';
import { GongueDynamicState } from './gongueStickConfig';

interface SubDomRefs { shadowEl: SVGGElement | null; tipEl: SVGGElement | null; fingers: SVGGElement[]; }
const subDomMap = new WeakMap<Element, SubDomRefs>();
const REST_FINGERS = ['translateY(0px) rotate(0deg)', 'translateY(0px) rotate(0deg)', 'translateY(0px) rotate(0deg)', 'translateY(0px) rotate(0deg)'];

function getSubDom(el: Element): SubDomRefs {
  let c = subDomMap.get(el);
  if (!c) {
    c = {
      shadowEl: (el.querySelector('[data-stick-shadow]') || el.querySelector('[data-hand-shadow]')) as SVGGElement | null,
      tipEl: el.querySelector('[data-bacalhau-tip]') as SVGGElement | null,
      fingers: Array.from(el.querySelectorAll<SVGGElement>('[data-finger-mult]')),
    };
    subDomMap.set(el, c);
  }
  return c;
}

export function sampleStickChannelAtTime(ch: AoVivoStickChannel, t: number) {
  const evs = ch.events;
  let idx = -1;
  for (let i = evs.length - 1; i >= 0; i--) { if (t >= evs[i].startSec - 1e-6) { idx = i; break; } }
  if (idx < 0) return { tr: ch.restTransform, shTr: ch.shadowRestTransform, shOp: ch.shadowRestOpacity, tipTr: ch.tipRestTransform, slap: false, fingers: null as string[] | null };
  const ev = evs[idx];
  if (t >= ev.endSec) {
    return {
      tr: ev.holdTransform, shTr: ev.holdShadowTransform ?? ch.shadowRestTransform, shOp: ev.holdShadowOpacity ?? ch.shadowRestOpacity,
      tipTr: ev.kind === 'curve' ? (ev.holdTipTransform ?? ch.tipRestTransform) : ch.tipRestTransform,
      slap: ev.kind === 'curve' ? Boolean(ev.isTimbalSlap) : false,
      fingers: ev.kind === 'curve' && ev.fingerCurves ? REST_FINGERS : null,
    };
  }
  if (ev.kind === 'curve') {
    const u = (t - ev.startSec) / Math.max(1e-6, ev.endSec - ev.startSec);
    const m = sampleCompiledCurve(ev.mainCurve, u), sh = ev.shadowCurve ? sampleCompiledCurve(ev.shadowCurve, u) : null;
    const tipTr = ev.tipCurve ? sampleCompiledCurve(ev.tipCurve, u).transform : ch.tipRestTransform;
    const fingers = ev.fingerCurves ? ev.fingerCurves.map((fc) => sampleCompiledCurve(fc, u).transform) : null;
    return { tr: m.transform, shTr: sh ? sh.transform : ch.shadowRestTransform, shOp: sh?.opacity ?? ch.shadowRestOpacity, tipTr, slap: Boolean(ev.isTimbalSlap), fingers };
  }
  if (t < ev.hitSec && ev.approachCurve) {
    const u = (t - ev.startSec) / Math.max(1e-6, ev.hitSec - ev.startSec);
    return { tr: sampleCompiledCurve(ev.approachCurve, u).transform, shTr: ch.shadowRestTransform, shOp: ch.shadowRestOpacity, tipTr: ch.tipRestTransform, slap: false, fingers: null };
  }
  if (t <= ev.rollEndSec) {
    const osc = 0.5 - 0.5 * Math.cos(((t - ev.rollOriginSec) / ev.cycleSec) * Math.PI * 2);
    return { tr: sampleCompiledCurve(ev.loopCurve, osc).transform, shTr: ev.shadowContactTransform ?? ch.shadowRestTransform, shOp: ev.shadowContactOpacity ?? ch.shadowRestOpacity, tipTr: ch.tipRestTransform, slap: false, fingers: null };
  }
  const u = ev.releaseCurve ? (t - ev.rollEndSec) / Math.max(1e-6, ev.endSec - ev.rollEndSec) : 1;
  return {
    tr: ev.releaseCurve ? sampleCompiledCurve(ev.releaseCurve, u).transform : ev.holdTransform,
    shTr: ev.holdShadowTransform ?? ch.shadowRestTransform, shOp: ev.holdShadowOpacity ?? ch.shadowRestOpacity, tipTr: ch.tipRestTransform, slap: false, fingers: null,
  };
}

function sampleGongueAtTime(restPose: GongueDynamicState, evs: AoVivoGongueEvent[], t: number): GongueDynamicState {
  let idx = -1;
  for (let i = evs.length - 1; i >= 0; i--) { if (t >= evs[i].startSec - 1e-6) { idx = i; break; } }
  if (idx < 0) return restPose;
  const ev = evs[idx];
  if (t >= ev.endSec) return ev.endPose;
  if (ev.kind === 'curve') {
    const elMs = (t - ev.startSec) * 1000;
    if (elMs <= ev.strikeMs) return lerpGongueState(ev.startPose, ev.impPose, Math.pow(Math.max(0, elMs / Math.max(1, ev.strikeMs)), 2.0));
    if (elMs <= ev.strikeMs + ev.holdMs) return ev.isAbafadoX ? ev.impPose : lerpGongueState(ev.impPose, ev.rebPose, (elMs - ev.strikeMs) / Math.max(1, ev.holdMs));
    return lerpGongueState(ev.rebPose, ev.endPose, 1 - Math.pow(1 - Math.min(1, (elMs - ev.strikeMs - ev.holdMs) / Math.max(1, ev.retMs)), 2.1));
  }
  if (t < ev.hitSec) return lerpGongueState(ev.startPose, ev.impPose, Math.pow(Math.max(0, (t - ev.startSec) / Math.max(1e-4, ev.hitSec - ev.startSec)), 1.8));
  if (t <= ev.rollEndSec) {
    const osc = 0.5 - 0.5 * Math.cos(((t - ev.rollOriginSec) / ev.cycleSec) * Math.PI * 2);
    return lerpGongueState(ev.impPose, ev.altPose, osc * 0.36 * ev.amp);
  }
  const k = Math.min(1, (t - ev.rollEndSec) / Math.max(1e-4, ev.endSec - ev.rollEndSec));
  return lerpGongueState(ev.impPose, ev.endPose, 1 - Math.pow(1 - k, 2.1));
}

function applyDualSide(el: SVGSVGElement | null, ch: AoVivoStickChannel | undefined, t: number, isTimbal: boolean, side: 'left' | 'right', cache: AoVivoDomWriteCache): number {
  if (!el || !ch) return 0;
  let w = 0;
  const elK = side === 'left' ? 'leftEl' : 'rightEl';
  const trK = side === 'left' ? 'leftTr' : 'rightTr', shTrK = side === 'left' ? 'leftShTr' : 'rightShTr';
  const shOpK = side === 'left' ? 'leftShOp' : 'rightShOp', tipK = side === 'left' ? 'leftTipTr' : 'rightTipTr';
  const slapK = side === 'left' ? 'leftSlap' : 'rightSlap', fArr = side === 'left' ? cache.leftFingers : cache.rightFingers;
  if (cache[elK] !== el) { cache[elK] = el; cache[trK] = ''; cache[shTrK] = ''; cache[shOpK] = ''; cache[tipK] = ''; cache[slapK] = null; }
  const p = sampleStickChannelAtTime(ch, t), sub = getSubDom(el);
  if (cache[trK] !== p.tr) { el.style.transform = p.tr; cache[trK] = p.tr; w++; }
  if (sub.shadowEl && p.shTr && cache[shTrK] !== p.shTr) { sub.shadowEl.style.transform = p.shTr; cache[shTrK] = p.shTr; w++; }
  if (sub.shadowEl && p.shOp && cache[shOpK] !== p.shOp) { sub.shadowEl.style.opacity = p.shOp; cache[shOpK] = p.shOp; w++; }
  if (sub.tipEl && p.tipTr && cache[tipK] !== p.tipTr) { sub.tipEl.style.transform = p.tipTr; cache[tipK] = p.tipTr; w++; }
  if (isTimbal && cache[slapK] !== p.slap) { applyTimbalSlapBiomechanics(el, p.slap); cache[slapK] = p.slap; w++; }
  if (p.fingers && sub.fingers.length > 0) {
    for (let i = 0; i < Math.min(sub.fingers.length, p.fingers.length); i++) {
      if (fArr[i] !== p.fingers[i]) { sub.fingers[i].style.transform = p.fingers[i]; fArr[i] = p.fingers[i]; w++; }
    }
  }
  return w;
}

export function evaluateAndApplyAoVivoPose(audibleSec: number, timeline: AoVivoTrackTimeline, refs: AoVivoDomRefs, cache: AoVivoDomWriteCache): number {
  let writes = 0;
  const isTimbal = timeline.family === 'timbal';
  writes += applyDualSide(refs.leftStickEl, timeline.leftStick, audibleSec, isTimbal, 'left', cache);
  writes += applyDualSide(refs.rightStickEl, timeline.rightStick, audibleSec, isTimbal, 'right', cache);
  if (timeline.singleNode) {
    const el = timeline.family === 'agbe' ? refs.agbeWholeEl : refs.mineiroStickEl;
    if (el) {
      if (timeline.singleNode.pivotOrigin && cache.singlePivot !== timeline.singleNode.pivotOrigin) {
        el.style.transformOrigin = timeline.singleNode.pivotOrigin; cache.singlePivot = timeline.singleNode.pivotOrigin; writes++;
      }
      const p = sampleStickChannelAtTime(timeline.singleNode, audibleSec);
      if (cache.singleTr !== p.tr) { el.style.transform = p.tr; cache.singleTr = p.tr; writes++; }
    }
  }
  if (timeline.gongue && refs.gongueStickEl) {
    const pose = sampleGongueAtTime(timeline.gongue.restPose, timeline.gongue.events, audibleSec);
    const gKey = `${pose.handX.toFixed(1)}|${pose.handY.toFixed(1)}|${pose.handScale.toFixed(3)}|${pose.tipX.toFixed(1)}|${pose.tipY.toFixed(1)}|${pose.tipScale.toFixed(3)}|${pose.shadowDrop.toFixed(1)}|${timeline.isLeftHanded ? 1 : 0}`;
    if (cache.gongueKey !== gKey) { updateGongueStickGeometry(refs.gongueStickEl, pose, timeline.isLeftHanded); cache.gongueKey = gKey; writes++; }
  }
  let shIdx = -1;
  for (let i = timeline.shockwaves.length - 1; i >= 0; i--) { if (audibleSec >= timeline.shockwaves[i].hitSec) { shIdx = i; break; } }
  const shEvt = shIdx >= 0 ? timeline.shockwaves[shIdx] : null;
  const shState = shEvt ? evaluateAnalyticalShockwave(audibleSec - shEvt.hitSec, shEvt.isRoll) : null;
  writes += applyAnalyticalShockwaveDom(refs.haloEl, refs.geometry.targetX, refs.geometry.targetY, Boolean(shEvt?.isRimshot), shState, cache);
  if (writes > 0) recordPerfDomWrite(writes);
  return writes;
}
