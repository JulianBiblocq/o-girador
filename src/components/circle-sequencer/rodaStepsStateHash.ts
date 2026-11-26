/**
 * rodaStepsStateHash.ts — Empreinte FNV-1a 32-bit Zéro-Allocation de `stepsCanvas` (< 115 L).
 * - Court-circuit `O(1)` sans boucle ni allocation tant que `(measureIdx, quantizedSweepSlot)` est inchangé.
 * - Hachage entier pur (`fnvMixInt`, `0` chaîne `.toFixed` par pas -> `0` pression GC Nursery à 60/120 Hz).
 */
import { instrumentsConfig } from '../../data';
import { getEffectiveMuteState, isToadaBus } from '../../stores/useSequencerStore';
import { TrackGroup } from '../../types';
import { areStepValuesEqual, resolveSlaveStepOpacity, SlaveFocusContext } from '../../utils/slaveStepOpacityResolver';
import { resolvePatternForMeasure } from './measurePatternHelpers';
import { resolveDiscreteStepAtP, resolveTrackStepsForMeasure } from './rodaDiscreteStepState';
import { getCachedCandidateAnglesForSweep, resolveCachedTrackStepsForMeasure } from './rodaTrackFrameCache';

function fnvMixInt(h: number, v: number): number {
  return Math.imul((h ^ (v | 0)) >>> 0, 16777619) >>> 0;
}

function hashTokenChars(h: number, s: string): number {
  let x = h >>> 0;
  for (let i = 0; i < s.length; i++) x = Math.imul(x ^ s.charCodeAt(i), 16777619) >>> 0;
  return x;
}

function hashStepVal(h: number, v: any): number {
  if (!v || v === 0 || v === '0') return fnvMixInt(h, 48);
  if (Array.isArray(v)) {
    const a = hashStepVal(fnvMixInt(h, 91), v[0]);
    return hashStepVal(fnvMixInt(a, 47), v[1]);
  }
  return typeof v === 'number' ? fnvMixInt(h, v + 1000) : hashTokenChars(h, String(v));
}

export function computeQuantizedSweepKey(
  baseSig: string, isPlayheadActive: boolean, playheadRatio: number,
  rodaSweepMode: 'sweep6h' | 'fullMeasure', measureIdx: number, nextMeasureIdx: number, prevMeasureIdx: number | null,
  hasPrevMeasure: boolean, hasNextMeasure: boolean, canSweepN: boolean, canSweepP: boolean
): string {
  if (!isPlayheadActive || rodaSweepMode === 'fullMeasure' || (!canSweepN && !canSweepP)) {
    return `${baseSig}|FM:${measureIdx}`;
  }
  const r = ((playheadRatio % 1) + 1) % 1;
  const frontSlot = Math.floor(((r + 0.5) % 1) * 192);
  const half = r >= 0.5 ? (hasNextMeasure ? 2 : 0) : (hasPrevMeasure ? 1 : 0);
  return `${baseSig}|SW:${measureIdx}:${nextMeasureIdx}:${prevMeasureIdx ?? -1}:${half}:${frontSlot}`;
}

export function computeRodaDisplayedStepsHash(params: {
  rodaTracks: TrackGroup[]; rawTracks: TrackGroup[];
  isPlayheadActive: boolean; playheadRatio: number; rodaSweepMode: 'sweep6h' | 'fullMeasure';
  measureIdx: number; nextMeasureIdx: number; prevMeasureIdx: number | null;
  hasPrevMeasure: boolean; hasNextMeasure: boolean;
  canSweepN: boolean; canSweepP: boolean; currTimeSig: string; soloId: number | null;
  currMap: Record<number, any> | null | undefined;
  nextMap: Record<number, any> | null | undefined;
  prevMap: Record<number, any> | null | undefined;
  measureTimeSigs: Record<number, string> | undefined; defaultTimeSig: string | undefined;
  focusCtx: SlaveFocusContext;
}): number {
  const { rodaTracks, rawTracks, isPlayheadActive, playheadRatio, rodaSweepMode, measureIdx, nextMeasureIdx, prevMeasureIdx, hasPrevMeasure, hasNextMeasure, canSweepN, canSweepP, currTimeSig, soloId, currMap, nextMap, prevMap, measureTimeSigs, defaultTimeSig, focusCtx } = params;
  let h = 2166136261;

  for (let i = 0; i < rodaTracks.length; i++) {
    const track = rodaTracks[i], inst = instrumentsConfig[track.instrumentIdx];
    if (!inst) continue;
    const muted = soloId == null && getEffectiveMuteState(rawTracks, track.id) ? 1 : 0;
    h = fnvMixInt(fnvMixInt(h, track.id), muted);

    if (isToadaBus(track) || inst.type === 'voice') {
      const pux = isToadaBus(track) ? rawTracks.find((t) => instrumentsConfig[t.instrumentIdx]?.id === 'puxador') : (inst.id !== 'coro' ? track : undefined);
      const coro = isToadaBus(track) ? rawTracks.find((t) => instrumentsConfig[t.instrumentIdx]?.id === 'coro') : (inst.id === 'coro' ? track : undefined);
      const pPat = resolvePatternForMeasure(pux, measureIdx, soloId), cPat = resolvePatternForMeasure(coro, measureIdx, soloId);
      const nP = resolvePatternForMeasure(pux, nextMeasureIdx, soloId), nC = resolvePatternForMeasure(coro, nextMeasureIdx, soloId);
      h = hashTokenChars(h, currTimeSig);
      h = fnvMixInt(fnvMixInt(fnvMixInt(fnvMixInt(h, pPat?.id ?? -1), cPat?.id ?? -1), nP?.id ?? -1), nC?.id ?? -1);
      h = fnvMixInt(h, pPat || cPat ? measureIdx : -1);
      continue;
    }

    const curr = resolveCachedTrackStepsForMeasure(0, track, rawTracks, measureIdx, soloId, currMap, measureTimeSigs, defaultTimeSig);
    const next = canSweepN ? resolveCachedTrackStepsForMeasure(1, track, rawTracks, nextMeasureIdx, soloId, nextMap, measureTimeSigs, defaultTimeSig) : curr;
    const prev = canSweepP && prevMeasureIdx !== null ? resolveTrackStepsForMeasure(track, rawTracks, prevMeasureIdx, soloId, prevMap, measureTimeSigs, defaultTimeSig) : curr;
    const cands = getCachedCandidateAnglesForSweep(track.id, curr.stepAngles, next.stepAngles, prev.stepAngles, isPlayheadActive, rodaSweepMode, canSweepN, canSweepP);
    h = fnvMixInt(h, cands.length);

    for (let k = 0; k < cands.length; k++) {
      const sel = resolveDiscreteStepAtP({ p: cands[k].p, isPlayheadActive, playheadRatio, rodaSweepMode, measureIdx, nextMeasureIdx, prevMeasureIdx, hasPrevMeasure, hasNextMeasure, curr, next, prev });
      const rawV = sel.rawState;
      h = fnvMixInt(h, Math.round(cands[k].p * 10000));
      h = hashStepVal(h, rawV);
      if (rawV && rawV !== 0 && rawV !== '0') {
        const canVary = Boolean((isPlayheadActive || currMap) && sel.pattern?.variations?.length && (soloId !== null || sel.pattern.measureAllowVariations?.[sel.ownerMeasureIdx] !== false));
        const isVar = canVary && !areStepValuesEqual(rawV, sel.baseState);
        const vMap = sel.ownerMeasureIdx === measureIdx ? currMap : (sel.ownerMeasureIdx === nextMeasureIdx ? nextMap : prevMap);
        const slvQ = Math.round((isVar ? 1 : resolveSlaveStepOpacity({ track, allTracks: rawTracks, measureIdx: sel.ownerMeasureIdx, stepIdx: sel.stepIdx, ownStepVal: rawV, focusCtx, activeVariationsMap: vMap ?? undefined })) * 20);
        h = fnvMixInt(fnvMixInt(h, isVar ? 1 : 0), slvQ);
      }
    }
  }
  return h >>> 0;
}
