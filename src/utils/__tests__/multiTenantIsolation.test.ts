/**
 * multiTenantIsolation.test.ts — Non-régression de l'étanchéité SaaS multi-tenant (< 115 lignes).
 * Vérifie : zéro repli codé en dur au démarrage visiteur, sélection Vitrine (`isShowcase` / `admin_global` hors `isDraft`),
 * isolation stricte entre associations (`batucada-sol`, `nacao-estrela`, `samba`, `sambareggae`, `samambaia`)
 * et résolution multi-casse générique rétrocompatible pour tout groupe existant.
 */
// @ts-ignore — vitest est exécuté via npx vitest hors devDependencies locales
import { describe, expect, it } from 'vitest';
import {
  buildTenantGroupQueryVariants,
  isTenantScopedDocAuthorized,
  pickVisitorShowcaseCloudPreset,
  resolveEffectiveStartupGroupId,
} from '../../services/cloud-common/cloudTenantAuthGuard';
import { isPresetAuthorized } from '../../services/cloud-presets/presetAuthorization';
import { areGroupIdsEquivalent, buildGroupIdCaseVariants } from '../tenantGroupHelpers';

describe('multiTenantIsolation — étanchéité SaaS & rétrocompatibilité multi-casse générique', () => {
  it('ne replie jamais un visiteur sans groupe et sélectionne la Vitrine hors brouillons', () => {
    expect(resolveEffectiveStartupGroupId(null)).toBeNull();
    expect(resolveEffectiveStartupGroupId(undefined)).toBeNull();
    expect(resolveEffectiveStartupGroupId('   ')).toBeNull();
    expect(resolveEffectiveStartupGroupId('NacaoEstrela')).toBe('NacaoEstrela');

    const catalog = [
      { id: 'draft-showcase', isShowcase: true, isDraft: true, visibility: 'admin_global' },
      { id: 'group-private', isShowcase: false, isDraft: false, visibility: 'mestre_group' },
      { id: 'real-showcase', isShowcase: true, isDraft: false, visibility: 'public' },
      { id: 'admin-fallback', isShowcase: false, isDraft: false, visibility: 'admin_global' },
    ];
    expect(pickVisitorShowcaseCloudPreset(catalog)?.id).toBe('real-showcase');
    expect(
      pickVisitorShowcaseCloudPreset(catalog.filter((p) => p.id !== 'real-showcase'))?.id
    ).toBe('admin-fallback');
    expect(pickVisitorShowcaseCloudPreset([{ id: 'only-draft', isShowcase: true, isDraft: true }])).toBeNull();
  });

  it('isole strictement chaque association contre toute fuite cross-tenant', () => {
    for (const otherGroup of ['batucada-sol', 'nacao-estrela', 'samba', 'sambareggae']) {
      const q = buildTenantGroupQueryVariants(otherGroup);
      expect(q.variants.some((v) => v.toLowerCase() === 'samambaia')).toBe(false);
      expect(q.variants).toContain(otherGroup);

      const foreignGroupDoc = {
        ownerId: 'uid-mestre-samambaia',
        mestreId: 'uid-mestre-samambaia',
        groupId: 'samambaia',
        visibility: 'mestre_group',
      };
      expect(
        isTenantScopedDocAuthorized({
          data: foreignGroupDoc,
          userUid: 'uid-coauthor-other',
          userRole: 'mestre',
          myGroupMestreId: 'uid-mestre-other',
          groupId: otherGroup,
        })
      ).toBe(false);
      expect(
        isPresetAuthorized(foreignGroupDoc as any, 'uid-coauthor-other', 'mestre', 'uid-mestre-other', otherGroup, true)
      ).toBe(false);
    }
  });

  it('garantit zéro fuite pour un Mestre sans groupId', () => {
    const qTrial = buildTenantGroupQueryVariants(null);
    expect(qTrial.variants).toEqual([]);
    expect(
      isTenantScopedDocAuthorized({
        data: { ownerId: 'uid-mestre-samambaia', groupId: 'Samambaia', visibility: 'mestre_group' },
        userUid: 'uid-trial-mestre',
        userRole: 'mestre',
        myGroupMestreId: 'uid-trial-mestre',
        groupId: null,
      })
    ).toBe(false);
  });

  it('préserve 100 % de rétrocompatibilité multi-casse générique pour tout membre réel de Samambaia', () => {
    expect(areGroupIdsEquivalent('Samambaia', 'samambaia')).toBe(true);
    expect(areGroupIdsEquivalent('batucada-sol', 'Batucada-Sol')).toBe(true);
    const variants = buildGroupIdCaseVariants('Samambaia');
    expect(variants).toEqual(expect.arrayContaining(['Samambaia', 'samambaia', 'SAMAMBAIA']));

    const qSam = buildTenantGroupQueryVariants('samambaia');
    expect(qSam.variants).toEqual(expect.arrayContaining(['samambaia', 'Samambaia', 'SAMAMBAIA']));
    expect(
      isTenantScopedDocAuthorized({
        data: { ownerId: 'uid-mestre-samambaia', groupId: 'Samambaia', visibility: 'mestre_group' },
        userUid: 'uid-eleve-sam',
        userRole: 'eleve',
        myGroupMestreId: 'uid-mestre-samambaia',
        groupId: 'samambaia',
      })
    ).toBe(true);
  });
});
