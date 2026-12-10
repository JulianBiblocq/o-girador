import { VoiceThemeColors } from './circleSequencerTypes';
import { drawSingleVoicePastille } from './drawSingleVoicePastille';
import { resolveVoiceThemeColors } from './useThemeColors';
import { VoiceStepData } from './voiceStepExtraction';

export const drawVoicePastilles = (
  ctx: CanvasRenderingContext2D,
  centerX: number,
  centerY: number,
  tRad: number,
  stepAngles: number[],
  effectiveStepCount: number,
  currentStep: number,
  puxSteps: VoiceStepData[],
  coroSteps: VoiceStepData[],
  dynamicScale: number,
  isEco: boolean,
  themeWood: string,
  themeBorder: string,
  themeText: string,
  trackLabel: string,
  opts?: { skipLabel?: boolean; skipCurrentRing?: boolean; voiceColors?: VoiceThemeColors }
): void => {
  ctx.setLineDash([]);
  const colors = resolveVoiceThemeColors(opts?.voiceColors);
  const voicePastilleRadius = 22 * dynamicScale;

  for (let i = 0; i < effectiveStepCount; i++) {
    const stepAngle = stepAngles[i];
    const x = centerX + Math.cos(stepAngle) * tRad;
    const y = centerY + Math.sin(stepAngle) * tRad;

    const pStep = puxSteps[i];
    const cStep = coroSteps[i];
    const showPux = pStep.active && !pStep.isProlongation;
    const showCoro = cStep.active && !cStep.isProlongation;

    if (!showPux && !showCoro) continue;

    if (!isEco && !opts?.skipCurrentRing && i === currentStep) {
      const isAnac = Boolean(pStep.isAnacrusis || cStep.isAnacrusis);
      const ringColor = isAnac
        ? (pStep.isAnacrusis && !cStep.isAnacrusis
            ? colors.voicePuxador
            : cStep.isAnacrusis && !pStep.isAnacrusis
              ? colors.voiceCoro
              : themeWood)
        : themeWood;
      ctx.beginPath();
      ctx.arc(x, y, voicePastilleRadius + 5, 0, Math.PI * 2);
      ctx.strokeStyle = ringColor;
      ctx.lineWidth = isAnac ? 3.0 : 2.5;
      ctx.stroke();
    }

    drawSingleVoicePastille(ctx, x, y, voicePastilleRadius, pStep, cStep, dynamicScale, themeBorder, colors);
  }

  if (!isEco && !opts?.skipLabel) {
    const x0 = centerX + Math.cos(stepAngles[0]) * tRad;
    const y0 = centerY + Math.sin(stepAngles[0]) * tRad;
    ctx.save();
    ctx.fillStyle = themeText;
    ctx.font = 'bold 10px serif';
    ctx.textAlign = 'left';
    ctx.fillText(trackLabel, x0 + 20, y0 + 3);
    ctx.restore();
  }
};
