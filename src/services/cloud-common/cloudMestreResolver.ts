/**
 * Résolution commune du mestre de groupe pour les requêtes cloud (< 50 lignes).
 * Fonctionnement strictement multi-tenant sans UID ni groupe codé en dur.
 */

import { db } from '../../firebase/config';
import { collection, getDocs, query, where } from 'firebase/firestore';
import { buildGroupIdCaseVariants } from '../../utils/tenantGroupHelpers';

export async function resolveCloudGroupMestreId(
  userUid: string,
  groupId?: string | null,
  userRole: string = 'visiteur',
  mestreId?: string | null
): Promise<string | null | undefined> {
  const normalizedRole = String(userRole || '').trim().toLowerCase();
  let myGroupMestreId = normalizedRole === 'mestre' || normalizedRole === 'mestri' ? userUid : mestreId;

  if (!myGroupMestreId && groupId) {
    const variants = buildGroupIdCaseVariants(groupId);
    if (variants.length > 0) {
      try {
        const mestreQ = query(
          collection(db, 'users'),
          where('groupId', 'in', variants),
          where('role', '==', 'mestre')
        );
        const mestreSnap = await getDocs(mestreQ);
        if (!mestreSnap.empty) {
          myGroupMestreId = mestreSnap.docs[0].id;
        }
      } catch (e) {
        console.warn('Impossible de résoudre le mestre pour le groupe:', e);
      }
    }
  }

  return myGroupMestreId || null;
}
