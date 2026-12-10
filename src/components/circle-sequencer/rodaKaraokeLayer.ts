/**
 * rodaKaraokeLayer.ts — Calque Letra central de la Roda (`z-[8]`), piloté directement
 * par le curseur continu `VisualTimelineCursor` (`measureIdx`, `playheadRatio`, `isPreRollNow`, `isPlayheadActive`).
 */
import type { ThemeColors } from './circleSequencerTypes';
import { drawCenterKaraoke } from './drawCenterKaraoke';
import { resolveActiveVoiceState, type VoiceCursorInput } from './resolveActiveVoiceState';

export interface KaraokeLayerCache {
  lastRenderKey: string;
  wasVisible: boolean;
}

export interface LetraOverlayFrameInput {
  karaokeCanvas: HTMLCanvasElement | null;
  targetPx: number;
  measureIdx: number;
  playheadRatio: number;
  preRollVoiceRatio: number;
  isPreRollNow: boolean;
  isPlayheadActive: boolean;
  stateVal: any;
  dynamicScale: number;
  isHeavyDisabled: boolean;
  theme?: Partial<ThemeColors>;
  cache: KaraokeLayerCache;
}

export function createKaraokeLayerCache(): KaraokeLayerCache {
  return { lastRenderKey: '', wasVisible: false };
}

export function invalidateKaraokeLayerCache(cache: KaraokeLayerCache): void {
  cache.lastRenderKey = '';
}

/**
 * Peint le médaillon central Letra UNIQUEMENT lorsque la syllabe, la mesure, le rôle ou le thème change
 * (`0` coût par trame le reste du temps).
 */
export function syncKaraokeOverlayLayer(input: LetraOverlayFrameInput): void {
  const {
    karaokeCanvas,
    targetPx,
    measureIdx,
    playheadRatio,
    preRollVoiceRatio,
    isPreRollNow,
    isPlayheadActive,
    stateVal,
    dynamicScale,
    isHeavyDisabled,
    theme,
    cache,
  } = input;

  if (!karaokeCanvas) return;

  if (!stateVal.isLetraActive) {
    if (cache.wasVisible) {
      karaokeCanvas.style.display = 'none';
      cache.wasVisible = false;
      cache.lastRenderKey = '';
    }
    return;
  }

  if (!cache.wasVisible) {
    karaokeCanvas.style.display = 'block';
    cache.wasVisible = true;
  }

  if (karaokeCanvas.width !== targetPx || karaokeCanvas.height !== targetPx) {
    karaokeCanvas.width = targetPx;
    karaokeCanvas.height = targetPx;
    cache.lastRenderKey = '';
  }

  const cursorInput: VoiceCursorInput = {
    measureIdx,
    playheadRatio,
    preRollVoiceRatio,
    isPreRollNow,
    isPlayheadActive,
  };

  const voiceState = resolveActiveVoiceState(
    cursorInput,
    stateVal.rawTracks,
    stateVal.totalMeasures,
    stateVal.isLoopRegionActive,
    stateVal.loopStartMeasure,
    stateVal.loopEndMeasure,
    stateVal.soloPatternPlayId,
    stateVal.timeSig,
    stateVal.measureTimeSigs
  );

  const puxKey = voiceState.puxador
    ? `${voiceState.puxador.pattern.id}:${voiceState.puxador.source}:${voiceState.puxador.globalStep}:${voiceState.puxador.isActiveNow ? 1 : 0}`
    : '0';
  const coroKey = voiceState.coro
    ? `${voiceState.coro.pattern.id}:${voiceState.coro.source}:${voiceState.coro.globalStep}:${voiceState.coro.isActiveNow ? 1 : 0}`
    : '0';
  const themeKey = `${theme?.skinBg || ''}_${theme?.voicePuxador || ''}_${theme?.voiceCoro || ''}`;
  const renderKey = `${targetPx}_${voiceState.measureIdx}_${voiceState.activeRole}_${puxKey}_${coroKey}_${dynamicScale.toFixed(2)}_${themeKey}`;
  if (renderKey === cache.lastRenderKey) return;
  cache.lastRenderKey = renderKey;

  const kCtx = karaokeCanvas.getContext('2d');
  if (!kCtx) return;

  const scaleFactor = targetPx / 1200;
  kCtx.setTransform(1, 0, 0, 1, 0, 0);
  kCtx.clearRect(0, 0, targetPx, targetPx);
  if (voiceState.activeRole === 'none') return;

  kCtx.setTransform(scaleFactor, 0, 0, scaleFactor, 0, 0);
  drawCenterKaraoke(
    kCtx,
    600,
    600,
    cursorInput,
    stateVal.tracks,
    stateVal.rawTracks,
    stateVal.totalMeasures,
    stateVal.isLoopRegionActive,
    stateVal.loopStartMeasure,
    stateVal.loopEndMeasure,
    stateVal.soloPatternPlayId,
    dynamicScale,
    stateVal.timeSig,
    stateVal.measureTimeSigs,
    isHeavyDisabled,
    voiceState,
    theme
  );
  kCtx.setTransform(1, 0, 0, 1, 0, 0);
}
