/**
 * Tests unitaires du filet de secours IndexedDB (`last_unsaved_backup`) :
 * - Garde `markRestoredAsDirty()` & interception synchrone `requestProtectedAction`.
 * - Sauvegarde / lecture / purge isolée de `'current'`, titres et données vocales/vigilance.
 * - Échange mémoire sans écrasement croisé (A <-> B).
 */
// @ts-ignore — vitest est exécuté via npx vitest hors devDependencies locales
import { beforeEach, describe, expect, it, vi } from 'vitest';

const idbAutosaveStore = new Map<string, any>();

function buildFakeTransaction() {
  const tx: any = { oncomplete: null, onerror: null, onabort: null };
  const store = {
    put: (value: any) => {
      idbAutosaveStore.set(String(value.id), value);
      queueMicrotask(() => tx.oncomplete?.());
    },
    get: (key: string) => {
      const req: any = { result: undefined, onsuccess: null, onerror: null };
      queueMicrotask(() => {
        req.result = idbAutosaveStore.get(String(key));
        req.onsuccess?.();
      });
      return req;
    },
    delete: (key: string) => {
      idbAutosaveStore.delete(String(key));
      queueMicrotask(() => tx.oncomplete?.());
    },
  };
  tx.objectStore = () => store;
  return tx;
}

vi.mock('../../services/db/indexedDbCore', () => ({
  DB_NAME: 'O GiradorDB',
  DB_VERSION: 2,
  STORE_NAME: 'vocalRecordings',
  LIB_STORE_NAME: 'personalLibrary',
  AUTOSAVE_STORE_NAME: 'autosave',
  getDB: async () => ({ transaction: buildFakeTransaction }),
}));

import { useSequencerStore } from '../../stores/useSequencerStore';
import { usePaperVigilanceStore } from '../../stores/usePaperVigilanceStore';
import { useUnsavedChangesStore } from '../../stores/useUnsavedChangesStore';
import { markEditorialBaselineClean } from '../editorialDirtySignature';
import { requestProtectedAction } from '../../hooks/useUnsavedChangesTracker';
import {
  clearLastUnsavedBackup,
  getLastUnsavedBackup,
  LAST_UNSAVED_BACKUP_ID,
  resolveUnsavedBackupTitle,
  saveLastUnsavedBackupFromCurrentState,
} from '../unsavedBackupIdb';

function seedTrackState(title: string, morceauId?: string) {
  useSequencerStore.setState({
    bpm: 102,
    totalMeasures: 4,
    metadata: { toada: title, ...(morceauId ? { morceauId } : {}) } as any,
    tracks: [
      {
        id: 10,
        instrumentIdx: 10,
        isMute: false,
        volumeVal: 80,
        patterns: [
          {
            id: 501,
            steps: 16,
            activeSteps: Array(16).fill(0),
            measureAssignments: [true, true, false, false],
            vocalMode: 'recorded',
            hasVocalAudio: true,
            vocalAudioData: 'data:audio/webm;base64,INLINE_SECRET',
            vocalAudioUrl: 'https://cdn.example.test/toada-501.webm',
          },
        ],
      } as any,
    ],
  });
}

describe('unsavedBackupIdb — filet de secours local et garde post-restauration', () => {
  beforeEach(() => {
    idbAutosaveStore.clear();
    idbAutosaveStore.set('current', { id: 'current', data: { title: 'Autosave F5' } });
    useUnsavedChangesStore.setState({
      isDirty: false,
      baselineSignature: null,
      pendingAction: null,
      canEditActive: true,
      restoredUnsavedSession: false,
      lastBackupMeta: null,
    });
    usePaperVigilanceStore.setState({ points: [], activeFocusPoint: null, activeSequencerScoreId: null });
    seedTrackState('Toada A', 'cloud-a');
  });

  it('maintient isDirty === true via markRestoredAsDirty et intercepte synchronement requestProtectedAction', () => {
    markEditorialBaselineClean();
    expect(useUnsavedChangesStore.getState().isDirty).toBe(false);

    useUnsavedChangesStore.getState().markRestoredAsDirty();
    const state = useUnsavedChangesStore.getState();
    expect(state.isDirty).toBe(true);
    expect(state.baselineSignature).toBe('__restored_unsaved_backup__');

    const protectedCallback = vi.fn();
    requestProtectedAction(true, protectedCallback);

    expect(protectedCallback).not.toHaveBeenCalled();
    expect(useUnsavedChangesStore.getState().pendingAction).toBe(protectedCallback);
  });

  it('sauvegarde, lit et purge last_unsaved_backup sans toucher à current ni conserver Morceau Actif', async () => {
    expect(resolveUnsavedBackupTitle('Morceau Actif', 'Chantier Fallback')).toBe('Chantier Fallback');
    expect(resolveUnsavedBackupTitle('Morceau Actif', 'Morceau Actif')).toBe('');

    seedTrackState('', 'cloud-b');
    usePaperVigilanceStore.setState({
      points: [
        {
          id: 'cloud-b__Intro__alfaias__0',
          scoreId: 'cloud-b',
          sectionName: 'Intro',
          roleKey: 'alfaias',
          stepIndex: 0,
          reason: 'ocr_doubt',
        },
      ],
    });

    const meta = await saveLastUnsavedBackupFromCurrentState('Baque de Resgate');
    expect(meta).toMatchObject({ title: 'Baque de Resgate', totalMeasures: 4 });

    const record = await getLastUnsavedBackup();
    expect(record?.id).toBe(LAST_UNSAVED_BACKUP_ID);
    expect(record?.activeCloudPresetId).toBe('cloud-b');
    expect(record?.vigilancePoints).toHaveLength(1);
    const savedPattern = record?.data?.tracks?.[0]?.patterns?.[0];
    expect(savedPattern?.vocalAudioData).toBeUndefined();
    expect(savedPattern?.vocalAudioUrl).toBe('https://cdn.example.test/toada-501.webm');
    expect(idbAutosaveStore.get('current')?.data?.title).toBe('Autosave F5');

    await clearLastUnsavedBackup();
    expect(await getLastUnsavedBackup()).toBeNull();
    expect(idbAutosaveStore.get('current')?.data?.title).toBe('Autosave F5');
  });

  it('préserve l’échange mémoire A <-> B sans écrasement croisé lors d’une restauration avec interception', async () => {
    seedTrackState('Travail B', 'cloud-b');
    await saveLastUnsavedBackupFromCurrentState();

    seedTrackState('Travail A', 'cloud-a');
    markEditorialBaselineClean();
    useSequencerStore.setState({ bpm: 118 });

    // 1. Lecture en mémoire AVANT requestProtectedAction
    const recordB = await getLastUnsavedBackup();
    expect(recordB?.title).toBe('Travail B');

    let appliedTitle = '';
    requestProtectedAction(true, async () => {
      appliedTitle = recordB?.data?.metadata?.toada || '';
      useUnsavedChangesStore.getState().markRestoredAsDirty();
    });

    // 2. Simulation de « Ignorer les modifications » sur A : écrit A dans IDB puis exécute l'action en attente
    const metaA = await saveLastUnsavedBackupFromCurrentState();
    useUnsavedChangesStore.getState().setLastBackupMeta(metaA);
    await useUnsavedChangesStore.getState().confirmAndRunPending();

    expect(appliedTitle).toBe('Travail B');
    expect(useUnsavedChangesStore.getState().isDirty).toBe(true);
    expect((await getLastUnsavedBackup())?.title).toBe('Travail A');
    expect(useUnsavedChangesStore.getState().lastBackupMeta?.title).toBe('Travail A');
  });
});
