/**
 * ensureToadaBusAndPersistence.test.ts
 * Tests unitaires Lot 9c (Chantier 1) :
 * - Normalisation du triplet canonique [Toada(12), Puxador(10), Coro(11)] et réparation d'orphelines sans doublon.
 * - Non-pollution d'un preset 100 % percussif dans migrateAndSanitizePresetTracks.
 * - Persistance aller-retour de toadaConductorSlots dans buildCurrentPresetData -> executeApplyPreset.
 * - Détection hasWrittenMusicalContent & invariant sectionImportTrackMatcher.
 */
// @ts-ignore — vitest est exécuté via npx vitest
import { describe, expect, it } from 'vitest';
import { ensureToadaBusAndVocalTracks } from '../ensureToadaBusHelper';
import { hasWrittenMusicalContent } from '../toadaImportHelpers';
import { getVisibleTimelineTrackIds } from '../../../stores/helpers/trackVisibilityHelpers';
import { migrateAndSanitizePresetTracks } from '../../../contexts/audio/audioPresetTracksMigrator';
import { buildCurrentPresetData } from '../../../contexts/audio/audioPresetDataBuilder';
import { executeApplyPreset } from '../../../contexts/audio/audioPresetApplier';
import { instantiateMissingSectionTrack } from '../../sections/sectionImportTrackMatcher';
import { useSequencerStore } from '../../../stores/useSequencerStore';
import type { ToadaConductorSlot } from '../../../types/store.types';

describe('Lot 9c Chantier 1 — Bus Toada canonique, banque sans placage et persistance slots', () => {
  const percTrack: any = {
    id: 1,
    instrumentIdx: 0,
    patterns: [{ id: 101, steps: 16, activeSteps: ['D'], notes: [], lyrics: [], measureAssignments: [true] }],
    isMute: false,
    isSolo: false,
    isHidden: false,
    volumeVal: 75,
    selectedPatternId: 101,
  };

  it('crée le triplet [Toada(12), Puxador(10), Coro(11)], répare les orphelines sans doublon et ne pollue pas les presets percussifs', () => {
    const created = ensureToadaBusAndVocalTracks([percTrack], { createMissing: true });
    expect(created.toadaBus?.instrumentIdx).toBe(12);
    expect(created.toadaBus?.isBusFolder).toBe(true);
    expect(created.toadaBus?.customName).toBe('Toada');
    expect(created.puxTrack?.instrumentIdx).toBe(10);
    expect(created.coroTrack?.instrumentIdx).toBe(11);
    expect(created.puxTrack?.busId).toBe(String(created.toadaBus?.id));
    expect(created.coroTrack?.busId).toBe(String(created.toadaBus?.id));

    const visibleWithChildren = getVisibleTimelineTrackIds({ tracks: created.tracks });
    expect(visibleWithChildren).toEqual([1, created.toadaBus!.id, created.puxTrack!.id, created.coroTrack!.id]);
    expect(new Set(visibleWithChildren).size).toBe(visibleWithChildren.length);

    const orphanTracks: any[] = [
      { id: 10, instrumentIdx: 10, patterns: [{ id: 501, steps: 16, measureAssignments: [true] }], isMute: false, isSolo: false, isHidden: false, volumeVal: 80, selectedPatternId: 501 },
      percTrack,
      { id: 11, instrumentIdx: 11, patterns: [{ id: 502, steps: 16, measureAssignments: [false] }], isMute: false, isSolo: false, isHidden: false, volumeVal: 80, selectedPatternId: 502 },
    ];
    const repaired = migrateAndSanitizePresetTracks({ version: 3, tracks: orphanTracks }, 2, true);
    const repairedBus = repaired.find((t) => t.isBusFolder && t.customName === 'Toada');
    expect(repairedBus).toBeTruthy();
    expect(repaired.find((t) => t.id === 10)?.busId).toBe(String(repairedBus!.id));
    expect(repaired.find((t) => t.id === 11)?.busId).toBe(String(repairedBus!.id));
    const visRepaired = getVisibleTimelineTrackIds({ tracks: repaired });
    expect(visRepaired.filter((id) => id === 10)).toHaveLength(1);
    expect(visRepaired.filter((id) => id === 11)).toHaveLength(1);

    const percOnly = migrateAndSanitizePresetTracks({ version: 3, tracks: [percTrack] }, 2, true);
    expect(percOnly).toHaveLength(1);
    expect(percOnly.some((t) => t.isBusFolder || t.instrumentIdx >= 10)).toBe(false);
  });

  it('détecte le contenu musical écrit et maintient busId lors du collage de section vocale', () => {
    expect(hasWrittenMusicalContent([
      { id: 1, instrumentIdx: 0, patterns: [{ id: 1, steps: 16, activeSteps: Array(16).fill(0), notes: [], lyrics: [], measureAssignments: [true] }] } as any,
    ])).toBe(false);
    expect(hasWrittenMusicalContent([percTrack])).toBe(true);

    const secTracks: any[] = [{ ...percTrack }];
    const addedVoice = instantiateMissingSectionTrack(secTracks, { instrumentId: 'puxador', instrumentIdx: 10, occurrenceIndex: 0 } as any);
    const secBus = secTracks.find((t) => t.isBusFolder && t.customName === 'Toada');
    expect(secBus).toBeTruthy();
    expect(addedVoice.busId).toBe(String(secBus!.id));
  });

  it('persiste et restaure fidèlement toadaConductorSlots dans buildCurrentPresetData -> executeApplyPreset', async () => {
    const created = ensureToadaBusAndVocalTracks([percTrack], { createMissing: true });
    const slots: ToadaConductorSlot[] = [
      { puxadorPatternId: 501, measuresCount: 2, advanceMeasures: 2 },
      { isSilenceSlot: true, measuresCount: 1, advanceMeasures: 1 },
      { puxadorPatternId: 502, coroPatternId: 601, measuresCount: 1, advanceMeasures: 1 },
    ];
    useSequencerStore.setState({ bpm: 88, totalMeasures: 4, tracks: created.tracks, toadaConductorSlots: slots });
    const built = buildCurrentPresetData({ bpm: 88, timeSig: '4/4' }, { low: 0, mid: 0, high: 0 }, { threshold: -6, ratio: 2 }, 0, {});
    expect(built.toadaConductorSlots).toEqual(slots);

    const prevWin = (globalThis as any).window;
    const prevEvt = (globalThis as any).CustomEvent;
    (globalThis as any).window = { dispatchEvent: () => true };
    (globalThis as any).CustomEvent = class { constructor(public type: string, public detail?: any) {} };
    try {
      const noop = () => {};
      const seqMock: any = {
        clearHistory: noop, setMetadata: noop, setTotalMeasures: noop, setBpmRaw: noop, setTimeSig: noop,
        setMeasureBpms: noop, setMeasureTimeSigs: noop, setMeasureBpmTransitions: noop, setMeasureVols: noop,
        setMeasureVolTransitions: noop, setLoopStartMeasure: noop, setLoopEndMeasure: noop,
        setIsLoopRegionActive: noop, setIsLooping: noop, setLetras: noop, setSongSections: noop,
        setSongMarkers: noop, setMeasureSignals: noop,
        totalMeasuresRef: { current: 4 }, measureBpmsRef: { current: [] }, measureTimeSigsRef: { current: [] },
        measureBpmTransitionsRef: { current: [] }, measureVolsRef: { current: [] }, measureVolTransitionsRef: { current: [] },
        measureCountRef: { current: 0 }, tracksRef: { current: [] },
        loopModeRef: { current: 'infinite' }, isLoopRegionActiveRef: { current: false },
        loopStartRef: { current: null }, loopEndRef: { current: null }, isLoopingRef: { current: true }, isLoopExitRequestedRef: { current: false },
      };
      const setters = { setMasterEQ: noop, setMasterCompressor: noop, setMasterVol: noop, setMasterReverbVol: noop, setReverbDecay: noop };
      const audioSyncMock = { setGlobalSwing: noop, setCurrentMeasure: noop, setIsLoading: noop };

      useSequencerStore.setState({ toadaConductorSlots: [] });
      await executeApplyPreset(built, seqMock, audioSyncMock, setters);
      expect(useSequencerStore.getState().toadaConductorSlots).toEqual(slots);

      const presetWithoutSlots = { ...built };
      delete presetWithoutSlots.toadaConductorSlots;
      await executeApplyPreset(presetWithoutSlots, seqMock, audioSyncMock, setters);
      expect(useSequencerStore.getState().toadaConductorSlots).toEqual([]);
    } finally {
      (globalThis as any).window = prevWin;
      (globalThis as any).CustomEvent = prevEvt;
    }
  });
});
