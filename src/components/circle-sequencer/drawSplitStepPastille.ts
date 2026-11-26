import { recordPerfCanvasDraw } from '../../utils/perfTelemetryHud';
import { getOrCreateXiloAtlasStamp } from './xiloTextureAtlas';

export const drawSplitStepPastille = (
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  radiusSize: number,
  _isSplit: boolean,
  _isRightHalfOnly: boolean,
  leftFillColor: string,
  _rightFillColor: string,
  leftText: string,
  _rightText: string,
  leftTxtColor: string,
  _rightTxtColor: string,
  _isCurrentStep: boolean,
  isEco: boolean,
  _themeWood: string,
  _themeBorder: string,
  dynamicScale: number,
  hitIntensity: number = 0,
  isVariationAccent: boolean = false
): void => {
  const stamp = getOrCreateXiloAtlasStamp(leftFillColor, leftTxtColor, leftText, radiusSize, dynamicScale, isVariationAccent);
  const clampedHit = !isEco && hitIntensity > 0.01 ? Math.min(1, hitIntensity) : 0;
  const pulseScale = 1 + 0.18 * clampedHit;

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
};
