/**
 * Construction du payload final pour la sauvegarde Cloud JSON éclair (`useQuickInterceptSave`).
 */

import { useAudioStore } from '../../stores/useAudioStore';
import { buildCurrentPresetData } from '../../contexts/audio/audioPresetDataBuilder';
import { sanitizeMasterVolumeDb } from '../../utils/audioMath';
import type { CloudPreset, Preset } from '../../types';

export function buildQuickInterceptPresetPayload(params: {
  presetName: string;
  targetDocId?: string;
  targetPreset?: CloudPreset;
  activePreset: CloudPreset | null;
  isUpdateInPlace: boolean;
  finalDraft: boolean;
  audio: any;
  sequencer: any;
}): {
  finalPresetData: Preset;
  existingAudioUrl: string | undefined;
  effectiveShowcase: boolean;
  keepInGroup: boolean;
} {
  const { presetName, targetDocId, targetPreset, activePreset, isUpdateInPlace, finalDraft, audio, sequencer } = params;
  const currentData = audio.getCurrentPresetData();
  const freshData = buildCurrentPresetData(
    sequencer,
    currentData?.masterEQ || { low: 0, mid: 0, high: 0 },
    currentData?.masterCompressor || { threshold: -24, ratio: 4 },
    sanitizeMasterVolumeDb(currentData?.masterVol, true),
    audio
  );
  const currentVocalPreset = useAudioStore.getState().vocalPreset || currentData?.vocalPreset || 'guide';
  const rawExistingAudio = isUpdateInPlace && targetDocId ? (targetPreset as any)?.audioUrl : undefined;
  const existingAudioUrl =
    typeof rawExistingAudio === 'string' && rawExistingAudio.trim().length > 0
      ? rawExistingAudio
      : undefined;
  const effectiveShowcase = isUpdateInPlace ? Boolean(activePreset?.isShowcase) : false;
  const keepInGroup = isUpdateInPlace ? Boolean(activePreset?.isShowcase && activePreset?.groupId) : false;

  const finalPresetData: Preset = {
    ...freshData,
    vocalPreset: currentVocalPreset,
    vocalTransposeSteps: freshData.vocalTransposeSteps,
    defaultDisplayMeasure: currentData?.defaultDisplayMeasure,
    isDraft: finalDraft,
    isShowcase: effectiveShowcase,
    metadata: {
      ...freshData.metadata,
      toada: presetName,
      morceauId: targetDocId,
      vocalPreset: currentVocalPreset,
      vocalTransposeSteps: freshData.vocalTransposeSteps,
      transpositionSemitones: freshData.vocalTransposeSteps,
    } as any,
  };

  return { finalPresetData, existingAudioUrl, effectiveShowcase, keepInGroup };
}
