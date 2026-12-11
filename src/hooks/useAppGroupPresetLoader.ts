import React from 'react';
import { getDefaultGroupPresetId } from '../cloudGroups';
import { useSequencerStore } from '../stores/useSequencerStore';
import {
  pickVisitorShowcaseCloudPreset,
  resolveEffectiveStartupGroupId,
} from '../services/cloud-common/cloudTenantAuthGuard';
import {
  clearColdVisitorFallbackFlag,
  getInitialPresetLoadPromise,
  hasRestoredInitialPreset,
  wasColdVisitorFallbackLoaded,
} from './app-audio/initialPresetLoader';
import { wasUnsavedSessionRestored } from './app-audio/autosavePayloadBuilder';
import {
  getActiveCloudPresetId,
  resetActiveCloudPresetId,
  updateLoadedCloudPresetAnchor,
} from '../utils/cloudPresetState';
import { shouldDetachAutosaveCloudId } from '../utils/presetTargetIntegrity';

interface UseAppGroupPresetLoaderParams {
  groupId?: string | null;
  cloudPresets: any[];
  audio: any;
}

export function useAppGroupPresetLoader({ groupId, cloudPresets, audio }: UseAppGroupPresetLoaderParams) {
  const hasAutoLoadedGroupRef = React.useRef<string | null>(null);
  const hasAutoLoadedShowcaseRef = React.useRef(false);
  const audioRef = React.useRef(audio);
  React.useEffect(() => { audioRef.current = audio; }, [audio]);

  React.useEffect(() => {
    if (!cloudPresets || cloudPresets.length === 0) return;

    let isMounted = true;

    const runAutoLoad = async () => {
      const pendingInit = getInitialPresetLoadPromise();
      if (pendingInit) {
        try { await pendingInit; } catch (_) {}
      }
      if (!isMounted) return;

      // Garde-fou A.4 : réconcilie l'ID restauré depuis l'autosave dès que le catalogue est prêt.
      const activeId = getActiveCloudPresetId();
      if (activeId) {
        const activeDoc = cloudPresets.find((p) => p.id === activeId);
        const currentToada = useSequencerStore.getState().metadata?.toada || '';
        if (activeDoc) {
          if (shouldDetachAutosaveCloudId(activeId, currentToada, activeDoc.name, cloudPresets)) {
            resetActiveCloudPresetId();
          } else {
            updateLoadedCloudPresetAnchor(activeId, { catalogName: activeDoc.name });
          }
        }
      }

      const urlParams = new URLSearchParams(window.location.search);
      if (
        urlParams.has('loadPreset') ||
        urlParams.has('loadPattern') ||
        urlParams.has('baque') ||
        urlParams.has('presetId') ||
        urlParams.has('trainingId') ||
        urlParams.has('loadSection') ||
        urlParams.has('editPatternId') ||
        (window.location.hash && window.location.hash.length > 1 && window.location.hash !== '#legal')
      ) {
        return;
      }

      const effectiveGroupId = resolveEffectiveStartupGroupId(groupId);

      if (!effectiveGroupId) {
        if (hasAutoLoadedShowcaseRef.current || !wasColdVisitorFallbackLoaded()) return;
        const showcase = pickVisitorShowcaseCloudPreset(cloudPresets);
        if (!showcase) return;
        hasAutoLoadedShowcaseRef.current = true;
        clearColdVisitorFallbackFlag();
        const applied = await audioRef.current
          .loadFallbackPreset(`cloud:${showcase.id}`)
          .catch((e: any) => {
            console.warn('loadFallbackPreset error on showcase preset:', e);
            return false;
          });
        if (isMounted && applied !== false) {
          audioRef.current.setActivePresetName(`cloud:${showcase.id}`);
        }
        return;
      }

      if (
        hasAutoLoadedGroupRef.current === effectiveGroupId ||
        hasRestoredInitialPreset() ||
        wasUnsavedSessionRestored()
      ) {
        return;
      }

      try {
        const defaultPresetId = await getDefaultGroupPresetId(effectiveGroupId);
        if (
          !isMounted ||
          !defaultPresetId ||
          hasAutoLoadedGroupRef.current === effectiveGroupId ||
          hasRestoredInitialPreset() ||
          wasUnsavedSessionRestored()
        ) {
          return;
        }
        const found = cloudPresets.find((p) => p.id === defaultPresetId && p.isDraft !== true);
        if (!found) return;
        hasAutoLoadedGroupRef.current = effectiveGroupId;
        clearColdVisitorFallbackFlag();
        const applied = await audioRef.current
          .loadFallbackPreset(`cloud:${found.id}`)
          .catch((e: any) => {
            console.warn('loadFallbackPreset error on default group preset:', e);
            return false;
          });
        if (isMounted && applied !== false) {
          audioRef.current.setActivePresetName(`cloud:${found.id}`);
        }
      } catch (err) {
        console.warn('[AutoLoadDefaultPreset] Erreur lors du chargement auto du morceau vedette:', err);
      }
    };

    void runAutoLoad();
    return () => { isMounted = false; };
  }, [groupId, cloudPresets]);
}
