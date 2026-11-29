/**
 * aoVivoCurveSampler.ts — Compilateur et évaluateur analytique pur (`O(1)` sans GC ni `el.animate()`, < 130 L).
 * Compile `Keyframe[]` une seule fois par mesure et échantillonne `(transform, opacity)` à tout instant `u ∈ [0, 1]`.
 */

export type BezierTuple = [number, number, number, number];

export interface CompiledCurve {
  offsets: Float64Array;
  easings: Array<BezierTuple | null>;
  rawTransforms: string[];
  partsList: string[][];
  numsList: Float64Array[];
  sameTemplate: boolean[];
  opacities: Float64Array;
  hasOpacity: boolean;
}

const EASE_OUT: BezierTuple = [0, 0, 0.58, 1];
const EASE_IN: BezierTuple = [0.42, 0, 1, 1];
const EASE_IN_OUT: BezierTuple = [0.42, 0, 0.58, 1];
const EASE_STD: BezierTuple = [0.25, 0.1, 0.25, 1];
const TOKEN_RE = /([a-zA-Z]+\d*\()|([-+]?(?:\d+\.?\d*|\.\d+))/g;
const SCALE1_RE = /\bscale\(\s*([-+]?(?:\d+\.?\d*|\.\d+))\s*\)/g;

export function parseEasingBezier(easing?: string): BezierTuple | null {
  if (!easing || easing === 'linear') return null;
  if (easing === 'ease-out') return EASE_OUT;
  if (easing === 'ease-in') return EASE_IN;
  if (easing === 'ease-in-out') return EASE_IN_OUT;
  if (easing === 'ease') return EASE_STD;
  if (easing.startsWith('cubic-bezier(')) {
    const inner = easing.slice(13, -1).split(',');
    if (inner.length === 4) {
      const a = +inner[0], b = +inner[1], c = +inner[2], d = +inner[3];
      if (Number.isFinite(a + b + c + d)) return [a, b, c, d];
    }
  }
  return null;
}

export function evalCubicBezier(p: BezierTuple | null, x: number): number {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  if (!p) return x;
  const cx = 3 * p[0], bx = 3 * (p[2] - p[0]) - cx, ax = 1 - cx - bx;
  const cy = 3 * p[1], by = 3 * (p[3] - p[1]) - cy, ay = 1 - cy - by;
  let t = x;
  for (let i = 0; i < 5; i++) {
    const err = ((ax * t + bx) * t + cx) * t - x;
    if (Math.abs(err) < 1e-5) break;
    const slope = (3 * ax * t + 2 * bx) * t + cx;
    if (Math.abs(slope) < 1e-6) break;
    t = Math.max(0, Math.min(1, t - err / slope));
  }
  return ((ay * t + by) * t + cy) * t;
}

function parseTransformTemplate(raw: string): { parts: string[]; nums: Float64Array; key: string } {
  const norm = raw.replace(SCALE1_RE, 'scale($1, $1)');
  const parts: string[] = [];
  const nums: number[] = [];
  let cursor = 0;
  TOKEN_RE.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = TOKEN_RE.exec(norm)) !== null) {
    if (m[2] !== undefined) {
      parts.push(norm.slice(cursor, m.index));
      nums.push(Number(m[2]));
      cursor = m.index + m[0].length;
    }
  }
  parts.push(norm.slice(cursor));
  return { parts, nums: new Float64Array(nums), key: parts.join('#') };
}

export function compileKeyframesToCurve(frames: Keyframe[], defaultEasing?: string): CompiledCurve {
  const n = Math.max(1, frames.length);
  const offsets = new Float64Array(n);
  const easings: Array<BezierTuple | null> = new Array(n);
  const rawTransforms: string[] = new Array(n);
  const partsList: string[][] = new Array(n);
  const numsList: Float64Array[] = new Array(n);
  const keys: string[] = new Array(n);
  const opacities = new Float64Array(n);
  let hasOpacity = false;

  for (let i = 0; i < n; i++) {
    const f = frames[i] || {};
    offsets[i] = typeof f.offset === 'number' ? f.offset : (n === 1 ? 1 : i / (n - 1));
    easings[i] = parseEasingBezier(f.easing || defaultEasing);
    const rawTr = typeof f.transform === 'string' ? f.transform : '';
    rawTransforms[i] = rawTr;
    const parsed = parseTransformTemplate(rawTr);
    partsList[i] = parsed.parts;
    numsList[i] = parsed.nums;
    keys[i] = parsed.key;
    if (f.opacity !== undefined && f.opacity !== null) {
      hasOpacity = true;
      opacities[i] = Number(f.opacity);
    } else opacities[i] = 1;
  }
  const sameTemplate = new Array<boolean>(Math.max(0, n - 1));
  for (let i = 0; i < n - 1; i++) sameTemplate[i] = keys[i] === keys[i + 1] && numsList[i].length === numsList[i + 1].length;
  return { offsets, easings, rawTransforms, partsList, numsList, sameTemplate, opacities, hasOpacity };
}

function interpolateTemplate(parts: string[], a: Float64Array, b: Float64Array, k: number): string {
  let out = parts[0];
  for (let j = 0; j < a.length; j++) out += Math.round((a[j] + (b[j] - a[j]) * k) * 100) * 0.01 + parts[j + 1];
  return out;
}

export function sampleCompiledCurve(curve: CompiledCurve, u: number): { transform: string; opacity: string | null } {
  const n = curve.offsets.length;
  if (n === 1 || u >= 1) return { transform: curve.rawTransforms[n - 1], opacity: curve.hasOpacity ? String(+curve.opacities[n - 1].toFixed(3)) : null };
  if (u <= 0) return { transform: curve.rawTransforms[0], opacity: curve.hasOpacity ? String(+curve.opacities[0].toFixed(3)) : null };
  let seg = 0;
  for (let i = 0; i < n - 1; i++) { if (u <= curve.offsets[i + 1] + 1e-6) { seg = i; break; } }
  const o0 = curve.offsets[seg], o1 = curve.offsets[seg + 1], span = o1 - o0;
  if (Math.abs(u - o0) < 1e-4) return { transform: curve.rawTransforms[seg], opacity: curve.hasOpacity ? String(+curve.opacities[seg].toFixed(3)) : null };
  if (Math.abs(u - o1) < 1e-4 || span <= 1e-6) return { transform: curve.rawTransforms[seg + 1], opacity: curve.hasOpacity ? String(+curve.opacities[seg + 1].toFixed(3)) : null };
  const k = evalCubicBezier(curve.easings[seg], (u - o0) / span);
  const transform = curve.sameTemplate[seg]
    ? interpolateTemplate(curve.partsList[seg], curve.numsList[seg], curve.numsList[seg + 1], k)
    : (k < 0.5 ? curve.rawTransforms[seg] : curve.rawTransforms[seg + 1]);
  const opacity = curve.hasOpacity ? String(+(curve.opacities[seg] + (curve.opacities[seg + 1] - curve.opacities[seg]) * k).toFixed(3)) : null;
  return { transform, opacity };
}
