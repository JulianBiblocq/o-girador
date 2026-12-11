/**
 * Calcul pur de l'empreinte éditoriale depuis un cliché d'état (sans dépendance vers useSequencerStore).
 */

import { serializeEditorialTrack } from './editorialDirtySerializers';
import { useUnsavedChangesStore } from '../stores/useUnsavedChangesStore';

export interface EditorialDirtySnapshot {
  sequencer: Record<string, any>;
  audio?: Record<string, any>;
  transport?: Record<string, any>;
}

function sanitizeEditorialMetadata(rawMeta: Record<string, any> | undefined): Record<string, any> | null {
  if (!rawMeta || typeof rawMeta !== 'object') return null;
  const { savedCloudTranspositionSemitones: _ignored, ...rest } = rawMeta;
  return rest;
}

/**
 * Calcule une signature déterministe à partir d'un cliché d'état complet
 * (partition + mixage uniquement, zéro état volatil de lecture ou d'UI).
 */
export function computeEditorialDirtySignatureFromSnapshot(snapshot: EditorialDirtySnapshot): string {
  const s = snapshot.sequencer || {};
  const a = snapshot.audio || {};
  const t = snapshot.transport || {};
  const tracks = Array.isArray(s.tracks) ? s.tracks.map(serializeEditorialTrack) : [];

  return JSON.stringify({
    bpm: s.bpm,
    timeSig: s.timeSig,
    totalMeasures: s.totalMeasures,
    measureBpms: s.measureBpms,
    measureTimeSigs: s.measureTimeSigs,
    measureVols: s.measureVols,
    measureBpmTransitions: s.measureBpmTransitions,
    measureVolTransitions: s.measureVolTransitions,
    songSections: s.songSections,
    songMarkers: s.songMarkers,
    measureSignals: s.measureSignals,
    mestreSignals: s.mestreSignals,
    toadaConductorSlots: s.toadaConductorSlots,
    rodaTrackOrder: s.rodaTrackOrder,
    letras: s.letras,
    metadata: sanitizeEditorialMetadata(s.metadata),
    vocalTransposeSteps: s.vocalTransposeSteps ?? 0,
    isMasterVolumeBypassed: Boolean(s.isMasterVolumeBypassed),
    globalAutomationBypass: s.globalAutomationBypass,
    skinChorusAmount: s.skinChorusAmount ?? 0.75,
    rodaBreathingAmount: s.rodaBreathingAmount ?? 0.75,
    masterFX: s.masterFX,
    masterEffectsActive: s.masterEffectsActive,
    vocalPreset: a.vocalPreset || 'guide',
    globalSwing: t.globalSwing,
    tracks,
  });
}

/**
 * Pose ou réinitialise la référence éditoriale propre à partir d'un cliché fourni par l'appelant.
 */
export function markEditorialBaselineCleanFromSnapshot(
  sequencer: Record<string, any>,
  audio?: Record<string, any>,
  transport?: Record<string, any>
): void {
  const sig = computeEditorialDirtySignatureFromSnapshot({ sequencer, audio, transport });
  useUnsavedChangesStore.getState().setBaselineClean(sig);
}
