import { auth } from '../../firebase/config';
import { Preset } from '../../types';
import { useSequencerStore } from '../../stores/useSequencerStore';
import { throwIfBounceAborted } from '../../utils/bounceAbortController';
import { renderFullSongBounceOffline } from '../../utils/bounce/fullSongBounceExporter';
import { calculatePresetTiming } from './cloudPresetTimingCalculator';
import { normalizeAndUploadPresetAudio } from './cloudPresetUploader';

export async function renderAndUploadPresetBounce(
  presetId: string,
  presetData: Preset,
  baseBpm: number,
  audio: any,
  options: any,
  setStage: (pct: number, fr: string, pt: string) => void,
  setProgress: (pct: number) => void
): Promise<string | null> {
  const storeState = useSequencerStore.getState();
  const uploadPctStart = options?.uploadPctStart ?? 78;
  const uploadPctEnd = options?.uploadPctEnd ?? 96;
  const signal: AbortSignal | undefined = options?.signal;

  throwIfBounceAborted(signal);
  setStage(15, 'Préparation du rendu hors-ligne...', 'Preparando renderização offline...');
  const timing = calculatePresetTiming(presetData, storeState, baseBpm, auth.currentUser, options);

  const bounce = await renderFullSongBounceOffline({
    presetData,
    baseBpm,
    masterVol: audio?.masterVol,
    masterEQ: audio?.masterEQ,
    masterCompressor: audio?.masterCompressor,
    presetTiming: timing,
    signal,
    onProgress: (pct, fr, pt) => {
      setStage(pct, fr, pt);
    },
  });

  throwIfBounceAborted(signal);
  setStage(uploadPctStart, "Envoi de l'audio sur le Cloud (0 %)...", 'Enviando áudio para a nuvem (0 %)...');
  const audioUrl = await normalizeAndUploadPresetAudio(
    bounce.wavBlob,
    presetId,
    timing,
    presetData,
    baseBpm,
    (pct, fr, pt) => {
      if (fr && pt) setStage(pct, fr, pt);
      else setProgress(pct);
    },
    { skipNormalization: true, pctStart: uploadPctStart, pctEnd: uploadPctEnd, signal }
  );

  throwIfBounceAborted(signal);
  if (!options?.deferFinalStage) {
    setStage(100, 'Terminé !', 'Concluído!');
  }
  return audioUrl;
}
