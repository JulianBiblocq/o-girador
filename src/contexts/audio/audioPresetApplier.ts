import { useSequencerStore } from '../../stores/useSequencerStore';
import { useTransportStore } from '../../stores/useTransportStore';
import { useAudioStore } from '../../stores/useAudioStore';
import { vocalEngineService } from '../../audio/vocalEngineService';
import { invalidateAudioParamsCache } from '../../hooks/useAudioSync';
import { clearFreeze } from '../../hooks/audio-sync/frozenPlaybackState';
import { CURRENT_AUDIO_SCALE_VERSION } from '../../utils/audioMath';
import { migrateAndSanitizePresetTracks } from './audioPresetTracksMigrator';
import { restorePresetVocalRecordings } from './audioPresetVocalRestorer';
import { restoreMasterFxFromPreset } from './audioMasterFxRestorer';
import { restorePresetLoopState } from './audioPresetLoopRestorer';
import { resolvePresetVocalTransposeSteps, restorePresetAutomationsAndVocal, restorePresetVigilancePoints } from './presetSerializationHelpers';
import { markAutosaveBaselineClean } from '../../hooks/app-audio/autosavePayloadBuilder';
import { markEditorialBaselineClean } from '../../utils/editorialDirtySignature';
import { resetActiveCloudPresetId, syncActiveCloudPresetId } from '../../utils/cloudPresetState';
import { normalizeAppliedMeasureArrays, resolveAppliedRodaOrder, syncAppliedTimelineAndSwing } from './audioPresetApplierHelpers';

export interface ApplyPresetOptions {
  cloudPresetId?: string | null;
  cloudPresetName?: string | null;
  syncCloudPointer?: boolean;
  fromAutosave?: boolean;
}

let activeApplyGeneration = 0;
let activeApplyInFlight = 0;

/** Réinitialise le compteur de génération (usage exclusif tests unitaires). */
export function resetApplyPresetGenerationForTests(): void {
  activeApplyGeneration = 0;
  activeApplyInFlight = 0;
}

export async function executeApplyPreset(
  rawPreset: any,
  sequencer: any,
  audioSync: any,
  setters: { setMasterEQ: (eq: any) => void; setMasterCompressor: (comp: any) => void; setMasterVol: (vol: number) => void; setMasterReverbVol: (vol: number) => void; setReverbDecay: (decay: number) => void; },
  options?: ApplyPresetOptions
): Promise<boolean> {
  const myGen = ++activeApplyGeneration;
  activeApplyInFlight += 1;
  audioSync.setIsLoading?.(true);

  try {
    const isAudioV2 = rawPreset?.audioScaleVersion === CURRENT_AUDIO_SCALE_VERSION;
    const p = rawPreset && typeof rawPreset === 'object' ? { ...rawPreset } : {};
    const targetTranspose = resolvePresetVocalTransposeSteps(p);
    const loadedMeasures = p.totalMeasures || 8;
    const loadedTracks = migrateAndSanitizePresetTracks(p, loadedMeasures, isAudioV2);
    loadedTracks.forEach((t) => { delete (t as any).radius; });

    await restorePresetVocalRecordings(loadedTracks);
    if (myGen !== activeApplyGeneration) return false;

    try { await vocalEngineService.rehydrateVocalBuffers(loadedTracks); } catch (err) { console.error('[VOCAL REHYDRATE] Error during applyPreset:', err); }
    if (myGen !== activeApplyGeneration) return false;

    // Bloc synchrone final atomique : aucune mutation de store n'a eu lieu avant ce point.
    const explicitCloudId = options?.syncCloudPointer
      ? (options.cloudPresetId ?? null)
      : (p.metadata?.morceauId ?? null);
    const fullMeta = {
      toada: p.metadata?.toada || '',
      nacao: p.metadata?.nacao || '',
      compositor: p.metadata?.compositor || '',
      ritmo: p.metadata?.ritmo || '',
      rhythmSignals: p.metadata?.rhythmSignals || [],
      ...(p.metadata || {}),
      morceauId: explicitCloudId || undefined,
      savedCloudTranspositionSemitones: targetTranspose,
    };

    clearFreeze();
    useTransportStore.getState().setIsPaused(false);
    vocalEngineService.disposeAllVocalPlayers();
    useSequencerStore.getState().resetFirstPassRegistry();
    sequencer.clearHistory();
    sequencer.setMetadata(fullMeta);
    useSequencerStore.getState().setMetadata(fullMeta);

    const finalRodaOrder = resolveAppliedRodaOrder(p.rodaTrackOrder, loadedTracks);
    const {
      defaultBpm,
      defaultTimeSig,
      loadedBpms,
      loadedTimeSigs,
      loadedBpmTransitions,
      loadedVols,
      loadedVolTransitions,
      loadedSections,
      loadedMarkers,
      loadedSignals,
      loadedMestreSignals,
    } = normalizeAppliedMeasureArrays(p, loadedMeasures);

    useSequencerStore.setState({
      rodaTrackOrder: finalRodaOrder, totalMeasures: loadedMeasures, bpm: defaultBpm, measureBpms: loadedBpms,
      vocalTransposeSteps: targetTranspose, tracksVersion: useSequencerStore.getState().tracksVersion + 1,
      isLetraActive: false,
      toadaConductorSlots: Array.isArray(p.toadaConductorSlots) ? JSON.parse(JSON.stringify(p.toadaConductorSlots)) : [],
    });
    useSequencerStore.getState().setTracks(loadedTracks);
    useSequencerStore.getState().setRodaTrackOrder(finalRodaOrder);
    useSequencerStore.getState().resetSpeedTrainerConfig();

    const hasRecordedVocal = Boolean(p.metadata?.toadaPackId) || loadedTracks.some((t) =>
      (t.instrumentIdx === 10 || t.instrumentIdx === 11) && t.patterns?.some((ptn: any) => Boolean(ptn.hasVocalAudio || ptn.vocalAudioUrl || ptn.vocalClip || ptn.vocalMode === 'micro' || ptn.vocalMode === 'recorded' || ptn.vocalMode === 'audio'))
    );
    if (hasRecordedVocal) useAudioStore.getState().setVocalMode('voice');

    sequencer.setTotalMeasures(loadedMeasures, true);
    sequencer.setBpmRaw(defaultBpm);
    sequencer.setTimeSig(defaultTimeSig);
    useSequencerStore.getState().setNominalPresetTempo(defaultBpm, loadedBpms);
    useSequencerStore.setState({ bpm: defaultBpm, measureBpms: loadedBpms });
    sequencer.setMeasureBpms(loadedBpms); sequencer.setMeasureTimeSigs(loadedTimeSigs);
    sequencer.setMeasureBpmTransitions(loadedBpmTransitions); sequencer.setMeasureVols(loadedVols); sequencer.setMeasureVolTransitions(loadedVolTransitions);

    const { loadedLoopMode, isLoopRegionActive, loadedIsLooping, loopStartMeasure, loopEndMeasure } = restorePresetLoopState(p, sequencer);

    useSequencerStore.setState({
      songSections: loadedSections, songMarkers: loadedMarkers, measureSignals: loadedSignals, mestreSignals: loadedMestreSignals,
      loopStartMeasure, loopEndMeasure, isLoopRegionActive, loopMode: loadedLoopMode, isLooping: loadedIsLooping,
      isLoopBypassed: false, isLoopExitRequested: false, currentLoopIteration: 1, pendingLoopRange: null,
      currentMeasure: 0, currentExpandedMeasureIdx: 0,
      isMasterVolumeBypassed: Boolean(p.isMasterVolumeBypassed),
      globalAutomationBypass: p.globalAutomationBypass || { all: false, volume: false, pan: false, reverb: false },
      vocalTransposeSteps: targetTranspose,
    });
    if (p.letras !== undefined) {
      useSequencerStore.getState().setLetras(p.letras);
      sequencer.setLetras(p.letras);
    }
    sequencer.setSongSections(loadedSections); sequencer.setSongMarkers(loadedMarkers); sequencer.setMeasureSignals(loadedSignals);
    if (sequencer.songSectionsRef) sequencer.songSectionsRef.current = loadedSections;
    if (sequencer.songMarkersRef) sequencer.songMarkersRef.current = loadedMarkers;
    if (sequencer.measureSignalsRef) sequencer.measureSignalsRef.current = loadedSignals;
    if ((p as any).speakerProfile !== undefined) delete (p as any).speakerProfile;
    restoreMasterFxFromPreset(p, setters.setMasterEQ, setters.setMasterCompressor, setters.setMasterVol, setters.setMasterReverbVol, setters.setReverbDecay);
    syncAppliedTimelineAndSwing({
      p,
      isPlaying: Boolean(useSequencerStore.getState().isPlaying || useTransportStore.getState().isPlaying),
      loadedMeasures,
      defaultBpm,
      loadedTimeSigs,
      loadedBpms,
      loadedBpmTransitions,
      loadedTracks,
      audioSync,
    });

    sequencer.totalMeasuresRef.current = loadedMeasures; sequencer.measureBpmsRef.current = loadedBpms;
    sequencer.measureTimeSigsRef.current = loadedTimeSigs; sequencer.measureBpmTransitionsRef.current = loadedBpmTransitions;
    sequencer.measureVolsRef.current = loadedVols; sequencer.measureVolTransitionsRef.current = loadedVolTransitions;
    if (p.metadata?.preRollSettings || p.preRollSettings) {
      useTransportStore.getState().setPreRollSettings(p.metadata?.preRollSettings || p.preRollSettings);
    }

    const targetVocalPreset = p.vocalPreset || p.metadata?.vocalPreset;
    if (targetVocalPreset) useAudioStore.getState().setVocalPreset(targetVocalPreset as any);

    restorePresetAutomationsAndVocal(p);
    restorePresetVigilancePoints(p);

    if (options?.syncCloudPointer) {
      if (explicitCloudId) {
        syncActiveCloudPresetId({
          morceauId: explicitCloudId,
          metadataToada: fullMeta.toada,
          targetDocName: options.cloudPresetName ?? null,
          fromAutosave: options.fromAutosave,
        });
      } else {
        resetActiveCloudPresetId();
      }
    }

    sequencer.measureCountRef.current = 0; sequencer.tracksRef.current = loadedTracks;
    invalidateAudioParamsCache(); markAutosaveBaselineClean(); markEditorialBaselineClean();
    audioSync.setCurrentMeasure(0);
    return true;
  } finally {
    activeApplyInFlight = Math.max(0, activeApplyInFlight - 1);
    if (activeApplyInFlight === 0) {
      audioSync.setIsLoading?.(false);
    }
  }
}
