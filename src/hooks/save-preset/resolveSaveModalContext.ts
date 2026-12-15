/**
 * Résolution partagée du contexte utilisateur/groupe/Mestre pour les hooks de sauvegarde Cloud.
 */

import { isMestreOrAdminProfile } from '../../utils/presetPermissions';
import { normalizeGroupId } from '../../utils/tenantGroupHelpers';
import { resolveUserAccessPolicy } from '../../utils/userAccessPolicy';

export function resolveSaveModalContext(
  userProfile: any,
  currentUser: any,
  isAdmin: boolean
) {
  const effectiveUid = userProfile?.uid || currentUser?.uid || null;
  const policy = resolveUserAccessPolicy(userProfile, {
    hasAuthUser: Boolean(effectiveUid),
    isAdminFlag: isAdmin,
  });
  const isMestreRole = isMestreOrAdminProfile(userProfile, isAdmin);
  const isMestre = (isMestreRole || policy.isTrialActive) && !policy.isTrialExpired;
  const canPublishToGroup = policy.canPublishToGroup;
  const isSuperAdmin = policy.isSuperAdmin;

  const rawGroupId = (userProfile?.groupId || '').trim();
  const normalizedGroupId = normalizeGroupId(rawGroupId);
  const groupDisplayName = userProfile?.groupName || rawGroupId || 'Cloud';

  const roleNorm = String(userProfile?.dbRole || userProfile?.role || '').trim().toLowerCase();
  const effectiveMestreId = canPublishToGroup
    ? roleNorm === 'mestre' || roleNorm === 'mestri'
      ? userProfile?.uid
      : userProfile?.mestreId || null
    : null;
  const effectiveGroupId = canPublishToGroup && normalizedGroupId ? normalizedGroupId : undefined;

  const cloudPresetsQueryParams = {
    userUid: effectiveUid,
    userRole: isSuperAdmin ? 'admin' : userProfile?.role || 'visiteur',
    mestreId: effectiveMestreId || null,
    groupId: rawGroupId || null,
    groupName: userProfile?.groupName || null,
    canWriteSequenciador: userProfile?.canWriteSequenciador,
  };

  return {
    effectiveUid,
    policy,
    isMestreRole,
    isMestre,
    canPublishToGroup,
    isSuperAdmin,
    rawGroupId,
    groupDisplayName,
    effectiveMestreId,
    effectiveGroupId,
    cloudPresetsQueryParams,
  };
}
