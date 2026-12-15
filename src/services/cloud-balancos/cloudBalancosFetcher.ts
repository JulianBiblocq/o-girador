import { db } from '../../firebase/config';
import { collection, getDocs, query, limit, where, orderBy } from 'firebase/firestore';
import { BalancoPreset } from '../../types';
import { resolveCloudGroupMestreId } from '../cloud-common/cloudMestreResolver';
import { buildTenantGroupQueryVariants, isTenantScopedDocAuthorized } from '../cloud-common/cloudTenantAuthGuard';

export const CLOUD_BALANCOS_COLLECTION = 'balancos';

export async function fetchCloudBalancos(
  userUid: string | null,
  groupId?: string | null,
  userRole: string = 'visiteur',
  mestreId?: string | null,
  _canWriteSequenciador?: boolean
): Promise<BalancoPreset[]> {
  const balancos: BalancoPreset[] = [];
  if (!userUid) return balancos;

  const balancosRef = collection(db, CLOUD_BALANCOS_COLLECTION);

  try {
    const myGroupMestreId = await resolveCloudGroupMestreId(userUid, groupId, userRole, mestreId);
    const promises: Promise<any>[] = [];
    const normalizedRole = String(userRole || '').trim().toLowerCase();
    const isSysAdmin = normalizedRole === 'admin' || normalizedRole === 'super-admin' || normalizedRole === 'superadmin';

    if (isSysAdmin) {
      promises.push(getDocs(query(balancosRef, orderBy('createdAt', 'desc'), limit(200))));
    } else {
      promises.push(getDocs(query(balancosRef, where('ownerId', '==', userUid), limit(100))));
      promises.push(getDocs(query(balancosRef, where('visibility', 'in', ['admin_global', 'public']), limit(100))));

      const { variants } = buildTenantGroupQueryVariants(groupId);
      if (variants.length > 0) {
        promises.push(getDocs(query(balancosRef, where('groupId', 'in', variants), limit(100))));
      }
      if (myGroupMestreId) {
        promises.push(getDocs(query(balancosRef, where('ownerId', '==', myGroupMestreId), limit(100))));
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
        balancos.push({
          id: docSnap.id,
          name: data.name,
          ownerId: data.ownerId,
          authorName: data.authorName,
          groupId: data.groupId,
          visibility: data.visibility,
          packId: data.packId,
          division: data.division || 16,
          offsets: data.offsets || [0, 8, -29, -58],
          isFactory: false,
          createdAt: data.createdAt,
          updatedAt: data.updatedAt,
        });
      }
    });

    balancos.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  } catch (err) {
    if (!(err && ((err as any).code === 'permission-denied' || String(err).includes('permission')))) {
      console.error('Erreur lors de la récupération des balanços cloud:', err);
    }
  }

  return balancos;
}
