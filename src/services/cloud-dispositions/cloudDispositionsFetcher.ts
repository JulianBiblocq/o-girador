import { db } from '../../firebase/config';
import { collection, getDocs, query, limit, where, orderBy } from 'firebase/firestore';
import { DispositionPreset } from '../../types';
import { resolveCloudGroupMestreId } from '../cloud-common/cloudMestreResolver';
import { buildTenantGroupQueryVariants, isTenantScopedDocAuthorized } from '../cloud-common/cloudTenantAuthGuard';

export const CLOUD_DISPOSITIONS_COLLECTION = 'dispositions';

export async function fetchCloudDispositions(
  userUid: string | null,
  groupId?: string | null,
  mestreId?: string | null,
  userRole: string = 'visiteur',
  _canWriteSequenciador?: boolean
): Promise<DispositionPreset[]> {
  const dispositions: DispositionPreset[] = [];
  if (!userUid || userUid === 'local') return dispositions;

  const dispositionsRef = collection(db, CLOUD_DISPOSITIONS_COLLECTION);

  try {
    const myGroupMestreId = await resolveCloudGroupMestreId(userUid, groupId, userRole, mestreId);
    const { variants } = buildTenantGroupQueryVariants(groupId);
    const promises: Promise<any>[] = [];
    const normalizedRole = String(userRole || '').trim().toLowerCase();
    const isSysAdmin = normalizedRole === 'admin' || normalizedRole === 'super-admin' || normalizedRole === 'superadmin';

    if (isSysAdmin) {
      promises.push(getDocs(query(dispositionsRef, orderBy('createdAt', 'desc'), limit(200))));
    } else {
      promises.push(getDocs(query(dispositionsRef, where('ownerId', '==', userUid), limit(100))));
      promises.push(getDocs(query(dispositionsRef, where('visibility', 'in', ['admin_global', 'public']), limit(100))));

      if (variants.length > 0) {
        promises.push(getDocs(query(dispositionsRef, where('groupId', 'in', variants), limit(100))));
      }
      if (myGroupMestreId && myGroupMestreId !== userUid) {
        promises.push(getDocs(query(dispositionsRef, where('ownerId', '==', myGroupMestreId), limit(100))));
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
        dispositions.push({
          id: docSnap.id,
          name: data.name || 'Disposition',
          ownerId: data.ownerId,
          authorId: data.authorId || data.ownerId,
          authorName: data.authorName,
          groupId: data.groupId,
          mestreId: data.mestreId,
          visibility: data.visibility || 'private',
          instruments: Array.isArray(data.instruments) ? data.instruments : [],
          hasToada: Boolean(data.hasToada),
          hasApito: Boolean(data.hasApito),
          createdAt: data.createdAt || Date.now(),
          updatedAt: data.updatedAt || Date.now(),
        });
      }
    });

    dispositions.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  } catch (err) {
    if (!(err && ((err as any).code === 'permission-denied' || String(err).includes('permission')))) {
      console.warn('Erreur lors de la récupération des dispositions cloud:', err);
    }
  }

  return dispositions;
}
