/**
 * Résolution partagée du contexte utilisateur/groupe/Mestre pour les hooks de sauvegarde Cloud.
 */

import { isMestreOrAdminProfile, OFFICIAL_MESTRE_UID } from '../../utils/presetPermissions';
import { isLegacySamambaiaGroup } from '../../utils/tenantGroupHelpers';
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
  const isSamambaiaMember = isLegacySamambaiaGroup(rawGroupId);
  const groupDisplayName =
    userProfile?.groupName || (isSamambaiaMember ? 'Samambaia' : rawGroupId) || 'Cloud';

  const effectiveMestreId = canPublishToGroup
    ? ((userProfile?.role === 'mestre' || (userProfile?.dbRole as any) === 'mestre')
        ? userProfile?.uid
        : (userProfile?.mestreId || (isSamambaiaMember ? OFFICIAL_MESTRE_UID : null)))
    : null;
  const effectiveGroupId = canPublishToGroup && rawGroupId
    ? (isSamambaiaMember ? 'samambaia' : rawGroupId.toLowerCase())
    : undefined;

  const cloudPresetsQueryParams = {
    userUid: effectiveUid,
    userRole: isSuperAdmin ? 'admin' : (userProfile?.role || 'visiteur'),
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
