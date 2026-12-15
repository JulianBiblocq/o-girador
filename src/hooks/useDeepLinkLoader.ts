
import { useEffect, useRef } from 'react';
import { useSequencerStore } from '../stores/useSequencerStore';
import { notifyToast, cleanUrlParams } from './deep-link/deepLinkHelpers';
import { applyPatternDeepLink } from './deep-link/deepLinkPatternLoader';
import { getCloudPreset } from '../cloudLibrary';
import { presetDocMetaCache } from '../services/cloud-presets/presetCache';
import { getCloudSectionData } from '../cloudSections';
import { getCloudPattern } from '../cloudPatterns';
import { fetchCloudToadaById } from '../services/cloudToadas';
import { importToadaPackIntoSequencer } from '../utils/toadaPackImporter';
import { hasWrittenMusicalContent } from '../utils/vocal/toadaImportHelpers';
import { getAutosave } from '../db';
import { wasUnsavedSessionRestored } from './app-audio/autosavePayloadBuilder';

interface UseDeepLinkLoaderOptions {
  audio: {
    applyPreset: (preset: any, options?: any) => Promise<boolean | void>;
    setActivePresetName?: (name: string) => void;
  };
  sequencer: {
    handleInsertCloudSection?: (sectionData: any, insertAtMeasure: number, options?: any) => void;
  };
  authLoading: boolean;
}

export function useDeepLinkLoader({ audio, sequencer, authLoading }: UseDeepLinkLoaderOptions) {
  const hasExecutedRef = useRef(false);

  useEffect(() => {
    if (authLoading || hasExecutedRef.current || typeof window === 'undefined') return;

    const searchParams = new URLSearchParams(window.location.search);
    if (searchParams.has('trainingId') || searchParams.has('tocarJunto')) return;

    const loadPresetId = searchParams.get('loadPreset') || searchParams.get('presetId');
    const loadSectionId = searchParams.get('loadSection');
    const editPatternId = searchParams.get('editPatternId');
    const loadToadaId = searchParams.get('loadToadaId');

    if (!loadPresetId && !loadSectionId && !editPatternId && !loadToadaId) return;
    hasExecutedRef.current = true;

    const executeLoader = async () => {
      const isPt = () => useSequencerStore.getState().lang === 'pt';
      const notFoundMsg = () =>
        isPt()
          ? 'Recurso não encontrado ou acesso não autorizado'
          : 'Ressource introuvable ou accès non autorisé';
      try {
        if (loadToadaId) {
          const toadaPack = await fetchCloudToadaById(loadToadaId);
          if (toadaPack) {
            const storeSnap = useSequencerStore.getState();
            const hasContent = hasWrittenMusicalContent(storeSnap.tracks);
            const lang = storeSnap.lang || 'fr';
            await importToadaPackIntoSequencer(null, {
              pack: toadaPack,
              deployStartMeasureIdx: hasContent ? null : 0,
              preserveMasterBpm: hasContent,
              suppressToast: true,
            });
            cleanUrlParams(['loadToadaId']);
            const name = toadaPack.project?.title || toadaPack.metadata?.title || 'Toada';
            const toastMsg = hasContent
              ? (lang === 'fr'
                ? `Toada ${name} importée dans la banque Toada (grille et BPM préservés)`
                : `Toada ${name} importada no banco Toada (grade e BPM preservados)`)
              : (lang === 'fr'
                ? `Toada ${name} importée et déroulée dès M1`
                : `Toada ${name} importada e posicionada a partir de M1`);
            notifyToast('success', toastMsg);
          } else {
            cleanUrlParams(['loadToadaId']);
            notifyToast('error', isPt() ? 'Toada na Nuvem não encontrada' : 'Toada Cloud introuvable');
          }
          return;
        }

        if (loadPresetId) {
          const saved = await getAutosave().catch(() => null);
          if (wasUnsavedSessionRestored() || (saved?.hasUnsavedChanges && saved?.metadata?.morceauId === loadPresetId)) {
            cleanUrlParams(['loadPreset', 'presetId']);
            return;
          }
          let presetData = await getCloudPreset(loadPresetId);
          if (!presetData) {
            await new Promise((r) => setTimeout(r, 400));
            presetData = await getCloudPreset(loadPresetId);
          }
          if (presetData) {
            const applied = await audio.applyPreset(presetData, {
              cloudPresetId: loadPresetId,
              cloudPresetName: presetDocMetaCache.get(loadPresetId)?.name ?? null,
              syncCloudPointer: true,
            });
            cleanUrlParams(['loadPreset', 'presetId']);
            if (applied !== false) {
              if (audio.setActivePresetName) audio.setActivePresetName(`cloud:${loadPresetId}`);
              const name = presetDocMetaCache.get(loadPresetId)?.name || presetData.metadata?.toada || (presetData as any).name || (isPt() ? 'Música' : 'Morceau');
              notifyToast(
                'success',
                isPt() ? `Música ${name} carregada do catálogo` : `Morceau ${name} chargé depuis le catalogue`
              );
            }
          } else {
            cleanUrlParams(['loadPreset', 'presetId']);
            notifyToast('error', notFoundMsg());
          }
          return;
        }

        if (loadSectionId) {
          let sectionData = await getCloudSectionData(loadSectionId);
          if (!sectionData) {
            await new Promise((r) => setTimeout(r, 400));
            sectionData = await getCloudSectionData(loadSectionId);
          }
          if (sectionData && sequencer.handleInsertCloudSection) {
            const insertAt = useSequencerStore.getState().totalMeasures || 0;
            sequencer.handleInsertCloudSection(sectionData, insertAt);
            cleanUrlParams(['loadSection']);
            const name = (sectionData as any).name || (isPt() ? 'Seção' : 'Section');
            notifyToast('success', isPt() ? `Seção ${name} importada` : `Section ${name} importée`);
          } else {
            cleanUrlParams(['loadSection']);
            notifyToast('error', notFoundMsg());
          }
          return;
        }

        if (editPatternId) {
          let cloudPattern = await getCloudPattern(editPatternId);
          if (!cloudPattern) {
            await new Promise((r) => setTimeout(r, 400));
            cloudPattern = await getCloudPattern(editPatternId);
          }
          if (cloudPattern) {
            await applyPatternDeepLink(cloudPattern, audio.applyPreset);
            cleanUrlParams(['editPatternId', 'loadPattern']);
            const name = cloudPattern.name || (isPt() ? 'Padrão' : 'Motif');
            notifyToast('success', isPt() ? `Padrão ${name} aberto para edição` : `Motif ${name} ouvert pour édition`);
          } else {
            cleanUrlParams(['editPatternId', 'loadPattern']);
            notifyToast('error', notFoundMsg());
          }
        }
      } catch (err) {
        console.error('[useDeepLinkLoader] Erreur traitement deep link :', err);
        cleanUrlParams(['loadPreset', 'loadSection', 'editPatternId', 'loadPattern', 'presetId']);
        notifyToast('error', notFoundMsg());
      }
    };

    executeLoader();
  }, [authLoading, audio, sequencer]);
}
