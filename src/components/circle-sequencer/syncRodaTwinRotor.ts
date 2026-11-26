/**
 * syncRodaTwinRotor.ts — Synchronisation GPU atomique Baguette (`z-[5]`) + Balai (`z-[1]`) (< 115 lignes).
 * Applique exactement la même chaîne `rotate3d(0, 0, 1, ${deg}deg)` aux deux `<div>` carrés (`Δθ === 0.000°`).
 */
import React from 'react';
import { VisualTimelineCursor } from '../../audio/clock/measureTimeline';
import { frozenPlaybackState } from '../../hooks/audio-sync/frozenPlaybackState';
import { recordPerfDomWrite, recordPerfRotorAngles } from '../../utils/perfTelemetryHud';
import { normalizeTimeSig } from '../../utils/rodaTimeSigGeometry';
import { LivePlaybackState } from './circleSequencerTypes';

export interface RodaRotorSyncParams {
  needleEl: HTMLElement | SVGGElement | null;
  broomEl: HTMLElement | SVGGElement | null;
  isCurrentlyPlaying: boolean;
  isEco: boolean;
  rodaSweepMode: 'sweep6h' | 'fullMeasure';
  cursor: VisualTimelineCursor | null | undefined;
  live: LivePlaybackState | null | undefined;
  visualCtxSec: number;
  currTimeSig: string;
  nextTimeSig: string;
  prevTimeSig: string;
  hasPrevMeasure: boolean;
  hasNextMeasure?: boolean;
  frozenStickAngleRef: React.MutableRefObject<number>;
  rotorCache: { lastTransform: string; lastBroomVisible: boolean };
}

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

  if (live?.isPreRoll || cursor?.isPreRoll) {
    return { progressRatio: 0, isPlayheadActive: false };
  }

  if (cursor?.valid) {
    return { progressRatio: cursor.progressRatio, isPlayheadActive: true };
  }

  if (live && live.step >= 0 && live.measureDuration && live.measureDuration > 0) {
    const raw = typeof live.measureStartTime === 'number' && live.measureStartTime > 0 && visualCtxSec > 0
      ? (visualCtxSec - live.measureStartTime) / live.measureDuration
      : (live.ratio ?? 0);
    return { progressRatio: Math.max(0, Math.min(0.999999, raw)), isPlayheadActive: true };
  }

  return { progressRatio: 0, isPlayheadActive: false };
}

export function shouldShowRodaSweepBroom(
  isPlayheadActive: boolean,
  isEco: boolean,
  rodaSweepMode: 'sweep6h' | 'fullMeasure',
  progressRatio: number,
  currTimeSig: string,
  nextTimeSig: string,
  prevTimeSig: string,
  hasPrevMeasure: boolean,
  hasNextMeasure = true
): boolean {
  if (!isPlayheadActive || isEco || rodaSweepMode === 'fullMeasure' || progressRatio < 0) return false;
  const cSig = normalizeTimeSig(currTimeSig);
  if (progressRatio >= 0.5) return hasNextMeasure && cSig === normalizeTimeSig(nextTimeSig);
  return hasPrevMeasure && cSig === normalizeTimeSig(prevTimeSig);
}

export function syncRodaTwinRotor(p: RodaRotorSyncParams): { progressRatio: number; isPlayheadActive: boolean; angleDeg: number } {
  const { progressRatio, isPlayheadActive } = resolveRodaProgressRatio(p.isCurrentlyPlaying, p.cursor, p.live, p.visualCtxSec);
  const angleRad = -Math.PI / 2 + progressRatio * Math.PI * 2;
  const angleDeg = -90 + progressRatio * 360;
  p.frozenStickAngleRef.current = angleRad;

  const showBroom = shouldShowRodaSweepBroom(
    isPlayheadActive, p.isEco, p.rodaSweepMode, progressRatio,
    p.currTimeSig, p.nextTimeSig, p.prevTimeSig, p.hasPrevMeasure, p.hasNextMeasure ?? true
  );
  const angleTransform = `rotate3d(0, 0, 1, ${angleDeg.toFixed(3)}deg)`;
  let domWrites = 0;

  if (p.broomEl && p.rotorCache.lastBroomVisible !== showBroom) {
    p.broomEl.style.display = showBroom ? 'block' : 'none';
    p.rotorCache.lastBroomVisible = showBroom;
    domWrites++;
  }
  if (p.rotorCache.lastTransform !== angleTransform) {
    if (p.needleEl) { p.needleEl.style.transform = angleTransform; domWrites++; }
    if (p.broomEl) { p.broomEl.style.transform = angleTransform; domWrites++; }
    p.rotorCache.lastTransform = angleTransform;
  }
  if (domWrites > 0) recordPerfDomWrite(domWrites);
  recordPerfRotorAngles(angleDeg, angleDeg, showBroom);

  return { progressRatio, isPlayheadActive, angleDeg };
}
