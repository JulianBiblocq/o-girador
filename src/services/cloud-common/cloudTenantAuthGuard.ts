/**
 * Garde d'isolation multi-tenant stricte pour les collections Cloud partagées (< 70 lignes).
 * Résolution multi-casse générique pour tout groupe réel, sans aucun repli ni UID codé en dur.
 */

import {
  areGroupIdsEquivalent,
  buildGroupIdCaseVariants,
  normalizeGroupId,
} from '../../utils/tenantGroupHelpers';

export function resolveEffectiveStartupGroupId(groupId?: string | null): string | null {
  const clean = typeof groupId === 'string' ? groupId.trim() : '';
  return clean.length > 0 ? clean : null;
}

export function pickVisitorShowcaseCloudPreset<
  T extends { id: string; isDraft?: boolean; isShowcase?: boolean; visibility?: string }
>(presets?: readonly T[] | null): T | null {
  if (!Array.isArray(presets) || presets.length === 0) return null;
  const nonDraft = presets.filter((p) => p && p.isDraft !== true);
  return (
    nonDraft.find((p) => p.isShowcase === true) ||
    nonDraft.find((p) => p.visibility === 'admin_global') ||
    null
  );
}

export function buildTenantGroupQueryVariants(
  groupId: string | null | undefined
): { effectiveGroup: string | null; variants: string[] } {
  const effectiveGroup = resolveEffectiveStartupGroupId(groupId);
  if (!effectiveGroup) {
    return { effectiveGroup: null, variants: [] };
  }
  return {
    effectiveGroup,
    variants: buildGroupIdCaseVariants(effectiveGroup),
  };
}

export function isTenantScopedDocAuthorized(params: {
  data: Record<string, any> | null | undefined;
  userUid: string | null;
  userRole?: string;
  myGroupMestreId?: string | null;
  groupId?: string | null;
}): boolean {
  const { data, userUid, userRole, myGroupMestreId, groupId } = params;
  if (!data) return false;
  const normalizedRole = String(userRole || '').trim().toLowerCase();
  if (normalizedRole === 'admin' || normalizedRole === 'super-admin' || normalizedRole === 'superadmin') {
    return true;
  }
  if (userUid && data.ownerId === userUid) return true;
  if (data.visibility === 'admin_global' || data.visibility === 'public') return true;

  const dataGroupNorm = normalizeGroupId(data.groupId || data.groupName || data.group);
  const userGroupNorm = normalizeGroupId(groupId);

  const matchesGroup = areGroupIdsEquivalent(userGroupNorm, dataGroupNorm);
  const matchesMestre = Boolean(
    myGroupMestreId &&
      (data.mestreId === myGroupMestreId || data.ownerId === myGroupMestreId) &&
      (!dataGroupNorm || matchesGroup)
  );
  const isMestreGroup =
    (data.visibility === 'mestre_group' || !data.visibility) && (matchesMestre || matchesGroup);

  return isMestreGroup || matchesGroup || matchesMestre;
}
