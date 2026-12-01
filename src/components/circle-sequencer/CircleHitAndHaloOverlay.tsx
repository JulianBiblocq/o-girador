import React from 'react';
import { RIM_RADIUS } from './circleSequencerConstants';

interface CircleHitAndHaloOverlayProps {
  hitCanvasRef: React.RefObject<HTMLCanvasElement | null>;
  haloGroupRef: React.RefObject<SVGGElement | null>;
  haloOuterRef: React.RefObject<SVGCircleElement | null>;
  haloInnerRef: React.RefObject<SVGCircleElement | null>;
  isMobile?: boolean;
}

/**
 * Calque éphémère `z-[3]` (`pointer-events: none`) au-dessus de `stepsCanvas` (`z-[2]`) :
 * - `<canvas ref={hitCanvasRef}>` : rebond 60 FPS Zéro-GC des pastilles frappées (64 dirty-rects pré-alloués),
 * - `<svg>` : halo métronomique GPU sans redessiner `stepsCanvas` (`Draws/f = 0` hors impact).
 */
export const CircleHitAndHaloOverlay: React.FC<CircleHitAndHaloOverlayProps> = React.memo(({
  hitCanvasRef,
  haloGroupRef,
  haloOuterRef,
  haloInnerRef,
  isMobile = false,
}) => {
  const haloRadius = RIM_RADIUS + 18;
  const initPx = isMobile ? 600 : 1200;

  return (
    <>
      <canvas
        ref={hitCanvasRef}
        width={initPx}
        height={initPx}
        className="absolute inset-0 w-full h-full block aspect-square pointer-events-none select-none z-[3]"
        aria-hidden="true"
      />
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
      </svg>
    </>
  );
});

CircleHitAndHaloOverlay.displayName = 'CircleHitAndHaloOverlay';
