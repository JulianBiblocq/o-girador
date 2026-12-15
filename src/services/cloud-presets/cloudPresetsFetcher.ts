import { db } from '../../firebase/config';
import { collection, getDocs, query, limit, where } from 'firebase/firestore';
import { CloudPreset } from '../../types';
import { CLOUD_PRESETS_COLLECTION } from './presetCache';
import { isPresetAuthorized } from './presetAuthorization';
import { resolveCloudGroupMestreId } from '../cloud-common/cloudMestreResolver';
import { buildTenantGroupQueryVariants } from '../cloud-common/cloudTenantAuthGuard';

export async function fetchCloudPresets(
  userUid: string | null,
  userRole: 'admin' | 'mestre' | 'eleve' | 'membre' | 'visiteur' | string,
  mestreId: string | null,
  groupId?: string | null,
  canWriteSequenciador?: boolean
): Promise<CloudPreset[]> {
  const presets: CloudPreset[] = [];
  const presetsRef = collection(db, CLOUD_PRESETS_COLLECTION);

  try {
    const normalizedRole = String(userRole || '').trim().toLowerCase();
    const isSysAdmin = normalizedRole === 'admin' || normalizedRole === 'super-admin' || normalizedRole === 'superadmin';

    if (isSysAdmin) {
      const snapshot = await getDocs(query(presetsRef, limit(1000)));
      snapshot.forEach((docSnap) => {
        presets.push({ id: docSnap.id, ...(docSnap.data() as Omit<CloudPreset, 'id'>) });
      });
      presets.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
    } else {
      const { variants } = buildTenantGroupQueryVariants(groupId);
      const myGroupMestreId = userUid
        ? (await resolveCloudGroupMestreId(userUid, groupId, userRole, mestreId)) || null
        : null;

      const queries = [
        getDocs(query(presetsRef, where('visibility', '==', 'admin_global'), limit(100))),
        getDocs(query(presetsRef, where('visibility', '==', 'public'), limit(100))),
      ];

      if (userUid) {
        queries.push(getDocs(query(presetsRef, where('ownerId', '==', userUid), limit(100))));
        queries.push(getDocs(query(presetsRef, where('targetUserId', '==', userUid), limit(100))));
      }

      if (variants.length > 0) {
        queries.push(getDocs(query(presetsRef, where('groupId', 'in', variants), limit(100))));
      }

      if (myGroupMestreId) {
        queries.push(getDocs(query(presetsRef, where('mestreId', '==', myGroupMestreId), limit(100))));
        queries.push(getDocs(query(presetsRef, where('ownerId', '==', myGroupMestreId), limit(100))));
      }

      const settled = await Promise.allSettled(queries);
      const uniqueIds = new Set<string>();

      settled.forEach((res) => {
        if (res.status === 'fulfilled') {
          res.value.forEach((docSnap) => {
            if (!uniqueIds.has(docSnap.id)) {
              const data = docSnap.data() as Omit<CloudPreset, 'id'>;
              if (isPresetAuthorized(data, userUid, userRole, myGroupMestreId, groupId, canWriteSequenciador)) {
                uniqueIds.add(docSnap.id);
                presets.push({ id: docSnap.id, ...data });
              }
            }
          });
        }
      });

      presets.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
    }
  } catch (err) {
    console.warn('fetchCloudPresets - Avertissement requête globale :', err);
  }

  return presets;
}
