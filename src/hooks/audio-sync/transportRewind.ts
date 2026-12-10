/**
 * Commande [ ⏮ Retour au début ] (Home / Entrée) monotone « jamais en avant » (Option A, Lot 4).
 * Active en LECTURE, en PAUSE et à l'ARRÊT :
 * - Sans boucle partielle (`!isLoopRegionActive || loopStart <= 0`) : Temps 1 de la Mesure 1 (`0`).
 * - Avec boucle partielle (`loopStart > 0`) :
 *   * `currentM < loopStart` : toujours Mesure 1 (`0`) — jamais de saut en avant.
 *   * `currentM === loopStart` : si à l'arrêt, déjà au Temps 1 (`ratio <= 0.03`), ou double-clic `< 350 ms` en lecture -> `0` ; sinon ramène au Temps 1 de `loopStart`.
 *   * `currentM > loopStart` : simple clic -> Temps 1 de `loopStart`, double-clic `< 350 ms` -> Mesure 1 (`0`).
 */

import { getLastAudibleTick } from '../../audio/visualTickBuffer';
import { getExpandedMeasures } from '../../utils/measureHelpers';
import { useSequencerStore } from '../../stores/useSequencerStore';
import { useTransportStore } from '../../stores/useTransportStore';
import { clearFreeze, frozenPlaybackState } from './frozenPlaybackState';
import { seekToMeasure } from './transportNavigation';
import type { NavigationContext } from './transportNavigationTypes';

const DOUBLE_REWIND_WINDOW_MS = 350;
const BEAT_ONE_RATIO_EPSILON = 0.03;
let lastRewindClickAtMs = 0;
let lastRewindTargetMeasure = -1;

export function resetRewindDoubleClickHistory(): void {
  lastRewindClickAtMs = 0;
  lastRewindTargetMeasure = -1;
}

function resolveCurrentRewindPosition(
  isPlaying: boolean,
  isPaused: boolean,
  totalM: number,
  ctx: NavigationContext,
  storeCurrentMeasure: number
): { currentM: number; currentRatio: number } {
  let rawM = storeCurrentMeasure;
  let rawRatio = 0;

  if (isPlaying) {
    const liveTick = getLastAudibleTick();
    if (liveTick && !liveTick.isPreRoll) {
      rawM = liveTick.measure;
      rawRatio = typeof liveTick.ratio === 'number' ? liveTick.ratio : 0;
    } else {
      rawM = ctx.measureCountRef.current ?? storeCurrentMeasure;
    }
  } else if (isPaused && frozenPlaybackState.active) {
    rawM = frozenPlaybackState.measure;
    rawRatio = frozenPlaybackState.progress;
  } else {
    rawM = storeCurrentMeasure ?? ctx.measureCountRef.current ?? 0;
    rawRatio = 0;
  }

  const currentM = Math.max(0, Math.min(totalM - 1, Math.floor(rawM || 0)));
  const currentRatio = Number.isFinite(rawRatio) ? Math.max(0, Math.min(1, rawRatio)) : 0;
  return { currentM, currentRatio };
}

export function executeTransportRewind(ctx: NavigationContext): void {
  const store = useSequencerStore.getState();
  const totalM = Math.max(1, ctx.totalMeasuresRef.current || store.totalMeasures || 1);
  const isLoopActive = Boolean(ctx.isLoopRegionActiveRef?.current ?? store.isLoopRegionActive);
  const rawLoopStart = ctx.loopStartRef?.current ?? store.loopStartMeasure;
  const loopStart = rawLoopStart !== null && rawLoopStart !== undefined
    ? Math.max(0, Math.min(totalM - 1, rawLoopStart))
    : 0;
  const hasPartialLoopStart = isLoopActive && loopStart > 0;

  const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const isPlaying = Boolean(ctx.isPlayingRef.current);
  const isPaused = Boolean(useTransportStore.getState().isPaused || frozenPlaybackState.active);
  const { currentM, currentRatio } = resolveCurrentRewindPosition(
    isPlaying,
    isPaused,
    totalM,
    ctx,
    store.currentMeasure ?? 0
  );

  const isDoubleClick =
    nowMs - lastRewindClickAtMs < DOUBLE_REWIND_WINDOW_MS &&
    lastRewindTargetMeasure === loopStart;

  let targetM = 0;

  if (hasPartialLoopStart) {
    if (currentM < loopStart) {
      targetM = 0;
    } else if (currentM === loopStart) {
      const isAtBeatOneOrRest = (!isPlaying && !isPaused) || currentRatio <= BEAT_ONE_RATIO_EPSILON;
      targetM = isAtBeatOneOrRest || (isPlaying && isDoubleClick) ? 0 : loopStart;
    } else {
      targetM = isDoubleClick ? 0 : loopStart;
    }
  }

  lastRewindClickAtMs = nowMs;
  lastRewindTargetMeasure = targetM;

  const expanded = getExpandedMeasures(totalM, store.songSections);
  const expIdx = targetM === 0 ? 0 : expanded.findIndex((item) => item.baseMeasure === targetM);
  const targetExpandedIdx = expIdx !== -1 ? expIdx : targetM;

  clearFreeze();
  useTransportStore.getState().setIsPaused(false);
  store.setCurrentLoopIteration(1);
  store.clearLoopExitRequest();
  store.clearQueuedMeasure();
  store.setCurrentExpandedMeasureIdx(targetExpandedIdx);

  seekToMeasure(targetM, 0, undefined, ctx);

  if (!isPlaying && typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('o-girador-playback-stopped'));
  }
}
