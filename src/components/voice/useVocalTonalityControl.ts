/**
 * useVocalTonalityControl.ts
 * Logique et état de l'encart unifié « Tonalité & 1re Note » + Validation Mestre Cloud
 * (`Sequenciador -> Cantador -> Organizador`).
 */
import { useCallback, useMemo, useState } from 'react';
import { useAuth } from '../../contexts/AuthContext';
import { useSequencerStore } from '../../stores/useSequencerStore';
import { computeTransposedTroupeKey } from '../../services/cloudToadas';
import { validateGroupVocalTonalityToCloud } from '../../services/cloud-presets/vocalTonalityMasterSync';
import { getActiveCloudPresetId } from '../../utils/cloudPresetState';
import { isMestreOrAdminProfile } from '../../utils/presetPermissions';
import {
  resolveAllowedVocalTransposeBounds,
  resolveFirstSungVocalNote,
} from '../../utils/vocal/vocalTransposeModel';
import type { TrackGroup } from '../../types';

export function useVocalTonalityControl(tracks: TrackGroup[]) {
  const vocalTransposeSteps = useSequencerStore((s) => s.vocalTransposeSteps ?? 0);
  const metadata = useSequencerStore((s) => s.metadata);
  const setVocalTransposeSteps = useSequencerStore((s) => s.setVocalTransposeSteps);
  const setMetadata = useSequencerStore((s) => s.setMetadata);
  const { userProfile, isAdmin } = useAuth();

  const [isValidating, setIsValidating] = useState(false);
  const [validatedSteps, setValidatedSteps] = useState<number | null>(null);

  const bounds = useMemo(
    () => resolveAllowedVocalTransposeBounds(tracks, metadata),
    [tracks, metadata]
  );

  const sungKey = metadata?.sungKey?.trim() || '';
  const displayTroupeKey = useMemo(() => {
    if (sungKey) return computeTransposedTroupeKey(sungKey, vocalTransposeSteps);
    return metadata?.troupeKey?.trim() || '';
  }, [sungKey, metadata?.troupeKey, vocalTransposeSteps]);

  const firstNote = useMemo(
    () =>
      resolveFirstSungVocalNote(tracks, vocalTransposeSteps, {
        ...metadata,
        troupeKey: displayTroupeKey || metadata?.troupeKey,
      }),
    [tracks, vocalTransposeSteps, metadata, displayTroupeKey]
  );

  const activePresetId = getActiveCloudPresetId();
  const hasCloudLink = Boolean(activePresetId || metadata?.toadaPackId || metadata?.toadaDocId);
  const canWriteCloud = Boolean(
    userProfile?.uid && (isMestreOrAdminProfile(userProfile, isAdmin) || userProfile.canWriteSequenciador)
  );
  const savedSteps = metadata?.savedCloudTranspositionSemitones;
  const hasUnsavedTonalityDiff =
    savedSteps !== undefined ? vocalTransposeSteps !== savedSteps : vocalTransposeSteps !== 0;
  const showJustValidated =
    validatedSteps !== null && validatedSteps === vocalTransposeSteps && !hasUnsavedTonalityDiff;
  const showValidateButton = hasCloudLink && canWriteCloud && (hasUnsavedTonalityDiff || showJustValidated);

  const handleStep = useCallback(
    (delta: number) => {
      setValidatedSteps(null);
      setVocalTransposeSteps(vocalTransposeSteps + delta, { previewNote: true });
    },
    [vocalTransposeSteps, setVocalTransposeSteps]
  );

  const handleReset = useCallback(() => {
    const resetTarget = Math.max(bounds.min, Math.min(bounds.max, 0));
    if (resetTarget === vocalTransposeSteps) return;
    setValidatedSteps(null);
    setVocalTransposeSteps(resetTarget, { previewNote: true });
  }, [bounds.min, bounds.max, vocalTransposeSteps, setVocalTransposeSteps]);

  const handleValidateForGroup = useCallback(async () => {
    if (isValidating || !canWriteCloud) return;
    setIsValidating(true);
    try {
      const res = await validateGroupVocalTonalityToCloud({
        presetId: activePresetId,
        metadata,
        vocalTransposeSteps,
        firstVocalNote: firstNote?.projectedNote,
        canPropagateMaster: canWriteCloud,
      });
      if (res.presetSynced || res.packSynced || res.documentSynced) {
        const curMeta = useSequencerStore.getState().metadata;
        setMetadata({
          ...curMeta,
          vocalTransposeSteps: res.transpositionSemitones,
          transpositionSemitones: res.transpositionSemitones,
          savedCloudTranspositionSemitones: res.transpositionSemitones,
          ...(res.troupeKey ? { troupeKey: res.troupeKey } : {}),
          ...(res.resolvedDocId ? { toadaDocId: res.resolvedDocId } : {}),
          ...(firstNote?.projectedNote ? { firstVocalNote: firstNote.projectedNote } : {}),
        });
        setValidatedSteps(res.transpositionSemitones);
      }
    } finally {
      setIsValidating(false);
    }
  }, [isValidating, canWriteCloud, activePresetId, metadata, vocalTransposeSteps, firstNote, setMetadata]);

  return {
    vocalTransposeSteps,
    bounds,
    sungKey,
    displayTroupeKey,
    firstNote,
    hasOriginDiff: Boolean(sungKey && displayTroupeKey && sungKey !== displayTroupeKey),
    canStepDown: vocalTransposeSteps > bounds.min,
    canStepUp: vocalTransposeSteps < bounds.max,
    allowFifthJump: !bounds.hasVocalAudio && bounds.min <= -7 && bounds.max >= 7,
    isValidating,
    showJustValidated,
    showValidateButton,
    handleStep,
    handleReset,
    handleValidateForGroup,
  };
}
