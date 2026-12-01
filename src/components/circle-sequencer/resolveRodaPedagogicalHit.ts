import React from 'react';
import { Pattern, TrackGroup } from '../../types';
import { instrumentsConfig } from '../../data';
import { isToadaBus, useSequencerStore } from '../../stores/useSequencerStore';
import { getTrackDisplayName } from '../../utils/colorHelpers';
import {
  angleToNormalizedRodaRatio, computeMeasurePatternStepOffset, computeRodaStepAngles,
  getStepAngularSpan, normalizeTimeSig, resolveActiveBeatResolutions,
} from '../../utils/rodaTimeSigGeometry';
import { frozenPlaybackState } from '../../hooks/audio-sync/frozenPlaybackState';
import { getLiveVariationRodaSnapshots } from '../../hooks/audio-sync/liveVariationLookaheadEngine';
import { computeBaseStampRadius, getTrackRadius } from './circleGeometry';
import { resolvePatternForMeasure } from './measurePatternHelpers';
import { evaluateBroomWindowAtP } from './rodaBroomFadeMath';
import { buildCandidateAnglesForSweep, resolveDiscreteStepAtP, resolveTrackStepsForMeasure } from './rodaDiscreteStepState';
import { buildPercussionPedagogyTarget, buildVocalRoleCard } from '../pedagogy/resolvePedagogyPopoverModel';
import { StrokeInfoPopoverTarget } from '../pedagogy/strokeInfoTypes';
import { LivePlaybackState } from './circleSequencerTypes';

const isNonEmpty = (v: any): boolean => {
  if (Array.isArray(v)) return isNonEmpty(v[0]) || isNonEmpty(v[1]);
  return v !== 0 && v !== '0' && v !== '' && v !== null && v !== undefined && v !== '-';
};

export function resolveRodaPedagogicalHit(params: {
  clientX: number; clientY: number; mouseX: number; mouseY: number; distance: number;
  visibleTracks: TrackGroup[]; allTracks: TrackGroup[];
  livePlaybackRef: React.MutableRefObject<LivePlaybackState>;
  activeVariationsRef?: React.MutableRefObject<Record<number, any>>;
  stateRef: React.MutableRefObject<any>;
}): StrokeInfoPopoverTarget | null {
  const { clientX, clientY, mouseX, mouseY, distance, visibleTracks, allTracks, livePlaybackRef, activeVariationsRef, stateRef } = params;
  const totalTracks = visibleTracks.length;
  if (totalTracks === 0) return null;

  const ringTol = Math.max(24, computeBaseStampRadius(totalTracks) + 8);
  let bestTrack: TrackGroup | null = null, bestRingRadius = 0, minRingDelta = Infinity;
  for (let i = 0; i < totalTracks; i++) {
    const tRad = getTrackRadius(i, totalTracks), delta = Math.abs(distance - tRad);
    if (delta <= ringTol && delta < minRingDelta) { minRingDelta = delta; bestTrack = visibleTracks[i]; bestRingRadius = tRad; }
  }
  if (!bestTrack) return null;

  const st = useSequencerStore.getState();
  const isPlaying = Boolean(stateRef.current.isPlaying), isFrozen = !isPlaying && frozenPlaybackState.active;
  const isPlayheadActive = isPlaying || isFrozen;
  const measureIdx = isFrozen ? frozenPlaybackState.measure : (isPlaying && livePlaybackRef.current.measure >= 0 ? livePlaybackRef.current.measure : (stateRef.current.currentMeasure ?? st.currentMeasure ?? 0));
  const playheadRatio = isFrozen ? frozenPlaybackState.progress : (livePlaybackRef.current.ratio || 0);
  const soloPlayId = stateRef.current.soloPatternPlayId ?? null;
  const lang = stateRef.current.lang || st.lang || 'fr', isLeftHanded = Boolean(stateRef.current.isLeftHanded ?? st.isLeftHanded);
  const inst = instrumentsConfig[bestTrack.instrumentIdx];
  if (!inst) return null;

  const totalM = st.totalMeasures || 1;
  const isAtLoopEnd = st.isLoopRegionActive && st.loopEndMeasure !== null && measureIdx === st.loopEndMeasure && !st.isLoopExitRequested;
  const nextMeasureIdx = st.queuedMeasure ?? (isAtLoopEnd ? (st.loopStartMeasure ?? 0) : (measureIdx + 1) % totalM);
  const snapshots = getLiveVariationRodaSnapshots(nextMeasureIdx);
  const cSig = normalizeTimeSig(st.measureTimeSigs?.[measureIdx] || st.timeSig || '4/4');
  const nSig = normalizeTimeSig(st.measureTimeSigs?.[nextMeasureIdx] || st.timeSig || '4/4');
  const pSig = snapshots.prevMeasureIdx !== null ? normalizeTimeSig(st.measureTimeSigs?.[snapshots.prevMeasureIdx] || st.timeSig || '4/4') : cSig;
  const canN = Boolean(isPlayheadActive && st.rodaSweepMode !== 'fullMeasure' && cSig === nSig);
  const canP = Boolean(isPlayheadActive && st.rodaSweepMode !== 'fullMeasure' && snapshots.hasPrevMeasure && snapshots.prevMeasureIdx !== null && cSig === pSig);

  const isToada = isToadaBus(bestTrack);
  const isVocal = isToada || inst.type === 'voice' || ['puxador', 'coro', 'toada'].includes(inst.id);
  if (isVocal) {
    const puxTrack = isToada ? allTracks.find((t) => instrumentsConfig[t.instrumentIdx]?.id === 'puxador') : (inst.id === 'puxador' ? bestTrack : undefined);
    const coroTrack = isToada ? allTracks.find((t) => instrumentsConfig[t.instrumentIdx]?.id === 'coro') : (inst.id === 'coro' ? bestTrack : undefined);
    const refCurr = resolvePatternForMeasure(puxTrack, measureIdx, soloPlayId) || resolvePatternForMeasure(coroTrack, measureIdx, soloPlayId);
    const stepAngles = computeRodaStepAngles(cSig, resolveActiveBeatResolutions(cSig, refCurr));
    let hitStep = -1, bestDist = 28;
    for (let s = 0; s < stepAngles.length; s++) {
      const d = Math.hypot(mouseX - (600 + Math.cos(stepAngles[s]) * bestRingRadius), mouseY - (600 + Math.sin(stepAngles[s]) * bestRingRadius));
      if (d < bestDist) { bestDist = d; hitStep = s; }
    }
    if (hitStep < 0) return null;
    const win = evaluateBroomWindowAtP(angleToNormalizedRodaRatio(stepAngles[hitStep]), playheadRatio, isPlayheadActive, st.rodaSweepMode, canN, canP, false);
    const vM = win.pair === 1 ? (win.smoothAlpha >= 0.5 ? measureIdx : (snapshots.prevMeasureIdx ?? measureIdx)) : (win.pair === 2 && win.smoothAlpha >= 0.5 ? nextMeasureIdx : measureIdx);
    const puxPat = resolvePatternForMeasure(puxTrack, vM, soloPlayId), coroPat = resolvePatternForMeasure(coroTrack, vM, soloPlayId);
    const refPat = puxPat || coroPat;
    if (!refPat) return null;
    const actualHitStep = computeMeasurePatternStepOffset(refPat, stepAngles.length, vM) + hitStep;
    const cards = [
      puxTrack && puxPat ? buildVocalRoleCard({ role: 'puxador', roleTrack: puxTrack, pattern: puxPat, stepIdx: actualHitStep, lang }) : null,
      coroTrack && coroPat ? buildVocalRoleCard({ role: 'coro', roleTrack: coroTrack, pattern: coroPat, stepIdx: actualHitStep, lang }) : null,
    ].filter(Boolean) as NonNullable<ReturnType<typeof buildVocalRoleCard>>[];
    if (cards.length === 0) return null;
    return { anchorX: clientX, anchorY: clientY, trackId: cards[0].targetTrackId, patternId: cards[0].targetPatternId, measureIdx: vM, stepIdx: actualHitStep, instrumentName: getTrackDisplayName(bestTrack, allTracks) || inst.name, instId: inst.id, cards };
  }

  const currSnap = snapshots.currentStepsByTrackId || activeVariationsRef?.current || null;
  const curRes = resolveTrackStepsForMeasure(bestTrack, allTracks, measureIdx, soloPlayId, currSnap, st.measureTimeSigs, st.timeSig);
  const nextRes = resolveTrackStepsForMeasure(bestTrack, allTracks, nextMeasureIdx, soloPlayId, snapshots.nextStepsByTrackId, st.measureTimeSigs, st.timeSig);
  const prevRes = snapshots.hasPrevMeasure && snapshots.prevMeasureIdx !== null
    ? resolveTrackStepsForMeasure(bestTrack, allTracks, snapshots.prevMeasureIdx, soloPlayId, snapshots.prevStepsByTrackId, st.measureTimeSigs, st.timeSig)
    : curRes;
  const candidates = buildCandidateAnglesForSweep(curRes.stepAngles, nextRes.stepAngles, prevRes.stepAngles, isPlayheadActive, st.rodaSweepMode, canN, canP);
  let bestHit: { rawState: any; baseState: any; mIdx: number; stepIdx: number; pat: Pattern | null; subIdx?: 0 | 1; dist: number } | null = null;

  for (let i = 0; i < candidates.length; i++) {
    const { p, angle } = candidates[i];
    const sel = resolveDiscreteStepAtP({ p, isPlayheadActive, playheadRatio, rodaSweepMode: st.rodaSweepMode, measureIdx, nextMeasureIdx, prevMeasureIdx: snapshots.prevMeasureIdx, hasPrevMeasure: snapshots.hasPrevMeasure, curr: curRes, next: nextRes, prev: prevRes });
    if (isNonEmpty(sel.rawState)) {
      const actualStepIdx = computeMeasurePatternStepOffset(sel.pattern, sel.stepCount, sel.ownerMeasureIdx) + sel.stepIdx;
      const dMain = Math.hypot(mouseX - (600 + Math.cos(angle) * bestRingRadius), mouseY - (600 + Math.sin(angle) * bestRingRadius));
      if (dMain <= 26 && (!bestHit || dMain < bestHit.dist)) {
        bestHit = { rawState: sel.rawState, baseState: sel.baseState, mIdx: sel.ownerMeasureIdx, stepIdx: actualStepIdx, pat: sel.pattern, subIdx: Array.isArray(sel.rawState) ? 0 : undefined, dist: dMain };
      }
      if (Array.isArray(sel.rawState) && sel.rawState.length === 2 && isNonEmpty(sel.rawState[1])) {
        const subAngle = angle + 0.5 * getStepAngularSpan(sel.stepAngles, sel.stepIdx);
        const dSub = Math.hypot(mouseX - (600 + Math.cos(subAngle) * bestRingRadius), mouseY - (600 + Math.sin(subAngle) * bestRingRadius));
        if (dSub <= 20 && (!bestHit || dSub < bestHit.dist)) {
          bestHit = { rawState: sel.rawState, baseState: sel.baseState, mIdx: sel.ownerMeasureIdx, stepIdx: actualStepIdx, pat: sel.pattern, subIdx: 1, dist: dSub };
        }
      }
    }
  }
  if (!bestHit) return null;
  return buildPercussionPedagogyTarget({ anchorX: clientX, anchorY: clientY, track: bestTrack, allTracks, inst, pattern: bestHit.pat, measureIdx: bestHit.mIdx, stepIdx: bestHit.stepIdx, rawVal: bestHit.rawState, masterBaseVal: bestHit.baseState, clickedSubIndex: bestHit.subIdx, isLeftHanded, lang });
}
