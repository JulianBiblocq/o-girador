/**
 * Rendu Canvas 2D de la traînée de gouache vocale (style brosse Cordel)
 * avec filaments latéraux et pointe biseautée d'estompe de souffle.
 * Multiplie strictement le `ctx.globalAlpha` courant (Mute `0.26`, anacrouse, fondu Balai).
 */
export interface GouacheRibbonOptions {
  mainWidth?: number;
  filWidth?: number;
  filOffset?: number;
  applyEndTaper?: boolean;
}

export const drawGouacheRibbon = (
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  thetaStart: number,
  thetaEnd: number,
  thetaFilamentEnd: number,
  color: string,
  dScale: number,
  opts?: GouacheRibbonOptions
): void => {
  if (thetaEnd <= thetaStart) return;

  const baseAlpha = ctx.globalAlpha;
  const mainWidth = opts?.mainWidth ?? 9 * dScale;
  const filWidth = opts?.filWidth ?? 1.5 * dScale;
  const filOffset = opts?.filOffset ?? 4 * dScale;
  const applyEndTaper = opts?.applyEndTaper ?? true;

  // 1. Micro-filaments latéraux (effet brosse sèche Cordel)
  if (thetaFilamentEnd > thetaStart) {
    ctx.save();
    ctx.lineWidth = filWidth;
    ctx.lineCap = 'butt';
    ctx.strokeStyle = color;
    ctx.globalAlpha = baseAlpha * 0.45;

    ctx.beginPath();
    ctx.arc(cx, cy, Math.max(1, radius - filOffset), thetaStart, thetaFilamentEnd, false);
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(cx, cy, radius + filOffset, thetaStart, thetaFilamentEnd, false);
    ctx.stroke();

    ctx.restore();
  }

  // 2. Arc principal épais avec biseau d'estompe optionnel sur les derniers 15 %
  const totalAngle = thetaEnd - thetaStart;
  const taperAngleSpan = applyEndTaper ? totalAngle * 0.15 : 0;
  const taperStartAngle = thetaEnd - taperAngleSpan;

  ctx.save();
  ctx.lineWidth = mainWidth;
  ctx.lineCap = 'butt';
  ctx.strokeStyle = color;
  ctx.globalAlpha = baseAlpha;

  if (taperStartAngle > thetaStart) {
    ctx.beginPath();
    ctx.arc(cx, cy, radius, thetaStart, taperStartAngle, false);
    ctx.stroke();
  }

  if (applyEndTaper && taperAngleSpan > 0) {
    const steps = 8;
    const subSpan = taperAngleSpan / steps;
    for (let s = 0; s < steps; s++) {
      const a0 = taperStartAngle + s * subSpan;
      const a1 = a0 + subSpan;
      const progress = (s + 0.5) / steps;
      const factor = Math.max(0, 1 - progress);

      ctx.lineWidth = Math.max(0.5, mainWidth * factor);
      ctx.globalAlpha = baseAlpha * factor;
      ctx.beginPath();
      ctx.arc(cx, cy, radius, a0, a1, false);
      ctx.stroke();
    }
  }

  ctx.restore();
};
