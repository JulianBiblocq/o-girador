/**
 * paintRodaHitBounceCanvas.ts — Calque temps-réel Zéro-GC `hitCanvas` (`z-[3]`, < 138 L) :
 * - Rebond des pas frappés sous l'aiguille + fondu `smoothstep` sous le Balai (PC uniquement),
 * - Purgé chirurgicalement via `Float32Array(256)` (`64` dirty-rects) dès Pause / Stop ou `disableAnimations`.
 */
import React from 'react';
import { instrumentsConfig } from '../../data';
import { getLiveVariationRodaSnapshots } from '../../hooks/audio-sync/liveVariationLookaheadEngine';
import { getEffectiveMuteState, isToadaBus, useSequencerStore } from '../../stores/useSequencerStore';
import { TrackGroup } from '../../types';
import { angleToNormalizedRodaRatio, getStepAngularSpan, normalizeTimeSig } from '../../utils/rodaTimeSigGeometry';
import { areStepValuesEqual, resolveSlaveStepOpacity, SlaveFocusContext } from '../../utils/slaveStepOpacityResolver';
import { getTrackRadius } from './circleGeometry';
import { VoiceThemeColors } from './circleSequencerTypes';
import { drawRasSubStep } from './drawRasSubStep';
import { drawSplitStepPastille } from './drawSplitStepPastille';
import { paintRodaBroomFadeCanvas } from './paintRodaBroomFadeCanvas';
import { paintRodaVoiceTrackBounce, resolvePassedDeltaRad } from './paintRodaVoiceHitBounce';
import { resolveStepPastilleData } from './resolveStepPastilleData';
import { resolveDiscreteStepAtP } from './rodaDiscreteStepState';
import { clearPreviousHitDirtyRects, recordHitDirtyRect, RodaHitBounceState } from './rodaHitBounceDirtyBuffer';
import { getCachedCandidateAnglesForSweep, resolveCachedTrackStepsForMeasure } from './rodaTrackFrameCache';
import { isRodaDrawableTrack } from './sortTracksByRodaOrder';

const DECAY_ARC_RAD = 0.52;
const RAS_DECAY_ARC_RAD = 0.42;

export function paintRodaHitBounceCanvas(params: {
  hitCanvas: HTMLCanvasElement | null; targetPx: number; scaleFactor: number; state: RodaHitBounceState;
  visibleTracks: TrackGroup[]; rawTracks: TrackGroup[];
  isCurrentlyPlaying: boolean; isPlayheadActive: boolean; isPreRollNow: boolean;
  preRollVoiceRatio?: number; usePreRollVirtualPrev?: boolean;
  disableAnimations: boolean; disableSmoothBroomFade?: boolean; isEco?: boolean;
  playheadRatio: number; rodaSweepMode: 'sweep6h' | 'fullMeasure';
  measureIdx: number; nextMeasureIdx: number; prevMeasureIdx: number | null;
  hasPrevMeasure: boolean; hasNextMeasure: boolean;
  currTimeSig: string; nextTimeSig: string; prevTimeSig: string;
  soloId: number | null; dynamicScale: number; isLeftHanded: boolean;
  themeWood: string; themeBorder: string;
  voiceColors?: VoiceThemeColors;
  activeVariationsRef?: React.MutableRefObject<{ [trackId: number]: any }>;
}): void {
  const { hitCanvas, targetPx, scaleFactor: sf, state, visibleTracks, rawTracks, isCurrentlyPlaying, isPlayheadActive, isPreRollNow, preRollVoiceRatio = -1, usePreRollVirtualPrev = false, disableAnimations, disableSmoothBroomFade = disableAnimations, isEco = false, playheadRatio, rodaSweepMode, measureIdx, nextMeasureIdx, prevMeasureIdx, hasPrevMeasure, hasNextMeasure, currTimeSig, nextTimeSig, prevTimeSig, soloId, dynamicScale, isLeftHanded, themeWood, themeBorder, voiceColors, activeVariationsRef } = params;
  if (!hitCanvas) return;

  if (hitCanvas.width !== targetPx || hitCanvas.height !== targetPx) {
    hitCanvas.width = targetPx; hitCanvas.height = targetPx;
    state.dirtyCount = 0; state.dirtyFullClear = false;
  }
  const ctx = hitCanvas.getContext('2d');
  if (!ctx) return;

  clearPreviousHitDirtyRects(ctx, targetPx, state);
  const canBouncePreRollVoice = Boolean(isPreRollNow && isCurrentlyPlaying && !disableAnimations && preRollVoiceRatio >= 0);
  if (disableAnimations || !isCurrentlyPlaying || (!canBouncePreRollVoice && (!isPlayheadActive || isPreRollNow || playheadRatio < 0))) return;

  const rodaTracks = visibleTracks.filter(isRodaDrawableTrack), totalRings = rodaTracks.length;
  if (totalRings === 0) return;

  const st = useSequencerStore.getState();
  const focusCtx: SlaveFocusContext = {
    isFocusActive: st.isFocusActive, focusTrackId: st.focusTrackId, referenceTrackId: st.referenceTrackId,
    activeAoVivoTrackId: st.activeAoVivoTrackId, editingTrackId: st.editingTrackId, mobileViewMode: st.mobileViewMode,
  };
  const snaps = getLiveVariationRodaSnapshots(nextMeasureIdx);
  const currMap = snaps.currentStepsByTrackId || activeVariationsRef?.current;
  const nextMap = snaps.nextStepsByTrackId, prevMap = snaps.prevStepsByTrackId;
  const cSig = normalizeTimeSig(currTimeSig);
  const canSweepN = Boolean(rodaSweepMode !== 'fullMeasure' && hasNextMeasure && cSig === normalizeTimeSig(nextTimeSig));
  const canSweepP = Boolean(rodaSweepMode !== 'fullMeasure' && hasPrevMeasure && prevMeasureIdx !== null && cSig === normalizeTimeSig(prevTimeSig));
  const canWrapPrev = Boolean(hasPrevMeasure && rodaSweepMode !== 'fullMeasure');
  const r = ((playheadRatio % 1) + 1) % 1;

  ctx.setTransform(sf, 0, 0, sf, 0, 0);
  ctx.globalCompositeOperation = 'source-over';

  if (!canBouncePreRollVoice) {
    paintRodaBroomFadeCanvas({
      ctx, state, scaleFactor: sf, rodaTracks, rawTracks, isCurrentlyPlaying, isPlayheadActive,
      disableSmoothBroomFade: Boolean(disableSmoothBroomFade || disableAnimations), playheadRatio, rodaSweepMode,
      measureIdx, nextMeasureIdx, prevMeasureIdx, hasPrevMeasure, hasNextMeasure, canSweepN, canSweepP,
      currTimeSig, soloId, dynamicScale, isEco, isLeftHanded, themeWood, themeBorder, voiceColors, focusCtx,
      currMap, nextMap, prevMap, measureTimeSigs: st.measureTimeSigs, defaultTimeSig: st.timeSig, usePreRollVirtualPrev,
    });
  }

  for (let i = 0; i < totalRings; i++) {
    const track = rodaTracks[i], inst = instrumentsConfig[track.instrumentIdx];
    if (!inst || (soloId == null && getEffectiveMuteState(rawTracks, track.id))) continue;
    const tRad = getTrackRadius(i, totalRings);

    if (isToadaBus(track) || inst.type === 'voice') {
      paintRodaVoiceTrackBounce({ ctx, state, scaleFactor: sf, track, inst, rawTracks, tRad, r: canBouncePreRollVoice ? preRollVoiceRatio : r, measureIdx, nextMeasureIdx, prevMeasureIdx, hasNextMeasure, hasPrevMeasure, isPreRollNow: canBouncePreRollVoice, currTimeSig, soloId, dynamicScale, themeWood, themeBorder, voiceColors, currMap });
      continue;
    }
    if (canBouncePreRollVoice) continue;

    const curr = resolveCachedTrackStepsForMeasure(0, track, rawTracks, measureIdx, soloId, currMap, st.measureTimeSigs, st.timeSig);
    const next = canSweepN ? resolveCachedTrackStepsForMeasure(1, track, rawTracks, nextMeasureIdx, soloId, nextMap, st.measureTimeSigs, st.timeSig) : curr;
    const prev = canSweepP && prevMeasureIdx !== null ? resolveCachedTrackStepsForMeasure(2, track, rawTracks, prevMeasureIdx, soloId, prevMap, st.measureTimeSigs, st.timeSig) : curr;
    if (soloId !== null && !curr.pattern && !prev.pattern) continue;
    const cands = getCachedCandidateAnglesForSweep(track.id, curr.stepAngles, next.stepAngles, prev.stepAngles, true, rodaSweepMode, canSweepN, canSweepP);

    for (let k = 0; k < cands.length; k++) {
      const { p, angle } = cands[k];
      const dRad = resolvePassedDeltaRad(r, p, canWrapPrev);
      if (dRad > DECAY_ARC_RAD + 0.55) continue;
      const sel = resolveDiscreteStepAtP({ p, isPlayheadActive: true, playheadRatio, rodaSweepMode, measureIdx, nextMeasureIdx, prevMeasureIdx, hasPrevMeasure, hasNextMeasure, curr, next, prev });
      const rawV = sel.rawState;
      if (!rawV || rawV === 0 || rawV === '0') continue;
      const isRas = Array.isArray(rawV) && rawV.length === 2, master = isRas ? rawV[0] : rawV;
      const canVary = Boolean(sel.pattern?.variations?.length && (soloId !== null || sel.pattern.measureAllowVariations?.[sel.ownerMeasureIdx] !== false));
      const isVar = canVary && !areStepValuesEqual(rawV, sel.baseState);
      const vMap = sel.ownerMeasureIdx === measureIdx ? currMap : (sel.ownerMeasureIdx === nextMeasureIdx ? nextMap : prevMap);
      const slvOp = isVar ? 1.0 : resolveSlaveStepOpacity({ track, allTracks: rawTracks, measureIdx: sel.ownerMeasureIdx, stepIdx: sel.stepIdx, ownStepVal: rawV, focusCtx, activeVariationsMap: vMap ?? undefined });
      if (slvOp <= 0.01) continue;
      const hitAlpha = isVar ? 1.0 : Math.min(1.0, slvOp + (1.0 - slvOp) * 0.65);

      if (dRad <= DECAY_ARC_RAD) {
        const pData = resolveStepPastilleData(master, [], inst, track, rawTracks, instrumentsConfig, isLeftHanded, dynamicScale, totalRings, tRad, sel.stepCount);
        if (pData.hasEvent) {
          const hitInt = Math.pow(1 - dRad / DECAY_ARC_RAD, 1.55), x = 600 + Math.cos(angle) * tRad, y = 600 + Math.sin(angle) * tRad;
          ctx.save(); ctx.globalAlpha = hitAlpha;
          drawSplitStepPastille(ctx, x, y, pData.radiusSize, pData.isSplit, pData.isRightHalfOnly, pData.leftFillColor, pData.rightFillColor, pData.leftText, pData.rightText, pData.leftTxtColor, pData.rightTxtColor, true, false, themeWood, themeBorder, dynamicScale, hitInt, isVar);
          ctx.restore();
          recordHitDirtyRect(state, x, y, (pData.radiusSize + 7) * 1.42, sf);
        }
      }
      if (isRas) {
        const span = sel.stepAngles.length > 0 ? getStepAngularSpan(sel.stepAngles, sel.stepIdx) : (Math.PI * 2) / Math.max(1, sel.stepCount);
        const subAng = angle + 0.5 * span, dSub = resolvePassedDeltaRad(r, angleToNormalizedRodaRatio(subAng), canWrapPrev);
        if (dSub <= RAS_DECAY_ARC_RAD) {
          const subHit = Math.pow(1 - dSub / RAS_DECAY_ARC_RAD, 1.55), sx = 600 + Math.cos(subAng) * tRad, sy = 600 + Math.sin(subAng) * tRad;
          ctx.save(); ctx.globalAlpha = hitAlpha;
          drawRasSubStep(ctx, rawV[1], angle, span, 600, 600, tRad, inst, track, rawTracks, instrumentsConfig, isLeftHanded, dynamicScale, themeBorder, true, playheadRatio, false, subHit);
          ctx.restore();
          recordHitDirtyRect(state, sx, sy, (9 * dynamicScale + 7) * 1.42, sf);
        }
      }
    }
  }
  ctx.setTransform(1, 0, 0, 1, 0, 0);
}
