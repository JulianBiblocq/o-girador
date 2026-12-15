import type { UploadMetadata } from 'firebase/storage';
import { auth } from '../firebase/config';

const INVALID_GROUP_TOKENS = new Set(['', 'global', 'undefined', 'null']);

export interface StorageUploadMetadataOptions {
  ownerId?: string | null;
  groupId?: string | null;
}

function normalizeToken(value: unknown): string {
  if (typeof value !== 'string') return '';
  return value.trim();
}

function normalizeValidGroupId(value: unknown): string | null {
  const clean = normalizeToken(value);
  if (!clean || INVALID_GROUP_TOKENS.has(clean.toLowerCase())) {
    return null;
  }
  return clean;
}

function readCachedProfileGroupId(): string | null {
  if (typeof window === 'undefined' || typeof window.localStorage === 'undefined') {
    return null;
  }
  const keys = ['girador_test_user_profile', 'girador_user_cached_profile'];
  for (const key of keys) {
    try {
      const raw = window.localStorage.getItem(key);
      if (!raw) continue;
      const parsed = JSON.parse(raw);
      const group = normalizeValidGroupId(parsed?.groupId);
      if (group) return group;
    } catch {
      // Ignore malformed cached profile JSON
    }
  }
  return null;
}

/**
 * Résout le groupId actif pour les métadonnées Storage et Firestore
 * sans jamais réintroduire de repli codé en dur.
 */
export function resolveActiveUploadGroupId(explicitGroupId?: string | null): string | null {
  const fromExplicit = normalizeValidGroupId(explicitGroupId);
  if (fromExplicit) return fromExplicit;

  const user = auth?.currentUser as ({ uid?: string; groupId?: string } | null) | undefined;
  const fromUser = normalizeValidGroupId(user?.groupId);
  if (fromUser) return fromUser;

  return readCachedProfileGroupId();
}

/**
 * Construit les métadonnées Firebase Storage conformes à storage.rules v1.2.0
 * (`canModifyFlatAudioMedia` sur `bounces/*` et `vocalRecordings/*`).
 */
export function buildStorageUploadMetadata(
  contentType: string,
  options?: StorageUploadMetadataOptions
): UploadMetadata {
  const ownerId = normalizeToken(options?.ownerId) || normalizeToken(auth?.currentUser?.uid);
  const groupId = resolveActiveUploadGroupId(options?.groupId);

  const customMetadata: Record<string, string> = {};
  if (ownerId) {
    customMetadata.ownerId = ownerId;
  }
  if (groupId) {
    customMetadata.groupId = groupId;
  }

  return Object.keys(customMetadata).length > 0
    ? { contentType, customMetadata }
    : { contentType };
}
