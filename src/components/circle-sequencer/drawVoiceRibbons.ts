import { VoiceThemeColors } from './circleSequencerTypes';
import { drawGouacheRibbon } from './drawGouacheRibbon';
import { buildToadaRibbonSegments } from './rodaToadaRibbonLayout';
import { resolveVoiceThemeColors } from './useThemeColors';
import { VoiceBlock } from './voiceBlockHelpers';

export const drawVoiceRibbons = (
  ctx: CanvasRenderingContext2D,
  centerX: number,
  centerY: number,
  tRad: number,
  stepAngles: number[],
  effectiveStepCount: number,
  puxBlocks: VoiceBlock[],
  coroBlocks: VoiceBlock[],
  dynamicScale: number,
  voiceColors?: VoiceThemeColors
): void => {
  const colors = resolveVoiceThemeColors(voiceColors);
  const segments = buildToadaRibbonSegments(
    puxBlocks,
    coroBlocks,
    stepAngles,
    effectiveStepCount,
    tRad,
    dynamicScale
  );

  for (let i = 0; i < segments.length; i++) {
    const seg = segments[i];
    const ribbonColor = seg.voice === 'puxador' ? colors.voicePuxador : colors.voiceCoro;
    ctx.save();
    if (seg.isAnacrusis) {
      ctx.globalAlpha *= 0.72;
    }
    drawGouacheRibbon(
      ctx,
      centerX,
      centerY,
      seg.radius,
      seg.thetaStart,
      seg.thetaEnd,
      seg.thetaFilEnd,
      ribbonColor,
      dynamicScale,
      {
        mainWidth: seg.lineWidth,
        filWidth: seg.filWidth,
        filOffset: seg.filOffset,
        applyEndTaper: seg.applyEndTaper,
      }
    );
    ctx.restore();
  }
};
