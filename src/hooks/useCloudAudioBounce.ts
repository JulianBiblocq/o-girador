import { useState, useCallback } from 'react';
import { SavedPattern, TimeSignature, SavedSectionData, Preset } from '../types';
import { useAudio } from '../contexts/AudioContext';
import { useSequencerStore } from '../stores/useSequencerStore';
import { telemetryService } from '../services/telemetryService';
import { isBounceAbortError } from '../utils/bounceAbortController';
import { renderAndUploadPatternBounce } from './cloud-bounce/cloudPatternBounce';
import { renderAndUploadSectionBounce } from './cloud-bounce/cloudSectionBounce';
import { renderAndUploadPresetBounce } from './cloud-bounce/cloudPresetBounce';
import { beginCloudBounceInFlight, endCloudBounceInFlight } from '../utils/unloadProtectionRegistry';

export function useCloudAudioBounce() {
  const [isBouncingCloud, setIsBouncingCloud] = useState(false);
  const [bounceError, setBounceError] = useState<string | null>(null);
  const [progress, setProgress] = useState<number>(0);
  const [stepLabel, setStepLabel] = useState<string>('');
  const audio = useAudio();

  const setStage = useCallback((pct: number, fr: string, pt: string) => {
    const lang = useSequencerStore.getState().lang || 'fr';
    setProgress(pct);
    setStepLabel(lang === 'pt' ? pt : fr);
  }, []);

  const genererEtUploaderCloudBounce = useCallback(async (
    patternId: string,
    patternData: SavedPattern,
    bpm: number,
    timeSig: TimeSignature
  ): Promise<string | null> => {
    setIsBouncingCloud(true);
    setBounceError(null);
    beginCloudBounceInFlight();
    try {
      return await renderAndUploadPatternBounce(patternId, patternData, bpm, timeSig);
    } catch (err: any) {
      console.error('[Cloud Bounce] Pattern Erreur:', err);
      telemetryService.logError(err, 'useCloudAudioBounce_Pattern');
      setBounceError(useSequencerStore.getState().lang === 'pt' ? 'Falha na geração de áudio' : 'Échec de la génération audio');
      return null;
    } finally {
      endCloudBounceInFlight();
      setIsBouncingCloud(false);
    }
  }, []);

  const genererEtUploaderSectionCloudBounce = useCallback(async (
    sectionId: string,
    sectionData: SavedSectionData,
    baseBpm: number
  ): Promise<string | null> => {
    setIsBouncingCloud(true);
    setBounceError(null);
    beginCloudBounceInFlight();
    try {
      return await renderAndUploadSectionBounce(sectionId, sectionData, baseBpm);
    } catch (err: any) {
      console.error('[Cloud Bounce] Section Erreur:', err);
      telemetryService.logError(err, 'useCloudAudioBounce_Section');
      setBounceError(useSequencerStore.getState().lang === 'pt' ? 'Falha na geração de áudio' : 'Échec de la génération audio');
      return null;
    } finally {
      endCloudBounceInFlight();
      setIsBouncingCloud(false);
    }
  }, []);

  const genererEtUploaderPresetCloudBounce = useCallback(async (
    presetId: string,
    presetData: Preset,
    baseBpm: number,
    options?: {
      loopMode?: number | 'infinite';
      isLoopRegionActive?: boolean;
      loopStartMeasure?: number | null;
      loopEndMeasure?: number | null;
      tenantId?: string;
      lang?: string;
      uploadPctStart?: number;
      uploadPctEnd?: number;
      preserveInitialProgress?: boolean;
      deferFinalStage?: boolean;
      signal?: AbortSignal;
    }
  ): Promise<string | null> => {
    setIsBouncingCloud(true);
    setBounceError(null);
    beginCloudBounceInFlight();
    if (!options?.preserveInitialProgress) setProgress(0);
    try {
      return await renderAndUploadPresetBounce(
        presetId, presetData, baseBpm, audio, options, setStage, setProgress
      );
    } catch (err: any) {
      if (isBounceAbortError(err)) throw err;
      console.error('[Cloud Bounce] Preset Erreur:', err);
      telemetryService.logError(err, 'useCloudAudioBounce_Preset');
      setBounceError(useSequencerStore.getState().lang === 'pt' ? 'Falha na geração de áudio' : 'Échec de la génération audio');
      return null;
    } finally {
      endCloudBounceInFlight();
      setIsBouncingCloud(false);
    }
  }, [audio, setStage]);

  return {
    genererEtUploaderCloudBounce,
    genererEtUploaderSectionCloudBounce,
    genererEtUploaderPresetCloudBounce,
    isBouncingCloud,
    bounceError,
    progress,
    stepLabel,
    setStage,
    setProgress,
  };
}
