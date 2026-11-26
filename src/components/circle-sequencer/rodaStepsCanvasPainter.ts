/**
 * rodaStepsCanvasPainter.ts — Peintre discret zéro-`ctx.clip()` de `stepsCanvas` (`z-[2]`, < 120 L) :
 * - `0` appel Canvas (`0.00 ms`, `Draws/f = 0`) hors changement réel d'un pas franchi par le balai.
 * - Redémarre automatiquement la passe si `xiloTextureAtlas` effectue un Epoch Reset en cours de rendu.
 */
import React from 'react';
import { instrumentsConfig } from '../../data';
import { getLiveVariationRodaSnapshots } from '../../hooks/audio-sync/liveVariationLookaheadEngine';
import { getEffectiveMuteState, isToadaBus, useSequencerStore } from '../../stores/useSequencerStore';
import { TrackGroup } from '../../types';
import { computeRodaStepAngles, getStepAngularSpan, resolveActiveBeatResolutions } from '../../utils/rodaTimeSigGeometry';
import { areStepValuesEqual, resolveSlaveStepOpacity, SlaveFocusContext } from '../../utils/slaveStepOpacityResolver';
import { getTrackRadius } from './circleGeometry';
import { drawRasSubStep } from './drawRasSubStep';
import { drawSplitStepPastille } from './drawSplitStepPastille';
import { drawToadaTrack } from './drawToadaTrack';
import { resolvePatternForMeasure } from './measurePatternHelpers';
import { resolveStepPastilleData } from './resolveStepPastilleData';
import { resolveDiscreteStepAtP, resolveTrackStepsForMeasure } from './rodaDiscreteStepState';
import { computeQuantizedSweepKey, computeRodaDisplayedStepsHash } from './rodaStepsStateHash';
import { getCachedCandidateAnglesForSweep, resolveCachedTrackStepsForMeasure } from './rodaTrackFrameCache';
import { isRodaDrawableTrack } from './sortTracksByRodaOrder';
import { getXiloAtlasEpoch } from './xiloTextureAtlas';

export interface RodaStepsCanvasState {
  lastBaseSig: string;
  lastQuantKey: string;
  lastStepHash: number;
  lastAtlasEpoch: number;
}

export function createRodaStepsCanvasState(): RodaStepsCanvasState {
  return { lastBaseSig: '', lastQuantKey: '', lastStepHash: -1, lastAtlasEpoch: -1 };
}

export function invalidateRodaStepsCanvasState(state: RodaStepsCanvasState): void {
  state.lastBaseSig = ''; state.lastQuantKey = ''; state.lastStepHash = -1;
}

export function syncRodaStepsCanvas(params: {
  ctx: CanvasRenderingContext2D; canvasPx: number; scaleFactor: number; state: RodaStepsCanvasState;
  visibleTracks: TrackGroup[]; rawTracks: TrackGroup[]; visSig: string;
  isPlayheadActive: boolean; playheadRatio: number; rodaSweepMode: 'sweep6h' | 'fullMeasure';
  measureIdx: number; nextMeasureIdx: number; prevMeasureIdx: number | null;
  hasPrevMeasure: boolean; hasNextMeasure: boolean;
  currTimeSig: string; nextTimeSig: string; prevTimeSig: string;
  soloId: number | null; soloVarId: string | null; dynamicScale: number;
  isEco: boolean; isDark: boolean; isLeftHanded: boolean;
  themeWood: string; themeBorder: string; themeText: string;
  activeVariationsRef?: React.MutableRefObject<{ [trackId: number]: any }>;
}): boolean {
  const { ctx, canvasPx: px, scaleFactor: sf, state, visibleTracks, rawTracks, visSig, isPlayheadActive, playheadRatio, rodaSweepMode, measureIdx, nextMeasureIdx, prevMeasureIdx, hasPrevMeasure, hasNextMeasure, currTimeSig, nextTimeSig, prevTimeSig, soloId, soloVarId, dynamicScale, isEco, isDark, isLeftHanded, themeWood, themeBorder, themeText, activeVariationsRef } = params;

  const st = useSequencerStore.getState();
  const baseSig = `${px}|${st.tracksVersion}|${visSig}|${isEco ? 1 : 0}|${isDark ? 1 : 0}|${isLeftHanded ? 1 : 0}|${soloId ?? ''}|${soloVarId ?? ''}|${rodaSweepMode}|${st.isFocusActive ? 1 : 0}:${st.focusTrackId ?? ''}:${st.referenceTrackId ?? ''}:${st.activeAoVivoTrackId ?? ''}:${st.editingTrackId ?? ''}:${st.mobileViewMode}|${dynamicScale.toFixed(3)}`;
  const rodaTracks = visibleTracks.filter(isRodaDrawableTrack), totalRings = rodaTracks.length;
  const snaps = getLiveVariationRodaSnapshots(nextMeasureIdx);
  const currMap = snaps.currentStepsByTrackId || activeVariationsRef?.current;
  const nextMap = isPlayheadActive ? snaps.nextStepsByTrackId : null;
  const prevMap = isPlayheadActive ? snaps.prevStepsByTrackId : null;
  const canSweepN = Boolean(isPlayheadActive && rodaSweepMode !== 'fullMeasure' && hasNextMeasure && currTimeSig === nextTimeSig);
  const canSweepP = Boolean(isPlayheadActive && rodaSweepMode !== 'fullMeasure' && hasPrevMeasure && prevMeasureIdx !== null && currTimeSig === prevTimeSig);
  const curEpoch = getXiloAtlasEpoch();
  const quantKey = computeQuantizedSweepKey(baseSig, isPlayheadActive, playheadRatio, rodaSweepMode, measureIdx, nextMeasureIdx, prevMeasureIdx, hasPrevMeasure, hasNextMeasure, canSweepN, canSweepP);
  if (quantKey === state.lastQuantKey && curEpoch === state.lastAtlasEpoch && !currMap && !nextMap && !prevMap) {
    return false;
  }

  const focusCtx: SlaveFocusContext = {
    isFocusActive: st.isFocusActive, focusTrackId: st.focusTrackId, referenceTrackId: st.referenceTrackId,
    activeAoVivoTrackId: st.activeAoVivoTrackId, editingTrackId: st.editingTrackId, mobileViewMode: st.mobileViewMode,
  };

  const stepHash = computeRodaDisplayedStepsHash({
    rodaTracks, rawTracks, isPlayheadActive, playheadRatio, rodaSweepMode, measureIdx, nextMeasureIdx, prevMeasureIdx,
    hasPrevMeasure, hasNextMeasure, canSweepN, canSweepP, currTimeSig, soloId, currMap, nextMap, prevMap,
    measureTimeSigs: st.measureTimeSigs, defaultTimeSig: st.timeSig, focusCtx,
  });

  state.lastQuantKey = quantKey;
  if (baseSig === state.lastBaseSig && stepHash === state.lastStepHash && curEpoch === state.lastAtlasEpoch) {
    return false;
  }

  const paintPass = () => {
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1.0; ctx.globalCompositeOperation = 'source-over';
    ctx.clearRect(0, 0, px, px);
    ctx.setTransform(sf, 0, 0, sf, 0, 0);
    for (let i = 0; i < totalRings; i++) {
      const track = rodaTracks[i], inst = instrumentsConfig[track.instrumentIdx];
      if (!inst) continue;
      const tRad = getTrackRadius(i, totalRings), trkAlpha = soloId == null && getEffectiveMuteState(rawTracks, track.id) ? 0.26 : 1.0;
      if (isToadaBus(track) || inst.type === 'voice') {
        const pux = isToadaBus(track) ? rawTracks.find((t) => instrumentsConfig[t.instrumentIdx]?.id === 'puxador') : (inst.id !== 'coro' ? track : undefined);
        const coro = isToadaBus(track) ? rawTracks.find((t) => instrumentsConfig[t.instrumentIdx]?.id === 'coro') : (inst.id === 'coro' ? track : undefined);
        const refPat = resolvePatternForMeasure(pux, measureIdx, soloId) || resolvePatternForMeasure(coro, measureIdx, soloId);
        const beatRes = resolveActiveBeatResolutions(currTimeSig, refPat), angles = computeRodaStepAngles(currTimeSig, beatRes);
        ctx.save(); ctx.globalAlpha = trkAlpha;
        drawToadaTrack(ctx, track, inst, isToadaBus(track), rawTracks, refPat as any, refPat?.activeSteps, angles, angles.length, -1, tRad, 600, 600, dynamicScale, isEco, measureIdx, soloId, st.totalMeasures, st.isLoopRegionActive, st.loopStartMeasure, st.loopEndMeasure, activeVariationsRef, themeWood, themeBorder, themeText, beatRes, { skipLabel: true, skipCurrentRing: true });
        ctx.restore();
        continue;
      }
      const curr = resolveCachedTrackStepsForMeasure(0, track, rawTracks, measureIdx, soloId, currMap, st.measureTimeSigs, st.timeSig);
      const next = canSweepN ? resolveCachedTrackStepsForMeasure(1, track, rawTracks, nextMeasureIdx, soloId, nextMap, st.measureTimeSigs, st.timeSig) : curr;
      const prev = canSweepP && prevMeasureIdx !== null ? resolveTrackStepsForMeasure(track, rawTracks, prevMeasureIdx, soloId, prevMap, st.measureTimeSigs, st.timeSig) : curr;
      const cands = getCachedCandidateAnglesForSweep(track.id, curr.stepAngles, next.stepAngles, prev.stepAngles, isPlayheadActive, rodaSweepMode, canSweepN, canSweepP);
      for (let k = 0; k < cands.length; k++) {
        const { p, angle } = cands[k];
        const sel = resolveDiscreteStepAtP({ p, isPlayheadActive, playheadRatio, rodaSweepMode, measureIdx, nextMeasureIdx, prevMeasureIdx, hasPrevMeasure, hasNextMeasure, curr, next, prev });
        const rawV = sel.rawState;
        if (!rawV || rawV === 0 || rawV === '0') continue;
        const isRas = Array.isArray(rawV) && rawV.length === 2, master = isRas ? rawV[0] : rawV;
        const pData = resolveStepPastilleData(master, [], inst, track, rawTracks, instrumentsConfig, isLeftHanded, dynamicScale, totalRings, tRad, sel.stepCount);
        if (!pData.hasEvent) continue;
        const canVary = Boolean((isPlayheadActive || currMap) && sel.pattern?.variations?.length && (soloId !== null || sel.pattern.measureAllowVariations?.[sel.ownerMeasureIdx] !== false));
        const isVar = canVary && !areStepValuesEqual(rawV, sel.baseState);
        const vMap = sel.ownerMeasureIdx === measureIdx ? currMap : (sel.ownerMeasureIdx === nextMeasureIdx ? nextMap : prevMap);
        const alpha = trkAlpha * (isVar ? 1.0 : resolveSlaveStepOpacity({ track, allTracks: rawTracks, measureIdx: sel.ownerMeasureIdx, stepIdx: sel.stepIdx, ownStepVal: rawV, focusCtx, activeVariationsMap: vMap ?? undefined }));
        if (alpha <= 0.01) continue;
        const x = 600 + Math.cos(angle) * tRad, y = 600 + Math.sin(angle) * tRad;
        ctx.save(); ctx.globalAlpha = alpha;
        drawSplitStepPastille(ctx, x, y, pData.radiusSize, false, false, pData.leftFillColor, pData.rightFillColor, pData.leftText, pData.rightText, pData.leftTxtColor, pData.rightTxtColor, false, isEco, themeWood, themeBorder, dynamicScale, 0, isVar);
        if (isRas) {
          const span = sel.stepAngles.length > 0 ? getStepAngularSpan(sel.stepAngles, sel.stepIdx) : (Math.PI * 2) / Math.max(1, sel.stepCount);
          drawRasSubStep(ctx, rawV[1], angle, span, 600, 600, tRad, inst, track, rawTracks, instrumentsConfig, isLeftHanded, dynamicScale, themeBorder, false, 0, isEco);
        }
        ctx.restore();
      }
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
  };

  let guard = 0;
  do {
    const epochBefore = getXiloAtlasEpoch();
    paintPass();
    if (getXiloAtlasEpoch() === epochBefore) break;
    guard++;
  } while (guard < 2);

  state.lastBaseSig = baseSig; state.lastStepHash = stepHash; state.lastAtlasEpoch = getXiloAtlasEpoch();
  return true;
}
