/**
 * rodaStepsStateHash.ts — Empreinte FNV-1a 32-bit de l'état discret affiché sur `stepsCanvas` (< 95 L).
 * Garantit `Draws/f = 0` (`0.00 ms`) tant qu'aucun pas franchi par le balai ne diffère réellement.
 */
import { instrumentsConfig } from '../../data';
import { getEffectiveMuteState, isToadaBus } from '../../stores/useSequencerStore';
import { TrackGroup } from '../../types';
import { areStepValuesEqual, resolveSlaveStepOpacity, SlaveFocusContext } from '../../utils/slaveStepOpacityResolver';
import { resolvePatternForMeasure } from './measurePatternHelpers';
import { resolveDiscreteStepAtP, resolveTrackStepsForMeasure } from './rodaDiscreteStepState';
import { getCachedCandidateAnglesForSweep, resolveCachedTrackStepsForMeasure } from './rodaTrackFrameCache';

function fnvMixStr(h: number, str: string): number {
  let x = h >>> 0;
  for (let i = 0; i < str.length; i++) x = Math.imul(x ^ str.charCodeAt(i), 16777619) >>> 0;
  return x;
}

function encodeStepVal(v: any): string {
  if (!v || v === 0 || v === '0') return '0';
  return Array.isArray(v) ? `${v[0] ?? 0}/${v[1] ?? 0}` : String(v);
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
  let stepHash = 2166136261;

  for (let i = 0; i < rodaTracks.length; i++) {
    const track = rodaTracks[i], inst = instrumentsConfig[track.instrumentIdx];
    if (!inst) continue;
    const muted = soloId == null && getEffectiveMuteState(rawTracks, track.id) ? 1 : 0;
    if (isToadaBus(track) || inst.type === 'voice') {
      const pux = isToadaBus(track) ? rawTracks.find((t) => instrumentsConfig[t.instrumentIdx]?.id === 'puxador') : (inst.id !== 'coro' ? track : undefined);
      const coro = isToadaBus(track) ? rawTracks.find((t) => instrumentsConfig[t.instrumentIdx]?.id === 'coro') : (inst.id === 'coro' ? track : undefined);
      const pPat = resolvePatternForMeasure(pux, measureIdx, soloId), cPat = resolvePatternForMeasure(coro, measureIdx, soloId);
      const nP = resolvePatternForMeasure(pux, nextMeasureIdx, soloId), nC = resolvePatternForMeasure(coro, nextMeasureIdx, soloId);
      stepHash = fnvMixStr(stepHash, `|V:${track.id}:${muted}:${currTimeSig}:${pPat?.id ?? -1}:${cPat?.id ?? -1}:${nP?.id ?? -1}:${nC?.id ?? -1}:${pPat || cPat ? measureIdx : -1}`);
      continue;
    }

    const curr = resolveCachedTrackStepsForMeasure(0, track, rawTracks, measureIdx, soloId, currMap, measureTimeSigs, defaultTimeSig);
    const next = canSweepN ? resolveCachedTrackStepsForMeasure(1, track, rawTracks, nextMeasureIdx, soloId, nextMap, measureTimeSigs, defaultTimeSig) : curr;
    const prev = canSweepP && prevMeasureIdx !== null ? resolveTrackStepsForMeasure(track, rawTracks, prevMeasureIdx, soloId, prevMap, measureTimeSigs, defaultTimeSig) : curr;
    const cands = getCachedCandidateAnglesForSweep(track.id, curr.stepAngles, next.stepAngles, prev.stepAngles, isPlayheadActive, rodaSweepMode, canSweepN, canSweepP);
    stepHash = fnvMixStr(stepHash, `|R:${track.id}:${muted}:${cands.length}:`);

    for (let k = 0; k < cands.length; k++) {
      const sel = resolveDiscreteStepAtP({ p: cands[k].p, isPlayheadActive, playheadRatio, rodaSweepMode, measureIdx, nextMeasureIdx, prevMeasureIdx, hasPrevMeasure, hasNextMeasure, curr, next, prev });
      const rawV = sel.rawState;
      const canVary = Boolean((isPlayheadActive || currMap) && sel.pattern?.variations?.length && (soloId !== null || sel.pattern.measureAllowVariations?.[sel.ownerMeasureIdx] !== false));
      const isVar = canVary && !areStepValuesEqual(rawV, sel.baseState);
      const vMap = sel.ownerMeasureIdx === measureIdx ? currMap : (sel.ownerMeasureIdx === nextMeasureIdx ? nextMap : prevMap);
      const slvQ = !rawV || rawV === 0 || rawV === '0'
        ? 0
        : Math.round((isVar ? 1 : resolveSlaveStepOpacity({ track, allTracks: rawTracks, measureIdx: sel.ownerMeasureIdx, stepIdx: sel.stepIdx, ownStepVal: rawV, focusCtx, activeVariationsMap: vMap ?? undefined })) * 20);
      stepHash = fnvMixStr(stepHash, `${cands[k].p.toFixed(4)},${encodeStepVal(rawV)},${isVar ? 1 : 0},${slvQ};`);
    }
  }
  return stepHash >>> 0;
}
