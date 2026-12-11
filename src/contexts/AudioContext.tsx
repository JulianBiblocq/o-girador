import React, { createContext, useContext, useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useSequencerStore } from '../stores/useSequencerStore';
import { useAudioSync } from '../hooks/useAudioSync';
import { useSequencer } from './SequencerContext';
import { useAuth, checkHasFullPlaybackAccess } from './AuthContext';
import { getLocalLibrary, savePresetToLibrary } from '../library';
import { i18n } from '../data';
import { AudioContextType } from './audio/audioContextTypes';
import { useAudioEffectsState } from './audio/useAudioEffectsState';
import { executeApplyPreset, type ApplyPresetOptions } from './audio/audioPresetApplier';
import { fetchFallbackPresetData } from './audio/audioPresetLoader';
import { buildCurrentPresetData } from './audio/audioPresetDataBuilder';
import { handleTimeSigChange as resizeTimeSig } from './audio/audioTimeSigService';
import { reconcileAllLinkedTracks } from '../utils/trackLinkingSync';

export * from './audio/audioContextTypes';

const AudioContext = createContext<AudioContextType | undefined>(undefined);

export const AudioProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { userProfile, isAdmin } = useAuth();
  const sequencer = useSequencer();
  const totalMeasures = useSequencerStore(state => state.totalMeasures);
  const measureTimeSigs = useSequencerStore(state => state.measureTimeSigs);

  const fxState = useAudioEffectsState();
  const [activePresetName, setActivePresetName] = useState<string>('');
  const [isPresetLoading, setIsPresetLoading] = useState<boolean>(false);
  const presetLoadingCountRef = useRef<number>(0);
  const presetLoadingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const handleReset = () => setActivePresetName('');
    window.addEventListener('girador-reset-active-preset', handleReset);
    return () => {
      window.removeEventListener('girador-reset-active-preset', handleReset);
      if (presetLoadingTimerRef.current) clearTimeout(presetLoadingTimerRef.current);
    };
  }, []);

  const audioSync = useAudioSync({
    tracksRef: sequencer.tracksRef, totalMeasures, totalMeasuresRef: sequencer.totalMeasuresRef,
    measureTimeSigs, measureTimeSigsRef: sequencer.measureTimeSigsRef,
    measureBpms: sequencer.measureBpms, measureBpmsRef: sequencer.measureBpmsRef,
    measureBpmTransitionsRef: sequencer.measureBpmTransitionsRef,
    measureVolsRef: sequencer.measureVolsRef, measureVolTransitionsRef: sequencer.measureVolTransitionsRef,
    measureSignalsRef: sequencer.measureSignalsRef, loopStartRef: sequencer.loopStartRef,
    loopEndRef: sequencer.loopEndRef, isLoopRegionActiveRef: sequencer.isLoopRegionActiveRef,
    loopModeRef: sequencer.loopModeRef, isLoopExitRequestedRef: sequencer.isLoopExitRequestedRef,
    isLoopingRef: sequencer.isLoopingRef, songSectionsRef: sequencer.songSectionsRef,
    activeVariationsRef: sequencer.activeVariationsRef, isPlayingRef: sequencer.isPlayingRef,
    currentStepIndexRef: sequencer.currentStepIndexRef, measureCountRef: sequencer.measureCountRef,
    lastPlayedSignalIdRef: sequencer.lastPlayedSignalIdRef, setIsPlayingRef: sequencer.setIsPlayingRef,
    bpm: sequencer.bpm, isLeftHanded: sequencer.isLeftHanded,
    activeKeyboardInstrumentId: fxState.activeKeyboardInstrumentId,
    masterVol: fxState.masterVol, masterEQ: fxState.masterEQ, masterCompressor: fxState.masterCompressor,
    masterReverbVol: fxState.masterReverbVol, reverbDecay: fxState.reverbDecay
  });

  const beginPresetLoading = useCallback(() => {
    if (presetLoadingTimerRef.current) {
      clearTimeout(presetLoadingTimerRef.current);
      presetLoadingTimerRef.current = null;
    }
    presetLoadingCountRef.current += 1;
    setIsPresetLoading(true);
  }, []);

  const endPresetLoading = useCallback((delayMs: number) => {
    presetLoadingCountRef.current = Math.max(0, presetLoadingCountRef.current - 1);
    if (presetLoadingCountRef.current > 0) return;
    if (delayMs > 0) {
      presetLoadingTimerRef.current = setTimeout(() => {
        presetLoadingTimerRef.current = null;
        if (presetLoadingCountRef.current === 0) setIsPresetLoading(false);
      }, delayMs);
    } else {
      setIsPresetLoading(false);
    }
  }, []);

  const applyPreset = useCallback(async (p: any, options?: ApplyPresetOptions): Promise<boolean> => {
    beginPresetLoading();
    try {
      const applied = await executeApplyPreset(p, sequencer, audioSync, fxState, options);
      if (applied) {
        const rec = reconcileAllLinkedTracks(useSequencerStore.getState().tracks);
        if (rec.changed) useSequencerStore.getState().setTracks(rec.tracks);
      }
      return applied;
    } finally {
      endPresetLoading(300);
    }
  }, [audioSync, sequencer, fxState, beginPresetLoading, endPresetLoading]);

  const t = useCallback((k: string) => (i18n[sequencer.lang as keyof typeof i18n] as any)?.[k] || k, [sequencer.lang]);

  const loadFallbackPreset = useCallback(async (name: string): Promise<boolean> => {
    beginPresetLoading();
    try {
      const fetched = await fetchFallbackPresetData(name, sequencer.lang, t);
      if (!fetched?.preset) return false;
      return await applyPreset(fetched.preset, {
        cloudPresetId: fetched.cloudPresetId,
        cloudPresetName: fetched.cloudPresetName,
        syncCloudPointer: true,
      });
    } finally {
      endPresetLoading(0);
    }
  }, [applyPreset, sequencer.lang, t, beginPresetLoading, endPresetLoading]);

  const handlePresetSelect = useCallback(async (value: string) => {
    if (value.startsWith('draft:')) {
      setActivePresetName(value);
      return;
    }
    const applied = await loadFallbackPreset(value);
    if (applied) {
      setActivePresetName(value);
    }
  }, [loadFallbackPreset]);

  const getCurrentPresetData = useCallback(() => {
    return buildCurrentPresetData(sequencer, fxState.masterEQ, fxState.masterCompressor, fxState.masterVol, audioSync);
  }, [sequencer, fxState, audioSync]);

  const handleSaveToLocal = useCallback(async () => {
    const name = sequencer.metadata?.toada?.trim() || 'Sem Título';
    if (!checkHasFullPlaybackAccess(userProfile, isAdmin)) {
      const lib = await getLocalLibrary();
      if (Object.keys(lib).length >= 3 && !lib[name]) {
        await sequencer.alertAsync(sequencer.lang === 'fr' ? 'Limite de 3 morceaux atteinte.' : 'Limite de 3 músicas atingida.');
        return;
      }
    }
    await savePresetToLibrary(name, getCurrentPresetData());
    await sequencer.alertAsync(t('presetSavedLocal') || (sequencer.lang === 'fr' ? 'Sauvegardé localement !' : 'Salvo localmente!'));
  }, [sequencer, userProfile, isAdmin, getCurrentPresetData, t]);

  const handleLoadLocalPreset = useCallback(async (name: string) => {
    const lib = await getLocalLibrary();
    if (lib[name]) await applyPreset(lib[name], { cloudPresetId: null, syncCloudPointer: true });
  }, [applyPreset]);

  const value: AudioContextType = useMemo(() => ({
    ...audioSync, ...fxState,
    applyPreset, loadFallbackPreset, handlePresetSelect, handleSaveState: async () => {}, handleLoadState: () => {},
    handleSaveToLocal, getCurrentPresetData, handleLoadLocalPreset, activePresetName, setActivePresetName,
    handleTimeSigChange: (sig) => resizeTimeSig(sig, sequencer, audioSync), isPresetLoading,
  }), [
    audioSync, fxState, applyPreset,
    loadFallbackPreset, handlePresetSelect, handleSaveToLocal, getCurrentPresetData,
    handleLoadLocalPreset, activePresetName, sequencer, isPresetLoading
  ]);

  return <AudioContext.Provider value={value}>{children}</AudioContext.Provider>;
};

export const useAudio = (): AudioContextType => {
  const context = useContext(AudioContext);
  if (!context) throw new Error('useAudio must be used within an AudioProvider');
  return context;
};
