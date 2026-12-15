
import { getTrainingById } from '../../services/cloudTrainings';
import { TrainingProgram } from '../../types/trainings';
import { getCloudPreset } from '../../cloudLibrary';
import { presetDocMetaCache } from '../../services/cloud-presets/presetCache';
import { useSequencerStore } from '../../stores/useSequencerStore';

interface FetchPresetParams {
  trainingId: string | null;
  presetId: string | null;
  alertAsync?: (msg: string) => Promise<void>;
  audio: any;
}

export async function fetchExternalTrainingPreset({
  trainingId,
  presetId,
  alertAsync,
  audio,
}: FetchPresetParams): Promise<TrainingProgram | null> {
  let training: TrainingProgram | null = null;
  if (trainingId) {
    training = await getTrainingById(trainingId);
    if (!training && alertAsync) {
      const isPt = useSequencerStore.getState().lang === 'pt';
      await alertAsync(
        isPt
          ? 'O programa de treino solicitado não foi encontrado ou foi excluído.'
          : "Le programme d'entraînement demandé est introuvable ou a été supprimé."
      );
    }
  }

  const targetPresetId = presetId || training?.presetId;
  if (targetPresetId) {
    const cleanPresetId = targetPresetId.replace(/^cloud:/, '');
    let presetData = await getCloudPreset(cleanPresetId);
    if (!presetData) {
      await new Promise((resolve) => setTimeout(resolve, 350));
      presetData = await getCloudPreset(cleanPresetId);
    }
    if (presetData) {
      const applied = await audio.applyPreset(presetData, {
        cloudPresetId: cleanPresetId,
        cloudPresetName: presetDocMetaCache.get(cleanPresetId)?.name ?? null,
        syncCloudPointer: true,
      });
      if (applied !== false) {
        audio.setActivePresetName(`cloud:${cleanPresetId}`);
      }
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
  }

  return training;
}
