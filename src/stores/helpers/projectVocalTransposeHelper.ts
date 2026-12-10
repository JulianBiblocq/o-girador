/**
 * projectVocalTransposeHelper.ts
 * Source de vérité unique Modèle-1 non-destructive pour la transposition vocale globale :
 * - Clamping dynamique sur `resolveAllowedVocalTransposeBounds` (`±2 st` autour des prises `.wav`, `[-12, +12]` en MIDI pur).
 * - Aucune mutation destructive de `pattern.notes` : tous les rendus (Audio `.wav`, Synthé MIDI, Grille, Roda, Letra, Partition)
 *   projettent les notes depuis le même delta `vocalTransposeSteps - packTranspositionSemitones`.
 * - Enregistrement `pushUndoState()`, mise à jour `troupeKey` / `firstVocalNote` et pré-chauffage Worker DSP.
 */
import * as Tone from 'tone';
import type { SequencerStore } from '../types/sequencerStoreTypes';
import { computeTransposedTroupeKey } from '../../services/cloudToadas';
import { prewarmProjectVocalDspBuffers } from '../../audio/vocalDsp/vocalDspPrewarmer';
import {
  resolveAllowedVocalTransposeBounds,
  resolveFirstSungVocalNote,
} from '../../utils/vocal/vocalTransposeModel';

type SetFn = (partial: Partial<SequencerStore> | ((state: SequencerStore) => Partial<SequencerStore>)) => void;
type GetFn = () => SequencerStore;

export interface ApplyVocalTransposeOptions {
  silentRestore?: boolean;
  skipUndo?: boolean;
  previewNote?: boolean;
}

export function applyVocalTransposeStepsState(
  steps: number,
  set: SetFn,
  get: GetFn,
  options?: ApplyVocalTransposeOptions
): void {
  const state = get();
  const rawSteps = Math.round(Number(steps) || 0);
  const bounds = resolveAllowedVocalTransposeBounds(state.tracks, state.metadata);
  const nextSteps = options?.silentRestore
    ? Math.max(-12, Math.min(12, rawSteps))
    : Math.max(bounds.min, Math.min(bounds.max, rawSteps));

  const prevSteps = Math.round(Number(state.vocalTransposeSteps ?? 0));
  const meta = state.metadata;
  const troupeKey = meta?.sungKey ? computeTransposedTroupeKey(meta.sungKey, nextSteps) : meta?.troupeKey;
  const nextMetaDraft = meta
    ? { ...meta, vocalTransposeSteps: nextSteps, transpositionSemitones: nextSteps, troupeKey }
    : meta;
  const firstNoteInfo = resolveFirstSungVocalNote(state.tracks, nextSteps, nextMetaDraft);
  const nextMeta = nextMetaDraft
    ? { ...nextMetaDraft, firstVocalNote: firstNoteInfo?.projectedNote ?? nextMetaDraft.firstVocalNote }
    : nextMetaDraft;

  if (!options?.silentRestore && !options?.skipUndo && nextSteps !== prevSteps) {
    state.pushUndoState?.();
  }

  set({
    vocalTransposeSteps: nextSteps,
    metadata: nextMeta,
  });

  if (options?.silentRestore) return;
  prewarmProjectVocalDspBuffers(undefined, nextSteps);
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event('force-autosave'));
    if (options?.previewNote && firstNoteInfo?.projectedNote) {
      window.dispatchEvent(new CustomEvent('audio-preview-voice-note', { detail: firstNoteInfo.projectedNote }));
    }
  }
}

/**
 * Modèle-1 non-destructif : transposer depuis l'éditeur d'un motif ne mute plus `pattern.notes`
 * d'un seul motif, mais ajuste atomiquement `vocalTransposeSteps` pour tout le morceau (Puxador + Coro + `.wav`).
 */
export function applyTransposePatternNotesState(
  _trackId: number,
  _patternId: string | number,
  semitones: number,
  set: SetFn,
  get: GetFn
): void {
  if (!semitones) return;
  try {
    if (typeof window !== 'undefined' && Tone.context && Tone.context.state !== 'running') {
      Tone.start().catch(() => {});
    }
  } catch (_) {}
  const nextSteps = (get().vocalTransposeSteps ?? 0) + Math.round(semitones);
  applyVocalTransposeStepsState(nextSteps, set, get, { previewNote: true });
}
