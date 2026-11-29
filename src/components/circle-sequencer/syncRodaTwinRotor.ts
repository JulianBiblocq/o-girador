/**
 * syncRodaTwinRotor.ts — Rotor Compositeur C++ GPU Jumeau à `startTime` partagé + Verrou Anti-Rotation à Vide (< 132 L) :
 * - Annule immédiatement `iterations: Infinity` et fige l'angle réel si `!isAudioAdvancing` ou dépassement de `MeasureSpan`.
 */
import React from 'react';
import { audioSecToPerfMs, isVisualClockAdvancing, isVisualClockAnchored } from '../../audio/clock/audioVsyncPll';
import { VisualTimelineCursor } from '../../audio/clock/measureTimeline';
import { recordPerfDomWrite, recordPerfRotorAngles } from '../../utils/perfTelemetryHud';
import { LivePlaybackState } from './circleSequencerTypes';
import { resolveRodaProgressRatio, shouldShowRodaSweepBroom } from './rodaTwinRotorMath';

export { resolveRodaProgressRatio, shouldShowRodaSweepBroom };

const ROTOR_KEYFRAMES: Keyframe[] = [
  { transform: 'rotate3d(0, 0, 1, -90deg)' },
  { transform: 'rotate3d(0, 0, 1, 270deg)' },
];

export interface RodaRotorCache {
  lastTransform: string;
  lastBroomVisible: boolean;
  needleAnim?: Animation | null;
  broomAnim?: Animation | null;
  animDurationMs?: number;
  animStartPerfMs?: number;
}

export interface RodaRotorSyncParams {
  needleEl: HTMLElement | SVGGElement | null;
  broomEl: HTMLElement | SVGGElement | null;
  isCurrentlyPlaying: boolean;
  isEco: boolean;
  rodaSweepMode: 'sweep6h' | 'fullMeasure';
  cursor: VisualTimelineCursor | null | undefined;
  live: LivePlaybackState | null | undefined;
  visualCtxSec: number;
  audibleSec?: number;
  isAudioAdvancing?: boolean;
  currTimeSig: string;
  nextTimeSig: string;
  prevTimeSig: string;
  hasPrevMeasure: boolean;
  hasNextMeasure?: boolean;
  frozenStickAngleRef: React.MutableRefObject<number>;
  rotorCache: RodaRotorCache;
}

export function cancelRodaTwinRotorAnimations(cache: RodaRotorCache): number {
  let writes = 0;
  if (cache.needleAnim) { try { cache.needleAnim.cancel(); } catch {} cache.needleAnim = null; writes++; }
  if (cache.broomAnim) { try { cache.broomAnim.cancel(); } catch {} cache.broomAnim = null; writes++; }
  cache.animDurationMs = 0;
  cache.animStartPerfMs = undefined;
  return writes;
}

export function syncRodaTwinRotor(p: RodaRotorSyncParams): { progressRatio: number; isPlayheadActive: boolean; angleDeg: number } {
  const { progressRatio, isPlayheadActive } = resolveRodaProgressRatio(p.isCurrentlyPlaying, p.cursor, p.live, p.visualCtxSec);
  const angleRad = -Math.PI / 2 + progressRatio * Math.PI * 2, angleDeg = -90 + progressRatio * 360;
  p.frozenStickAngleRef.current = angleRad;

  const showBroom = shouldShowRodaSweepBroom(
    isPlayheadActive, p.isEco, p.rodaSweepMode, progressRatio,
    p.currTimeSig, p.nextTimeSig, p.prevTimeSig, p.hasPrevMeasure, p.hasNextMeasure ?? true
  );
  let domWrites = 0;
  if (p.broomEl && p.rotorCache.lastBroomVisible !== showBroom) {
    p.broomEl.style.display = showBroom ? 'block' : 'none';
    p.rotorCache.lastBroomVisible = showBroom;
    domWrites++;
  }

  const cur = p.cursor;
  const audioAdvancing = p.isAudioAdvancing ?? isVisualClockAdvancing();
  const floorSec = cur ? (cur.clampFloorAudioSec ?? cur.startAudioSec) : 0;
  const spanEndSec = cur ? (cur.endAudioSec ?? (cur.startAudioSec + cur.durationSec)) : 0;
  const isBeforeFloor = Boolean(cur && p.audibleSec !== undefined && p.audibleSec < floorSec - 0.002);
  const isPastSpanEnd = Boolean(cur && p.audibleSec !== undefined && p.audibleSec > spanEndSec + 0.05);
  const canUseCompositorWaapi = Boolean(
    p.isCurrentlyPlaying && isPlayheadActive && audioAdvancing && !isBeforeFloor && !isPastSpanEnd &&
    cur?.valid && !cur.isPreRoll && !(cur as any).hasRamp &&
    cur.durationSec > 0.08 && isVisualClockAnchored() &&
    p.needleEl && typeof (p.needleEl as any).animate === 'function' &&
    (!p.broomEl || typeof (p.broomEl as any).animate === 'function')
  );

  if (canUseCompositorWaapi && cur) {
    const durMs = cur.durationSec * 1000, targetStartMs = audioSecToPerfMs(cur.startAudioSec);
    const prevDur = p.rotorCache.animDurationMs ?? 0;
    const nState = p.rotorCache.needleAnim?.playState, bState = p.rotorCache.broomAnim?.playState;
    const nDead = !p.rotorCache.needleAnim || nState === 'idle' || nState === 'paused';
    const bDead = Boolean(p.broomEl && (!p.rotorCache.broomAnim || bState === 'idle' || bState === 'paused'));
    const needsRecreate = nDead || bDead || Math.abs(durMs - prevDur) > 0.5;
    if (needsRecreate) {
      domWrites += cancelRodaTwinRotorAnimations(p.rotorCache);
      const opts: KeyframeAnimationOptions = { duration: durMs, iterations: Infinity, easing: 'linear' };
      const nAnim = p.needleEl!.animate(ROTOR_KEYFRAMES, opts);
      const bAnim = p.broomEl ? p.broomEl.animate(ROTOR_KEYFRAMES, opts) : null;
      try { nAnim.startTime = targetStartMs; if (bAnim) bAnim.startTime = targetStartMs; } catch {}
      p.rotorCache.needleAnim = nAnim; p.rotorCache.broomAnim = bAnim;
      p.rotorCache.animDurationMs = durMs; p.rotorCache.animStartPerfMs = targetStartMs;
      p.rotorCache.lastTransform = '';
      domWrites += bAnim ? 2 : 1;
    } else {
      const prevStart = p.rotorCache.animStartPerfMs ?? targetStartMs;
      const modDiff = Math.abs((((targetStartMs - prevStart) % durMs) + durMs * 1.5) % durMs - durMs * 0.5);
      if (modDiff > 1.5) {
        try {
          p.rotorCache.needleAnim!.startTime = targetStartMs;
          if (p.rotorCache.broomAnim) p.rotorCache.broomAnim.startTime = targetStartMs;
          p.rotorCache.animStartPerfMs = targetStartMs;
          domWrites++;
        } catch {}
      }
    }
  } else {
    if (p.rotorCache.needleAnim || p.rotorCache.broomAnim) domWrites += cancelRodaTwinRotorAnimations(p.rotorCache);
    const angleTransform = `rotate3d(0, 0, 1, ${angleDeg.toFixed(3)}deg)`;
    if (p.rotorCache.lastTransform !== angleTransform) {
      if (p.needleEl) { p.needleEl.style.transform = angleTransform; domWrites++; }
      if (p.broomEl) { p.broomEl.style.transform = angleTransform; domWrites++; }
      p.rotorCache.lastTransform = angleTransform;
    }
  }

  if (domWrites > 0) recordPerfDomWrite(domWrites);
  recordPerfRotorAngles(angleDeg, angleDeg, showBroom);
  return { progressRatio, isPlayheadActive, angleDeg };
}
