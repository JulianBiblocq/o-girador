/**
 * toadaBusIdInvariant.test.ts
 * Tests unitaires Lot 9c-bis (Raccord 2) :
 * - Invariant strict de `busId` (`String(toadaBus.id)`) posé par `ensureToadaBusAndVocalTracks`
 *   et attendu par `isToadaChild`.
 * - Survie complète de `busId` sur Puxador (10) et Coro (11) à travers
 *   `sanitizeTrackLinkingAndBuses` et `migrateAndSanitizePresetTracks` sans corruption.
 */
// @ts-ignore — vitest est exécuté via npx vitest
import { describe, expect, it } from 'vitest';
import { ensureToadaBusAndVocalTracks } from '../ensureToadaBusHelper';
import { sanitizeTrackLinkingAndBuses } from '../../../contexts/audio/audioPresetLinkSanitizer';
import { migrateAndSanitizePresetTracks } from '../../../contexts/audio/audioPresetTracksMigrator';
import { isToadaChild } from '../../../stores/helpers/trackVisibilityHelpers';

describe('Lot 9c-bis — Survie de l invariant busId sur Puxador (10) / Coro (11)', () => {
  it('garantit le type string exact de busId et sa survie après sanitizeTrackLinkingAndBuses + migrateAndSanitizePresetTracks', () => {
    const ensured = ensureToadaBusAndVocalTracks([], { createMissing: true });
    const busId = String(ensured.toadaBus!.id);

    expect(typeof ensured.puxTrack?.busId).toBe('string');
    expect(typeof ensured.coroTrack?.busId).toBe('string');
    expect(ensured.puxTrack?.busId).toBe(busId);
    expect(ensured.coroTrack?.busId).toBe(busId);
    expect(isToadaChild(ensured.puxTrack!, ensured.tracks)).toBe(true);
    expect(isToadaChild(ensured.coroTrack!, ensured.tracks)).toBe(true);

    // Cas dégradé : busId numérique, isLinkFolder accidentel sur bus Toada, lien parasite sur 10/11
    const corruptedTracks: any[] = [
      { ...ensured.toadaBus!, isLinkFolder: true },
      {
        ...ensured.puxTrack!,
        busId: Number(ensured.toadaBus!.id),
        isLinkMaster: true,
        linkedToTrackId: busId,
        patterns: [
          {
            id: 801,
            name: 'Puxador Solo',
            steps: 16,
            activeSteps: ['P', ...Array(15).fill(0)],
            lyrics: ['Oi', ...Array(15).fill('')],
            notes: ['C4', ...Array(15).fill('')],
            measureAssignments: [true, false],
          },
        ],
      },
      {
        ...ensured.coroTrack!,
        busId: Number(ensured.toadaBus!.id),
        linkedToTrackId: busId,
        patterns: [
          {
            id: 802,
            name: 'Coro Resposta',
            steps: 16,
            activeSteps: ['C', ...Array(15).fill(0)],
            lyrics: ['Eh', ...Array(15).fill('')],
            notes: ['G4', ...Array(15).fill('')],
            measureAssignments: [false, true],
          },
        ],
      },
    ];

    const directSanitized = sanitizeTrackLinkingAndBuses(corruptedTracks);
    const directBus = directSanitized.find((t) => t.id === ensured.toadaBus!.id)!;
    const directPux = directSanitized.find((t) => t.instrumentIdx === 10)!;
    const directCoro = directSanitized.find((t) => t.instrumentIdx === 11)!;

    expect(directBus.isLinkFolder).toBe(false);
    expect(directPux.busId).toBe(busId);
    expect(typeof directPux.busId).toBe('string');
    expect(directCoro.busId).toBe(busId);
    expect(typeof directCoro.busId).toBe('string');
    expect(directPux.linkedToTrackId).toBeUndefined();
    expect(directCoro.linkedToTrackId).toBeUndefined();
    expect(isToadaChild(directPux, directSanitized)).toBe(true);
    expect(isToadaChild(directCoro, directSanitized)).toBe(true);

    const migrated = migrateAndSanitizePresetTracks({ version: 3, tracks: corruptedTracks }, 2, true);
    const migBus = migrated.find((t) => t.isBusFolder && t.customName === 'Toada')!;
    const migPux = migrated.find((t) => t.instrumentIdx === 10)!;
    const migCoro = migrated.find((t) => t.instrumentIdx === 11)!;

    expect(migBus.instrumentIdx).toBe(12);
    expect(migBus.isLinkFolder).toBe(false);
    expect(migPux.busId).toBe(String(migBus.id));
    expect(migCoro.busId).toBe(String(migBus.id));
    expect(isToadaChild(migPux, migrated)).toBe(true);
    expect(isToadaChild(migCoro, migrated)).toBe(true);
    expect(migCoro.patterns[0].name).toBe('Coro Resposta');
  });
});
