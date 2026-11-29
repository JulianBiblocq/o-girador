import { useRef } from 'react';
import { OverlayCacheState } from './circleSequencerTypes';
import { MAX_RODA_HIT_SLOTS } from './CircleHitAndHaloOverlay';

export function useOverlayRefs() {
  const bgCanvasRef = useRef<HTMLCanvasElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const karaokeCanvasRef = useRef<HTMLCanvasElement>(null);
  const needleGroupRef = useRef<HTMLDivElement>(null);
  const broomGroupRef = useRef<HTMLDivElement>(null);
  const haloGroupRef = useRef<SVGGElement>(null);
  const haloOuterRef = useRef<SVGCircleElement>(null);
  const haloInnerRef = useRef<SVGCircleElement>(null);
  const hitSlotRefs = useRef<Array<SVGCircleElement | null>>(Array(MAX_RODA_HIT_SLOTS).fill(null));
  const measureDisplayRef = useRef<HTMLSpanElement>(null);
  const centerOverlayRef = useRef<HTMLDivElement>(null);
  const centerAfficheurRef = useRef<HTMLDivElement>(null);
  const centerOverlayImgRef = useRef<HTMLImageElement>(null);
  const centerOverlayTintRef = useRef<HTMLDivElement>(null);
  const centerOverlayTextRef = useRef<HTMLSpanElement>(null);

  const lastOverlayTextRef = useRef<string>('');
  const frozenStickAngleRef = useRef<number>(-Math.PI / 2);
  const lastOverlayStateRef = useRef<OverlayCacheState>({
    opacity: '', bgColor: '', imgDisplay: '', imgSrc: '', tintDisplay: '', color: '', textShadow: '', fontSize: '',
  });

  return {
    bgCanvasRef, canvasRef, karaokeCanvasRef, needleGroupRef, broomGroupRef,
    haloGroupRef, haloOuterRef, haloInnerRef, hitSlotRefs,
    measureDisplayRef, centerOverlayRef, centerAfficheurRef, centerOverlayImgRef,
    centerOverlayTintRef, centerOverlayTextRef, lastOverlayTextRef, frozenStickAngleRef, lastOverlayStateRef,
  };
}
