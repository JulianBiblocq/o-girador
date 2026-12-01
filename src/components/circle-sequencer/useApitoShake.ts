/**
 * useApitoShake.ts — Secousse WAAPI GPU (`translate3d` + `rotateZ`, `0` `useState`) de `#center-afficheur` (PC uniquement, < 120 L).
 * - Cible exclusivement `centerAfficheurRef` lorsque `CircleCenterOverlay` est visible (`!isLetraActive` et contenu affiché).
 * - `0` écouteur ni abonnement actif sur 100 % des smartphones et tablettes tactiles.
 */
import React, { useEffect } from 'react';
import {
  ApitoShakeKind,
  isDesktopApitoShakeAllowed,
  subscribeApitoVisualShake,
} from '../../audio/visualTickBuffer';

const FINE_POINTER_QUERY = '(any-hover: hover) and (any-pointer: fine)';

const SHORT_APITO_KEYFRAMES: Keyframe[] = [
  { transform: 'translate3d(0, 0, 0) rotateZ(0deg)', offset: 0 },
  { transform: 'translate3d(-2.5px, -1.4px, 0) rotateZ(-1.25deg)', offset: 0.16 },
  { transform: 'translate3d(2.6px, 1.1px, 0) rotateZ(1.25deg)', offset: 0.34 },
  { transform: 'translate3d(-1.9px, 1.1px, 0) rotateZ(-0.9deg)', offset: 0.54 },
  { transform: 'translate3d(1.2px, -0.7px, 0) rotateZ(0.55deg)', offset: 0.76 },
  { transform: 'translate3d(0, 0, 0) rotateZ(0deg)', offset: 1 },
];

export function hasDesktopFinePointer(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  try { return window.matchMedia(FINE_POINTER_QUERY).matches; } catch { return false; }
}

function isCenterOverlayContentVisible(overlayEl: HTMLElement | null | undefined, afficheurEl: HTMLElement | null | undefined): boolean {
  if (!afficheurEl || typeof afficheurEl.animate !== 'function') return false;
  if (!overlayEl) return true;
  if (overlayEl.style.display === 'none') return false;
  const opacity = parseFloat(overlayEl.style.opacity || '0');
  return Number.isFinite(opacity) && opacity > 0.01;
}

export function buildSustainedApitoKeyframes(durationMs: number, isStrongAttack: boolean): Keyframe[] {
  const safeDur = Math.max(240, Math.min(1400, durationMs));
  const steps = Math.max(5, Math.min(34, Math.round(safeDur / 42)));
  const frames: Keyframe[] = [{ transform: 'translate3d(0, 0, 0) rotateZ(0deg)', offset: 0 }];

  for (let i = 1; i < steps; i++) {
    const t = i / steps, sign = i % 2 === 1 ? -1 : 1;
    const attackBoost = isStrongAttack && i <= 2 ? 1.48 : 1.0;
    const tailFade = t > 0.80 ? Math.max(0.15, (1 - t) / 0.20) : 1.0;
    const softRampIn = !isStrongAttack && i === 1 ? 0.65 : 1.0;
    const amp = (isStrongAttack ? 1.75 : 1.30) * attackBoost * tailFade * softRampIn;
    const dx = (sign * amp).toFixed(2), dy = (((i % 3) - 1) * 0.45 * amp).toFixed(2), deg = (sign * amp * 0.48).toFixed(2);
    frames.push({ transform: `translate3d(${dx}px, ${dy}px, 0) rotateZ(${deg}deg)`, offset: Number(t.toFixed(4)) });
  }

  frames.push({ transform: 'translate3d(0, 0, 0) rotateZ(0deg)', offset: 1 });
  return frames;
}

export function attachApitoShakeController(
  centerAfficheurRef: { current: HTMLElement | null },
  centerOverlayRef?: { current: HTMLElement | null },
  isActive = true,
  isMobile = false,
  isLetraActive = false
): () => void {
  if (isMobile || !isActive || isLetraActive || !hasDesktopFinePointer()) return () => {};

  let activeAnim: Animation | null = null;
  let activeKind: ApitoShakeKind | null = null;

  const cancelShake = () => {
    if (activeAnim) { try { activeAnim.cancel(); } catch {} activeAnim = null; }
    activeKind = null;
  };

  const unsubscribe = subscribeApitoVisualShake((kind, durationMs) => {
    if (kind === 'stop' || !isDesktopApitoShakeAllowed(isMobile)) {
      cancelShake();
      return;
    }
    const el = centerAfficheurRef.current;
    if (!isCenterOverlayContentVisible(centerOverlayRef?.current, el) || !el) return;
    if (kind === 'soft' && activeKind === 'long' && activeAnim?.playState === 'running') return;

    cancelShake();
    const keyframes = kind === 'short' ? SHORT_APITO_KEYFRAMES : buildSustainedApitoKeyframes(durationMs, kind === 'long');
    try {
      const anim = el.animate(keyframes, { duration: durationMs, easing: kind === 'short' ? 'ease-out' : 'linear' });
      activeAnim = anim;
      activeKind = kind;
      anim.onfinish = () => { if (activeAnim === anim) { activeAnim = null; activeKind = null; } };
    } catch {}
  });

  return () => { unsubscribe(); cancelShake(); };
}

export function useApitoShake(
  centerAfficheurRef: React.RefObject<HTMLElement | null>,
  centerOverlayRef?: React.RefObject<HTMLElement | null>,
  isActive = true,
  isMobile = false,
  isLetraActive = false
): void {
  useEffect(
    () => attachApitoShakeController(centerAfficheurRef, centerOverlayRef, isActive, isMobile, isLetraActive),
    [centerAfficheurRef, centerOverlayRef, isActive, isMobile, isLetraActive]
  );
}
