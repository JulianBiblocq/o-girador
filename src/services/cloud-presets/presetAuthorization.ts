import { CloudPreset } from '../../types';
import { areGroupIdsEquivalent, normalizeGroupId } from '../../utils/tenantGroupHelpers';

export function isPresetAuthorized(
  data: Omit<CloudPreset, 'id'>,
  userUid: string | null,
  _userRole: string,
  myGroupMestreId: string | null,
  groupId: string | null | undefined,
  _canWriteSequenciador?: boolean
): boolean {
  if (!data) return false;

  // 1. Presets publics, globaux ou appartenant directement à l'utilisateur
  if (
    data.isShowcase === true ||
    data.visibility === 'admin_global' ||
    data.visibility === 'public' ||
    (userUid && data.ownerId === userUid) ||
    (userUid && data.targetUserId === userUid)
  ) {
    return true;
  }

  // 2. Normalisation stricte et générique des groupes (zéro fuite inter-tenants)
  const rawDoc = data as { groupId?: string; groupName?: string; group?: string };
  const dataGroupIdNorm = normalizeGroupId(rawDoc.groupId || rawDoc.groupName || rawDoc.group);
  const userGroupNorm = normalizeGroupId(groupId);

  const matchesGroup = areGroupIdsEquivalent(userGroupNorm, dataGroupIdNorm);
  const matchesMestre = Boolean(
    myGroupMestreId &&
      (data.mestreId === myGroupMestreId || data.ownerId === myGroupMestreId) &&
      (!dataGroupIdNorm || matchesGroup)
  );

  return matchesGroup || matchesMestre;
}
