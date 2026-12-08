/**
 * toadaNonDestructiveReimport.test.ts
 * Tests unitaires Lot 9c-bis (Raccord 1) :
 * - Traçabilité `cantadorPatternId` et `vocalAudioUrl` dans `convertToadaPattern`.
 * - Ré-import non destructif du même `toadaPackId` en mode banque (`deployStartMeasureIdx: null`) :
 *   préservation de `Pattern.id`, `measureAssignments` sur M5, `vocalClip.nudgeMs`, mise à jour
 *   audio/pas et cohérence de `toadaConductorSlots` sans doublon.
 * - Cascade d'appariement 3 niveaux (cantadorPatternId -> nom normalisé -> index à cardinalités égales).
 */
// @ts-ignore — vitest est exécuté via npx vitest
import { afterEach, describe, expect, it } from 'vitest';
import { convertToadaPattern } from '../../toadaPatternConverter';
import { importToadaPackIntoSequencer } from '../../toadaPackImporter';
import { matchIncomingToadaPatternsToExisting } from '../toadaReimportMatcher';
import { setVocalDecodeContextForTests } from '../../../audio/vocal/vocalRehydration';
import { useSequencerStore } from '../../../stores/useSequencerStore';
import { useAudioStore } from '../../../stores/useAudioStore';
import type { Pattern } from '../../../types/pattern.types';

function installMockIndexedDb() {
  const vocalMap = new Map<number | string, any>();
  const makeStore = () => ({
    put(val: any) { vocalMap.set(val.patternId, val); },
    delete(k: any) { vocalMap.delete(k); },
    clear() { vocalMap.clear(); },
    get(k: any) {
      const req: any = { result: vocalMap.get(k), onsuccess: null, onerror: null };
      queueMicrotask(() => req.onsuccess?.());
      return req;
    },
    getAll() {
      const req: any = { result: Array.from(vocalMap.values()), onsuccess: null, onerror: null };
      queueMicrotask(() => req.onsuccess?.());
      return req;
    },
  });
  const mockDb = {
    objectStoreNames: { contains: () => true },
    transaction: () => {
      const store = makeStore();
      const tx: any = { objectStore: () => store, oncomplete: null, onerror: null, onabort: null };
      queueMicrotask(() => tx.oncomplete?.());
      return tx;
    },
  };
  (globalThis as any).indexedDB = {
    open: () => {
      const req: any = { result: mockDb, onupgradeneeded: null, onsuccess: null, onerror: null };
      queueMicrotask(() => req.onsuccess?.());
      return req;
    },
  };
}

function makeSimpleAudioBuffer(tagLength: number): AudioBuffer {
  const ch0 = new Float32Array(tagLength);
  return {
    sampleRate: 16000,
    length: tagLength,
    duration: tagLength / 16000,
    numberOfChannels: 1,
    getChannelData: () => ch0,
    copyFromChannel: (dst: Float32Array, _c: number, start = 0) => dst.set(ch0.subarray(start, start + dst.length)),
    copyToChannel: (src: Float32Array, _c: number, start = 0) => ch0.set(src, start),
  } as unknown as AudioBuffer;
}

describe('Lot 9c-bis — Ré-import non destructif Toada & cantadorPatternId', () => {
  afterEach(() => {
    setVocalDecodeContextForTests(null);
  });

  it('renseigne cantadorPatternId et vocalAudioUrl lors de la conversion de motif Toada', () => {
    const converted = convertToadaPattern(
      {
        id: 'cant_pat_42',
        name: 'Chamada',
        measuresCount: 1,
        audioUrl: 'https://storage.example/chamada.wav',
        mainSteps: [{ active: true, note: 'C4', syllable: 'O' }],
      },
      'puxador',
      7001,
      88,
      8
    );
    expect(converted.cantadorPatternId).toBe('cant_pat_42');
    expect(converted.vocalAudioUrl).toBe('https://storage.example/chamada.wav');

    const noUrl = convertToadaPattern({ id: 99, name: 'Coro', measuresCount: 1, mainSteps: [] }, 'coro', 7002, 88, 8);
    expect(noUrl.cantadorPatternId).toBe('99');
    expect(noUrl.vocalAudioUrl).toBeUndefined();
  });

  it('préserve Pattern.id, measureAssignments sur M5, nudgeMs et toadaConductorSlots au ré-import du même pack', async () => {
    installMockIndexedDb();
    setVocalDecodeContextForTests({
      sampleRate: 16000,
      decodeAudioData: async (ab: ArrayBuffer) => {
        const bytes = new Uint8Array(ab);
        return makeSimpleAudioBuffer((bytes[0] || 1) * 100);
      },
    } as unknown as AudioContext);

    const m5Assigned = [false, false, false, false, true, false, false, false];
    const m6Assigned = [false, false, false, false, false, true, false, false];
    const initialTracks: any[] = [
      { id: 900, instrumentIdx: 12, isBusFolder: true, customName: 'Toada', patterns: [], isMute: false, isSolo: false, isHidden: false, volumeVal: 75, selectedPatternId: -1 },
      {
        id: 10, instrumentIdx: 10, busId: '900', isMute: false, isSolo: false, isHidden: false, volumeVal: 80, selectedPatternId: 5001,
        patterns: [{
          id: 5001, name: 'Ancien Puxador', cantadorPatternId: 'cant_pux_1', steps: 16,
          activeSteps: ['P', ...Array(15).fill(0)], lyrics: ['Old', ...Array(15).fill('')], notes: ['C4', ...Array(15).fill('')],
          measureAssignments: [...m5Assigned], hasVocalAudio: true, vocalMode: 'micro', vocalBaseBpm: 86,
          vocalClip: { id: 5001, patternId: 5001, baseBpm: 86, sampleBpm: 86, recordedBpm: 86, trimStartSec: 0, trimEndSec: 1, nudgeMs: 37, anacrusisBeats: 0 },
        }],
      },
      {
        id: 11, instrumentIdx: 11, busId: '900', isMute: false, isSolo: false, isHidden: false, volumeVal: 80, selectedPatternId: 6001,
        patterns: [{
          id: 6001, name: 'Ancien Coro', cantadorPatternId: 'cant_coro_1', steps: 16,
          activeSteps: ['C', ...Array(15).fill(0)], lyrics: ['OldC', ...Array(15).fill('')], notes: ['D4', ...Array(15).fill('')],
          measureAssignments: [...m6Assigned], hasVocalAudio: true, vocalMode: 'micro', vocalBaseBpm: 86,
          vocalClip: { id: 6001, patternId: 6001, baseBpm: 86, sampleBpm: 86, recordedBpm: 86, trimStartSec: 0, trimEndSec: 1, nudgeMs: -18, anacrusisBeats: 0 },
        }],
      },
    ];

    useAudioStore.setState({ vocalBuffers: {}, vocalBlobs: {} });
    useSequencerStore.setState({
      bpm: 88, totalMeasures: 8, measureBpms: Array(8).fill(88), tracks: initialTracks,
      metadata: { toada: 'Toada V1', nacao: '', compositor: '', ritmo: '', toadaPackId: 'pack_same_01' },
      toadaConductorSlots: [],
    });

    const b64Tag9 = Buffer.from([9, 1, 2, 3]).toString('base64');
    const b64Tag7 = Buffer.from([7, 1, 2, 3]).toString('base64');
    const reimportPack = {
      id: 'pack_same_01',
      title: 'Toada V2',
      bpm: 88,
      patterns: [
        {
          id: 'cant_pux_1', role: 'puxador', name: 'Puxador Renommé', measuresCount: 1, recordedBpm: 88,
          audioBase64: b64Tag9, audioUrl: 'https://cdn.example/pux_v2.wav',
          mainSteps: [{ active: true, note: 'E4', syllable: 'NewPux' }],
        },
        {
          id: 'cant_coro_1', role: 'coro', name: 'Coro Renommé', measuresCount: 1, recordedBpm: 88,
          audioBase64: b64Tag7, audioUrl: 'https://cdn.example/coro_v2.wav',
          mainSteps: [{ active: true, note: 'G4', syllable: 'NewCoro' }],
        },
      ],
      slots: [
        { puxadorPatternId: 'cant_pux_1', coroPatternId: 'cant_coro_1', measuresCount: 1 },
      ],
    };

    const res = await importToadaPackIntoSequencer(null, {
      pack: reimportPack,
      deployStartMeasureIdx: null,
      preserveMasterBpm: true,
      suppressToast: true,
    });
    expect(res.success).toBe(true);

    const stateAfter = useSequencerStore.getState();
    const puxTrack = stateAfter.tracks.find((t) => t.id === 10)!;
    const coroTrack = stateAfter.tracks.find((t) => t.id === 11)!;
    expect(puxTrack.patterns).toHaveLength(1);
    expect(coroTrack.patterns).toHaveLength(1);

    const puxPat = puxTrack.patterns[0];
    const coroPat = coroTrack.patterns[0];
    expect(puxPat.id).toBe(5001);
    expect(puxPat.cantadorPatternId).toBe('cant_pux_1');
    expect(puxPat.vocalAudioUrl).toBe('https://cdn.example/pux_v2.wav');
    expect(puxPat.measureAssignments).toEqual(m5Assigned);
    expect(puxPat.vocalClip?.nudgeMs).toBe(37);
    expect(puxPat.lyrics[0]).toBe('NewPux');
    expect(puxPat.notes[0]).toBe('E4');

    expect(coroPat.id).toBe(6001);
    expect(coroPat.measureAssignments).toEqual(m6Assigned);
    expect(coroPat.vocalClip?.nudgeMs).toBe(-18);
    expect(coroPat.lyrics[0]).toBe('NewCoro');

    expect(useAudioStore.getState().vocalBuffers['10_5001']?.length).toBe(900);
    expect(useAudioStore.getState().vocalBuffers['11_6001']?.length).toBe(700);
    expect(stateAfter.toadaConductorSlots).toEqual([
      { puxadorPatternId: 5001, coroPatternId: 6001, measuresCount: 1, advanceMeasures: 1, isSilenceSlot: false },
    ]);
  });

  it('applique la cascade d appariement (1: cantadorPatternId, 2: nom normalisé, 3: même index si cardinalités égales)', () => {
    const existingPux: Pattern[] = [
      { id: 101, name: 'Refrão 1', steps: 16, activeSteps: ['P'], lyrics: ['a'], notes: ['C4'], measureAssignments: [true] },
      { id: 102, name: 'Couplet Ancien', steps: 16, activeSteps: ['P'], lyrics: ['b'], notes: ['D4'], measureAssignments: [false] },
    ];
    const matchesByNameAndFallback = matchIncomingToadaPatternsToExisting(
      [
        { id: 'c_new_a', role: 'puxador', name: 'Couplet Renommé' },
        { id: 'c_new_b', role: 'puxador', name: '  refrao   1 ' },
      ],
      existingPux,
      []
    );
    expect(matchesByNameAndFallback.get(1)?.id).toBe(101);
    expect(matchesByNameAndFallback.get(0)?.id).toBe(102);

    const matchesByIndex = matchIncomingToadaPatternsToExisting(
      [
        { id: 'x1', role: 'puxador', name: 'Titre A' },
        { id: 'x2', role: 'puxador', name: 'Titre B' },
      ],
      existingPux,
      []
    );
    expect(matchesByIndex.get(0)?.id).toBe(101);
    expect(matchesByIndex.get(1)?.id).toBe(102);
  });
});
