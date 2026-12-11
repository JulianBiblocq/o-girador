/**
 * finalizeCloudPresetSave.ts — Finalisation commune d'une sauvegarde Cloud :
 * synchronisation maître Toada, mise à jour métadonnées/store, caches et fermeture modale.
 */
import { QueryClient } from '@tanstack/react-query';
import { syncPresetMasterToToadaCloud } from '../../services/cloud-presets/presetToadaMasterSync';
import { useSequencerStore } from '../../stores/useSequencerStore';
import { markEditorialBaselineClean } from '../../utils/editorialDirtySignature';
import { Preset } from '../../types';
import { setActiveCloudPresetId } from '../../utils/cloudPresetState';
import { resolveOfficialPresetBpm } from '../../utils/resolveOfficialPresetBpm';

export interface FinalizeCloudPresetSaveParams {
  presetId: string;
  presetName: string;
  finalPresetData: Preset;
  isDraft: boolean;
  canPropagateMaster: boolean;
  setStage?: (pct: number, labelFr: string, labelPt: string) => void;
  sequencer: any;
  queryClient: QueryClient;
  alertMessage: string;
  onClose: () => void;
}

/** Exécute la synchronisation finale vers Toada, les caches locaux et l'alerte de confirmation. */
export async function finalizeCloudPresetSave({
  presetId,
  presetName,
  finalPresetData,
  isDraft,
  canPropagateMaster,
  setStage,
  sequencer,
  queryClient,
  alertMessage,
  onClose,
}: FinalizeCloudPresetSaveParams): Promise<void> {
  const officialBpm = resolveOfficialPresetBpm(finalPresetData);
  const masterSync = await syncPresetMasterToToadaCloud({
    presetId,
    presetData: finalPresetData,
    isDraft,
    canPropagateMaster,
  });

  setStage?.(100, 'Terminé !', 'Concluído!');
  setActiveCloudPresetId(presetId, { catalogName: presetName, baselineToada: presetName });
  const newMeta = {
    nacao: '',
    compositor: '',
    ritmo: '',
    rhythmSignals: [],
    ...finalPresetData.metadata,
    toada: presetName,
    morceauId: presetId,
    officialBpm: masterSync.officialBpm ?? officialBpm,
    ...(masterSync.resolvedDocId ? { toadaDocId: masterSync.resolvedDocId } : {}),
    ...(masterSync.troupeKey ? { troupeKey: masterSync.troupeKey } : {}),
  };
  useSequencerStore.getState().setMetadata(newMeta);
  if (sequencer.setMetadata) sequencer.setMetadata(newMeta);
  markEditorialBaselineClean();
  queryClient.invalidateQueries({ queryKey: ['cloudPresets'] });
  window.dispatchEvent(new Event('refresh-cloud-presets'));
  window.dispatchEvent(new CustomEvent('force-autosave'));
  await sequencer.alertAsync(alertMessage);
  onClose();
}
