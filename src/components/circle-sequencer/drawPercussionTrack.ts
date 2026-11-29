import { InstrumentConfig, TrackGroup, Pattern } from '../../types';
import { instrumentsConfig } from '../../data';
import { useSequencerStore } from '../../stores/useSequencerStore';
import { getLiveVariationRodaSnapshots } from '../../hooks/audio-sync/liveVariationLookaheadEngine';
import { areStepValuesEqual, resolveSlaveStepOpacity, SlaveFocusContext } from '../../utils/slaveStepOpacityResolver';
import { getStepAngularSpan, normalizeTimeSig } from '../../utils/rodaTimeSigGeometry';
import { resolveStepPastilleData } from './resolveStepPastilleData';
import { drawSplitStepPastille } from './drawSplitStepPastille';
import { drawRasSubStep } from './drawRasSubStep';
import { resolveDiscreteStepAtP } from './rodaDiscreteStepState';
import { getCachedCandidateAnglesForSweep, resolveCachedTrackStepsForMeasure } from './rodaTrackFrameCache';

export interface DrawPercussionTrackOpts {
  staticMeasureOnly?: boolean;
  skipLabel?: boolean;
  staticHitIntensity?: boolean;
}

export const drawPercussionTrack = (
  ctx: CanvasRenderingContext2D, track: TrackGroup, currentInst: InstrumentConfig,
  activePattern: Pattern | null | undefined, activePlayingSteps: any, stepAngles: number[],
  effectiveStepCount: number, currentStep: number, tRad: number, centerX: number, centerY: number,
  dynamicScale: number, isEco: boolean, measureIdx: number, rawTracks: TrackGroup[],
  activeVariationsRef: React.MutableRefObject<{ [trackId: number]: any }> | undefined,
  localLeftHanded: boolean, themeWood: string, themeBorder: string, themeText: string,
  isPlaying = false, playheadRatio = 0, soloPatternPlayId: number | null = null, totalTracks = 7, stepOffset = 0,
  opts?: DrawPercussionTrackOpts
): void => {
  const staticOnly = Boolean(opts?.staticMeasureOnly), noHitPulse = staticOnly || Boolean(opts?.staticHitIntensity);
  const hasVarCtx = isPlaying || Boolean(activeVariationsRef?.current) || soloPatternPlayId !== null;
  const st = useSequencerStore.getState();
  const focusCtx: SlaveFocusContext = {
    isFocusActive: st.isFocusActive, focusTrackId: st.focusTrackId, referenceTrackId: st.referenceTrackId,
    activeAoVivoTrackId: st.activeAoVivoTrackId, editingTrackId: st.editingTrackId, mobileViewMode: st.mobileViewMode,
  };

  const totalM = st.totalMeasures || 1;
  const isAtLoopEnd = st.isLoopRegionActive && st.loopEndMeasure !== null && measureIdx === st.loopEndMeasure && !st.isLoopExitRequested;
  const nextMeasureIdx = st.queuedMeasure ?? (isAtLoopEnd ? (st.loopStartMeasure ?? 0) : (measureIdx + 1) % totalM);
  const snapshots = getLiveVariationRodaSnapshots(nextMeasureIdx);
  const currTimeSig = normalizeTimeSig(st.measureTimeSigs?.[measureIdx] || st.timeSig || '4/4');
  const rawBaseCurr = activePattern?.activeSteps || [];
  const currentBaseSteps = stepOffset > 0 ? rawBaseCurr.slice(stepOffset, stepOffset + effectiveStepCount) : rawBaseCurr;
  const currSlot = { activeSteps: activePlayingSteps || [], baseSteps: currentBaseSteps, pattern: activePattern ?? null, stepAngles, stepCount: effectiveStepCount, timeSig: currTimeSig };
  const emptySlot = { activeSteps: [] as any[], baseSteps: [] as any[], pattern: null, stepAngles: [] as number[], stepCount: effectiveStepCount, timeSig: currTimeSig };

  const nextResolved = staticOnly ? emptySlot : resolveCachedTrackStepsForMeasure(0, track, rawTracks, nextMeasureIdx, soloPatternPlayId, isPlaying ? snapshots.nextStepsByTrackId : null, st.measureTimeSigs, st.timeSig);
  const prevResolved = !staticOnly && isPlaying && snapshots.hasPrevMeasure && snapshots.prevMeasureIdx !== null
    ? resolveCachedTrackStepsForMeasure(1, track, rawTracks, snapshots.prevMeasureIdx, soloPatternPlayId, snapshots.prevStepsByTrackId, st.measureTimeSigs, st.timeSig)
    : emptySlot;

  const drawSingleStateAtStep = (
    rawState: any, baseState: any, mIdx: number, stepIdx: number, stepCountForM: number,
    anglesForM: readonly number[], stepAngle: number, x: number, y: number, patForM: Pattern | null | undefined
  ) => {
    const isRas = Array.isArray(rawState) && rawState.length === 2, masterState = isRas ? rawState[0] : rawState;
    const pastille = resolveStepPastilleData(masterState, [], currentInst, track, rawTracks, instrumentsConfig, localLeftHanded, dynamicScale, totalTracks, tRad, stepCountForM);
    if (!pastille.hasEvent) return;

    const canVaryM = Boolean(hasVarCtx && patForM?.variations?.length && (soloPatternPlayId !== null || patForM.measureAllowVariations?.[mIdx] !== false));
    const isVariationStep = canVaryM && !areStepValuesEqual(rawState, baseState);
    const varMapForM = !hasVarCtx ? undefined : (mIdx === measureIdx ? (activeVariationsRef?.current || snapshots.currentStepsByTrackId) : (mIdx === nextMeasureIdx ? snapshots.nextStepsByTrackId : snapshots.prevStepsByTrackId));
    const slaveOpacity = isVariationStep ? 1.0 : resolveSlaveStepOpacity({ track, allTracks: rawTracks, measureIdx: mIdx, stepIdx, ownStepVal: rawState, focusCtx, activeVariationsMap: varMapForM });
    if (slaveOpacity <= 0.01) return;

    ctx.save();
    ctx.globalAlpha = slaveOpacity;
    let hitIntensity = 0;
    if (isPlaying && !isEco && !noHitPulse) {
      const deltaRad = (((-Math.PI / 2 + playheadRatio * Math.PI * 2) - stepAngle) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2);
      if (deltaRad <= 0.52) hitIntensity = Math.pow(1 - deltaRad / 0.52, 1.55);
    }
    const isCurrentImpact = Boolean(!noHitPulse && isPlaying && currentStep >= 0 && mIdx === measureIdx && stepIdx === currentStep);
    drawSplitStepPastille(ctx, x, y, pastille.radiusSize, false, false, pastille.leftFillColor, pastille.rightFillColor, pastille.leftText, pastille.rightText, pastille.leftTxtColor, pastille.rightTxtColor, isCurrentImpact, isEco, themeWood, themeBorder, dynamicScale, hitIntensity, isVariationStep);
    if (isRas) {
      const spanM = anglesForM.length > 0 ? getStepAngularSpan(anglesForM, stepIdx) : (Math.PI * 2) / Math.max(1, stepCountForM);
      drawRasSubStep(ctx, rawState[1], stepAngle, spanM, centerX, centerY, tRad, currentInst, track, rawTracks, instrumentsConfig, localLeftHanded, dynamicScale, themeBorder, isPlaying && !noHitPulse, playheadRatio, isEco);
    }
    ctx.restore();
  };

  if (staticOnly) {
    for (let s = 0; s < stepAngles.length; s++) {
      const ang = stepAngles[s];
      drawSingleStateAtStep(activePlayingSteps?.[s] ?? 0, currentBaseSteps?.[s] ?? 0, measureIdx, s, effectiveStepCount, stepAngles, ang, centerX + Math.cos(ang) * tRad, centerY + Math.sin(ang) * tRad, activePattern);
    }
  } else {
    const canSweepNext = currTimeSig === nextResolved.timeSig;
    const canSweepPrev = Boolean(isPlaying && snapshots.hasPrevMeasure && snapshots.prevMeasureIdx !== null && currTimeSig === prevResolved.timeSig);
    const candidates = getCachedCandidateAnglesForSweep(track.id, stepAngles, nextResolved.stepAngles, prevResolved.stepAngles, isPlaying, st.rodaSweepMode, canSweepNext, canSweepPrev);
    for (let i = 0; i < candidates.length; i++) {
      const { p, angle } = candidates[i];
      const sel = resolveDiscreteStepAtP({
        p, isPlayheadActive: isPlaying, playheadRatio, rodaSweepMode: st.rodaSweepMode,
        measureIdx, nextMeasureIdx, prevMeasureIdx: snapshots.prevMeasureIdx, hasPrevMeasure: snapshots.hasPrevMeasure,
        curr: currSlot, next: nextResolved, prev: prevResolved,
      });
      drawSingleStateAtStep(sel.rawState, sel.baseState, sel.ownerMeasureIdx, sel.stepIdx, sel.stepCount, sel.stepAngles, angle, centerX + Math.cos(angle) * tRad, centerY + Math.sin(angle) * tRad, sel.pattern);
    }
  }

  if (!isEco && !opts?.skipLabel && stepAngles.length > 0) {
    const x0 = centerX + Math.cos(stepAngles[0]) * tRad, y0 = centerY + Math.sin(stepAngles[0]) * tRad;
    const nPlayers = track.sectionPlayers?.length ?? 0;
    ctx.save(); ctx.globalAlpha = 1.0; ctx.fillStyle = themeText; ctx.font = 'bold 10px serif'; ctx.textAlign = 'left';
    ctx.fillText(`${track.customName || currentInst.name}${nPlayers > 1 ? ` ×${nPlayers}` : ''}`, x0 + 20, y0 + 3);
    ctx.restore();
  }
};
