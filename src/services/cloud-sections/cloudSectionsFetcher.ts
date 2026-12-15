import { db } from '../../firebase/config';
import { collection, getDocs, query, limit, where, orderBy } from 'firebase/firestore';
import { CloudSection } from '../../types';
import { resolveCloudGroupMestreId } from '../cloud-common/cloudMestreResolver';
import { buildTenantGroupQueryVariants, isTenantScopedDocAuthorized } from '../cloud-common/cloudTenantAuthGuard';

export const CLOUD_SECTIONS_COLLECTION = 'sections';

export async function fetchCloudSections(
  userUid: string | null,
  userRole: 'admin' | 'mestre' | 'eleve' | 'visiteur' | string,
  mestreId: string | null,
  groupId?: string | null,
  _canWriteSequenciador?: boolean
): Promise<CloudSection[]> {
  const sections: CloudSection[] = [];
  if (!userUid) return sections;
  const sectionsRef = collection(db, CLOUD_SECTIONS_COLLECTION);

  try {
    const myGroupMestreId = await resolveCloudGroupMestreId(userUid, groupId, userRole, mestreId);
    const promises: Promise<any>[] = [];
    const normalizedRole = String(userRole || '').trim().toLowerCase();
    const isSysAdmin = normalizedRole === 'admin' || normalizedRole === 'super-admin' || normalizedRole === 'superadmin';

    if (isSysAdmin) {
      promises.push(getDocs(query(sectionsRef, orderBy('createdAt', 'desc'), limit(200))));
    } else {
      promises.push(getDocs(query(sectionsRef, where('ownerId', '==', userUid), limit(100))));
      promises.push(getDocs(query(sectionsRef, where('visibility', 'in', ['admin_global', 'public']), limit(100))));

      const { variants } = buildTenantGroupQueryVariants(groupId);
      if (variants.length > 0) {
        promises.push(getDocs(query(sectionsRef, where('groupId', 'in', variants), limit(100))));
      }
      if (myGroupMestreId) {
        promises.push(getDocs(query(sectionsRef, where('ownerId', '==', myGroupMestreId), limit(100))));
        promises.push(getDocs(query(sectionsRef, where('mestreId', '==', myGroupMestreId), limit(100))));
      }
    }

    const snapshots = await Promise.all(promises);
    const uniqueDocs = new Map<string, any>();

    snapshots.forEach((snapshot) => {
      snapshot.forEach((docSnap: any) => {
        if (!uniqueDocs.has(docSnap.id)) uniqueDocs.set(docSnap.id, docSnap);
      });
    });

    uniqueDocs.forEach((docSnap) => {
      const data = docSnap.data();
      if (isTenantScopedDocAuthorized({ data, userUid, userRole, myGroupMestreId, groupId })) {
        sections.push({
          id: docSnap.id,
          name: data.name,
          ownerId: data.ownerId,
          visibility: data.visibility,
          mestreId: data.mestreId,
          createdAt: data.createdAt,
          audioUrl: data.audioUrl,
          data: data.data,
        });
      }
    });

    sections.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  } catch (err) {
    if (!(err && ((err as any).code === 'permission-denied' || String(err).includes('permission')))) {
      console.error('Error fetching cloud sections:', err);
    }
  }

  return sections;
}
