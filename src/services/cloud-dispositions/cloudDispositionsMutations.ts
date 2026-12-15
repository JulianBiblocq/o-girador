import { db } from '../../firebase/config';
import { collection, addDoc, deleteDoc, doc, updateDoc, query, where, getCountFromServer } from 'firebase/firestore';
import { DispositionPreset } from '../../types';
import { normalizeGroupId } from '../../utils/tenantGroupHelpers';
import { CLOUD_DISPOSITIONS_COLLECTION } from './cloudDispositionsFetcher';

export async function saveDispositionToCloud(
  disposition: DispositionPreset,
  userRole?: string,
  canWriteSequenciador?: boolean
): Promise<string> {
  const { id, ownerId, name, authorName, visibility, groupId, instruments, hasToada, hasApito } = disposition;

  if (!ownerId || ownerId === 'local') {
    throw new Error('Utilisateur non connecté');
  }

  if ((!id || id.startsWith('local_') || id.startsWith('disp_local_')) && (!userRole || userRole === 'visiteur')) {
    try {
      const collRef = collection(db, CLOUD_DISPOSITIONS_COLLECTION);
      const q = query(collRef, where('ownerId', '==', ownerId));
      const snapshot = await getCountFromServer(q);
      if (snapshot.data().count >= 5) {
        throw new Error('Vous avez atteint la limite de 5 dispositions gratuites');
      }
    } catch (e: any) {
      if (e?.message?.includes('limite')) throw e;
    }
  }

  const effectiveGroupId = normalizeGroupId(groupId);
  const roleNorm = String(userRole || '').trim().toLowerCase();
  const isMestre = roleNorm === 'mestre' || roleNorm === 'mestri';
  const isPrivileged = isMestre || roleNorm === 'admin' || roleNorm === 'super-admin';
  const defaultVis = effectiveGroupId && (isPrivileged || canWriteSequenciador) ? 'mestre_group' : 'private';

  const payload = {
    name: name?.trim() || 'Disposition Sans Nom',
    ownerId,
    authorId: disposition.authorId || ownerId,
    uid: ownerId,
    authorName: authorName || '',
    visibility: visibility || defaultVis,
    groupId: effectiveGroupId,
    mestreId: isMestre ? ownerId : disposition.mestreId || null,
    instruments: (instruments || [])
      .filter((inst) => (inst.instrumentType || '').toLowerCase() !== 'apito')
      .map((inst) => ({
        instrumentType: inst.instrumentType,
        x: Number(inst.x),
        y: Number(inst.y),
      })),
    hasToada: Boolean(hasToada),
    hasApito: Boolean(hasApito),
    updatedAt: Date.now(),
  };

  const isExistingCloudDoc = id && !id.startsWith('local_') && !id.startsWith('disp_local_');

  if (isExistingCloudDoc) {
    const docRef = doc(db, CLOUD_DISPOSITIONS_COLLECTION, id);
    await updateDoc(docRef, payload);
    return id;
  }
  const docRef = await addDoc(collection(db, CLOUD_DISPOSITIONS_COLLECTION), {
    ...payload,
    createdAt: disposition.createdAt || Date.now(),
  });
  return docRef.id;
}

export async function deleteDispositionFromCloud(dispositionId: string): Promise<void> {
  if (!dispositionId || dispositionId.startsWith('local_') || dispositionId.startsWith('disp_local_')) {
    return;
  }
  await deleteDoc(doc(db, CLOUD_DISPOSITIONS_COLLECTION, dispositionId));
}
