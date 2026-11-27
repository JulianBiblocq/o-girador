/**
 * rodaTwinRotorMath.ts — Calculs purs de progression et visibilité continue du Rotor Jumeau (< 50 L).
 */
import { VisualTimelineCursor } from '../../audio/clock/measureTimeline';
import { frozenPlaybackState } from '../../hooks/audio-sync/frozenPlaybackState';
import { LivePlaybackState } from './circleSequencerTypes';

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
  progressRatio: number, _currTimeSig?: string, _nextTimeSig?: string, _prevTimeSig?: string,
  _hasPrevMeasure?: boolean, _hasNextMeasure = true
): boolean {
  return Boolean(isPlayheadActive && rodaSweepMode !== 'fullMeasure' && progressRatio >= 0);
}
