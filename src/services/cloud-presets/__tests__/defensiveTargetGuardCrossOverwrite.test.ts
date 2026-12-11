/**
 * Tests unitaires Vitest (100 % locaux, zéro Firestore de prod) du bouclier
 * `defensiveTargetGuard` contre l'écrasement croisé (même en session Mestre).
 */
// @ts-ignore — vitest est exécuté via npx vitest hors devDependencies locales
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { OFFICIAL_MESTRE_UID } from '../../../utils/presetPermissions';
import { presetDocMetaCache } from '../presetCache';
import {
  getActiveCloudPresetId,
  resetActiveCloudPresetId,
  setActiveCloudPresetId,
} from '../../../utils/cloudPresetState';

const mockGetDoc = vi.fn();

vi.mock('firebase/firestore', () => ({
  doc: vi.fn((_db, col, id) => ({ col, id })),
  getDoc: (...args: any[]) => mockGetDoc(...args),
}));

vi.mock('../../../firebase/config', () => ({
  db: {},
  auth: { currentUser: null },
}));

import { resolveDefensiveTargetPresetId } from '../defensiveTargetGuard';

const CATALOG = [
  { id: '_convencao_2', name: 'Convenção 2', isLocked: true },
  { id: 'Z2JtcmF9VgVTgNf4C9BV', name: 'De Norte a Sul', isLocked: false },
  { id: 'nawSahyNqRJK09bwmbHu', name: 'Senhor do Rosario', isLocked: true },
];

describe('defensiveTargetGuard — Bouclier anti-écrasement croisé (Mestre & co-auteurs)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    presetDocMetaCache.clear();
    resetActiveCloudPresetId();
  });

  it('détache _convencao_2 même pour le Mestre lorsque le nom demandé est "De Norte a Sul"', async () => {
    setActiveCloudPresetId('_convencao_2', {
      catalogName: 'Convenção 2',
      baselineToada: 'Convenção 2',
    });

    const res = await resolveDefensiveTargetPresetId(
      '_convencao_2',
      OFFICIAL_MESTRE_UID,
      'mestre',
      false,
      false,
      {
        requestedName: 'De Norte a Sul',
        metadataToada: 'De Norte a Sul',
        catalog: CATALOG,
        saveSource: 'modal',
        explicitUnlockConfirmed: true,
      }
    );

    expect(res.resolvedTargetId).toBeUndefined();
    expect(res.wasTitleDivergenceDetached).toBe(true);
    expect(getActiveCloudPresetId()).toBeNull();
  });

  it('détache _convencao_2 si metadata.toada correspond à un autre morceau du catalogue (De Norte a Sul)', async () => {
    const res = await resolveDefensiveTargetPresetId(
      '_convencao_2',
      OFFICIAL_MESTRE_UID,
      'mestre',
      false,
      false,
      {
        requestedName: 'Convenção 2',
        metadataToada: 'De Norte a Sul',
        catalog: CATALOG,
        saveSource: 'modal',
        explicitUnlockConfirmed: true,
      }
    );

    expect(res.resolvedTargetId).toBeUndefined();
    expect(res.wasTitleDivergenceDetached).toBe(true);
  });

  it('interdit au Mestre toute écriture implicite (quick_intercept / autosave) ou sans déverrouillage sur _convencao_2', async () => {
    await expect(
      resolveDefensiveTargetPresetId('_convencao_2', OFFICIAL_MESTRE_UID, 'mestre', false, false, {
        requestedName: 'Convenção 2',
        metadataToada: 'Convenção 2',
        catalog: CATALOG,
        saveSource: 'quick_intercept',
        explicitUnlockConfirmed: true,
      })
    ).rejects.toThrow(/Sanctuarisation/);

    await expect(
      resolveDefensiveTargetPresetId('_convencao_2', OFFICIAL_MESTRE_UID, 'mestre', false, false, {
        requestedName: 'Convenção 2',
        metadataToada: 'Convenção 2',
        catalog: CATALOG,
        saveSource: 'modal',
        explicitUnlockConfirmed: false,
      })
    ).rejects.toThrow(/Sanctuarisation/);
  });

  it('autorise le Mestre après déverrouillage volontaire explicite sur un titre concordant', async () => {
    const res = await resolveDefensiveTargetPresetId(
      '_convencao_2',
      OFFICIAL_MESTRE_UID,
      'mestre',
      false,
      false,
      {
        requestedName: 'Convenção 2',
        metadataToada: 'Convenção 2',
        catalog: CATALOG,
        saveSource: 'modal',
        explicitUnlockConfirmed: true,
      }
    );

    expect(res.resolvedTargetId).toBe('_convencao_2');
    expect(res.wasForeignTargetReset).toBe(false);
  });

  it('préserve un morceau renommé (doc.name !== baseline metadata.toada) sans faux détachement', async () => {
    const anchor = {
      activeCloudPresetId: 'nawSahyNqRJK09bwmbHu',
      loadedCatalogName: 'Senhor do Rosario',
      loadedBaselineToada: 'Ancien Titre Historique',
    };

    const res = await resolveDefensiveTargetPresetId(
      'nawSahyNqRJK09bwmbHu',
      OFFICIAL_MESTRE_UID,
      'mestre',
      false,
      false,
      {
        requestedName: 'Senhor do Rosario',
        metadataToada: 'Ancien Titre Historique',
        catalog: CATALOG,
        loadedAnchor: anchor,
        saveSource: 'modal',
        explicitUnlockConfirmed: true,
      }
    );

    expect(res.resolvedTargetId).toBe('nawSahyNqRJK09bwmbHu');
    expect(res.wasTitleDivergenceDetached).toBeUndefined();
  });
});
