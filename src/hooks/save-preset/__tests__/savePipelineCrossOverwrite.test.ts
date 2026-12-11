/**
 * Tests unitaires Vitest du pipeline de sauvegarde et de l'application atomique :
 * - Scénario exact Mestre + `_convencao_2` + `De Norte a Sul` (`resolveSavePresetTarget`, `quickInterceptSaveAction`)
 * - Garde-fou A : morceaux renommés (`loadedBaselineToada`) & autosave IndexedDB
 * - Garde-fou B : anti-race `executeApplyPreset` (zéro état chimérique + compteur `isLoading`)
 */
// @ts-ignore — vitest est exécuté via npx vitest hors devDependencies locales
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { OFFICIAL_MESTRE_UID } from '../../../utils/presetPermissions';
import {
  resolveInitialSaveName,
  shouldDetachAutosaveCloudId,
} from '../../../utils/presetTargetIntegrity';
import { resetActiveCloudPresetId, setActiveCloudPresetId } from '../../../utils/cloudPresetState';
import { useSequencerStore } from '../../../stores/useSequencerStore';

const mockSavePresetToCloud = vi.fn();
const mockFetchCloudPresets = vi.fn(async () => []);
const mockRestoreVocals = vi.fn(async () => {});

vi.mock('../../../cloudLibrary', () => ({
  savePresetToCloud: (...args: any[]) => mockSavePresetToCloud(...args),
  fetchCloudPresets: (...args: any[]) => mockFetchCloudPresets(...args),
}));

vi.mock('../../../db', () => ({
  savePresetToLibrary: vi.fn(async () => {}),
}));

vi.mock('../../../services/cloud-presets/presetToadaMasterSync', () => ({
  syncPresetMasterToToadaCloud: vi.fn(async () => ({ officialBpm: 100 })),
}));

vi.mock('../../../contexts/audio/audioPresetVocalRestorer', () => ({
  restorePresetVocalRecordings: (...args: any[]) => mockRestoreVocals(...args),
}));

vi.mock('../../../audio/vocalEngineService', () => ({
  vocalEngineService: {
    disposeAllVocalPlayers: vi.fn(),
    rehydrateVocalBuffers: vi.fn(async () => {}),
  },
}));

vi.mock('../../../hooks/useAudioSync', () => ({
  invalidateAudioParamsCache: vi.fn(),
}));

import { resolveSavePresetTarget } from '../resolveSavePresetTarget';
import { executeQuickInterceptCloudSave } from '../quickInterceptSaveAction';
import {
  executeApplyPreset,
  resetApplyPresetGenerationForTests,
} from '../../../contexts/audio/audioPresetApplier';

const MESTRE_PROFILE = {
  uid: OFFICIAL_MESTRE_UID,
  role: 'mestre',
  groupId: 'samambaia',
  canWriteSequenciador: true,
};

const CATALOG: any[] = [
  { id: '_convencao_2', name: 'Convenção 2', ownerId: OFFICIAL_MESTRE_UID, isLocked: true },
  { id: 'Z2JtcmF9VgVTgNf4C9BV', name: 'De Norte a Sul', ownerId: OFFICIAL_MESTRE_UID, isLocked: false },
  { id: 'nawSahyNqRJK09bwmbHu', name: 'Senhor do Rosario', ownerId: OFFICIAL_MESTRE_UID, isLocked: true },
];

describe('Pipeline de sauvegarde — Verrous anti-écrasement croisé & atomicité', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetActiveCloudPresetId();
    resetApplyPresetGenerationForTests();
  });

  it('Garde-fou A : préserve doc.name sur un morceau renommé tant que toada reste sur sa baseline', () => {
    const anchor = {
      activeCloudPresetId: 'nawSahyNqRJK09bwmbHu',
      loadedCatalogName: 'Senhor do Rosario',
      loadedBaselineToada: 'Ancien Titre Interne',
    };
    const stable = resolveInitialSaveName({
      metadataToada: 'Ancien Titre Interne',
      activePreset: CATALOG[2],
      loadedAnchor: anchor,
      catalog: CATALOG,
    });
    expect(stable).toEqual({ initialName: 'Senhor do Rosario', isDivergentFromActive: false });

    const edited = resolveInitialSaveName({
      metadataToada: 'De Norte a Sul',
      activePreset: CATALOG[2],
      loadedAnchor: anchor,
      catalog: CATALOG,
    });
    expect(edited).toEqual({ initialName: 'De Norte a Sul', isDivergentFromActive: true });

    expect(shouldDetachAutosaveCloudId('nawSahyNqRJK09bwmbHu', 'Ancien Titre Interne', 'Senhor do Rosario', CATALOG)).toBe(false);
    expect(shouldDetachAutosaveCloudId('_convencao_2', 'De Norte a Sul', 'Convenção 2', CATALOG)).toBe(true);
  });

  it('resolveSavePresetTarget détache _convencao_2 vers De Norte a Sul et bloque toute cible verrouillée non déverrouillée', async () => {
    const alertAsync = vi.fn(async () => {});
    const resolved = await resolveSavePresetTarget({
      presetName: 'De Norte a Sul',
      metadataToada: 'De Norte a Sul',
      saveSource: 'modal',
      explicitUnlockConfirmed: false,
      userProfile: MESTRE_PROFILE,
      matchedPreset: CATALOG[0],
      loadedMorceauId: '_convencao_2',
      cloudPresets: CATALOG,
      lang: 'fr',
      alertAsync,
    });
    expect(resolved.aborted).toBe(false);
    expect(resolved.targetDocId).toBe('Z2JtcmF9VgVTgNf4C9BV');

    const blocked = await resolveSavePresetTarget({
      presetName: 'Convenção 2',
      metadataToada: 'Convenção 2',
      saveSource: 'modal',
      explicitUnlockConfirmed: false,
      userProfile: MESTRE_PROFILE,
      matchedPreset: CATALOG[0],
      loadedMorceauId: '_convencao_2',
      cloudPresets: CATALOG,
      lang: 'fr',
      alertAsync,
    });
    expect(blocked.aborted).toBe(true);
    expect(alertAsync).toHaveBeenCalledTimes(1);
  });

  it('executeQuickInterceptCloudSave interdit strictement tout écrasement de _convencao_2 par le Mestre', async () => {
    setActiveCloudPresetId('_convencao_2', { catalogName: 'Convenção 2', baselineToada: 'Convenção 2' });
    useSequencerStore.getState().setMetadata({ toada: 'De Norte a Sul', nacao: '', compositor: '', ritmo: '', rhythmSignals: [] });

    const res = await executeQuickInterceptCloudSave({
      presetName: 'Convenção 2',
      lang: 'fr',
      userProfile: MESTRE_PROFILE,
      policy: { canPublishToGroup: true, isSuperAdmin: false, canUploadVocalCloud: true } as any,
      isMestre: true,
      effectiveMestreId: OFFICIAL_MESTRE_UID,
      effectiveGroupId: 'samambaia',
      activePreset: CATALOG[0],
      loadedMorceauId: '_convencao_2',
      isUpdateInPlace: true,
      cloudPresets: CATALOG,
      audio: { getCurrentPresetData: () => ({}) },
      sequencer: {},
      queryClient: { invalidateQueries: vi.fn() } as any,
    });

    expect(res.ok).toBe(false);
    expect(mockSavePresetToCloud).not.toHaveBeenCalled();
  });

  it('Garde-fou B : executeApplyPreset empêche toute chimère entre un preset lent (De Norte a Sul) et un preset rapide (Convenção 2)', async () => {
    let releaseSlow!: () => void;
    let calls = 0;
    mockRestoreVocals.mockImplementation(
      () => new Promise<void>((resolve) => {
        calls += 1;
        if (calls === 1) releaseSlow = resolve;
        else resolve();
      })
    );

    const loadingHistory: boolean[] = [];
    const seqMock: any = {
      clearHistory: vi.fn(), setMetadata: vi.fn(), setTotalMeasures: vi.fn(), setBpmRaw: vi.fn(),
      setTimeSig: vi.fn(), setMeasureBpms: vi.fn(), setMeasureTimeSigs: vi.fn(),
      setMeasureBpmTransitions: vi.fn(), setMeasureVols: vi.fn(), setMeasureVolTransitions: vi.fn(),
      setSongSections: vi.fn(), setSongMarkers: vi.fn(), setMeasureSignals: vi.fn(), setLetras: vi.fn(),
      setLoopStartMeasure: vi.fn(), setLoopEndMeasure: vi.fn(), setIsLoopRegionActive: vi.fn(),
      setLoopMode: vi.fn(), setIsLooping: vi.fn(),
      totalMeasuresRef: { current: 8 }, measureBpmsRef: { current: [] }, measureTimeSigsRef: { current: [] },
      measureBpmTransitionsRef: { current: [] }, measureVolsRef: { current: [] },
      measureVolTransitionsRef: { current: [] }, measureCountRef: { current: 0 }, tracksRef: { current: [] },
    };
    const audioSyncMock: any = {
      setGlobalSwing: vi.fn(),
      setCurrentMeasure: vi.fn(),
      setIsLoading: vi.fn((v: boolean) => loadingHistory.push(v)),
    };
    const setters = {
      setMasterEQ: vi.fn(), setMasterCompressor: vi.fn(), setMasterVol: vi.fn(),
      setMasterReverbVol: vi.fn(), setReverbDecay: vi.fn(),
    };

    const slowPromise = executeApplyPreset(
      { bpm: 100, totalMeasures: 56, metadata: { toada: 'De Norte a Sul' }, tracks: [{ id: 1, instrumentIdx: 0, patterns: [] }] },
      seqMock, audioSyncMock, setters,
      { cloudPresetId: 'Z2JtcmF9VgVTgNf4C9BV', cloudPresetName: 'De Norte a Sul', syncCloudPointer: true }
    );
    const fastApplied = await executeApplyPreset(
      { bpm: 92, totalMeasures: 31, metadata: { toada: 'Convenção 2' }, tracks: [{ id: 2, instrumentIdx: 1, patterns: [] }] },
      seqMock, audioSyncMock, setters,
      { cloudPresetId: '_convencao_2', cloudPresetName: 'Convenção 2', syncCloudPointer: true }
    );
    expect(fastApplied).toBe(true);
    expect(loadingHistory.at(-1)).toBe(true);

    releaseSlow();
    const slowApplied = await slowPromise;
    expect(slowApplied).toBe(false);
    expect(loadingHistory.at(-1)).toBe(false);
    expect(useSequencerStore.getState().metadata?.toada).toBe('Convenção 2');
    expect(useSequencerStore.getState().metadata?.morceauId).toBe('_convencao_2');
    expect(useSequencerStore.getState().totalMeasures).toBe(31);
    expect(useSequencerStore.getState().bpm).toBe(92);
  });
});
