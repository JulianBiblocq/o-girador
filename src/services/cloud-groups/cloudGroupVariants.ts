/**
 * Helpers de résolution des identifiants, logos et presets par défaut de groupes (< 70 lignes).
 */

import { db } from '../../firebase/config';
import { doc, getDoc } from 'firebase/firestore';
import { buildGroupIdCaseVariants } from '../../utils/tenantGroupHelpers';

export function getGroupIdVariants(groupId: string): string[] {
  return buildGroupIdCaseVariants(groupId);
}

export async function getDefaultGroupPresetId(groupId: string): Promise<string | null> {
  if (!groupId) return null;
  const variants = getGroupIdVariants(groupId);

  for (const col of ['associations', 'groups'] as const) {
    for (const id of variants) {
      try {
        const snap = await getDoc(doc(db, col, id));
        if (snap.exists() && snap.data()?.defaultPresetId !== undefined && snap.data()?.defaultPresetId !== null) {
          return snap.data().defaultPresetId;
        }
      } catch (_) {}
    }
  }

  return null;
}

export interface CloudGroupBranding {
  name: string | null;
  logoUrl: string | null;
}

export async function resolveGroupBrandingFromCloud(groupId?: string | null): Promise<CloudGroupBranding> {
  if (!groupId) return { name: null, logoUrl: null };
  const variants = getGroupIdVariants(groupId);
  for (const col of ['associations', 'groups'] as const) {
    for (const id of variants) {
      try {
        const snap = await getDoc(doc(db, col, id));
        if (!snap.exists()) continue;
        const d = snap.data();
        const nameCandidate = d?.name || d?.nom || d?.groupName || d?.displayName || d?.branding?.name;
        const logoCandidate = d?.logoUrl || d?.logo || d?.groupLogoUrl || d?.branding?.logoUrl || d?.iconUrl;
        const name = typeof nameCandidate === 'string' && nameCandidate.trim().length > 0 ? nameCandidate.trim() : null;
        const logoUrl = typeof logoCandidate === 'string' && logoCandidate.trim().length > 0 ? logoCandidate.trim() : null;
        if (name || logoUrl) return { name, logoUrl };
      } catch (_) {}
    }
  }
  return { name: null, logoUrl: null };
}

export async function resolveGroupLogoFromCloud(groupId?: string | null): Promise<string | null> {
  const branding = await resolveGroupBrandingFromCloud(groupId);
  return branding.logoUrl;
}
