import { User } from 'firebase/auth';
import { doc, getDoc, updateDoc, collection, query, where, getDocs, DocumentReference } from 'firebase/firestore';
import { db } from '../../firebase/config';
import { useSequencerStore } from '../../stores/useSequencerStore';
import { UserProfile, checkIsAdmin } from './authTypes';
import { normalizeGroupId } from '../../utils/tenantGroupHelpers';

export async function resolveUserProfileAndGroup(
  user: User,
  rawData: any,
  userRef: DocumentReference
): Promise<UserProfile> {
  const profile = { ...rawData } as UserProfile;

  // Gestion de l'invitation en attente
  const pendingInvite = sessionStorage.getItem('o-girador-invite');
  if (pendingInvite && profile.role === 'visiteur') {
    const mestreSnap = await getDoc(doc(db, 'users', pendingInvite));
    if (mestreSnap.exists()) {
      const mData = mestreSnap.data() as UserProfile;
      const canJoin =
        !mData.maxEleves ||
        (await getDocs(query(collection(db, 'users'), where('mestreId', '==', pendingInvite)))).size < mData.maxEleves;
      if (canJoin) {
        profile.role = 'eleve';
        profile.mestreId = pendingInvite;
        await updateDoc(userRef, { role: 'eleve', mestreId: pendingInvite });
      }
    }
    sessionStorage.removeItem('o-girador-invite');
  }

  const isLeftHanded = rawData.lateralite === 'gaucher' || rawData.isLeftHanded === true;
  useSequencerStore.getState().setIsLeftHanded(isLeftHanded);
  profile.lateralite = rawData.lateralite || (isLeftHanded ? 'gaucher' : 'droitier');
  profile.isLeftHanded = isLeftHanded;

  const rawGroupCandidate = (
    profile.groupId ||
    rawData.group ||
    rawData.associationId ||
    ''
  ).trim();
  const normalizedGroupId = normalizeGroupId(rawGroupCandidate);

  if (normalizedGroupId) {
    profile.groupId = rawData.groupId ? String(rawData.groupId).trim() : normalizedGroupId;
    if (rawData.groupId !== profile.groupId && checkIsAdmin(profile)) {
      updateDoc(userRef, { groupId: profile.groupId }).catch(() => {});
    }
    if (rawData.groupName) {
      profile.groupName = String(rawData.groupName).trim();
    }
    if (rawData.mestreId) {
      profile.mestreId = rawData.mestreId;
    }
  } else if (rawData.mestreId) {
    profile.mestreId = rawData.mestreId;
  }

  const normalizedRole = String(profile.dbRole || profile.role || '').trim().toLowerCase();
  if ((normalizedRole === 'mestre' || normalizedRole === 'mestri') && !profile.mestreId) {
    profile.mestreId = user.uid;
  }

  return { ...profile, dbRole: profile.dbRole || profile.role };
}
