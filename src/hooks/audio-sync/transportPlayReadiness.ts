/**
 * transportPlayReadiness.ts — Barrière complète à froid (`initAudio`, `initialPresetLoader`, buffers Passe 1,
 * `PercussionWorklet` + `clock.worklet.js`, grille compilée & Atlas Xilo) avant `engine.start()` (< 138 lignes).
 */
import * as Tone from 'tone';
import { AudioEngine } from '../../AudioEngine';
import { safeResumeAudioContext } from '../../audio/audioContextSuspendManager';
import { extractActiveInstrumentsFromTracks } from '../../audio/engine/activeTrackPreloadExtractor';
import { prewarmVocalGraphForTracks } from '../../audio/vocal/vocalGraphPrewarmer';
import { prewarmAndAwaitActiveElasticVocalAssets } from '../../audio/vocalDsp/vocalDspPrewarmer';
import { vocalEngineService } from '../../audio/vocalEngineService';
import { getVocalPsolaWorkletManager } from '../../audio/worklet/VocalPsolaWorkletManager';
import { prewarmXiloAtlasForSongSync } from '../../components/circle-sequencer/prewarmXiloAtlasSync';
import { resolveOrderedVisibleRodaTracks } from '../../components/circle-sequencer/resolveVisibleRodaTracks';
import { instrumentsConfig } from '../../data';
import { getInitialPresetLoadPromise } from '../app-audio/initialPresetLoader';
import { useSequencerStore } from '../../stores/useSequencerStore';
import { Track } from '../../types';
import { buildFlatSongSchedule } from '../../workers/compiler/flatScheduleBuilder';
import {
  busChannels, busMeters, channels, distortionSends, getAudioEngine, getAudioInitPromise,
  masterVolumeNode, meters, reverbSends, trackInputs,
} from './audioEngineNodes';
import { syncBusChannels } from './syncBusChannels';
import { syncTrackChannels } from './syncTrackChannels';

export interface TransportReadinessDeps {
  tracksRef: { current: Track[] };
  totalMeasuresRef: { current: number };
  measureCountRef?: { current: number };
  measureTimeSigsRef: { current: Record<number, string> };
  soloPatternPlayIdRef: { current: number | null };
  soloPatternVariationIdRef?: { current: string | null };
  flatCompiledScheduleRef?: { current: Float64Array | null };
  lastAppliedTracksParamsRef?: { current: Record<string | number, string> };
  lastAppliedBussesRef?: { current: Record<string | number, string | number | null> };
  setIsLoading?: (loading: boolean) => void;
}

const guardMs = <T>(p: Promise<T>, ms: number, fb: T): Promise<T> => {
  let t: ReturnType<typeof setTimeout> | null = null;
  return Promise.race([p, new Promise<T>((r) => { t = setTimeout(() => r(fb), ms); })]).finally(() => { if (t) clearTimeout(t); });
};

export async function ensureTransportPlayReady(
  activeEngine: AudioEngine | null,
  deps: TransportReadinessDeps,
  targetMeasure?: number
): Promise<Track[]> {
  deps.setIsLoading?.(true);
  try {
    await safeResumeAudioContext();
    const initAudioP = getAudioInitPromise();
    if (initAudioP) await guardMs(initAudioP, 1500, null);
    const initPresetP = getInitialPresetLoadPromise();
    if (initPresetP) await guardMs(initPresetP, 2000, undefined);

    const eng = activeEngine || getAudioEngine();
    let startTracks = deps.tracksRef.current;
    if (!startTracks || startTracks.length === 0) {
      const deadline = Date.now() + 3000;
      while (Date.now() < deadline) {
        const storeTracks = useSequencerStore.getState().tracks;
        if (storeTracks && storeTracks.length > 0) { deps.tracksRef.current = storeTracks; startTracks = storeTracks; break; }
        if (deps.tracksRef.current && deps.tracksRef.current.length > 0) { startTracks = deps.tracksRef.current; break; }
        await new Promise((r) => setTimeout(r, 40));
      }
    }

    if (startTracks && startTracks.length > 0) {
      const needsChannelWiring = startTracks.some((t) => t && !t.isBusFolder && !t.isLinkFolder && (!channels[t.id] || !trackInputs[t.id]));
      if (needsChannelWiring && deps.lastAppliedTracksParamsRef && deps.lastAppliedBussesRef) {
        const isEcoMode = Boolean(useSequencerStore.getState().isEcoMode);
        syncBusChannels({
          tracks: startTracks, isEcoMode, busChannels, busMeters, reverbSends, distortionSends,
          lastAppliedTracksParamsRef: deps.lastAppliedTracksParamsRef, lastAppliedBussesRef: deps.lastAppliedBussesRef, masterVolumeNode,
        });
        syncTrackChannels({
          tracks: startTracks, isEcoMode, channels, meters, trackInputs, busChannels, reverbSends, distortionSends,
          lastAppliedTracksParamsRef: deps.lastAppliedTracksParamsRef, lastAppliedBussesRef: deps.lastAppliedBussesRef,
          masterVolumeNode, audioEngine: eng,
        });
      }
    }

    if (eng) {
      try { await eng.syncActiveInstrumentsMemory(extractActiveInstrumentsFromTracks(startTracks)); } catch (_) {}
      const vocalCtx = eng.getAudioContext?.();
      await Promise.all([
        guardMs(eng.waitForWorkletReady(), 1500, false),
        guardMs(eng.waitForClockReady?.() ?? Promise.resolve(false), 1500, false),
        vocalCtx ? guardMs(getVocalPsolaWorkletManager().init(vocalCtx), 1500, false) : Promise.resolve(false),
      ]);
      eng.syncTracksToWorklet(startTracks);
    }

    if (deps.flatCompiledScheduleRef && (!deps.flatCompiledScheduleRef.current || deps.flatCompiledScheduleRef.current.length === 0) && startTracks && startTracks.length > 0) {
      const totalM = deps.totalMeasuresRef.current || useSequencerStore.getState().totalMeasures || 1;
      const rawSigs = deps.measureTimeSigsRef.current, timeSigs = Array.from({ length: totalM }, (_, i) => rawSigs?.[i] || '4/4');
      const soloId = deps.soloPatternPlayIdRef.current, soloVar = deps.soloPatternVariationIdRef?.current ?? null;
      const isolateBase = soloId !== null ? false : Boolean(useSequencerStore.getState().isolateBaseOnly);
      deps.flatCompiledScheduleRef.current = buildFlatSongSchedule(startTracks, totalM, timeSigs, instrumentsConfig, soloId, soloVar, isolateBase) as any;
    }

    if (vocalEngineService.getRehydratingPromise() || vocalEngineService.needsRehydration(startTracks)) {
      try { await guardMs(vocalEngineService.rehydrateVocalBuffers(startTracks), 1500, undefined); } catch (_) {}
    }

    if (startTracks && startTracks.length > 0) {
      const st = useSequencerStore.getState();
      const startMeasureIdx = targetMeasure ?? deps.measureCountRef?.current ?? (st.isLoopRegionActive && st.loopStartMeasure !== null ? st.loopStartMeasure : 0);
      try {
        await prewarmAndAwaitActiveElasticVocalAssets(1800, {
          startMeasureIdx,
          soloPatternPlayId: deps.soloPatternPlayIdRef.current,
        });
      } catch (_) {}
      prewarmVocalGraphForTracks(startTracks, eng);
      const visTracks = resolveOrderedVisibleRodaTracks(startTracks, { showLinkedTracksOnRoda: st.showLinkedTracksOnRoda }, st.rodaTrackOrder);
      prewarmXiloAtlasForSongSync(visTracks, startTracks, Boolean(st.isLeftHanded), st.timeSig, deps.measureTimeSigsRef.current);
    }

    if (eng && String((eng.getAudioContext?.() as any)?.state) !== 'running') await safeResumeAudioContext();
    if (Tone.context && String((Tone.context as any).state) !== 'running') await safeResumeAudioContext();
    return startTracks;
  } finally {
    deps.setIsLoading?.(false);
  }
}
