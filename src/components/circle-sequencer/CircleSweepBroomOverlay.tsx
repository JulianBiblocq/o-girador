import React from 'react';

interface CircleSweepBroomOverlayProps {
  broomGroupRef: React.RefObject<HTMLDivElement | null>;
}

const INNER_R = 130;
const OUTER_R = 512;
const RADIAL_SPAN = OUTER_R - INNER_R;
const WAKE_SPAN_RAD = 0.46;
const WAKE_SLICES = 10;

const BRISTLE_TIP_RATIOS = [
  0.93, 0.52, 0.96, 0.78, 0.91, 0.40, 0.98, 0.86, 0.68,
  0.94, 0.58, 0.96, 0.97, 0.84, 0.90, 0.92, 0.95, 0.89,
];
const BRISTLE_PHASES = [
  0.2, 2.1, 1.3, 3.8, 2.5, 0.9, 0.8, 4.5, 1.7,
  3.4, 5.2, 1.9, 2.8, 4.1, 4.2, 0.5, 2.9, 5.1,
];
const BRISTLE_AMPS = [
  0.011, 0.009, 0.013, 0.010, 0.010, 0.008, 0.013, 0.011, 0.009,
  0.010, 0.009, 0.012, 0.011, 0.011, 0.012, 0.010, 0.012, 0.010,
];

function buildSectorPath(rIn: number, rOut: number, a0: number, a1: number): string {
  const x0o = (Math.cos(a0) * rOut).toFixed(2), y0o = (Math.sin(a0) * rOut).toFixed(2);
  const x1o = (Math.cos(a1) * rOut).toFixed(2), y1o = (Math.sin(a1) * rOut).toFixed(2);
  const x1i = (Math.cos(a1) * rIn).toFixed(2), y1i = (Math.sin(a1) * rIn).toFixed(2);
  const x0i = (Math.cos(a0) * rIn).toFixed(2), y0i = (Math.sin(a0) * rIn).toFixed(2);
  return `M${x0o},${y0o} A${rOut},${rOut} 0 0,1 ${x1o},${y1o} L${x1i},${y1i} A${rIn},${rIn} 0 0,0 ${x0i},${y0i} Z`;
}

const STATIC_WAKE_BANDS = Array.from({ length: WAKE_SLICES }, (_, s) => {
  const a0 = -WAKE_SPAN_RAD + (s / WAKE_SLICES) * WAKE_SPAN_RAD - 0.001;
  const a1 = Math.min(0, -WAKE_SPAN_RAD + ((s + 1) / WAKE_SLICES) * WAKE_SPAN_RAD + 0.001);
  const u = (s + 0.5) / WAKE_SLICES;
  const opacity = +(Math.pow(Math.sin(u * Math.PI * 0.88), 1.7) * 0.19).toFixed(3);
  return { d: buildSectorPath(INNER_R, OUTER_R, a0, a1), opacity };
});

const STATIC_BRISTLES = BRISTLE_TIP_RATIOS.map((tipRatio, i) => {
  const u = i / Math.max(1, BRISTLE_TIP_RATIOS.length - 1);
  const collarTheta = -u * ((4.8 * Math.PI) / 180);
  const tipTheta = -u * ((18.5 * Math.PI) / 180) * (0.65 + 0.35 * tipRatio);
  const rStart = INNER_R + RADIAL_SPAN * 0.015;
  const rTip = INNER_R + RADIAL_SPAN * tipRatio;
  const segments = 7;
  let d = '';
  for (let k = 0; k <= segments; k++) {
    const t = k / segments;
    const r = rStart + (rTip - rStart) * t;
    const baseTheta = collarTheta + (tipTheta - collarTheta) * Math.pow(t, 1.12);
    const wave = -Math.abs(BRISTLE_AMPS[i] * Math.sin(2.4 * Math.PI * t + BRISTLE_PHASES[i])) * Math.min(1, t * 2);
    const theta = Math.min(0, baseTheta + wave);
    const px = (Math.cos(theta) * r).toFixed(2), py = (Math.sin(theta) * r).toFixed(2);
    d += k === 0 ? `M${px},${py}` : ` L${px},${py}`;
  }
  return { d, isInk: i % 2 === 0 };
});

/**
 * Calque GPU du Balai 6h (`z-[1]`, sous `stepsCanvas` `z-[2]`, au-dessus de `bgCanvas` `z-0`).
 * Conteneur `<div>` carré promu sur GPU (`rotate3d(0, 0, 1, deg)`), `<svg>` interne statique à `rotate(180)`.
 */
export const CircleSweepBroomOverlay: React.FC<CircleSweepBroomOverlayProps> = React.memo(({ broomGroupRef }) => (
  <div
    ref={broomGroupRef}
    className="absolute inset-0 pointer-events-none select-none will-change-transform z-[1]"
    style={{ transformOrigin: '50% 50%', transform: 'rotate3d(0, 0, 1, -90.000deg)', display: 'none' }}
    aria-hidden="true"
  >
    <svg viewBox="0 0 1200 1200" className="w-full h-full block">
      <g transform="translate(600, 600) rotate(180)" strokeLinecap="round" strokeLinejoin="round">
        {STATIC_WAKE_BANDS.map((band, idx) => (
          <path key={idx} d={band.d} fill="var(--roda-skin-wood, var(--cordel-wood))" fillOpacity={band.opacity} />
        ))}
        {STATIC_BRISTLES.map((b, idx) => (
          <path
            key={idx}
            d={b.d}
            fill="none"
            stroke={b.isInk ? 'var(--cordel-ink-dark, currentColor)' : 'var(--cordel-gold)'}
            strokeOpacity={b.isInk ? 0.58 : 0.66}
            strokeWidth={b.isInk ? 1.35 : 1.15}
          />
        ))}
      </g>
    </svg>
  </div>
));

CircleSweepBroomOverlay.displayName = 'CircleSweepBroomOverlay';
