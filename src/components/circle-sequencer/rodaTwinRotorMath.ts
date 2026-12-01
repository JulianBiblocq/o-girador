/**
 * rodaTwinRotorMath.ts — Calculs purs de progression et visibilité du Rotor Jumeau (< 60 L).
 * - Garde départ à froid (`!hasPrevMeasure` avant `0.5 - BROOM_LEAD_PAD_P`) et coupure franche aux changements de signature.
 */
import { VisualTimelineCursor } from '../../audio/clock/measureTimeline';
import { frozenPlaybackState } from '../../hooks/audio-sync/frozenPlaybackState';
import { normalizeTimeSig } from '../../utils/rodaTimeSigGeometry';
import { LivePlaybackState } from './circleSequencerTypes';
import { BROOM_LEAD_PAD_P } from './rodaBroomFadeMath';

export function resolveRodaProgressRatio(
  isCurrentlyPlaying: boolean,
  cursor: VisualTimelineCursor | null | undefined,
  live: LivePlaybackState | null | undefined,
  visualCtxSec: number
): { progressRatio: number; isPlayheadActive: boolean } {
  if (!isCurrentlyPlaying) {
    if (frozenPlaybackState.active) {
      return { progressRatio: Math.max(0, Math.min(0.999999, frozenPlaybackState.progress)), isPlayheadActive: true };
    }
    if (live && live.step >= 0 && typeof live.ratio === 'number' && live.ratio >= 0) {
      return { progressRatio: Math.max(0, Math.min(0.999999, live.ratio)), isPlayheadActive: false };
    }
    return { progressRatio: 0, isPlayheadActive: false };
  }
  if (live?.isPreRoll || cursor?.isPreRoll) return { progressRatio: 0, isPlayheadActive: false };
  if (cursor?.valid) return { progressRatio: cursor.progressRatio, isPlayheadActive: true };
  if (live && live.step >= 0 && live.measureDuration && live.measureDuration > 0) {
    const raw = typeof live.measureStartTime === 'number' && live.measureStartTime > 0 && visualCtxSec > 0
      ? (visualCtxSec - live.measureStartTime) / live.measureDuration
      : (live.ratio ?? 0);
    return { progressRatio: Math.max(0, Math.min(0.999999, raw)), isPlayheadActive: true };
  }
  return { progressRatio: 0, isPlayheadActive: false };
}

export function shouldShowRodaSweepBroom(
  isPlayheadActive: boolean, _isEco: boolean, rodaSweepMode: 'sweep6h' | 'fullMeasure',
  progressRatio: number, currTimeSig?: string, nextTimeSig?: string, prevTimeSig?: string,
  hasPrevMeasure = true, hasNextMeasure = true
): boolean {
  if (!isPlayheadActive || rodaSweepMode === 'fullMeasure' || progressRatio < 0) return false;
  const r = ((progressRatio % 1) + 1) % 1;
  const cSig = normalizeTimeSig(currTimeSig || '4/4');
  if (r >= 0.5 - BROOM_LEAD_PAD_P) {
    return Boolean(hasNextMeasure && cSig === normalizeTimeSig(nextTimeSig || cSig));
  }
  return Boolean(hasPrevMeasure && cSig === normalizeTimeSig(prevTimeSig || cSig));
}
