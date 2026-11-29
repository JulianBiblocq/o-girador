/**
 * aoVivoHitTable.ts — Table d'impacts analytique `[M_prev, M_curr, M_next]` construite `1×` par mesure (< 138 L).
 */
import { CONFIG_AGBE_LAB, getAgbeRestTransform, resetAgbePostureMemory } from '../../audio/animations/agbeKeyframes';
import { CONFIG_ALFAIA_STICKS, getAlfaiaShadowRestTransform, getAlfaiaStickRestTransform } from '../../audio/animations/alfaiaKinematics';
import { resetBarulhoRollState } from '../../audio/animations/barulhoRollPlanner';
import { getActiveCaixaSticksConfig, getCaixaShadowRestTransform, getCaixaStickRestTransform, resolveCaixaActiveFamily } from '../../audio/animations/caixaKinematics';
import { resetHandPostureMemory } from '../../audio/animations/handTransitionEngine';
import { getMineiroRestTransform, resetMineiroPostureMemory } from '../../audio/animations/mineiroKeyframes';
import { CONFIG_TIMBAL_HANDS, getTimbalHandRestTransform, getTimbalShadowRestTransform } from '../../audio/animations/timbalKinematics';
import { VisualTimelineCursor } from '../../audio/clock/measureTimeline';
import { useTransportStore } from '../../stores/useTransportStore';
import { recordPerfAoVivoHits } from '../../utils/perfTelemetryHud';
import { resolveAlfaiaSecondaryFamily } from './AlfaiaSticksOverlay';
import { compileAlfaiaStrokeEvents, DualCompilerRollState } from './aoVivoAlfaiaCompiler';
import { compileCaixaStrokeEvents, compileTimbalStrokeEvents } from './aoVivoCaixaTimbalCompiler';
import { computeAoVivoSwingAndMicroOffsetSec } from './aoVivoHitTiming';
import { getAoVivoLabConfigEpoch } from './aoVivoLabConfigBridge';
import { resolveAoVivoMeasureBarData } from './aoVivoMeasureLookahead';
import { compileAgbeStrokeEvents, compileGongueStrokeEvents, compileMineiroStrokeEvents, SingleCompilerState } from './aoVivoSingleInstrumentCompiler';
import { AoVivoShockEvent, AoVivoStickChannel, AoVivoTrackTimeline } from './aoVivoTimelineTypes';
import { getGongueStaticPoseState } from './GongueStickSvg';
import { AoVivoResolvedFamily, resolveTrackAoVivoFamily } from './resolveAoVivoFamily';

interface StepGridNode { rawVal: any; durMs: number; gridStartSec: number; stepInMeasure: number; targetStep: number; effectivePattern: any; concreteTrack: any; currentSig: string; effectiveMicrotimings?: any[]; bpm: number; }

function createChannelsForFamily(family: AoVivoResolvedFamily, activeTrack: any, isLeftHanded: boolean) {
  let leftStick: AoVivoStickChannel | undefined, rightStick: AoVivoStickChannel | undefined, singleNode: AoVivoStickChannel | undefined;
  if (family === 'alfaia') {
    const secFam = resolveAlfaiaSecondaryFamily(activeTrack), shOp = String(+(CONFIG_ALFAIA_STICKS.shadowOpacity * 0.45).toFixed(2));
    const lFam = isLeftHanded ? 'macaneta' : secFam, rFam = isLeftHanded ? secFam : 'macaneta';
    leftStick = { restTransform: getAlfaiaStickRestTransform(true, lFam), shadowRestTransform: getAlfaiaShadowRestTransform(true), shadowRestOpacity: shOp, tipRestTransform: lFam === 'bacalhau' ? 'rotateZ(0deg) skewX(0deg) scaleX(1)' : undefined, events: [] };
    rightStick = { restTransform: getAlfaiaStickRestTransform(false, rFam), shadowRestTransform: getAlfaiaShadowRestTransform(false), shadowRestOpacity: shOp, tipRestTransform: rFam === 'bacalhau' ? 'rotateZ(0deg) skewX(0deg) scaleX(1)' : undefined, events: [] };
  } else if (family === 'caixa' || family === 'tarol') {
    const cf = resolveCaixaActiveFamily(family), shOp = String(+(getActiveCaixaSticksConfig(cf).shadowOpacity * 0.42).toFixed(2));
    leftStick = { restTransform: getCaixaStickRestTransform(true, cf), shadowRestTransform: getCaixaShadowRestTransform(true, cf), shadowRestOpacity: shOp, events: [] };
    rightStick = { restTransform: getCaixaStickRestTransform(false, cf), shadowRestTransform: getCaixaShadowRestTransform(false, cf), shadowRestOpacity: shOp, events: [] };
  } else if (family === 'timbal') {
    const shOp = String(+(CONFIG_TIMBAL_HANDS.shadowOpacity * 0.45).toFixed(2));
    leftStick = { restTransform: getTimbalHandRestTransform(true), shadowRestTransform: getTimbalShadowRestTransform(true), shadowRestOpacity: shOp, events: [] };
    rightStick = { restTransform: getTimbalHandRestTransform(false), shadowRestTransform: getTimbalShadowRestTransform(false), shadowRestOpacity: shOp, events: [] };
  } else if (family === 'agbe') singleNode = { restTransform: getAgbeRestTransform(), pivotOrigin: `50% ${CONFIG_AGBE_LAB.pivotYPercent}%`, events: [] };
  else if (family === 'mineiro') singleNode = { restTransform: getMineiroRestTransform(), events: [] };
  return { leftStick, rightStick, singleNode, gongue: family === 'gongue' ? { restPose: getGongueStaticPoseState(), events: [] } : undefined };
}

function compileNodesIntoTimeline(family: AoVivoResolvedFamily, activeTrack: any, isLeftHanded: boolean, nodes: StepGridNode[], tailSteps: any[], tailDursMs: number[], enableSwing: boolean): AoVivoTrackTimeline {
  resetBarulhoRollState(); resetHandPostureMemory(); resetAgbePostureMemory(); resetMineiroPostureMemory();
  const { leftStick, rightStick, singleNode, gongue } = createChannelsForFamily(family, activeTrack, isLeftHanded);
  const shockwaves: AoVivoShockEvent[] = [], allSteps = [...nodes.map((n) => n.rawVal), ...tailSteps], allDursMs = [...nodes.map((n) => n.durMs), ...tailDursMs];
  const dualState: DualCompilerRollState = { rollOriginSec: 0, isMuffling: false };
  const singleState: SingleCompilerState = { rollOriginSec: 0, mineiroPole: 'backWeak', gongueLastPose: null };
  let maxEndSec = 0;

  for (let idx = 0; idx < nodes.length; idx++) {
    const nd = nodes[idx], stepDurSec = nd.durMs * 0.001;
    const hitAt = (strokeIdx: number, extraSec: number) => nd.gridStartSec + extraSec + (enableSwing ? computeAoVivoSwingAndMicroOffsetSec({
      effectivePattern: nd.effectivePattern, concreteTrack: nd.concreteTrack, stepInMeasure: nd.stepInMeasure, targetStep: nd.targetStep,
      strokeIndex: strokeIdx, stepDurationSec: stepDurSec, currentSig: nd.currentSig, effectiveMicrotimings: nd.effectiveMicrotimings, baseStepAudioSec: nd.gridStartSec + extraSec,
    }) : 0);
    const emit = (rawTok: string, isSub: boolean, hitSec: number) => {
      const tok = (rawTok || '').trim(), eff = !tok || tok === '0' || tok === '-' ? '.' : tok, isVib = eff === '~';
      if (family === 'alfaia' && leftStick && rightStick) maxEndSec = Math.max(maxEndSec, compileAlfaiaStrokeEvents({ activeTrack, stroke: eff, isVibrate: isVib, isSubStep: isSub, isLeftHanded, hitSec, stepDurMs: nd.durMs, steps: allSteps, stepDursMs: allDursMs, stepIdx: idx, leftCh: leftStick, rightCh: rightStick, shockwaves, state: dualState }));
      else if ((family === 'caixa' || family === 'tarol') && leftStick && rightStick) maxEndSec = Math.max(maxEndSec, compileCaixaStrokeEvents({ family: resolveCaixaActiveFamily(family), stroke: eff, isVibrate: isVib, isSubStep: isSub, isLeftHanded, hitSec, stepDurMs: nd.durMs, steps: allSteps, stepDursMs: allDursMs, stepIdx: idx, leftCh: leftStick, rightCh: rightStick, shockwaves, state: dualState }));
      else if (family === 'timbal' && leftStick && rightStick) maxEndSec = Math.max(maxEndSec, compileTimbalStrokeEvents({ stroke: eff, isVibrate: isVib, isSubStep: isSub, isLeftHanded, hitSec, stepDurMs: nd.durMs, steps: allSteps, stepDursMs: allDursMs, stepIdx: idx, leftCh: leftStick, rightCh: rightStick, shockwaves, state: dualState }));
      else if (family === 'mineiro' && singleNode) maxEndSec = Math.max(maxEndSec, compileMineiroStrokeEvents({ stroke: eff, isVibrate: isVib, isSubStep: isSub, isLeftHanded, hitSec, stepDurMs: nd.durMs, steps: allSteps, stepIdx: idx, ch: singleNode, state: singleState }));
      else if (family === 'agbe' && singleNode) {
        const nextRaw = !isSub && Array.isArray(nd.rawVal) && nd.rawVal.length > 1 ? nd.rawVal[1] : allSteps[idx + 1];
        maxEndSec = Math.max(maxEndSec, compileAgbeStrokeEvents({ stroke: eff, isVibrate: isVib, isSubStep: isSub, isLeftHanded, bpm: nd.bpm, nextStroke: Array.isArray(nextRaw) ? String(nextRaw[0] || '') : String(nextRaw || ''), hitSec, stepDurMs: nd.durMs, steps: allSteps, stepIdx: idx, ch: singleNode, state: singleState }));
      } else if (family === 'gongue' && gongue) maxEndSec = Math.max(maxEndSec, compileGongueStrokeEvents({ stroke: eff, isVibrate: isVib, isSubStep: isSub, hitSec, stepDurMs: nd.durMs, steps: allSteps, stepDursMs: allDursMs, stepIdx: idx, events: gongue.events, shockwaves, state: singleState }));
    };
    if (Array.isArray(nd.rawVal)) { emit(String(nd.rawVal[0] ?? ''), false, hitAt(0, 0)); if (nd.rawVal.length > 1) emit(String(nd.rawVal[1] ?? ''), true, hitAt(1, stepDurSec * 0.5)); }
    else if (nd.rawVal && typeof nd.rawVal === 'object' && Array.isArray(nd.rawVal.sim)) { const h0 = hitAt(0, 0); nd.rawVal.sim.forEach((s: string) => emit(String(s), false, h0)); }
    else emit(String(nd.rawVal ?? ''), false, hitAt(0, 0));
  }
  resetBarulhoRollState();
  return { family, isLeftHanded, leftStick, rightStick, singleNode, gongue, shockwaves, maxEndSec: Math.max(maxEndSec + 0.3, (nodes[nodes.length - 1]?.gridStartSec ?? 0) + 0.35) };
}

function appendBarNodes(nodes: StepGridNode[], bar: ReturnType<typeof resolveAoVivoMeasureBarData>, barStartSec: number, explicitBarDurSec: number | undefined, bpm: number): void {
  if (!bar.pattern || !bar.effectivePattern || bar.currSlice.length === 0) return;
  const rawSumMs = bar.currStepDursMs.reduce((a, b) => a + b, 0) || 1000, scale = explicitBarDurSec && explicitBarDurSec > 0 ? (explicitBarDurSec * 1000) / rawSumMs : 1;
  let accSec = barStartSec;
  for (let i = 0; i < bar.currSlice.length; i++) {
    const durMs = bar.currStepDursMs[i] * scale;
    nodes.push({ rawVal: bar.currSlice[i], durMs, gridStartSec: accSec, stepInMeasure: i, targetStep: bar.stepOffset + i, effectivePattern: bar.effectivePattern, concreteTrack: bar.concreteTrack, currentSig: bar.currentSig, effectiveMicrotimings: bar.effectiveMicrotimings, bpm });
    accSec += durMs * 0.001;
  }
}

export interface AoVivoTimelineCache { key: string; timeline: AoVivoTrackTimeline | null; }

export function resolveCachedAoVivoTimeline(params: {
  cacheRef: { current: AoVivoTimelineCache | null }; cursor: VisualTimelineCursor; activeTrack: any;
  family: AoVivoResolvedFamily; isLeftHanded: boolean; varMap?: Record<number, any>; state: Record<string, any>;
}): AoVivoTrackTimeline | null {
  const { cacheRef, cursor, activeTrack, family, isLeftHanded, varMap, state } = params;
  const tr = useTransportStore.getState(), soloPlayId = tr.soloPatternPlayId ?? null, sw = tr.globalSwing;
  const swKey = sw ? `${sw.mode}:${sw.swingIntensity}:${(sw.customOffsets || []).join(',')}` : 'off';
  const key = `${cursor.seqId}|${cursor.measureIdx}|${cursor.nextMeasureIdx}|${cursor.prevMeasureIdx ?? -1}|${cursor.startAudioSec.toFixed(4)}|${cursor.durationSec.toFixed(4)}|${activeTrack.id}|${family}|${isLeftHanded ? 1 : 0}|${state.tracksVersion ?? 0}|${soloPlayId ?? ''}|${tr.soloPatternVariationId ?? ''}|${getAoVivoLabConfigEpoch()}|${swKey}`;
  if (cacheRef.current?.key === key) return cacheRef.current.timeline;
  if (resolveTrackAoVivoFamily(activeTrack, state.tracks).family !== family) { cacheRef.current = { key, timeline: null }; return null; }

  const nodes: StepGridNode[] = [], bpmCurr = state.measureBpms?.[cursor.measureIdx] || state.bpm || 100;
  if (cursor.hasPrevMeasure && cursor.prevMeasureIdx !== null) {
    const prevBar = resolveAoVivoMeasureBarData({ activeTrack, allTracks: state.tracks, measure: cursor.prevMeasureIdx, soloPlayId, measureSeqId: cursor.seqId > 1 ? cursor.seqId - 1 : undefined, varMap, state });
    if (prevBar.pattern && prevBar.currStepDursMs.length > 0) {
      const prevDurSec = prevBar.currStepDursMs.reduce((a, b) => a + b, 0) * 0.001;
      appendBarNodes(nodes, prevBar, cursor.startAudioSec - prevDurSec, prevDurSec, state.measureBpms?.[cursor.prevMeasureIdx] || state.bpm || 100);
    }
  }
  appendBarNodes(nodes, resolveAoVivoMeasureBarData({ activeTrack, allTracks: state.tracks, measure: cursor.measureIdx, soloPlayId, measureSeqId: cursor.seqId, varMap, state }), cursor.startAudioSec, cursor.durationSec, bpmCurr);
  let tailSteps: any[] = [], tailDursMs: number[] = [];
  if (cursor.hasNextMeasure) {
    const nextBar = resolveAoVivoMeasureBarData({ activeTrack, allTracks: state.tracks, measure: cursor.nextMeasureIdx, soloPlayId, measureSeqId: cursor.seqId > 0 ? cursor.seqId + 1 : undefined, varMap, state });
    appendBarNodes(nodes, nextBar, cursor.startAudioSec + cursor.durationSec, undefined, state.measureBpms?.[cursor.nextMeasureIdx] || state.bpm || 100);
    tailSteps = nextBar.lookaheadSteps.slice(nextBar.currSlice.length);
    tailDursMs = nextBar.lookaheadDurationsMs.slice(nextBar.currStepDursMs.length);
  }
  const timeline = nodes.length > 0 ? compileNodesIntoTimeline(family, activeTrack, isLeftHanded, nodes, tailSteps, tailDursMs, true) : null;
  const hitCount = timeline
    ? (timeline.leftStick?.events.length ?? 0) + (timeline.rightStick?.events.length ?? 0) + (timeline.singleNode?.events.length ?? 0) + (timeline.gongue?.events.length ?? 0)
    : 0;
  recordPerfAoVivoHits(hitCount);
  cacheRef.current = { key, timeline };
  return timeline;
}

export function buildPreviewAoVivoTimeline(params: { family: AoVivoResolvedFamily; activeTrack: any; isLeftHanded: boolean; steps: any[]; startHitSec: number; stepDurMs: number; bpm?: number }): AoVivoTrackTimeline {
  const { family, activeTrack, isLeftHanded, steps, startHitSec, stepDurMs, bpm = 100 } = params;
  const nodes: StepGridNode[] = steps.map((rawVal, i) => ({ rawVal, durMs: stepDurMs, gridStartSec: startHitSec + i * stepDurMs * 0.001, stepInMeasure: i, targetStep: i, effectivePattern: null, concreteTrack: activeTrack, currentSig: '4/4', bpm }));
  return compileNodesIntoTimeline(family, activeTrack, isLeftHanded, nodes, [0, 0], [stepDurMs, stepDurMs], false);
}
