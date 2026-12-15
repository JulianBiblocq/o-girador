/**
 * Droits centralisés du Catalogue Cloud : séparation stricte Mestre/Admin vs co-auteur (< 125 lignes).
 * Zéro UID ni groupe codé en dur : droits dérivés exclusivement du profil Firestore (/users/{uid}).
 */
import { areGroupIdsEquivalent, normalizeGroupId } from './tenantGroupHelpers';

export const SANCTUARIZED_PRESET_IDS = new Set<string>([
  '29dIDjgc2vPuDnwjiy9V', // Opanijé
  'hJFMrFdzwLezPmeTgVpE', // Vovó Falou
  'nawSahyNqRJK09bwmbHu', // Convenção 2
  'EcUcFC6Vd9hiKq8UR0dD', // Tem macaiba
  'HV63gho48hxMmAXM95TN', // Breque de caixa
  'tqsSWxMG8UbzK9FMUE1Q', // Vou vadiar carnaval
  'Vou vadiar carnaval',
  '_convencao_2',
]);

export interface PresetPermissionProfile {
  uid?: string | null;
  role?: string | null;
  dbRole?: string | null;
  isSystemAdmin?: boolean;
  canWriteSequenciador?: boolean;
  mestreId?: string | null;
  groupId?: string | null;
}

export interface PresetPermissionTarget {
  id: string;
  name?: string;
  ownerId?: string | null;
  mestreId?: string | null;
  groupId?: string | null;
  visibility?: string;
  isLocked?: boolean;
}

const normalizeKey = (name?: string): string =>
  (name || '')
    .replace(/\.json$/i, '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')
    .trim();

const PRIVILEGED_ROLES = new Set(['mestre', 'mestri', 'admin', 'super-admin', 'superadmin']);

export function isMestreOrAdminProfile(
  userProfile?: PresetPermissionProfile | null,
  _isAdminFlag?: boolean
): boolean {
  if (!userProfile) return false;
  const role = String(userProfile.role || '').trim().toLowerCase();
  const dbRole = String(userProfile.dbRole || '').trim().toLowerCase();
  return (
    userProfile.isSystemAdmin === true ||
    PRIVILEGED_ROLES.has(role) ||
    PRIVILEGED_ROLES.has(dbRole)
  );
}

export function canMutatePreset(
  preset: PresetPermissionTarget | null | undefined,
  userProfile: PresetPermissionProfile | null | undefined
): boolean {
  if (!preset || !userProfile) return false;
  if (isMestreOrAdminProfile(userProfile)) return true;
  if (Boolean(userProfile.canWriteSequenciador)) {
    return (
      Boolean(preset.ownerId) &&
      preset.ownerId === userProfile.uid &&
      !SANCTUARIZED_PRESET_IDS.has(preset.id)
    );
  }
  return false;
}

export function canDeleteCatalogPreset(
  preset: PresetPermissionTarget | null | undefined,
  userProfile: PresetPermissionProfile | null | undefined
): boolean {
  if (!preset || SANCTUARIZED_PRESET_IDS.has(preset.id)) return false;
  return canMutatePreset(preset, userProfile);
}

export function findMestrePresetNameConflict<T extends PresetPermissionTarget>(
  cloudPresets: T[],
  candidateName: string,
  userProfile: PresetPermissionProfile | null | undefined,
  effectiveMestreId?: string | null,
  effectiveGroupId?: string | null
): T | null {
  if (isMestreOrAdminProfile(userProfile)) return null;
  const normCandidate = normalizeKey(candidateName);
  if (!normCandidate) return null;

  const userUid = userProfile?.uid || null;
  const effGrp = normalizeGroupId(effectiveGroupId || userProfile?.groupId);
  const effMestre = effectiveMestreId || userProfile?.mestreId || null;

  return (
    cloudPresets.find((p) => {
      if (normalizeKey(p.name) !== normCandidate) return false;
      if (userUid && p.ownerId === userUid && !SANCTUARIZED_PRESET_IDS.has(p.id)) return false;

      const pGrp = normalizeGroupId(p.groupId || (p as { groupName?: string }).groupName);
      const sameGroup = Boolean(
        areGroupIdsEquivalent(effGrp, pGrp) ||
          (!pGrp && effMestre && (p.mestreId === effMestre || p.ownerId === effMestre))
      );
      if (!sameGroup) return false;

      return Boolean(
        SANCTUARIZED_PRESET_IDS.has(p.id) ||
          p.isLocked === true ||
          (effMestre && p.ownerId === effMestre) ||
          (p.ownerId && p.mestreId && p.ownerId === p.mestreId) ||
          !p.ownerId
      );
    }) ?? null
  );
}
