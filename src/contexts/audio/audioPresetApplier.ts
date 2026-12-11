import { useSequencerStore } from '../../stores/useSequencerStore';
import { useTransportStore } from '../../stores/useTransportStore';
import { useAudioStore } from '../../stores/useAudioStore';
import { recordMeasureSpan, resolveVisualCursor, sampleVisualAudioClock } from '../../audio/visualTickBuffer';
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

export async function executeApplyPreset(
  rawPreset: any, sequencer: any, audioSync: any,
  setters: { setMasterEQ: (eq: any) => void; setMasterCompressor: (comp: any) => void; setMasterVol: (vol: number) => void; setMasterReverbVol: (vol: number) => void; setReverbDecay: (decay: number) => void; }
): Promise<void> {
  const isAudioV2 = rawPreset?.audioScaleVersion === CURRENT_AUDIO_SCALE_VERSION;
  const p = rawPreset && typeof rawPreset === 'object' ? { ...rawPreset } : {};
  clearFreeze();
  useTransportStore.getState().setIsPaused(false);
  vocalEngineService.disposeAllVocalPlayers();
  useSequencerStore.getState().resetFirstPassRegistry();
  sequencer.clearHistory();
  const targetTranspose = resolvePresetVocalTransposeSteps(p);
  const fullMeta = {
    toada: p.metadata?.toada || '',
    nacao: p.metadata?.nacao || '',
    compositor: p.metadata?.compositor || '',
    ritmo: p.metadata?.ritmo || '',
    rhythmSignals: p.metadata?.rhythmSignals || [],
    ...(p.metadata || {}),
    savedCloudTranspositionSemitones: targetTranspose,
  };
  sequencer.setMetadata(fullMeta);
  useSequencerStore.getState().setMetadata(fullMeta);

  const loadedMeasures = p.totalMeasures || 8;
  const loadedTracks = migrateAndSanitizePresetTracks(p, loadedMeasures, isAudioV2);
  await restorePresetVocalRecordings(loadedTracks);

  const loadedTrackIds = new Set(loadedTracks.map((t) => t.id));
  const rawRodaOrder = Array.isArray(p.rodaTrackOrder) ? p.rodaTrackOrder : [];
  const validExisting = rawRodaOrder.filter((id: any) => typeof id === 'number' && loadedTrackIds.has(id));
  const missing = loadedTracks.map((t) => t.id).filter((id) => !validExisting.includes(id));
  const finalRodaOrder = [...validExisting, ...missing];
  loadedTracks.forEach((t) => { delete (t as any).radius; });

  const defaultBpm = Math.round(p.bpm || 90);
  const defaultTimeSig = p.timeSig || '4/4';
  const loadedBpms = p.measureBpms && Array.isArray(p.measureBpms) ? p.measureBpms.map((b: number) => Math.round(b)) : Array(loadedMeasures).fill(defaultBpm);

  useSequencerStore.setState({
    rodaTrackOrder: finalRodaOrder, totalMeasures: loadedMeasures, bpm: defaultBpm, measureBpms: loadedBpms,
    vocalTransposeSteps: targetTranspose, tracksVersion: useSequencerStore.getState().tracksVersion + 1,
    isLetraActive: false,
    toadaConductorSlots: Array.isArray(p.toadaConductorSlots)
      ? JSON.parse(JSON.stringify(p.toadaConductorSlots))
      : [],
  });
  useSequencerStore.getState().setTracks(loadedTracks);
  useSequencerStore.getState().setRodaTrackOrder(finalRodaOrder);
  useSequencerStore.getState().resetSpeedTrainerConfig();

  const hasRecordedVocal = Boolean(p.metadata?.toadaPackId) || loadedTracks.some((t) =>
    (t.instrumentIdx === 10 || t.instrumentIdx === 11) && t.patterns?.some((ptn: any) => Boolean(ptn.hasVocalAudio || ptn.vocalAudioUrl || ptn.vocalClip || ptn.vocalMode === 'micro' || ptn.vocalMode === 'recorded' || ptn.vocalMode === 'audio'))
  );
  if (hasRecordedVocal) useAudioStore.getState().setVocalMode('voice');

  try { await vocalEngineService.rehydrateVocalBuffers(loadedTracks); } catch (err) { console.error('[VOCAL REHYDRATE] Error during applyPreset:', err); }

  const loadedTimeSigs = p.measureTimeSigs && Array.isArray(p.measureTimeSigs) ? p.measureTimeSigs : Array(loadedMeasures).fill(defaultTimeSig);
  const loadedBpmTransitions = p.measureBpmTransitions && Array.isArray(p.measureBpmTransitions) ? p.measureBpmTransitions : Array(loadedMeasures).fill('immediate');
  let rawMeasureVols = p.measureVols && Array.isArray(p.measureVols)
    ? p.measureVols.map((v: number) => (Number.isFinite(Number(v)) ? Math.max(0, Math.min(100, Math.round(Number(v)))) : 100))
    : Array(loadedMeasures).fill(100);
  if (rawMeasureVols.length > 0 && rawMeasureVols.every((v: number) => v === 75)) rawMeasureVols = Array(loadedMeasures).fill(100);
  const loadedVols = rawMeasureVols;
  const loadedVolTransitions = p.measureVolTransitions && Array.isArray(p.measureVolTransitions) ? p.measureVolTransitions : Array(loadedMeasures).fill('immediate');

  sequencer.setTotalMeasures(loadedMeasures, true);
  sequencer.setBpmRaw(defaultBpm);
  sequencer.setTimeSig(defaultTimeSig);
  useSequencerStore.getState().setNominalPresetTempo(defaultBpm, loadedBpms);
  useSequencerStore.setState({ bpm: defaultBpm, measureBpms: loadedBpms });
  sequencer.setMeasureBpms(loadedBpms); sequencer.setMeasureTimeSigs(loadedTimeSigs);
  sequencer.setMeasureBpmTransitions(loadedBpmTransitions); sequencer.setMeasureVols(loadedVols); sequencer.setMeasureVolTransitions(loadedVolTransitions);

  const { loadedLoopMode, isLoopRegionActive, loadedIsLooping, loopStartMeasure, loopEndMeasure } = restorePresetLoopState(p, sequencer);
  const loadedSections = (p.songSections && Array.isArray(p.songSections)) ? JSON.parse(JSON.stringify(p.songSections)) : [];
  const rawMarkers = p.songMarkers || p.markers;
  const loadedMarkers = (rawMarkers && Array.isArray(rawMarkers))
    ? JSON.parse(JSON.stringify(rawMarkers)).map((mk: any, idx: number) => mk && typeof mk === 'object' && !mk.id ? { ...mk, id: `mk-${Date.now()}-${idx}` } : mk)
    : [];
  const loadedSignals = (p.measureSignals && Array.isArray(p.measureSignals)) ? JSON.parse(JSON.stringify(p.measureSignals)) : Array(loadedMeasures).fill(null);
  const loadedMestreSignals = (p.mestreSignals && Array.isArray(p.mestreSignals)) ? JSON.parse(JSON.stringify(p.mestreSignals)) : [];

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
  if (!useSequencerStore.getState().isPlaying && !useTransportStore.getState().isPlaying) {
    window.dispatchEvent(new CustomEvent('o-girador-timeline-nav', { detail: { mIdx: 0, sIdx: 0 } }));
  } else {
    const nowAud = sampleVisualAudioClock().audibleSec;
    if (!resolveVisualCursor(nowAud).valid) {
      recordMeasureSpan({
        seqId: 0, measureIdx: 0, nextMeasureIdx: loadedMeasures > 1 ? 1 : 0, startAudioSec: nowAud,
        clampFloorAudioSec: nowAud, totalMeasures: loadedMeasures, fallbackBpm: defaultBpm,
        measureTimeSigs: loadedTimeSigs, measureBpms: loadedBpms, measureBpmTransitions: loadedBpmTransitions, tracks: loadedTracks,
      });
    }
  }

  if ((p as any).speakerProfile !== undefined) delete (p as any).speakerProfile;
  restoreMasterFxFromPreset(p, setters.setMasterEQ, setters.setMasterCompressor, setters.setMasterVol, setters.setMasterReverbVol, setters.setReverbDecay);

  if (p.globalSwing) audioSync.setGlobalSwing(p.globalSwing);
  else if (p.isSwingOn !== undefined) audioSync.setGlobalSwing(p.isSwingOn ? { mode: 'maracatu', customOffsets: [0, 8, -29, -58] } : { mode: 'off', customOffsets: [0, 8, -29, -58] });
  else audioSync.setGlobalSwing({ mode: 'maracatu', customOffsets: [0, 8, -29, -58] });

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

  sequencer.measureCountRef.current = 0; sequencer.tracksRef.current = loadedTracks;
  invalidateAudioParamsCache(); markAutosaveBaselineClean(); markEditorialBaselineClean();
  audioSync.setCurrentMeasure(0); audioSync.setIsLoading(false);
}
