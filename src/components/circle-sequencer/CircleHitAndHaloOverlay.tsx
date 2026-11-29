import React from 'react';
import { RIM_RADIUS } from './circleSequencerConstants';

export const MAX_RODA_HIT_SLOTS = 10;

interface CircleHitAndHaloOverlayProps {
  haloGroupRef: React.RefObject<SVGGElement | null>;
  haloOuterRef: React.RefObject<SVGCircleElement | null>;
  haloInnerRef: React.RefObject<SVGCircleElement | null>;
  hitSlotRefs: React.MutableRefObject<Array<SVGCircleElement | null>>;
}

/**
 * Calque `<svg>` GPU ultra-léger (`z-[3]`, `pointer-events: none`) dédié aux effets éphémères :
 * - Halo métronomique et léger pulse sous la Baguette (`z-[5]`),
 * - Garantit que `stepsCanvas` (`z-[2]`) reste 100 % pur et statique (`Draws/f = 0`, `0.00 ms/frame`).
 */
export const CircleHitAndHaloOverlay: React.FC<CircleHitAndHaloOverlayProps> = React.memo(({
  haloGroupRef,
  haloOuterRef,
  haloInnerRef,
  hitSlotRefs,
}) => {
  const haloRadius = RIM_RADIUS + 18;
  return (
    <svg
      viewBox="0 0 1200 1200"
      className="absolute inset-0 w-full h-full pointer-events-none select-none z-[3]"
      aria-hidden="true"
    >
      <g ref={haloGroupRef} style={{ display: 'none', opacity: 0, willChange: 'opacity' }}>
        <circle
          ref={haloOuterRef}
          cx={600}
          cy={600}
          r={haloRadius}
          fill="none"
          stroke="var(--cordel-gold)"
          strokeOpacity={0.26}
          strokeWidth={20}
        />
        <circle
          ref={haloInnerRef}
          cx={600}
          cy={600}
          r={haloRadius}
          fill="none"
          stroke="var(--cordel-gold)"
          strokeWidth={8}
        />
      </g>

      {Array.from({ length: MAX_RODA_HIT_SLOTS }, (_, idx) => (
        <circle
          key={idx}
          ref={(el) => { hitSlotRefs.current[idx] = el; }}
          cx={0}
          cy={0}
          r={18}
          fill="none"
          stroke="var(--cordel-gold)"
          strokeWidth={2.6}
          style={{ display: 'none', opacity: 0, willChange: 'transform, opacity' }}
        />
      ))}
    </svg>
  );
});

CircleHitAndHaloOverlay.displayName = 'CircleHitAndHaloOverlay';
