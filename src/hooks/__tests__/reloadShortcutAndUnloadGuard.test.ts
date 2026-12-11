/**
 * Tests unitaires Vitest pour :
 * - L'interception clavier `F5` / `Ctrl+R` / `Cmd+R` vers la modale Cordel d'actualisation
 * - L'assainissement de `beforeunload` (risques réels uniquement + désarmement `allowImmediateReloadRef`)
 * - L'absence de faux positif `isDirty` après chargement d'un morceau avec sections répétées (ex. Convenção 2)
 */
// @ts-ignore — vitest est exécuté via npx vitest hors devDependencies locales
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  handleReloadShortcutKeyDown,
  isBrowserReloadShortcut,
} from '../useReloadShortcutGuard';
import {
  allowImmediateReloadRef,
  beginCloudBounceInFlight,
  beginCloudSaveInFlight,
  endCloudBounceInFlight,
  endCloudSaveInFlight,
  flushAutosaveBeforeReload,
  registerImmediateAutosaveFlush,
  resetUnloadProtectionForTests,
  setAutosavePending,
  shouldBlockNativeBeforeUnload,
} from '../../utils/unloadProtectionRegistry';
import { useUnsavedChangesStore } from '../../stores/useUnsavedChangesStore';
import { normalizeAppliedMeasureArrays } from '../../contexts/audio/audioPresetApplierHelpers';
import { computeEditorialDirtySignature } from '../../utils/editorialDirtySignature';
import { useSequencerStore } from '../../stores/useSequencerStore';

function createKeyEvent(opts: Partial<KeyboardEvent> & { key: string }): KeyboardEvent {
  return {
    key: opts.key,
    ctrlKey: Boolean(opts.ctrlKey),
    metaKey: Boolean(opts.metaKey),
    altKey: Boolean(opts.altKey),
    shiftKey: Boolean(opts.shiftKey),
    preventDefault: vi.fn(),
    stopPropagation: vi.fn(),
  } as unknown as KeyboardEvent;
}

describe('Interception F5 / Ctrl+R / Cmd+R & assainissement beforeunload', () => {
  beforeEach(() => {
    resetUnloadProtectionForTests();
    useUnsavedChangesStore.setState({
      isDirty: false,
      canEditActive: true,
      isReloadModalOpen: false,
      baselineSignature: 'base-sig',
      restoredUnsavedSession: false,
      pendingAction: null,
    });
  });

  it('reconnaît F5, Ctrl+R et Cmd+R mais ignore Alt+R et les autres touches', () => {
    expect(isBrowserReloadShortcut(createKeyEvent({ key: 'F5' }))).toBe(true);
    expect(isBrowserReloadShortcut(createKeyEvent({ key: 'r', ctrlKey: true }))).toBe(true);
    expect(isBrowserReloadShortcut(createKeyEvent({ key: 'R', metaKey: true }))).toBe(true);
    expect(isBrowserReloadShortcut(createKeyEvent({ key: 'r', ctrlKey: true, altKey: true }))).toBe(false);
    expect(isBrowserReloadShortcut(createKeyEvent({ key: 'r' }))).toBe(false);
  });

  it('intercepte F5 / Ctrl+R et ouvre la modale Cordel lorsque isDirty === true et éditeur actif', () => {
    useUnsavedChangesStore.setState({ isDirty: true, canEditActive: true, isReloadModalOpen: false });

    const f5 = createKeyEvent({ key: 'F5' });
    expect(handleReloadShortcutKeyDown(f5)).toBe(true);
    expect(f5.preventDefault).toHaveBeenCalledTimes(1);
    expect(f5.stopPropagation).toHaveBeenCalledTimes(1);
    expect(useUnsavedChangesStore.getState().isReloadModalOpen).toBe(true);

    useUnsavedChangesStore.getState().closeReloadModal();
    const ctrlR = createKeyEvent({ key: 'r', ctrlKey: true });
    expect(handleReloadShortcutKeyDown(ctrlR)).toBe(true);
    expect(ctrlR.preventDefault).toHaveBeenCalledTimes(1);
    expect(useUnsavedChangesStore.getState().isReloadModalOpen).toBe(true);
  });

  it('laisse Chrome actualiser librement lorsque isDirty === false ou non éditeur', () => {
    useUnsavedChangesStore.setState({ isDirty: false, canEditActive: true, isReloadModalOpen: false });
    const cleanF5 = createKeyEvent({ key: 'F5' });
    expect(handleReloadShortcutKeyDown(cleanF5)).toBe(false);
    expect(cleanF5.preventDefault).not.toHaveBeenCalled();
    expect(useUnsavedChangesStore.getState().isReloadModalOpen).toBe(false);

    useUnsavedChangesStore.setState({ isDirty: true, canEditActive: false, isReloadModalOpen: false });
    const visitorCtrlR = createKeyEvent({ key: 'r', ctrlKey: true });
    expect(handleReloadShortcutKeyDown(visitorCtrlR)).toBe(false);
    expect(visitorCtrlR.preventDefault).not.toHaveBeenCalled();
  });

  it('n arme beforeunload que sur risque réel et le désarme avec allowImmediateReloadRef', async () => {
    expect(shouldBlockNativeBeforeUnload(false)).toBe(false);

    expect(shouldBlockNativeBeforeUnload(true)).toBe(true);

    beginCloudSaveInFlight();
    expect(shouldBlockNativeBeforeUnload(false)).toBe(true);
    endCloudSaveInFlight();
    expect(shouldBlockNativeBeforeUnload(false)).toBe(false);

    beginCloudBounceInFlight();
    expect(shouldBlockNativeBeforeUnload(false)).toBe(true);
    endCloudBounceInFlight();
    expect(shouldBlockNativeBeforeUnload(false)).toBe(false);

    setAutosavePending(true);
    expect(shouldBlockNativeBeforeUnload(false)).toBe(true);

    const flushSpy = vi.fn(async () => {});
    registerImmediateAutosaveFlush(flushSpy);
    await flushAutosaveBeforeReload();
    expect(flushSpy).toHaveBeenCalledTimes(1);
    expect(shouldBlockNativeBeforeUnload(false)).toBe(false);

    beginCloudSaveInFlight();
    allowImmediateReloadRef.current = true;
    expect(shouldBlockNativeBeforeUnload(true)).toBe(false);
  });

  it('normalise les tableaux de mesures et measureSignals avant la baseline pour éviter tout faux positif isDirty', () => {
    const normalized = normalizeAppliedMeasureArrays(
      {
        bpm: 104,
        timeSig: '6/8',
        measureBpms: [104, 104],
        measureTimeSigs: ['6/8'],
        measureSignals: ['sig-1'],
        songSections: [
          { id: 's1', name: 'Luanda base', startMeasure: 1, endMeasure: 3, repeatCount: 3, level: 0 },
        ],
      },
      31
    );

    expect(normalized.expandedMeasures).toHaveLength(31);
    expect(normalized.loadedSignals).toHaveLength(31);
    expect(normalized.loadedSignals[0]).toBe('sig-1');
    expect(normalized.loadedSignals[30]).toBeNull();
    expect(normalized.loadedBpms).toHaveLength(31);
    expect(normalized.loadedTimeSigs).toHaveLength(31);
    expect(normalized.loadedTimeSigs[30]).toBe('6/8');

    useSequencerStore.setState({
      totalMeasures: 31,
      bpm: 104,
      timeSig: '6/8',
      measureBpms: normalized.loadedBpms,
      measureTimeSigs: normalized.loadedTimeSigs,
      measureSignals: normalized.loadedSignals,
    });
    const baseline = computeEditorialDirtySignature();
    useUnsavedChangesStore.getState().setBaselineClean(baseline);
    expect(useUnsavedChangesStore.getState().isDirty).toBe(false);
    expect(computeEditorialDirtySignature()).toBe(baseline);
  });
});
