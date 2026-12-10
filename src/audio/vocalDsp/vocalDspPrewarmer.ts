/**
 * vocalDspPrewarmer.ts
 * Pré-chauffage proactif en arrière-plan (`src/workers/vocalDsp.worker.ts`) dès la fin de l'import
 * ou chargement d'une Toada, et dès que `currentBpm` ou `vocalTransposeSteps` change
 * (avec debounce de 80 ms pendant le glissement du curseur de BPM).
 * Filtre strictement les BPM cibles aux mesures assignées compatibles à <= 30 %
 * (ou `liveBpm` uniquement si non assigné et compatible à <= 30 %).
 */
import { instrumentsConfig } from '../../data';
import { useAudioStore } from '../../stores/useAudioStore';
import type { Pattern } from '../../types/pattern.types';
import {
  evaluateVocalTempoCompatibility,
  resolveEffectiveMeasureBpm,
} from '../../utils/vocal/vocalTempoCompatibility';
import {
  awaitPendingElasticVocalAssets,
  requestElasticVocalAssetAsync,
} from './elasticVocalAssetCache';
import { requestVocalPatternDspAsync } from './vocalPatternBufferCache';

let prewarmDebounceTimer: ReturnType<typeof setTimeout> | null = null;
let sequencerStateGetter: (() => any) | null = null;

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

function executeVocalDspPrewarm(overrideBpm?: number, overrideTranspositionSemitones?: number): void {
  try {
    const seqState = getSequencerStateSnapshot();
    if (!seqState) return;
    const audioState = useAudioStore.getState();
    const liveBpm = Number(overrideBpm ?? seqState.bpm ?? 88);
    const globalTranspose = Number(overrideTranspositionSemitones ?? seqState.vocalTransposeSteps ?? 0);
    const packFallbackBpm = seqState.metadata?.officialBpm ?? null;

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
        const trackTuningSt = Math.round((track.tuning ?? 0) * 12);
        const patTranspose = Number((pat as any).vocalTransposeSteps ?? globalTranspose) + trackTuningSt;

        const targetBpms = resolvePrewarmTargetBpmsForPattern(
          pat,
          liveBpm,
          seqState.measureBpms,
          packFallbackBpm
        );

        if (targetBpms.length > 0) {
          const deltaSemitones = Math.round(patTranspose - packTransposition);
          const anchors = pat.vocalSyllableAnchors ?? clip?.vocalSyllableAnchors;
          void requestElasticVocalAssetAsync(
            canonicalKey,
            baseBuffer,
            deltaSemitones,
            anchors,
            recordedBpm,
            isCoroTrack
          );
        }

        const shouldPrewarmLegacyBuffers = typeof AudioWorkletNode === 'undefined';
        if (shouldPrewarmLegacyBuffers) {
          for (const targetBpm of targetBpms) {
            void requestVocalPatternDspAsync(
              canonicalKey,
              baseBuffer,
              recordedBpm,
              targetBpm,
              patTranspose,
              packTransposition,
              {
                t1OffsetSec: clip?.t1OffsetSec,
                trimStartSec: clip?.trimStartSec,
                trimEndSec: clip?.trimEndSec,
              }
            );
          }
        }
      }
    }
  } catch (_) {}
}

export function prewarmProjectVocalDspBuffers(
  overrideBpm?: number,
  overrideTranspositionSemitones?: number,
  immediate: boolean = false
): void {
  if (prewarmDebounceTimer) {
    clearTimeout(prewarmDebounceTimer);
    prewarmDebounceTimer = null;
  }
  if (immediate || typeof window === 'undefined') {
    executeVocalDspPrewarm(overrideBpm, overrideTranspositionSemitones);
    return;
  }
  prewarmDebounceTimer = setTimeout(() => {
    prewarmDebounceTimer = null;
    executeVocalDspPrewarm(overrideBpm, overrideTranspositionSemitones);
  }, 80);
}

/**
 * Déclenche immédiatement le pré-calcul des assets élastiques actifs et attend leur disponibilité
 * de manière bornée avant `engine.start()` afin d'éliminer toute course à froid vers `Tone.Player`.
 */
export async function prewarmAndAwaitActiveElasticVocalAssets(timeoutMs = 1200): Promise<void> {
  executeVocalDspPrewarm();
  await awaitPendingElasticVocalAssets(timeoutMs);
}
