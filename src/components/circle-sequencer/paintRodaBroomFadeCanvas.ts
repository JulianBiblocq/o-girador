/**
 * paintRodaBroomFadeCanvas.ts — Fondu `smoothstep` 60/120 FPS Zéro-GC sous le Balai sur `hitCanvas` (`z-[3]`, < 75 L).
 * - PC uniquement (`!disableSmoothBroomFade`) ; `0.00 ms/frame` sur Mobile, `disableAnimations`, `fullMeasure` ou ostinato.
 */
import { instrumentsConfig } from '../../data';
import { getEffectiveMuteState, isToadaBus } from '../../stores/useSequencerStore';
import { TrackGroup } from '../../types';
import { SlaveFocusContext } from '../../utils/slaveStepOpacityResolver';
import { getTrackRadius } from './circleGeometry';
import { VoiceThemeColors } from './circleSequencerTypes';
import { RodaHitBounceState } from './rodaHitBounceDirtyBuffer';
import { paintPercussionTrackBroomLayer } from './rodaPercussionBroomPainter';
import { resolveToadaSweepBundle } from './rodaToadaSweepMath';
import { paintToadaBroomLayer } from './rodaToadaSweepPainter';

export function paintRodaBroomFadeCanvas(params: {
  ctx: CanvasRenderingContext2D; state: RodaHitBounceState; scaleFactor: number;
  rodaTracks: TrackGroup[]; rawTracks: TrackGroup[];
  isCurrentlyPlaying: boolean; isPlayheadActive: boolean; disableSmoothBroomFade: boolean;
  playheadRatio: number; rodaSweepMode: 'sweep6h' | 'fullMeasure';
  measureIdx: number; nextMeasureIdx: number; prevMeasureIdx: number | null;
  hasPrevMeasure: boolean; hasNextMeasure: boolean;
  canSweepN: boolean; canSweepP: boolean; currTimeSig: string;
  soloId: number | null; dynamicScale: number; isEco: boolean; isLeftHanded: boolean;
  themeWood: string; themeBorder: string; voiceColors?: VoiceThemeColors; focusCtx: SlaveFocusContext;
  currMap: Record<number, any> | null | undefined;
  nextMap: Record<number, any> | null | undefined;
  prevMap: Record<number, any> | null | undefined;
  measureTimeSigs: Record<number, string> | undefined; defaultTimeSig: string | undefined;
  usePreRollVirtualPrev?: boolean;
}): void {
  const { ctx, state, scaleFactor, rodaTracks, rawTracks, isCurrentlyPlaying, isPlayheadActive, disableSmoothBroomFade, playheadRatio, rodaSweepMode, measureIdx, nextMeasureIdx, prevMeasureIdx, hasPrevMeasure, hasNextMeasure, canSweepN, canSweepP, currTimeSig, soloId, dynamicScale, isEco, isLeftHanded, themeWood, themeBorder, voiceColors, focusCtx, currMap, nextMap, prevMap, measureTimeSigs, defaultTimeSig, usePreRollVirtualPrev = false } = params;
  const canSweepPVocal = Boolean(canSweepP || (isPlayheadActive && rodaSweepMode !== 'fullMeasure' && usePreRollVirtualPrev));
  if (disableSmoothBroomFade || !isCurrentlyPlaying || !isPlayheadActive || (!canSweepN && !canSweepP && !canSweepPVocal)) return;

  const totalRings = rodaTracks.length;
  for (let i = 0; i < totalRings; i++) {
    const track = rodaTracks[i], inst = instrumentsConfig[track.instrumentIdx];
    if (!inst) continue;
    const tRad = getTrackRadius(i, totalRings);
    const trkAlpha = soloId == null && getEffectiveMuteState(rawTracks, track.id) ? 0.26 : 1.0;

    if (isToadaBus(track) || inst.type === 'voice') {
      const bundle = resolveToadaSweepBundle({ track, inst, rawTracks, measureIdx, nextMeasureIdx, prevMeasureIdx, hasPrevMeasure, hasNextMeasure, canSweepN, canSweepP: canSweepPVocal, currTimeSig, soloId, currMap, nextMap, prevMap, isPlayheadActive, isPreRollNow: false, usePreRollVirtualPrev });
      paintToadaBroomLayer({
        ctx, targetLayer: 'hit', bundle, tRad, trkAlpha, dynamicScale, themeBorder, voiceColors,
        isCurrentlyPlaying, isPlayheadActive, playheadRatio, rodaSweepMode, canSweepN, canSweepP: canSweepPVocal,
        disableSmoothBroomFade, hitState: state, scaleFactor,
      });
    } else if (canSweepN || canSweepP) {
      paintPercussionTrackBroomLayer({
        ctx, targetLayer: 'hit', track, inst, rawTracks, totalRings, tRad, trkAlpha,
        isCurrentlyPlaying, isPlayheadActive, disableSmoothBroomFade, playheadRatio, rodaSweepMode,
        measureIdx, nextMeasureIdx, prevMeasureIdx, canSweepN, canSweepP, soloId, dynamicScale, isEco,
        isLeftHanded, themeWood, themeBorder, focusCtx, currMap, nextMap, prevMap,
        measureTimeSigs, defaultTimeSig, hitState: state, scaleFactor,
      });
    }
  }
}
