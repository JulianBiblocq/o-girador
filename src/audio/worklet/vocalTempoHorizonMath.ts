/**
 * vocalTempoHorizonMath.ts
 * Évaluation `O(1)` de la phase musicale `absBeats` et du `liveBpm` instantané
 * sur une table de segments d'horizon (`immediate`, `ramp`, `bezier` smoothstep `r²(3 - 2r)`),
 * avec ré-ancrage continu `C⁰` lors d'un changement live de BPM en pleine voyelle.
 * Module 100 % pur (zéro DOM, zéro Tone, zéro virtual:*).
 */
import type { VocalTempoCurveType, VocalTempoHorizonSegment } from './vocalPsolaWorkletTypes';

const CURVE_TABLE_STEPS = 32;

export interface CompiledVocalHorizonSegment extends VocalTempoHorizonSegment {
  timeFracs: Float64Array | null;
  bpms: Float32Array | null;
}

export interface HorizonMeasureInput {
  seqId?: number;
  measureIdx: number;
  startFrame: number;
  endFrame?: number;
  beatsSpan: number;
  startBpm: number;
  endBpm: number;
  curve: VocalTempoCurveType;
}

export interface TempoHorizonEvalOut {
  absBeats: number;
  liveBpm: number;
}

function shapeCurveRatio(r: number, curve: VocalTempoCurveType): number {
  const clamped = r < 0 ? 0 : r > 1 ? 1 : r;
  return curve === 'bezier' ? clamped * clamped * (3 - 2 * clamped) : clamped;
}

/**
 * Compile un tableau de segments bruts en segments prêts pour une évaluation sans allocation.
 */
export function compileTempoHorizonSegments(
  segments: readonly VocalTempoHorizonSegment[]
): CompiledVocalHorizonSegment[] {
  const out: CompiledVocalHorizonSegment[] = [];
  for (let i = 0; i < segments.length; i++) {
    const seg = segments[i];
    const isFlat = seg.curve === 'immediate' || Math.abs(seg.endBpm - seg.startBpm) < 0.05;
    if (isFlat) {
      out.push({ ...seg, timeFracs: null, bpms: null });
      continue;
    }

    const r0 = Math.max(0, Math.min(1, seg.curveStartRatio ?? 0));
    const timeFracs = new Float64Array(CURVE_TABLE_STEPS + 1);
    const bpms = new Float32Array(CURVE_TABLE_STEPS + 1);
    let totalDur = 0;
    timeFracs[0] = 0;

    for (let j = 0; j < CURVE_TABLE_STEPS; j++) {
      const rMid = r0 + (1 - r0) * ((j + 0.5) / CURVE_TABLE_STEPS);
      const srMid = shapeCurveRatio(rMid, seg.curve);
      const bMid = Math.max(1, seg.startBpm + (seg.endBpm - seg.startBpm) * srMid);
      totalDur += ((seg.beatsSpan / CURVE_TABLE_STEPS) * 60) / bMid;
      timeFracs[j + 1] = totalDur;
    }

    const norm = totalDur > 0 ? 1 / totalDur : 1;
    for (let j = 0; j <= CURVE_TABLE_STEPS; j++) {
      timeFracs[j] *= norm;
      const rNode = r0 + (1 - r0) * (j / CURVE_TABLE_STEPS);
      const srNode = shapeCurveRatio(rNode, seg.curve);
      bpms[j] = Math.max(1, seg.startBpm + (seg.endBpm - seg.startBpm) * srNode);
    }

    out.push({ ...seg, timeFracs, bpms });
  }
  return out;
}

/**
 * Évalue `(absBeats, liveBpm)` à un instant exact `frame` sans aucune allocation mémoire.
 */
export function evaluateTempoHorizonInto(
  segments: readonly CompiledVocalHorizonSegment[],
  frame: number,
  sampleRate: number,
  out: TempoHorizonEvalOut
): void {
  const sr = sampleRate > 0 ? sampleRate : 48000;
  if (segments.length === 0) {
    out.absBeats = (frame / sr) * (100 / 60);
    out.liveBpm = 100;
    return;
  }

  const first = segments[0];
  if (frame <= first.startFrame) {
    const dt = (frame - first.startFrame) / sr;
    const b0 = first.bpms ? first.bpms[0] : first.startBpm;
    out.absBeats = first.startAbsBeats + (dt * b0) / 60;
    out.liveBpm = b0;
    return;
  }

  let seg = segments[segments.length - 1];
  for (let i = 0; i < segments.length; i++) {
    if (frame <= segments[i].endFrame) {
      seg = segments[i];
      break;
    }
  }

  if (frame >= seg.endFrame) {
    const dt = (frame - seg.endFrame) / sr;
    const bEnd = seg.bpms ? seg.bpms[CURVE_TABLE_STEPS] : seg.startBpm;
    out.absBeats = seg.startAbsBeats + seg.beatsSpan + (dt * bEnd) / 60;
    out.liveBpm = bEnd;
    return;
  }

  const spanFrames = Math.max(1, seg.endFrame - seg.startFrame);
  const tFrac = Math.max(0, Math.min(1, (frame - seg.startFrame) / spanFrames));
  if (!seg.timeFracs || !seg.bpms) {
    out.absBeats = seg.startAbsBeats + tFrac * seg.beatsSpan;
    out.liveBpm = seg.startBpm;
    return;
  }

  let lo = 0;
  let hi = CURVE_TABLE_STEPS;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1;
    if (seg.timeFracs[mid] <= tFrac) lo = mid;
    else hi = mid;
  }
  const t0 = seg.timeFracs[lo];
  const t1 = seg.timeFracs[lo + 1];
  const localFrac = Math.max(0, Math.min(1, (tFrac - t0) / Math.max(1e-9, t1 - t0)));
  const beatFrac = (lo + localFrac) / CURVE_TABLE_STEPS;
  out.absBeats = seg.startAbsBeats + beatFrac * seg.beatsSpan;
  out.liveBpm = seg.bpms[lo] + (seg.bpms[lo + 1] - seg.bpms[lo]) * localFrac;
}

/**
 * Évalue `(absBeats, liveBpm)` à un instant exact `frame` (sample-accurate).
 */
export function evaluateTempoHorizonAtFrame(
  segments: readonly CompiledVocalHorizonSegment[],
  frame: number,
  sampleRate: number
): TempoHorizonEvalOut {
  const out: TempoHorizonEvalOut = { absBeats: 0, liveBpm: 100 };
  evaluateTempoHorizonInto(segments, frame, sampleRate, out);
  return out;
}

/**
 * Calcule la durée exacte en secondes d'un segment d'horizon (cohérente avec la table compilée).
 */
export function computeHorizonSegmentDurationSec(
  beatsSpan: number,
  startBpm: number,
  endBpm: number,
  curve: VocalTempoCurveType,
  curveStartRatio = 0
): number {
  const safeBeats = Math.max(0, beatsSpan);
  if (safeBeats === 0) return 0;
  const safeB0 = Math.max(1, startBpm);
  const safeB1 = Math.max(1, endBpm);
  if (curve === 'immediate' || Math.abs(safeB1 - safeB0) < 0.05) {
    return (safeBeats * 60) / safeB0;
  }
  const r0 = Math.max(0, Math.min(1, curveStartRatio));
  let total = 0;
  for (let j = 0; j < CURVE_TABLE_STEPS; j++) {
    const rMid = r0 + (1 - r0) * ((j + 0.5) / CURVE_TABLE_STEPS);
    const srMid = shapeCurveRatio(rMid, curve);
    const bMid = Math.max(1, safeB0 + (safeB1 - safeB0) * srMid);
    total += ((safeBeats / CURVE_TABLE_STEPS) * 60) / bMid;
  }
  return total;
}

/**
 * Construit une chaîne de segments soudés à l'échantillon près à partir de mesures ordonnées.
 */
export function buildWeldedHorizonSegmentsFromMeasures(
  measures: readonly HorizonMeasureInput[],
  initialAbsBeats: number,
  sampleRate: number
): VocalTempoHorizonSegment[] {
  const sr = sampleRate > 0 ? sampleRate : 48000;
  const out: VocalTempoHorizonSegment[] = [];
  let absBeats = initialAbsBeats;
  let nextStartFrame = measures[0]?.startFrame ?? 0;

  for (let i = 0; i < measures.length; i++) {
    const m = measures[i];
    const startFrame = i === 0 ? m.startFrame : nextStartFrame;
    const hasExactEnd = m.endFrame !== undefined && m.endFrame > startFrame;
    const endFrame = hasExactEnd
      ? m.endFrame!
      : startFrame + Math.max(1, Math.round(computeHorizonSegmentDurationSec(m.beatsSpan, m.startBpm, m.endBpm, m.curve, 0) * sr));
    out.push({
      startFrame,
      endFrame,
      startAbsBeats: absBeats,
      beatsSpan: m.beatsSpan,
      startBpm: m.startBpm,
      endBpm: m.endBpm,
      curve: m.curve,
      curveStartRatio: 0,
      measureIdx: m.measureIdx,
      seqId: m.seqId,
    });
    absBeats += m.beatsSpan;
    nextStartFrame = endFrame;
  }
  return out;
}

/**
 * Ré-ancre l'horizon à `nowFrame` lors d'un changement live de BPM en préservant
 * la continuité exacte `C⁰` sur `absBeats` et en soudant le reliquat de la mesure courante.
 */
export function reanchorHorizonSegmentsAtFrame(params: {
  previousSegments: readonly CompiledVocalHorizonSegment[];
  nowFrame: number;
  sampleRate: number;
  remainingMeasureInput: Omit<HorizonMeasureInput, 'startFrame'> & { curveStartRatio: number };
  followingMeasures: readonly Omit<HorizonMeasureInput, 'startFrame'>[];
}): VocalTempoHorizonSegment[] {
  const { previousSegments, nowFrame, sampleRate, remainingMeasureInput, followingMeasures } = params;
  const sr = sampleRate > 0 ? sampleRate : 48000;
  const { absBeats: anchorBeats } = evaluateTempoHorizonAtFrame(previousSegments, nowFrame, sr);

  const keptPast: VocalTempoHorizonSegment[] = [];
  for (let i = 0; i < previousSegments.length; i++) {
    const seg = previousSegments[i];
    if (seg.startFrame >= nowFrame) break;
    if (seg.endFrame <= nowFrame) {
      keptPast.push({
        startFrame: seg.startFrame,
        endFrame: seg.endFrame,
        startAbsBeats: seg.startAbsBeats,
        beatsSpan: seg.beatsSpan,
        startBpm: seg.startBpm,
        endBpm: seg.endBpm,
        curve: seg.curve,
        curveStartRatio: seg.curveStartRatio,
        isMidMeasureSplit: seg.isMidMeasureSplit,
        measureIdx: seg.measureIdx,
        seqId: seg.seqId,
      });
    } else {
      const spanAtNow = anchorBeats - seg.startAbsBeats;
      keptPast.push({
        startFrame: seg.startFrame,
        endFrame: nowFrame,
        startAbsBeats: seg.startAbsBeats,
        beatsSpan: Math.max(0, spanAtNow),
        startBpm: seg.startBpm,
        endBpm: seg.endBpm,
        curve: seg.curve,
        curveStartRatio: seg.curveStartRatio,
        isMidMeasureSplit: seg.isMidMeasureSplit,
        measureIdx: seg.measureIdx,
        seqId: seg.seqId,
      });
      break;
    }
  }

  const curDurSec = computeHorizonSegmentDurationSec(
    remainingMeasureInput.beatsSpan,
    remainingMeasureInput.startBpm,
    remainingMeasureInput.endBpm,
    remainingMeasureInput.curve,
    remainingMeasureInput.curveStartRatio
  );
  const curEndFrame = nowFrame + Math.max(1, Math.round(curDurSec * sr));
  const future: VocalTempoHorizonSegment[] = [
    {
      startFrame: nowFrame,
      endFrame: curEndFrame,
      startAbsBeats: anchorBeats,
      beatsSpan: remainingMeasureInput.beatsSpan,
      startBpm: remainingMeasureInput.startBpm,
      endBpm: remainingMeasureInput.endBpm,
      curve: remainingMeasureInput.curve,
      curveStartRatio: remainingMeasureInput.curveStartRatio,
      isMidMeasureSplit: true,
      measureIdx: remainingMeasureInput.measureIdx,
      seqId: remainingMeasureInput.seqId,
    },
  ];

  if (followingMeasures.length > 0) {
    const weldedTail = buildWeldedHorizonSegmentsFromMeasures(
      followingMeasures.map((m, idx) => ({ ...m, startFrame: idx === 0 ? curEndFrame : 0 })),
      anchorBeats + remainingMeasureInput.beatsSpan,
      sr
    );
    future.push(...weldedTail);
  }

  return [...keptPast.slice(-4), ...future];
}
