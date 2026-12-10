/**
 * Conversion des pas percussifs / Apito (y compris pas scindés `[s0, s1]` et cycles soutenus
 * `B -> b -> / -> .` / `L -> l -> / -> .`) en intervalles quantifiables `QuantizableInterval[]`.
 */
import { resolvePercussionStrokeSpec } from './scoreNomenclature';
import type { QuantizableInterval } from './scoreRhythmQuantizer';
import { TICKS_TO_DIV, type ScoreStrokeSpec } from './scoreTypes';

const SUSTAIN_CONTINUATION = new Set(['b', 'l', '/']);
const EXPLICIT_STOP = new Set(['.', '0', '-']);

export function isEmptyPercussionCell(raw: unknown): boolean {
  if (raw === null || raw === undefined || raw === 0 || raw === '0' || raw === '') return true;
  if (Array.isArray(raw)) return raw.every((x) => isEmptyPercussionCell(x));
  return String(raw).trim() === '.';
}

function readSculptScalar(arr: any[] | undefined, idx: number, subIdx: number, fallback: number): number {
  const val = arr?.[idx];
  if (Array.isArray(val)) return Number(val[subIdx] ?? fallback);
  return typeof val === 'number' && Number.isFinite(val) ? val : fallback;
}

function isSustainHead(instId: string, sym: string): boolean {
  if (sym === 'B') return true;
  return instId === 'apito' && (sym === 'L' || sym === 'W');
}

function intervalFromSpec(
  id: string,
  startDiv: number,
  endDiv: number,
  spec: ScoreStrokeSpec,
  extra?: Partial<QuantizableInterval>
): QuantizableInterval {
  return {
    id,
    startDiv,
    endDiv,
    isRest: false,
    graceSlash: spec.graceSlash,
    displayStep: spec.displayStep,
    displayOctave: spec.displayOctave,
    svgNotehead: spec.svgNotehead,
    svgFilled: spec.svgFilled,
    xmlDisplayStep: spec.xmlDisplayStep,
    xmlDisplayOctave: spec.xmlDisplayOctave,
    xmlNotehead: spec.xmlNotehead,
    xmlFilled: spec.xmlFilled,
    cue: spec.cue,
    accent: spec.accent,
    stemDirection: spec.stemDirection,
    tremolo: spec.tremolo,
    timbalHand: spec.timbalHand,
    ...extra,
  };
}

export function buildPercussionIntervalsFromSteps(params: {
  steps: any[];
  volumes?: any[];
  instId: string;
  isLeftHanded: boolean;
  isPalmasFallback: boolean;
  stepTickMap: number[];
  maxTicks: number;
  measureIdx: number;
  incomingSustain?: ScoreStrokeSpec | null;
}): { intervals: QuantizableInterval[]; outgoingSustain: ScoreStrokeSpec | null } {
  const { steps, volumes, instId, isLeftHanded, isPalmasFallback, stepTickMap, maxTicks, measureIdx } = params;
  const capacityDiv = maxTicks * TICKS_TO_DIV;
  const intervals: QuantizableInterval[] = [];
  let activeSustain: QuantizableInterval | null = null;
  let sustainSpec = params.incomingSustain || null;

  if (sustainSpec && steps.length > 0) {
    const firstRaw = Array.isArray(steps[0]) ? String(steps[0][0] ?? '') : String(steps[0] ?? '');
    if (SUSTAIN_CONTINUATION.has(firstRaw.trim())) {
      activeSustain = intervalFromSpec(`m${measureIdx}-sus-in`, 0, 0, sustainSpec, { accent: false, tieStop: true });
    } else {
      sustainSpec = null;
    }
  }

  for (let s = 0; s < steps.length; s++) {
    const rawCell = steps[s];
    const startDiv = stepTickMap[s] * TICKS_TO_DIV;
    const nextDiv = (s < steps.length - 1 ? stepTickMap[s + 1] : maxTicks) * TICKS_TO_DIV;
    const stepDiv = Math.max(1, nextDiv - startDiv);
    const subTokens = Array.isArray(rawCell) ? rawCell : [rawCell];

    for (let sub = 0; sub < subTokens.length; sub++) {
      const sym = String(subTokens[sub] ?? '').trim();
      const subStart = subTokens.length > 1 ? startDiv + Math.round((stepDiv / subTokens.length) * sub) : startDiv;
      const subEnd = subTokens.length > 1
        ? (sub === subTokens.length - 1 ? nextDiv : startDiv + Math.round((stepDiv / subTokens.length) * (sub + 1)))
        : nextDiv;

      if (!sym || EXPLICIT_STOP.has(sym)) {
        if (activeSustain) {
          activeSustain.endDiv = subStart;
          if (sym === '.') activeSustain.wedge = activeSustain.wedge || 'stop';
          if (activeSustain.endDiv > activeSustain.startDiv) intervals.push(activeSustain);
          activeSustain = null;
          sustainSpec = null;
        }
        continue;
      }

      if (SUSTAIN_CONTINUATION.has(sym) && (activeSustain || sustainSpec)) {
        if (activeSustain) {
          activeSustain.endDiv = subStart;
          activeSustain.tieStart = true;
          if (activeSustain.endDiv > activeSustain.startDiv) intervals.push(activeSustain);
        }
        activeSustain = intervalFromSpec(`m${measureIdx}-s${s}-${sub}-sus`, subStart, subEnd, sustainSpec!, {
          accent: false,
          tieStop: true,
          wedge: sym === 'b' || sym === 'l' ? 'crescendo' : sym === '/' ? 'diminuendo' : undefined,
        });
        continue;
      }

      if (activeSustain) {
        activeSustain.endDiv = subStart;
        if (activeSustain.endDiv > activeSustain.startDiv) intervals.push(activeSustain);
        activeSustain = null;
        sustainSpec = null;
      }

      const vol = readSculptScalar(volumes, s, sub, 70);
      const spec = resolvePercussionStrokeSpec({ rawStroke: sym, instId, volume: vol, isLeftHanded, isPalmasFallback });

      if (isSustainHead(instId, sym)) {
        sustainSpec = spec;
        activeSustain = intervalFromSpec(`m${measureIdx}-s${s}-${sub}`, subStart, subEnd, spec);
        continue;
      }

      let endDiv = subEnd;
      if (subTokens.length === 1) {
        let look = s + 1;
        while (look < steps.length && isEmptyPercussionCell(steps[look])) look++;
        const nextHitDiv = look < steps.length ? stepTickMap[look] * TICKS_TO_DIV : capacityDiv;
        endDiv = spec.maxDurationDiv ? Math.min(nextHitDiv, subStart + spec.maxDurationDiv) : nextHitDiv;
      }

      intervals.push(intervalFromSpec(`m${measureIdx}-s${s}-${sub}`, subStart, endDiv, spec));
    }
  }

  let outgoingSustain: ScoreStrokeSpec | null = null;
  if (activeSustain) {
    activeSustain.endDiv = capacityDiv;
    activeSustain.tieStart = true;
    if (activeSustain.endDiv > activeSustain.startDiv) {
      intervals.push(activeSustain);
      outgoingSustain = sustainSpec;
    }
  }

  return { intervals, outgoingSustain };
}
