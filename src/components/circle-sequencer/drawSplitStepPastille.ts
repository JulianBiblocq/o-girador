import { recordPerfCanvasDraw } from '../../utils/perfTelemetryHud';
import { getOrCreateXiloAtlasStamp } from './xiloTextureAtlas';

export const drawSplitStepPastille = (
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  radiusSize: number,
  isSplit: boolean,
  isRightHalfOnly: boolean,
  leftFillColor: string,
  rightFillColor: string,
  leftText: string,
  rightText: string,
  leftTxtColor: string,
  rightTxtColor: string,
  _isCurrentStep: boolean,
  isEco: boolean,
  _themeWood: string,
  themeBorder: string,
  dynamicScale: number,
  hitIntensity: number = 0,
  isVariationAccent: boolean = false
): void => {
  const clampedHit = !isEco && hitIntensity > 0.01 ? Math.min(1, hitIntensity) : 0;
  const pulseScale = 1 + 0.22 * clampedHit;

  if (!isSplit && !isRightHalfOnly) {
    const stamp = getOrCreateXiloAtlasStamp(leftFillColor, leftTxtColor, leftText, radiusSize, dynamicScale, isVariationAccent);
    if (clampedHit > 0) {
      const prevAlpha = ctx.globalAlpha;
      const haloSize = stamp.logicalSize * pulseScale * 1.13;
      const haloHalf = haloSize * 0.5;
      ctx.globalAlpha = prevAlpha * (0.35 * clampedHit);
      ctx.drawImage(stamp.canvas, stamp.sx, stamp.sy, stamp.sw, stamp.sh, x - haloHalf, y - haloHalf, haloSize, haloSize);
      recordPerfCanvasDraw(1);
      ctx.globalAlpha = prevAlpha;
    }
    const drawSize = stamp.logicalSize * pulseScale;
    const half = drawSize * 0.5;
    ctx.drawImage(stamp.canvas, stamp.sx, stamp.sy, stamp.sw, stamp.sh, x - half, y - half, drawSize, drawSize);
    recordPerfCanvasDraw(1);
    return;
  }

  const drawClippedHalf = (fill: string, txtCol: string, txt: string, isRight: boolean) => {
    if (!fill) return;
    const st = getOrCreateXiloAtlasStamp(fill, txtCol, txt, radiusSize, dynamicScale, isVariationAccent);
    const drawSize = st.logicalSize * pulseScale;
    const half = drawSize * 0.5;
    const clipExtent = half * 1.16;
    ctx.save();
    ctx.beginPath();
    ctx.rect(isRight ? x : x - clipExtent, y - clipExtent, clipExtent, clipExtent * 2);
    ctx.clip();
    if (clampedHit > 0) {
      const prevAlpha = ctx.globalAlpha;
      const haloSize = drawSize * 1.13, haloHalf = haloSize * 0.5;
      ctx.globalAlpha = prevAlpha * (0.35 * clampedHit);
      ctx.drawImage(st.canvas, st.sx, st.sy, st.sw, st.sh, x - haloHalf, y - haloHalf, haloSize, haloSize);
      recordPerfCanvasDraw(1);
      ctx.globalAlpha = prevAlpha;
    }
    ctx.drawImage(st.canvas, st.sx, st.sy, st.sw, st.sh, x - half, y - half, drawSize, drawSize);
    recordPerfCanvasDraw(1);
    ctx.restore();
  };

  if (!isRightHalfOnly) drawClippedHalf(leftFillColor, leftTxtColor, leftText, false);
  drawClippedHalf(rightFillColor, rightTxtColor, rightText, true);

  if (isSplit && !isRightHalfOnly) {
    const rScaled = radiusSize * pulseScale;
    ctx.beginPath();
    ctx.moveTo(x, y - rScaled);
    ctx.lineTo(x, y + rScaled);
    ctx.strokeStyle = themeBorder;
    ctx.lineWidth = 1.4;
    ctx.stroke();
  }
};
