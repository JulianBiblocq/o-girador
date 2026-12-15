// @ts-ignore — vitest est execute via npx vitest hors devDependencies locales
import { describe, expect, it } from 'vitest';
import {
  isMestreOrAdminProfile,
  canMutatePreset,
  canDeleteCatalogPreset,
  findMestrePresetNameConflict,
} from '../presetPermissions';

const TEST_MESTRE_UID = 'uid-mestre-group-a';

describe('presetPermissions — Protection stricte des morceaux du Mestre face aux co-auteurs', () => {
  it('identifies Mestre and Admin strictly via profile roles/isSystemAdmin while excluding co-authors', () => {
    expect(isMestreOrAdminProfile({ uid: 'u1', role: 'mestre' })).toBe(true);
    expect(isMestreOrAdminProfile({ uid: 'u1', role: 'mestri' })).toBe(true);
    expect(isMestreOrAdminProfile({ uid: 'u1', role: 'admin' })).toBe(true);
    expect(isMestreOrAdminProfile({ uid: 'u1', role: 'membre', dbRole: 'mestre' })).toBe(true);
    expect(isMestreOrAdminProfile({ uid: 'u1', role: 'membre', dbRole: 'admin' })).toBe(true);
    expect(isMestreOrAdminProfile({ uid: 'sys-1', role: 'membre', isSystemAdmin: true })).toBe(true);

    // Aucun UID arbitraire sans rôle Mestre/Admin/isSystemAdmin ne reçoit de privilège
    expect(isMestreOrAdminProfile({ uid: TEST_MESTRE_UID, role: 'membre' })).toBe(false);
    // Co-auteur avec isAdminFlag=true issu de AuthContext NE DOIT PAS être Mestre/Admin
    expect(isMestreOrAdminProfile({ uid: 'co1', role: 'membre', canWriteSequenciador: true }, true)).toBe(false);
    expect(isMestreOrAdminProfile({ uid: 'co2', role: 'eleve', canWriteSequenciador: true }, true)).toBe(false);
    expect(isMestreOrAdminProfile({ uid: 'v1', role: 'visiteur' }, false)).toBe(false);
    expect(isMestreOrAdminProfile(null, true)).toBe(false);
  });

  it('restricts canMutatePreset and canDeleteCatalogPreset for co-authors strictly to their own non-sanctuarized presets', () => {
    const mestreProfile = { uid: TEST_MESTRE_UID, role: 'mestre', canWriteSequenciador: true };
    const coauthorProfile = { uid: 'coauthor-uid', role: 'membre', canWriteSequenciador: true };
    const regularEleve = { uid: 'coauthor-uid', role: 'eleve', canWriteSequenciador: false };

    const mestrePreset = { id: 'mestre-song-1', name: 'Baque Novo', ownerId: TEST_MESTRE_UID };
    const sanctuarizedPreset = { id: '29dIDjgc2vPuDnwjiy9V', name: 'Opanijé', ownerId: 'coauthor-uid' };
    const coauthorOwnPreset = { id: 'coauthor-song-1', name: 'Exercice Caixa', ownerId: 'coauthor-uid' };
    const orphanPreset = { id: 'legacy-storage', name: 'Legacy' };

    expect(canMutatePreset(mestrePreset, mestreProfile)).toBe(true);
    expect(canMutatePreset(sanctuarizedPreset, mestreProfile)).toBe(true);
    expect(canDeleteCatalogPreset(sanctuarizedPreset, mestreProfile)).toBe(false);
    expect(canDeleteCatalogPreset(mestrePreset, mestreProfile)).toBe(true);

    expect(canMutatePreset(mestrePreset, coauthorProfile)).toBe(false);
    expect(canMutatePreset(sanctuarizedPreset, coauthorProfile)).toBe(false);
    expect(canMutatePreset(orphanPreset, coauthorProfile)).toBe(false);
    expect(canMutatePreset(coauthorOwnPreset, coauthorProfile)).toBe(true);
    expect(canDeleteCatalogPreset(coauthorOwnPreset, coauthorProfile)).toBe(true);
    expect(canDeleteCatalogPreset(mestrePreset, coauthorProfile)).toBe(false);

    expect(canMutatePreset(coauthorOwnPreset, regularEleve)).toBe(false);
  });

  it('blocks normalized homonym collisions against Mestre presets in the same group for non-Mestre users', () => {
    const catalog = [
      { id: '29dIDjgc2vPuDnwjiy9V', name: 'Opanijé', ownerId: TEST_MESTRE_UID, groupId: 'Batucada-Sol' },
      { id: 'm2', name: 'Baque Virado 1', ownerId: 'mestre-nord', mestreId: 'mestre-nord', groupId: 'maracatu-nord' },
      { id: 'c1', name: 'Mon Atelier', ownerId: 'co1', mestreId: TEST_MESTRE_UID, groupId: 'batucada-sol' },
    ];
    const coauthor = { uid: 'co1', role: 'eleve', canWriteSequenciador: true, groupId: 'Batucada-Sol', mestreId: TEST_MESTRE_UID };
    const mestre = { uid: TEST_MESTRE_UID, role: 'mestre', groupId: 'Batucada-Sol' };

    expect(findMestrePresetNameConflict(catalog, '  opanije! ', coauthor, TEST_MESTRE_UID, 'batucada-sol')?.id).toBe('29dIDjgc2vPuDnwjiy9V');
    expect(findMestrePresetNameConflict(catalog, 'Baque Virado 1', coauthor, TEST_MESTRE_UID, 'batucada-sol')).toBeNull();
    expect(findMestrePresetNameConflict(catalog, 'Mon Atelier', coauthor, TEST_MESTRE_UID, 'batucada-sol')).toBeNull();
    expect(findMestrePresetNameConflict(catalog, 'Opanijé', mestre, TEST_MESTRE_UID, 'batucada-sol')).toBeNull();
  });
});
