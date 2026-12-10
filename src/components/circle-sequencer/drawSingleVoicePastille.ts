/**
 * drawSingleVoicePastille.ts — Blit vocal Xilogravura en 1 seul `ctx.drawImage()` (`0 ctx.clip()`).
 * Respecte strictement le `ctx.globalAlpha` entrant (fondu du Balai sur `hitCanvas` et Mute `0.26`).
 */
import { recordPerfCanvasDraw } from '../../utils/perfTelemetryHud';
import { VoiceThemeColors } from './circleSequencerTypes';
import { resolveVoiceThemeColors } from './useThemeColors';
import { VoiceStepData } from './voiceStepExtraction';
import { getOrCreateXiloVoiceAtlasStamp } from './xiloVoiceAtlasStamp';

export const drawSingleVoicePastille = (
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  voicePastilleRadius: number,
  pStep: VoiceStepData,
  cStep: VoiceStepData,
  dynamicScale: number,
  themeBorder: string,
  voiceColors?: VoiceThemeColors
): void => {
  const stamp = getOrCreateXiloVoiceAtlasStamp({
    pStep,
    cStep,
    radiusSize: voicePastilleRadius,
    dynamicScale,
    themeBorder,
    voiceColors: resolveVoiceThemeColors(voiceColors),
  });
  if (!stamp) return;

  const drawSize = stamp.logicalSize;
  const half = drawSize * 0.5;
  ctx.drawImage(
    stamp.canvas,
    stamp.sx,
    stamp.sy,
    stamp.sw,
    stamp.sh,
    x - half,
    y - half,
    drawSize,
    drawSize
  );
  recordPerfCanvasDraw(1);
};
