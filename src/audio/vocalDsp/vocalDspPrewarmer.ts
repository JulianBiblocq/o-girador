/**
 * vocalDspPrewarmer.ts
 * Pré-chauffage proactif en arrière-plan (`src/workers/vocalDsp.worker.ts`) dès la fin de l'import
 * ou chargement d'une Toada, et dès que `currentBpm` ou `vocalTransposeSteps` change :
 * - Debounce 180 ms + annulation immédiate de génération (`advanceElasticVocalGeneration`) sur changement de ton.
 * - Tri par priorité plaçant en tête les motifs assignés à `M, M+1, M+2` (ou le motif Solo).
 * - Filtre strictement les BPM cibles aux mesures assignées compatibles à <= 30 %
 *   (ou `liveBpm` uniquement si non assigné et compatible à <= 30 %).
 */
import { instrumentsConfig } from '../../data';
import { useAudioStore } from '../../stores/useAudioStore';
import type { Pattern } from '../../types/pattern.types';
import {
  evaluateVocalTempoCompatibility,
  resolveEffectiveMeasureBpm,
} from '../../utils/vocal/vocalTempoCompatibility';
import {
  advanceElasticVocalGeneration,
  awaitPendingElasticVocalAssets,
  buildElasticVocalAssetKey,
  getCurrentElasticVocalGeneration,
  requestElasticVocalAssetAsync,
} from './elasticVocalAssetCache';
import { requestVocalPatternDspAsync } from './vocalPatternBufferCache';

const PREWARM_DEBOUNCE_MS = 180;

let prewarmDebounceTimer: ReturnType<typeof setTimeout> | null = null;
let sequencerStateGetter: (() => any) | null = null;
let lastPrewarmTransposeSteps: number | null = null;

export function registerVocalDspSequencerStoreGetter(getter: () => any): void {
  sequencerStateGetter = getter;
}

function getSequencerStateSnapshot(): any {
  if (sequencerStateGetter) return sequencerStateGetter();
  if (typeof window !== 'undefined' && (window as any).useSequencerStore?.getState) {
    return (window as any).useSequencerStore.getState();
  }
  return null;
}

/**
 * Résout les BPM cibles à pré-chauffer dans le Worker DSP pour un pattern vocal :
 * - Assigné sur au moins une mesure : uniquement les BPM de ces mesures compatibles à <= 30 %.
 * - Non assigné (banque Toada) : uniquement `liveBpm` s'il est compatible à <= 30 %.
 */
export function resolvePrewarmTargetBpmsForPattern(
  pat: Pattern,
  liveBpm: number,
  measureBpms?: readonly number[] | null,
  packFallbackBpm?: number | null
): number[] {
  const targetBpms = new Set<number>();
  let hasAnyAssignment = false;

  if (Array.isArray(pat.measureAssignments)) {
    for (let mIdx = 0; mIdx < pat.measureAssignments.length; mIdx++) {
      if (!pat.measureAssignments[mIdx]) continue;
      hasAnyAssignment = true;
      const effBpm = resolveEffectiveMeasureBpm(mIdx, measureBpms, liveBpm);
      if (evaluateVocalTempoCompatibility(pat, effBpm, packFallbackBpm).isCompatible) {
        targetBpms.add(Math.round(effBpm));
      }
    }
  }

  if (!hasAnyAssignment) {
    const safeLive = Number.isFinite(liveBpm) && liveBpm > 0 ? liveBpm : 88;
    if (evaluateVocalTempoCompatibility(pat, safeLive, packFallbackBpm).isCompatible) {
      targetBpms.add(Math.round(safeLive));
    }
  }

  return Array.from(targetBpms);
}

export interface PrewarmPriorityOptions {
  startMeasureIdx?: number | null;
  soloPatternPlayId?: number | null;
}

interface PrewarmTaskCandidate {
  canonicalKey: string;
  assetKey: string;
  baseBuffer: AudioBuffer;
  recordedBpm: number;
  patTranspose: number;
  packTransposition: number;
  deltaSemitones: number;
  anchors: any;
  isCoroTrack: boolean;
  targetBpms: number[];
  clip: any;
  priority: number;
  isImmediateStartup: boolean;
}

function computePatternPrewarmPriority(
  pat: Pattern,
  anchorMeasure: number,
  totalMeasures: number,
  soloPatternPlayId: number | null
): { priority: number; isImmediateStartup: boolean } {
  if (soloPatternPlayId !== null && String(pat.id) === String(soloPatternPlayId)) {
    return { priority: 0, isImmediateStartup: true };
  }
  const assigns = pat.measureAssignments;
  if (!Array.isArray(assigns) || assigns.length === 0) {
    return { priority: 1000, isImmediateStartup: false };
  }
  const safeTotal = Math.max(1, totalMeasures, assigns.length);
  const m0 = ((anchorMeasure % safeTotal) + safeTotal) % safeTotal;
  const m1 = (m0 + 1) % safeTotal;
  const m2 = (m0 + 2) % safeTotal;

  if (assigns[m0]) return { priority: 0, isImmediateStartup: true };
  if (assigns[m1]) return { priority: 1, isImmediateStartup: true };
  if (assigns[m2]) return { priority: 2, isImmediateStartup: false };

  let bestDist = Infinity;
  for (let m = 0; m < assigns.length; m++) {
    if (!assigns[m]) continue;
    const dist = (m - m0 + safeTotal) % safeTotal;
    if (dist < bestDist) bestDist = dist;
  }
  return bestDist < Infinity
    ? { priority: 3 + bestDist, isImmediateStartup: false }
    : { priority: 1000, isImmediateStartup: false };
}

function resolveAnchorMeasure(seqState: any, options?: PrewarmPriorityOptions): number {
  if (options?.startMeasureIdx !== undefined && options?.startMeasureIdx !== null && Number.isFinite(options.startMeasureIdx)) {
    return Math.max(0, Math.floor(options.startMeasureIdx));
  }
  if (Number.isFinite(seqState?.currentMeasure) && seqState.currentMeasure >= 0) {
    return Math.floor(seqState.currentMeasure);
  }
  if (seqState?.isLoopRegionActive && Number.isFinite(seqState?.loopStartMeasure)) {
    return Math.max(0, Math.floor(seqState.loopStartMeasure));
  }
  return 0;
}

function executeVocalDspPrewarm(
  overrideBpm?: number,
  overrideTranspositionSemitones?: number,
  options?: PrewarmPriorityOptions
): string[] {
  const immediateStartupKeys: string[] = [];
  try {
    const seqState = getSequencerStateSnapshot();
    if (!seqState) return immediateStartupKeys;
    const audioState = useAudioStore.getState();
    const liveBpm = Number(overrideBpm ?? seqState.bpm ?? 88);
    const globalTranspose = Math.round(Number(overrideTranspositionSemitones ?? seqState.vocalTransposeSteps ?? 0));
    const packFallbackBpm = seqState.metadata?.officialBpm ?? null;
    const anchorMeasure = resolveAnchorMeasure(seqState, options);
    const totalMeasures = Math.max(1, Number(seqState.totalMeasures ?? seqState.measureBpms?.length ?? 1));
    const soloId = options?.soloPatternPlayId ?? null;

    if (lastPrewarmTransposeSteps !== null && lastPrewarmTransposeSteps !== globalTranspose) {
      advanceElasticVocalGeneration();
    }
    lastPrewarmTransposeSteps = globalTranspose;
    const generationId = getCurrentElasticVocalGeneration();

    const candidates: PrewarmTaskCandidate[] = [];
    for (const track of seqState.tracks || []) {
      const isCoroTrack = instrumentsConfig[track.instrumentIdx]?.id === 'coro';
      for (const pat of track.patterns || []) {
        if (!pat || (!pat.hasVocalAudio && !pat.vocalClip)) continue;
        const clip = pat.vocalClip;
        const patId = pat.id;
        const canonicalKey = `${track.id}_${patId}`;
        const baseBuffer =
          audioState.vocalBuffers[canonicalKey] ||
          audioState.vocalBuffers[patId] ||
          (clip?.id ? audioState.vocalBuffers[`${track.id}_${clip.id}`] || audioState.vocalBuffers[clip.id] : undefined);
        if (!baseBuffer) continue;

        const recordedBpm = Number(clip?.recordedBpm || clip?.sampleBpm || clip?.baseBpm || pat.vocalBaseBpm || liveBpm);
        const packTransposition = Number(pat.packTranspositionSemitones ?? clip?.packTranspositionSemitones ?? 0);
        const trackTuningSt = Math.round(track.tuning ?? 0);
        const patTranspose = Number((pat as any).vocalTransposeSteps ?? globalTranspose) + trackTuningSt;
        const targetBpms = resolvePrewarmTargetBpmsForPattern(
          pat,
          liveBpm,
          seqState.measureBpms,
          packFallbackBpm
        );
        if (targetBpms.length === 0) continue;

        const deltaSemitones = Math.round(patTranspose - packTransposition);
        const { priority, isImmediateStartup } = computePatternPrewarmPriority(pat, anchorMeasure, totalMeasures, soloId);
        const assetKey = buildElasticVocalAssetKey(canonicalKey, baseBuffer.sampleRate, deltaSemitones, isCoroTrack);
        candidates.push({
          canonicalKey,
          assetKey,
          baseBuffer,
          recordedBpm,
          patTranspose,
          packTransposition,
          deltaSemitones,
          anchors: pat.vocalSyllableAnchors ?? clip?.vocalSyllableAnchors,
          isCoroTrack,
          targetBpms,
          clip,
          priority,
          isImmediateStartup,
        });
      }
    }

    candidates.sort((a, b) => a.priority - b.priority);
    const shouldPrewarmLegacyBuffers = typeof AudioWorkletNode === 'undefined';

    for (const item of candidates) {
      if (item.isImmediateStartup) {
        immediateStartupKeys.push(item.assetKey);
      }
      void requestElasticVocalAssetAsync(
        item.canonicalKey,
        item.baseBuffer,
        item.deltaSemitones,
        item.anchors,
        item.recordedBpm,
        item.isCoroTrack,
        { priority: item.priority, generationId }
      );

      if (shouldPrewarmLegacyBuffers) {
        for (const targetBpm of item.targetBpms) {
          void requestVocalPatternDspAsync(
            item.canonicalKey,
            item.baseBuffer,
            item.recordedBpm,
            targetBpm,
            item.patTranspose,
            item.packTransposition,
            {
              t1OffsetSec: item.clip?.t1OffsetSec,
              trimStartSec: item.clip?.trimStartSec,
              trimEndSec: item.clip?.trimEndSec,
            }
          );
        }
      }
    }
  } catch (_) {}
  return immediateStartupKeys;
}

export function prewarmProjectVocalDspBuffers(
  overrideBpm?: number,
  overrideTranspositionSemitones?: number,
  immediate: boolean = false,
  options?: PrewarmPriorityOptions
): void {
  if (prewarmDebounceTimer) {
    clearTimeout(prewarmDebounceTimer);
    prewarmDebounceTimer = null;
  }

  // Annule sans attendre les jobs obsolètes dès qu'une nouvelle transposition est demandée
  if (overrideTranspositionSemitones !== undefined) {
    const nextTr = Math.round(Number(overrideTranspositionSemitones));
    if (lastPrewarmTransposeSteps !== null && lastPrewarmTransposeSteps !== nextTr) {
      advanceElasticVocalGeneration();
      lastPrewarmTransposeSteps = nextTr;
    }
  }

  if (immediate || typeof window === 'undefined') {
    executeVocalDspPrewarm(overrideBpm, overrideTranspositionSemitones, options);
    return;
  }
  prewarmDebounceTimer = setTimeout(() => {
    prewarmDebounceTimer = null;
    executeVocalDspPrewarm(overrideBpm, overrideTranspositionSemitones, options);
  }, PREWARM_DEBOUNCE_MS);
}

/**
 * Déclenche immédiatement le pré-calcul prioritaire des assets élastiques et attend de manière
 * bornée uniquement les motifs nécessaires au démarrage immédiat (`M_start` et `M_start + 1`).
 */
export async function prewarmAndAwaitActiveElasticVocalAssets(
  timeoutMs = 1500,
  options?: PrewarmPriorityOptions
): Promise<void> {
  const immediateKeys = executeVocalDspPrewarm(undefined, undefined, options);
  await awaitPendingElasticVocalAssets(timeoutMs, immediateKeys.length > 0 ? immediateKeys : undefined);
}
