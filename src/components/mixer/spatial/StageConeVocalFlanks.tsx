/**
 * StageConeVocalFlanks.tsx — Flancs extérieurs Xilogravura « CORO » longeant les rayons -70° (E70°) et +70° (D70°)
 * hors de la zone utile des pions sur « La Place » 140° (< 80 lignes).
 */
import React from 'react';
import { CONE_MAX_RAD, CONE_MIN_RAD } from '../../wizard/wizardStageGeometry';

interface StageConeVocalFlanksProps {
  widthPx: number;
  heightPx: number;
  hasCoro: boolean;
  isCoroAudible?: boolean;
}

export const StageConeVocalFlanks: React.FC<StageConeVocalFlanksProps> = ({
  widthPx: W, heightPx: H, hasCoro, isCoroAudible = true,
}) => {
  if (!hasCoro || W <= 0 || H <= 0) return null;

  const cx = W * 0.5, cy = H;
  const cos20 = Math.cos(CONE_MIN_RAD), sin20 = Math.sin(CONE_MIN_RAD);
  const offInner = Math.max(18, Math.min(25, H * 0.06));
  const offOuter = offInner + 3.5, offLabel = offOuter + 10.5;
  const maxRayToWall = (W * 0.5 - 16) / cos20;
  const rStart = Math.max(40, H * 0.14);
  const rEnd = Math.max(rStart + 36, Math.min(maxRayToWall, H * 0.86));
  const rMid = rStart + (rEnd - rStart) * 0.56;

  const buildFlankGeom = (side: 'left' | 'right') => {
    const dirX = side === 'left' ? Math.cos(CONE_MAX_RAD) : cos20, dirY = -sin20;
    const normX = side === 'left' ? -sin20 : sin20, normY = cos20;
    const pt = (r: number, off: number) => ({ x: cx + r * dirX + off * normX, y: cy + r * dirY + off * normY });
    const i1 = pt(rStart, offInner), i2 = pt(rEnd, offInner);
    const o1 = pt(rStart, offOuter), o2 = pt(rEnd, offOuter);
    const lbl = pt(rMid, offLabel);
    return { side, i1, i2, o1, o2, lx: lbl.x, ly: Math.min(H - 7, lbl.y), rotDeg: side === 'left' ? 20 : -20 };
  };

  const flanks = [buildFlankGeom('left'), buildFlankGeom('right')];

  return (
    <svg
      data-testid="stage-cone-vocal-flanks"
      data-coro-audible={isCoroAudible ? 'true' : 'false'}
      width={W} height={H} aria-hidden="true"
      className={`absolute inset-0 pointer-events-none select-none transition-opacity ${isCoroAudible ? 'opacity-75' : 'opacity-25'}`}
    >
      {flanks.map((f) => (
        <g key={f.side} data-testid={`stage-flank-coro-${f.side}`}>
          <line x1={f.i1.x} y1={f.i1.y} x2={f.i2.x} y2={f.i2.y} stroke="var(--cordel-wood)" strokeWidth="1.4" />
          <line x1={f.o1.x} y1={f.o1.y} x2={f.o2.x} y2={f.o2.y} stroke="var(--cordel-border)" strokeWidth="0.9" strokeDasharray="6 2.5" />
          <line x1={f.i1.x} y1={f.i1.y} x2={f.o1.x} y2={f.o1.y} stroke="var(--cordel-wood)" strokeWidth="1.2" />
          <line x1={f.i2.x} y1={f.i2.y} x2={f.o2.x} y2={f.o2.y} stroke="var(--cordel-wood)" strokeWidth="1.2" />
          <text
            x={f.lx} y={f.ly} textAnchor="middle" dominantBaseline="central"
            transform={`rotate(${f.rotDeg} ${f.lx} ${f.ly})`}
            fill="var(--cordel-text)" className="font-cactus font-black text-[9.5px] uppercase tracking-widest"
          >
            CORO
          </text>
        </g>
      ))}
    </svg>
  );
};
