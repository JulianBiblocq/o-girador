import { InstrumentConfig, TrackGroup } from '../../types';
import { getVisualStrokeSymbol, isDarkText } from '../../data';
import { recordPerfCanvasDraw } from '../../utils/perfTelemetryHud';
import { formatStrokeSymbol } from './percussionSatelliteHelpers';
import { getOrCreateXiloAtlasStamp } from './xiloTextureAtlas';

export const drawRasSubStep = (
  ctx: CanvasRenderingContext2D,
  secondState: any,
  stepAngle: number,
  anglePerStep: number,
  centerX: number,
  centerY: number,
  tRad: number,
  currentInst: InstrumentConfig,
  _track: TrackGroup,
  _localRawTracks: TrackGroup[],
  _instrumentsConfig: any,
  localLeftHanded: boolean,
  dynamicScale: number,
  _themeBorder: string,
  isPlaying: boolean = false,
  playheadRatio: number = 0,
  isEco: boolean = false,
  explicitHitIntensity?: number
): void => {
  if (secondState === 0 || secondState === '0' || secondState === '' || secondState === undefined || secondState === null) {
    return;
  }

  const finalAngle = stepAngle + 0.5 * anglePerStep;
  const secondX = centerX + Math.cos(finalAngle) * tRad;
  const secondY = centerY + Math.sin(finalAngle) * tRad;

  const visualState = getVisualStrokeSymbol(secondState, localLeftHanded, currentInst.id);
  const primaryVisual = Array.isArray(visualState) ? visualState[0] : visualState;
  const visualStateStr = String(primaryVisual);
  const subRadiusSize = 9 * dynamicScale;

  const isAccent = visualStateStr === visualStateStr.toUpperCase();
  const fillColor = currentInst.colors && currentInst.colors[primaryVisual as string]
    ? currentInst.colors[primaryVisual as string]
    : currentInst.color || '#fff';
  const txtColor = isDarkText(currentInst.id, String(secondState)) ? '#1a1a1a' : '#f4ecd8';
  const text = formatStrokeSymbol(currentInst.id, visualStateStr);

  const stamp = getOrCreateXiloAtlasStamp(fillColor, txtColor, text, subRadiusSize, dynamicScale, isAccent);
  let hitIntensity = 0;
  if (typeof explicitHitIntensity === 'number') {
    hitIntensity = !isEco && explicitHitIntensity > 0.01 ? Math.min(1, explicitHitIntensity) : 0;
  } else if (isPlaying && !isEco) {
    const stickAngle = -Math.PI / 2 + playheadRatio * Math.PI * 2;
    const deltaRad = ((stickAngle - finalAngle) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2);
    if (deltaRad <= 0.42) hitIntensity = Math.pow(1 - deltaRad / 0.42, 1.55);
  }
  const pulseScale = 1 + 0.22 * hitIntensity;
  if (hitIntensity > 0.01) {
    const prevAlpha = ctx.globalAlpha;
    const haloSize = stamp.logicalSize * pulseScale * 1.13, haloHalf = haloSize * 0.5;
    ctx.globalAlpha = prevAlpha * (0.35 * hitIntensity);
    ctx.drawImage(stamp.canvas, stamp.sx, stamp.sy, stamp.sw, stamp.sh, secondX - haloHalf, secondY - haloHalf, haloSize, haloSize);
    recordPerfCanvasDraw(1);
    ctx.globalAlpha = prevAlpha;
  }
  const drawSize = stamp.logicalSize * pulseScale, half = drawSize * 0.5;
  ctx.drawImage(stamp.canvas, stamp.sx, stamp.sy, stamp.sw, stamp.sh, secondX - half, secondY - half, drawSize, drawSize);
  recordPerfCanvasDraw(1);
};
