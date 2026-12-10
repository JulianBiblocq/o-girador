/**
 * rodaToadaRibbonLayout.ts — Mise en page concentrique des tenues `Puxador` / `Coro`.
 * - Voix seule tenue : rayon nominal `tRad`, épaisseur `9 * dScale`.
 * - Tenue commune `Puxador + Coro` : double arc concentrique net (`tRad + 3.8 * dScale` extérieur terracotta,
 *   `tRad - 3.8 * dScale` intérieur turquoise, épaisseur `5.2 * dScale` chacun, sans recouvrement).
 */
import { computeVoiceBlockArc } from './rodaToadaSweepMath';
import { VoiceBlock } from './voiceBlockHelpers';

export const SOLO_RIBBON_WIDTH_FACTOR = 9.0;
export const SHARED_RIBBON_WIDTH_FACTOR = 5.2;
export const SHARED_RIBBON_RADIAL_OFFSET = 3.8;

const TWO_PI = Math.PI * 2;
const ANG_EPS = 1e-4;

export interface ToadaRibbonSegment {
  voice: 'puxador' | 'coro';
  isShared: boolean;
  isAnacrusis: boolean;
  radius: number;
  lineWidth: number;
  filWidth: number;
  filOffset: number;
  thetaStart: number;
  thetaEnd: number;
  thetaFilEnd: number;
  applyEndTaper: boolean;
}

interface AngularInterval {
  start: number;
  end: number;
}

function collectMergedOverlaps(
  start: number,
  end: number,
  otherArcs: readonly AngularInterval[]
): AngularInterval[] {
  const overlaps: AngularInterval[] = [];
  for (let i = 0; i < otherArcs.length; i++) {
    const o = otherArcs[i];
    for (let shift = -1; shift <= 1; shift++) {
      const oStart = o.start + shift * TWO_PI;
      const oEnd = o.end + shift * TWO_PI;
      const ovStart = Math.max(start, oStart);
      const ovEnd = Math.min(end, oEnd);
      if (ovEnd - ovStart > ANG_EPS) {
        overlaps.push({ start: ovStart, end: ovEnd });
      }
    }
  }
  if (overlaps.length <= 1) return overlaps;

  overlaps.sort((a, b) => a.start - b.start);
  const merged: AngularInterval[] = [overlaps[0]];
  for (let i = 1; i < overlaps.length; i++) {
    const prev = merged[merged.length - 1];
    const cur = overlaps[i];
    if (cur.start <= prev.end + ANG_EPS) {
      prev.end = Math.max(prev.end, cur.end);
    } else {
      merged.push(cur);
    }
  }
  return merged;
}

function pushSegmentedVoiceBlocks(
  out: ToadaRibbonSegment[],
  voice: 'puxador' | 'coro',
  blocks: readonly VoiceBlock[],
  otherArcs: readonly AngularInterval[],
  stepAngles: readonly number[],
  stepCount: number,
  tRad: number,
  dScale: number
): void {
  const sharedRadius = voice === 'puxador'
    ? tRad + SHARED_RIBBON_RADIAL_OFFSET * dScale
    : Math.max(1, tRad - SHARED_RIBBON_RADIAL_OFFSET * dScale);

  const emitSeg = (
    segStart: number,
    segEnd: number,
    isShared: boolean,
    isAnacrusis: boolean,
    arcEnd: number,
    arcFilEnd: number
  ) => {
    if (segEnd - segStart <= ANG_EPS) return;
    const isTail = Math.abs(segEnd - arcEnd) < ANG_EPS;
    out.push({
      voice,
      isShared,
      isAnacrusis,
      radius: isShared ? sharedRadius : tRad,
      lineWidth: (isShared ? SHARED_RIBBON_WIDTH_FACTOR : SOLO_RIBBON_WIDTH_FACTOR) * dScale,
      filWidth: (isShared ? 0.9 : 1.5) * dScale,
      filOffset: (isShared ? 2.0 : 4.0) * dScale,
      thetaStart: segStart,
      thetaEnd: segEnd,
      thetaFilEnd: Math.max(segStart, Math.min(segEnd, arcFilEnd)),
      applyEndTaper: isTail,
    });
  };

  for (let i = 0; i < blocks.length; i++) {
    const b = blocks[i];
    if (b.endIndex <= b.startIndex) continue;
    const arc = computeVoiceBlockArc(b, stepAngles, stepCount);
    const overlaps = collectMergedOverlaps(arc.thetaStart, arc.thetaEnd, otherArcs);
    if (overlaps.length === 0) {
      emitSeg(arc.thetaStart, arc.thetaEnd, false, Boolean(b.isAnacrusis), arc.thetaEnd, arc.thetaFilEnd);
      continue;
    }

    let cursor = arc.thetaStart;
    for (let k = 0; k < overlaps.length; k++) {
      const ov = overlaps[k];
      if (ov.start - cursor > ANG_EPS) {
        emitSeg(cursor, ov.start, false, Boolean(b.isAnacrusis), arc.thetaEnd, arc.thetaFilEnd);
      }
      emitSeg(ov.start, ov.end, true, Boolean(b.isAnacrusis), arc.thetaEnd, arc.thetaFilEnd);
      cursor = ov.end;
    }
    if (arc.thetaEnd - cursor > ANG_EPS) {
      emitSeg(cursor, arc.thetaEnd, false, Boolean(b.isAnacrusis), arc.thetaEnd, arc.thetaFilEnd);
    }
  }
}

export function buildToadaRibbonSegments(
  puxBlocks: readonly VoiceBlock[],
  coroBlocks: readonly VoiceBlock[],
  stepAngles: readonly number[],
  stepCount: number,
  tRad: number,
  dScale: number
): ToadaRibbonSegment[] {
  const out: ToadaRibbonSegment[] = [];
  if (stepCount <= 0 || stepAngles.length === 0) return out;

  const puxArcs: AngularInterval[] = [];
  for (let i = 0; i < puxBlocks.length; i++) {
    if (puxBlocks[i].endIndex > puxBlocks[i].startIndex) {
      const arc = computeVoiceBlockArc(puxBlocks[i], stepAngles, stepCount);
      puxArcs.push({ start: arc.thetaStart, end: arc.thetaEnd });
    }
  }

  const coroArcs: AngularInterval[] = [];
  for (let i = 0; i < coroBlocks.length; i++) {
    if (coroBlocks[i].endIndex > coroBlocks[i].startIndex) {
      const arc = computeVoiceBlockArc(coroBlocks[i], stepAngles, stepCount);
      coroArcs.push({ start: arc.thetaStart, end: arc.thetaEnd });
    }
  }

  pushSegmentedVoiceBlocks(out, 'puxador', puxBlocks, coroArcs, stepAngles, stepCount, tRad, dScale);
  pushSegmentedVoiceBlocks(out, 'coro', coroBlocks, puxArcs, stepAngles, stepCount, tRad, dScale);
  return out;
}

export function hasMatchingRibbonSegment(
  seg: ToadaRibbonSegment,
  otherSegments: readonly ToadaRibbonSegment[]
): boolean {
  for (let i = 0; i < otherSegments.length; i++) {
    const o = otherSegments[i];
    if (
      o.voice === seg.voice &&
      o.isShared === seg.isShared &&
      o.isAnacrusis === seg.isAnacrusis &&
      Math.abs(o.thetaStart - seg.thetaStart) < 1e-3 &&
      Math.abs(o.thetaEnd - seg.thetaEnd) < 1e-3
    ) {
      return true;
    }
  }
  return false;
}
