import type { UserProfile } from '../contexts/auth/authTypes';
import type { WallpaperPattern } from '../components/WallpaperCard';

const VALID_WALLPAPER_PATTERNS = new Set<WallpaperPattern>(['damas', 'gravure', 'rosace', 'none']);
const IGNORED_GROUP_IDS = new Set(['default', 'global', 'tenant_local']);
const SYSTEM_ADMIN_ROLES = new Set(['super-admin', 'superadmin']);
const GROUP_ADMIN_ROLES = new Set([
  'mestre',
  'mestri',
  'super-admin',
  'superadmin',
  'admin',
  'bureau',
  'president',
  'président',
  'presidente',
  'présidente',
]);
const OFFICIAL_ADMIN_ROLES = new Set(['president', 'président', 'presidente', 'présidente', 'bureau']);
const GROUP_WALLPAPER_TAGS = new Set([
  'bureau',
  'president',
  'président',
  'presidente',
  'présidente',
  'presidence',
  'présidence',
  'direction',
  'admin',
  'administrateur',
  'administratrice',
  'mestre',
  'mestria',
  'vitrine',
  'webmaster',
  'communication',
]);

export function isValidWallpaperPattern(val: unknown): val is WallpaperPattern {
  return typeof val === 'string' && VALID_WALLPAPER_PATTERNS.has(val as WallpaperPattern);
}

export function parseWallpaperPattern(val: unknown): WallpaperPattern | null {
  return isValidWallpaperPattern(val) ? val : null;
}

export function isStrictSystemAdmin(profile?: UserProfile | null): boolean {
  if (!profile) return false;
  const role = String(profile.role || '').trim().toLowerCase();
  const dbRole = String(profile.dbRole || '').trim().toLowerCase();
  return profile.isSystemAdmin === true || SYSTEM_ADMIN_ROLES.has(role) || SYSTEM_ADMIN_ROLES.has(dbRole);
}

export function resolveActiveGroupId(profile?: UserProfile | null): string | null {
  const raw = String(profile?.groupId || '').trim();
  if (!raw || IGNORED_GROUP_IDS.has(raw.toLowerCase())) return null;
  return raw;
}

export function canManageAssociationWallpaper(profile?: UserProfile | null): boolean {
  if (!resolveActiveGroupId(profile)) return false;
  if (isStrictSystemAdmin(profile)) return true;
  const role = String(profile?.role || '').trim().toLowerCase();
  const dbRole = String(profile?.dbRole || '').trim().toLowerCase();
  const official = String(profile?.roleOfficiel || '').trim().toLowerCase();
  if (GROUP_ADMIN_ROLES.has(role) || GROUP_ADMIN_ROLES.has(dbRole) || OFFICIAL_ADMIN_ROLES.has(official)) {
    return true;
  }
  const tags = Array.isArray(profile?.tags) ? profile.tags : [];
  return tags.some((tag) => GROUP_WALLPAPER_TAGS.has(String(tag || '').trim().toLowerCase()));
}
