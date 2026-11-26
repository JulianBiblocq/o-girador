/**
 * AoVivoShockwave.tsx — Double anneau concentrique d'impact peau 100 % analytique (`0` `el.animate()`, < 95 L).
 */
import React from 'react';
import { BezierTuple, evalCubicBezier } from '../../audio/animations/aoVivoCurveSampler';
import { AoVivoDomWriteCache } from './aoVivoTimelineTypes';

const SHOCK_BEZIER: BezierTuple = [0.16, 1, 0.3, 1];
const shockNodesCache = new WeakMap<HTMLDivElement, { pEl: HTMLElement; sEl: HTMLElement }>();

function getShockNodes(haloEl: HTMLDivElement): { pEl: HTMLElement; sEl: HTMLElement } | null {
  const cached = shockNodesCache.get(haloEl);
  if (cached && cached.pEl.isConnected) return cached;
  const pEl = haloEl.querySelector('[data-shock-primary]') as HTMLElement | null;
  const sEl = haloEl.querySelector('[data-shock-secondary]') as HTMLElement | null;
  if (!pEl || !sEl) return null;
  const entry = { pEl, sEl };
  shockNodesCache.set(haloEl, entry);
  return entry;
}

export function evaluateAnalyticalShockwave(
  elapsedSec: number, isRoll: boolean
): { pTransform: string; pOpacity: string; sTransform: string; sOpacity: string } | null {
  if (elapsedSec < 0) return null;
  const pDur = isRoll ? 0.130 : 0.255, sDur = isRoll ? 0.150 : 0.285, iters = isRoll ? 2 : 1;
  if (elapsedSec > sDur * iters) return null;
  let pScale = 1.85, pOp = 0;
  if (elapsedSec <= pDur * iters) {
    const u = evalCubicBezier(SHOCK_BEZIER, Math.min(0.9999, (elapsedSec % pDur) / pDur));
    pScale = isRoll ? 0.26 + 1.02 * u : (u < 0.14 ? 0.22 + (0.33 * u) / 0.14 : 0.55 + (1.30 * (u - 0.14)) / 0.86);
    pOp = isRoll ? 0.42 * (1 - u) : (u < 0.14 ? 0.55 - (0.03 * u) / 0.14 : 0.52 * (1 - (u - 0.14) / 0.86));
  }
  const su = evalCubicBezier(SHOCK_BEZIER, Math.min(1, (elapsedSec % sDur) / sDur));
  const sScale = isRoll ? 0.20 + 0.85 * su : (su < 0.18 ? 0.18 + (0.14 * su) / 0.18 : 0.32 + (1.20 * (su - 0.18)) / 0.82);
  const sOp = isRoll ? 0.28 * (1 - su) : (su < 0.18 ? (0.38 * su) / 0.18 : 0.38 * (1 - (su - 0.18) / 0.82));
  return {
    pTransform: `scale(${pScale.toFixed(3)})`, pOpacity: Math.max(0, pOp).toFixed(3),
    sTransform: `scale(${sScale.toFixed(3)})`, sOpacity: Math.max(0, sOp).toFixed(3),
  };
}

export function cancelAoVivoShockwave(haloEl: HTMLDivElement | null, cache?: AoVivoDomWriteCache): void {
  if (!haloEl) return;
  const nodes = getShockNodes(haloEl);
  if (!nodes) return;
  nodes.pEl.style.opacity = '0';
  nodes.sEl.style.opacity = '0';
  if (cache) { cache.pOp = '0'; cache.sOp = '0'; cache.shockActive = false; }
}

export function applyAnalyticalShockwaveDom(
  haloEl: HTMLDivElement | null, x: number, y: number, isRimshot: boolean,
  state: { pTransform: string; pOpacity: string; sTransform: string; sOpacity: string } | null,
  cache: AoVivoDomWriteCache
): number {
  if (!haloEl) return 0;
  const nodes = getShockNodes(haloEl);
  if (!nodes) return 0;
  if (!state) {
    if (!cache.shockActive) return 0;
    nodes.pEl.style.opacity = '0';
    nodes.sEl.style.opacity = '0';
    cache.pOp = '0'; cache.sOp = '0'; cache.shockActive = false;
    return 2;
  }
  let writes = 0;
  const pos = `translate3d(${Math.round(x)}px, ${Math.round(isRimshot ? y + 48 : y)}px, 0) translate(-50%, -50%)`;
  if (cache.haloPos !== pos) { haloEl.style.transform = pos; cache.haloPos = pos; writes++; }
  if (cache.pTr !== state.pTransform) { nodes.pEl.style.transform = state.pTransform; cache.pTr = state.pTransform; writes++; }
  if (cache.pOp !== state.pOpacity) { nodes.pEl.style.opacity = state.pOpacity; cache.pOp = state.pOpacity; writes++; }
  if (cache.sTr !== state.sTransform) { nodes.sEl.style.transform = state.sTransform; cache.sTr = state.sTransform; writes++; }
  if (cache.sOp !== state.sOpacity) { nodes.sEl.style.opacity = state.sOpacity; cache.sOp = state.sOpacity; writes++; }
  cache.shockActive = true;
  return writes;
}

export const AoVivoShockwave = React.forwardRef<HTMLDivElement, { color: string }>(({ color }, ref) => (
  <div
    ref={ref} data-skin-shockwave
    className="absolute left-0 top-0 pointer-events-none w-[150px] h-[150px] sm:w-[170px] sm:h-[170px] will-change-transform"
    style={{ transform: 'translate3d(0px, 0px, 0) translate(-50%, -50%)', zIndex: 5 }}
  >
    <div data-shock-primary className="absolute inset-0 rounded-full pointer-events-none will-change-transform" style={{ border: `2px solid ${color}`, opacity: 0, transform: 'scale(0.22)' }} />
    <div data-shock-secondary className="absolute inset-0 rounded-full pointer-events-none will-change-transform" style={{ border: '1.25px solid var(--cordel-gold)', opacity: 0, transform: 'scale(0.18)' }} />
  </div>
));
AoVivoShockwave.displayName = 'AoVivoShockwave';
