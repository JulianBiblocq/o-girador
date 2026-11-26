import React from 'react';
import { getTrackRadius } from './circleGeometry';

interface CircleDrumstickOverlayProps {
  needleGroupRef: React.RefObject<HTMLDivElement | null>;
  visibleTrackCount: number;
}

/**
 * Calque GPU de la Baguette principale de la Roda (`z-[5]`, `pointer-events: none`) :
 * - Conteneur `<div>` carré promu en texture GPU (`will-change-transform` + `rotate3d(0, 0, 1, deg)`),
 * - `<svg viewBox="0 0 1200 1200">` interne 100 % statique (`0` re-rastérisation vectorielle par trame).
 */
export const CircleDrumstickOverlay: React.FC<CircleDrumstickOverlayProps> = React.memo(({
  needleGroupRef,
  visibleTrackCount,
}) => {
  let maxVisibleRadius = 120;
  if (visibleTrackCount > 0) {
    maxVisibleRadius = 0;
    for (let i = 0; i < visibleTrackCount; i++) {
      const r = getTrackRadius(i, visibleTrackCount);
      if (r > maxVisibleRadius) maxVisibleRadius = r;
    }
  }
  const stickLength = maxVisibleRadius + 40;
  const shaftEnd = stickLength - 13;
  const tipCx = stickLength - 6;

  return (
    <div
      ref={needleGroupRef}
      className="absolute inset-0 pointer-events-none select-none will-change-transform z-[5]"
      style={{ transformOrigin: '50% 50%', transform: 'rotate3d(0, 0, 1, -90.000deg)' }}
      aria-hidden="true"
    >
      <svg viewBox="0 0 1200 1200" className="w-full h-full block">
        <g transform="translate(600, 600)">
          {/* Ombre géométrique nette façon gravure (zéro filtre gaussien) */}
          <g transform="translate(2.2, 2.2)" opacity="0.28">
            <polygon points={`0,-4.4 ${shaftEnd},-2.5 ${shaftEnd},2.5 0,4.4`} fill="var(--cordel-ink-dark, currentColor)" />
            <ellipse cx={tipCx} cy={0} rx={8.8} ry={5.6} fill="var(--cordel-ink-dark, currentColor)" />
            <circle cx={0} cy={0} r={11.5} fill="var(--cordel-ink-dark, currentColor)" />
          </g>

          {/* Fût conique en bois */}
          <polygon
            points={`0,-4.4 ${shaftEnd},-2.5 ${shaftEnd},2.5 0,4.4`}
            fill="var(--roda-skin-wood, var(--cordel-wood))"
            stroke="var(--roda-skin-border, var(--cordel-border))"
            strokeWidth={1.8}
            strokeLinejoin="round"
          />

          {/* Filet doré longitudinal */}
          <line
            x1={12}
            y1={0}
            x2={stickLength - 16}
            y2={0}
            stroke="var(--cordel-gold)"
            strokeOpacity={0.85}
            strokeWidth={1.9}
          />

          {/* Olive dorée */}
          <ellipse
            cx={tipCx}
            cy={0}
            rx={8.8}
            ry={5.6}
            fill="var(--cordel-gold)"
            stroke="var(--roda-skin-border, var(--cordel-border))"
            strokeWidth={1.8}
          />

          {/* Pivot central */}
          <circle
            cx={0}
            cy={0}
            r={11.5}
            fill="var(--roda-skin-wood, var(--cordel-wood))"
            stroke="var(--roda-skin-border, var(--cordel-border))"
            strokeWidth={2}
          />
        </g>
      </svg>
    </div>
  );
});

CircleDrumstickOverlay.displayName = 'CircleDrumstickOverlay';
