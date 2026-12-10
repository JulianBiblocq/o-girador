/**
 * rodaStepsCanvasPainter.ts — Peintre discret zéro-`ctx.clip()` de `stepsCanvas` (`z-[2]`, < 105 L) :
 * - Ostinato : `0` appel Canvas (`0.00 ms`, `Draws/f = 0`).
 * - Transition PC : masque à l'entrée du balai et inscrit à la sortie (`2` mises à jour discrètes), fondu délégué à `hitCanvas`.
 */
import React from 'react';
import { instrumentsConfig } from '../../data';
import { getLiveVariationRodaSnapshots } from '../../hooks/audio-sync/liveVariationLookaheadEngine';
import { getEffectiveMuteState, isToadaBus, useSequencerStore } from '../../stores/useSequencerStore';
import { TrackGroup } from '../../types';
import { normalizeTimeSig } from '../../utils/rodaTimeSigGeometry';
import { SlaveFocusContext } from '../../utils/slaveStepOpacityResolver';
import { getTrackRadius } from './circleGeometry';
import { VoiceThemeColors } from './circleSequencerTypes';
import { paintPercussionTrackBroomLayer } from './rodaPercussionBroomPainter';
import { computeQuantizedSweepKey, computeRodaDisplayedStepsHash } from './rodaStepsStateHash';
import { resolveToadaSweepBundle } from './rodaToadaSweepMath';
import { paintToadaBroomLayer } from './rodaToadaSweepPainter';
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
  isCurrentlyPlaying?: boolean; isPlayheadActive: boolean; isPreRollNow?: boolean; usePreRollVirtualPrev?: boolean; disableSmoothBroomFade?: boolean;
  playheadRatio: number; rodaSweepMode: 'sweep6h' | 'fullMeasure';
  measureIdx: number; nextMeasureIdx: number; prevMeasureIdx: number | null;
  hasPrevMeasure: boolean; hasNextMeasure: boolean;
  currTimeSig: string; nextTimeSig: string; prevTimeSig: string;
  soloId: number | null; soloVarId: string | null; dynamicScale: number;
  isEco: boolean; isDark: boolean; isLeftHanded: boolean;
  themeWood: string; themeBorder: string; themeText: string;
  voiceColors?: VoiceThemeColors;
  activeVariationsRef?: React.MutableRefObject<{ [trackId: number]: any }>;
}): boolean {
  const { ctx, canvasPx: px, scaleFactor: sf, state, visibleTracks, rawTracks, visSig, isPlayheadActive, isCurrentlyPlaying = isPlayheadActive, isPreRollNow = false, usePreRollVirtualPrev = false, disableSmoothBroomFade = false, playheadRatio, rodaSweepMode, measureIdx, nextMeasureIdx, prevMeasureIdx, hasPrevMeasure, hasNextMeasure, currTimeSig, nextTimeSig, prevTimeSig, soloId, soloVarId, dynamicScale, isEco, isDark, isLeftHanded, themeWood, themeBorder, voiceColors, activeVariationsRef } = params;

  const st = useSequencerStore.getState();
  const baseSig = `${px}|${st.tracksVersion}|${visSig}|${isEco ? 1 : 0}|${isDark ? 1 : 0}|${isLeftHanded ? 1 : 0}|${soloId ?? ''}|${soloVarId ?? ''}|${rodaSweepMode}|${isCurrentlyPlaying ? 1 : 0}:${isPreRollNow ? 1 : 0}:${usePreRollVirtualPrev ? 1 : 0}:${disableSmoothBroomFade ? 1 : 0}|${st.isFocusActive ? 1 : 0}:${st.focusTrackId ?? ''}:${st.referenceTrackId ?? ''}:${st.activeAoVivoTrackId ?? ''}:${st.editingTrackId ?? ''}:${st.mobileViewMode}|${dynamicScale.toFixed(3)}`;
  const rodaTracks = visibleTracks.filter(isRodaDrawableTrack), totalRings = rodaTracks.length;
  const snaps = getLiveVariationRodaSnapshots(nextMeasureIdx);
  const currMap = snaps.currentStepsByTrackId || activeVariationsRef?.current;
  const nextMap = isPlayheadActive ? snaps.nextStepsByTrackId : null;
  const prevMap = isPlayheadActive ? snaps.prevStepsByTrackId : null;
  const cSig = normalizeTimeSig(currTimeSig);
  const canSweepN = Boolean(isPlayheadActive && rodaSweepMode !== 'fullMeasure' && hasNextMeasure && cSig === normalizeTimeSig(nextTimeSig));
  const canSweepP = Boolean(isPlayheadActive && rodaSweepMode !== 'fullMeasure' && hasPrevMeasure && prevMeasureIdx !== null && cSig === normalizeTimeSig(prevTimeSig));
  const canSweepPVocal = Boolean(canSweepP || (isPlayheadActive && !isPreRollNow && rodaSweepMode !== 'fullMeasure' && usePreRollVirtualPrev));
  const curEpoch = getXiloAtlasEpoch();
  const quantKey = computeQuantizedSweepKey(baseSig, isCurrentlyPlaying, isPlayheadActive, playheadRatio, rodaSweepMode, measureIdx, nextMeasureIdx, prevMeasureIdx, canSweepN, canSweepPVocal);
  if (quantKey === state.lastQuantKey && curEpoch === state.lastAtlasEpoch && !currMap && !nextMap && !prevMap) return false;

  const focusCtx: SlaveFocusContext = {
    isFocusActive: st.isFocusActive, focusTrackId: st.focusTrackId, referenceTrackId: st.referenceTrackId,
    activeAoVivoTrackId: st.activeAoVivoTrackId, editingTrackId: st.editingTrackId, mobileViewMode: st.mobileViewMode,
  };
  const stepHash = computeRodaDisplayedStepsHash({
    rodaTracks, rawTracks, isCurrentlyPlaying, isPlayheadActive, disableSmoothBroomFade, playheadRatio, rodaSweepMode,
    measureIdx, nextMeasureIdx, prevMeasureIdx, hasPrevMeasure, hasNextMeasure, canSweepN, canSweepP, currTimeSig,
    soloId, dynamicScale, isLeftHanded, currMap, nextMap, prevMap, measureTimeSigs: st.measureTimeSigs, defaultTimeSig: st.timeSig, focusCtx,
    isPreRollNow, usePreRollVirtualPrev,
  });
  state.lastQuantKey = quantKey;
  if (baseSig === state.lastBaseSig && stepHash === state.lastStepHash && curEpoch === state.lastAtlasEpoch) return false;

  const paintPass = () => {
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1.0; ctx.globalCompositeOperation = 'source-over';
    ctx.clearRect(0, 0, px, px); ctx.setTransform(sf, 0, 0, sf, 0, 0);
    for (let i = 0; i < totalRings; i++) {
      const track = rodaTracks[i], inst = instrumentsConfig[track.instrumentIdx];
      if (!inst) continue;
      const tRad = getTrackRadius(i, totalRings), trkAlpha = soloId == null && getEffectiveMuteState(rawTracks, track.id) ? 0.26 : 1.0;
      if (isToadaBus(track) || inst.type === 'voice') {
        const bundle = resolveToadaSweepBundle({ track, inst, rawTracks, measureIdx, nextMeasureIdx, prevMeasureIdx, hasPrevMeasure, hasNextMeasure, canSweepN, canSweepP: canSweepPVocal, currTimeSig, soloId, currMap, nextMap, prevMap, isPlayheadActive, isPreRollNow, usePreRollVirtualPrev });
        paintToadaBroomLayer({ ctx, targetLayer: 'steps', bundle, tRad, trkAlpha, dynamicScale, themeBorder, voiceColors, isCurrentlyPlaying, isPlayheadActive, playheadRatio, rodaSweepMode, canSweepN, canSweepP: canSweepPVocal, disableSmoothBroomFade });
      } else {
        paintPercussionTrackBroomLayer({
          ctx, targetLayer: 'steps', track, inst, rawTracks, totalRings, tRad, trkAlpha,
          isCurrentlyPlaying, isPlayheadActive, disableSmoothBroomFade, playheadRatio, rodaSweepMode,
          measureIdx, nextMeasureIdx, prevMeasureIdx, canSweepN, canSweepP, soloId, dynamicScale, isEco,
          isLeftHanded, themeWood, themeBorder, focusCtx, currMap, nextMap, prevMap,
          measureTimeSigs: st.measureTimeSigs, defaultTimeSig: st.timeSig,
        });
      }
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
  };

  for (let guard = 0; guard < 2; guard++) {
    const epochBefore = getXiloAtlasEpoch();
    paintPass();
    if (getXiloAtlasEpoch() === epochBefore) break;
  }
  state.lastBaseSig = baseSig; state.lastStepHash = stepHash; state.lastAtlasEpoch = getXiloAtlasEpoch();
  return true;
}
