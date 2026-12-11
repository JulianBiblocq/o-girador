import { ASSETS_BASE_URL } from '../../data';
import { getDefaultGroupPresetId } from '../../cloudGroups';
import { vocalEngineService } from '../../audio/vocalEngineService';
import { useSequencerStore } from '../../stores/useSequencerStore';
import { resolveEffectiveStartupGroupId } from '../../services/cloud-common/cloudTenantAuthGuard';
import { presetDocMetaCache } from '../../services/cloud-presets/presetCache';
import { setUnsavedSessionRestored } from './autosavePayloadBuilder';
import { sanitizeRestoredAutosave } from './autosaveRestoreSanitizer';
import { tryLoadInitialPresetFromUrlOrHash } from './initialUrlPresetLoader';
import { useUnsavedChangesStore } from '../../stores/useUnsavedChangesStore';

export { tryLoadInitialPresetFromUrlOrHash };

let coldVisitorFallbackActive = false;
let initialPresetRestored = false;
let activeInitialPresetPromise: Promise<void> | null = null;
export function wasColdVisitorFallbackLoaded(): boolean { return coldVisitorFallbackActive; }
export function clearColdVisitorFallbackFlag(): void { coldVisitorFallbackActive = false; }
export function hasRestoredInitialPreset(): boolean { return initialPresetRestored; }
export function getInitialPresetLoadPromise(): Promise<void> | null { return activeInitialPresetPromise; }
export function setInitialPresetLoadPromiseForTest(p: Promise<void> | null): void { activeInitialPresetPromise = p; }

export async function loadInitialPresetPipeline(
  audio: any, sequencer: any, userProfile: any, setPresetFiles: (files: string[]) => void
): Promise<void> {
  const run = (async () => {
    coldVisitorFallbackActive = false;
    initialPresetRestored = false;
    setUnsavedSessionRestored(false);

  let savedState: any = null;
  try {
    const { getAutosave, clearAutosave } = await import('../../db');
    const rawSaved = await getAutosave();
    savedState = sanitizeRestoredAutosave(rawSaved);
    if (rawSaved && !savedState) await clearAutosave().catch(() => {});
  } catch (_) {}

  let restored = await tryLoadInitialPresetFromUrlOrHash(audio, sequencer, savedState);
  if (restored) initialPresetRestored = true;
  const lastPresetId = localStorage.getItem('girador_last_loaded_preset_id');
  const preferDirtyAutosave = Boolean(
    savedState?.hasUnsavedChanges && (!lastPresetId || savedState?.metadata?.morceauId === lastPresetId)
  );

  if (!restored && preferDirtyAutosave && savedState) {
    const savedId = (savedState?.metadata?.morceauId || '').trim() || null;
    const applied = await audio.applyPreset(savedState, {
      cloudPresetId: savedId,
      cloudPresetName: savedId ? (presetDocMetaCache.get(savedId)?.name ?? null) : null,
      syncCloudPointer: true,
      fromAutosave: true,
    });
    if (applied !== false) {
      if (savedId) audio.setActivePresetName(`cloud:${savedId}`);
      setUnsavedSessionRestored(true);
      useUnsavedChangesStore.getState().markRestoredUnsaved();
      initialPresetRestored = true;
    }
    restored = true;
  }

  if (!restored && lastPresetId) {
    try {
      const { getCloudPreset } = await import('../../cloudLibrary');
      const cloudPreset = await getCloudPreset(lastPresetId);
      if (cloudPreset?.tracks?.length) {
        const meta = cloudPreset.metadata || { toada: '', nacao: '', compositor: '', ritmo: '' };
        meta.morceauId = lastPresetId;
        cloudPreset.metadata = meta;
        const applied = await audio.applyPreset(cloudPreset, {
          cloudPresetId: lastPresetId,
          cloudPresetName: presetDocMetaCache.get(lastPresetId)?.name ?? null,
          syncCloudPointer: true,
        });
        if (applied !== false) {
          audio.setActivePresetName(`cloud:${lastPresetId}`);
          initialPresetRestored = true;
        }
        restored = true;
      } else localStorage.removeItem('girador_last_loaded_preset_id');
    } catch (_) { localStorage.removeItem('girador_last_loaded_preset_id'); }
  }

  if (!restored && savedState) {
    const savedId = (savedState?.metadata?.morceauId || '').trim() || null;
    const applied = await audio.applyPreset(savedState, {
      cloudPresetId: savedId,
      cloudPresetName: savedId ? (presetDocMetaCache.get(savedId)?.name ?? null) : null,
      syncCloudPointer: true,
      fromAutosave: true,
    });
    if (applied !== false) {
      if (savedId) audio.setActivePresetName(`cloud:${savedId}`);
      if (savedState.hasUnsavedChanges) {
        setUnsavedSessionRestored(true);
        useUnsavedChangesStore.getState().markRestoredUnsaved();
      }
      initialPresetRestored = true;
    }
    restored = true;
  }

  const groupId = resolveEffectiveStartupGroupId(userProfile?.groupId);
  try {
    const res = await fetch(`${ASSETS_BASE_URL}presets/catalog.json`);
    const ct = res.headers?.get?.('content-type') || '';
    if (!res.ok || ct.toLowerCase().includes('text/html')) throw new Error('Invalid catalog response');
    const files: string[] = await res.json();
    setPresetFiles(files);
    if (files.length > 0 && !restored) {
      if (groupId) {
        try {
          const defaultPresetId = await getDefaultGroupPresetId(groupId);
          if (defaultPresetId) {
            const { getCloudPreset } = await import('../../cloudLibrary');
            const cloudPreset = await getCloudPreset(defaultPresetId);
            if (cloudPreset?.tracks?.length) {
              const applied = await audio.applyPreset(cloudPreset, {
                cloudPresetId: defaultPresetId,
                cloudPresetName: presetDocMetaCache.get(defaultPresetId)?.name ?? null,
                syncCloudPointer: true,
              });
              if (applied !== false) {
                audio.setActivePresetName(`cloud:${defaultPresetId}`);
                initialPresetRestored = true;
              }
              return;
            }
          }
        } catch (_) {}
      }
      coldVisitorFallbackActive = !groupId;
      const defaultEmbedded = files.includes('Vou vadiar carnaval.json') ? 'Vou vadiar carnaval.json' : files[0];
      const applied = await audio.loadFallbackPreset(defaultEmbedded);
      if (applied !== false) audio.setActivePresetName(defaultEmbedded);
      restored = true;
    }
  } catch (_) {
    if (!restored) {
      coldVisitorFallbackActive = !groupId;
      const applied = await audio.loadFallbackPreset('vou-vadiar-carnaval');
      if (applied !== false) audio.setActivePresetName('Vou vadiar carnaval.json');
    }
  } finally {
    if (!restored && useSequencerStore.getState().tracks.length === 0) {
      coldVisitorFallbackActive = !groupId;
      const applied = await audio.loadFallbackPreset('vou-vadiar-carnaval').catch(() => false);
      if (applied !== false) audio.setActivePresetName('Vou vadiar carnaval.json');
    }
    if (vocalEngineService.needsRehydration()) {
      vocalEngineService.rehydrateVocalBuffers(useSequencerStore.getState().tracks).catch(() => {});
    }
  }
  })();
  activeInitialPresetPromise = run;
  try { await run; } finally { if (activeInitialPresetPromise === run) activeInitialPresetPromise = null; }
}
