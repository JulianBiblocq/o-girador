import {
  doc,
  onSnapshot,
  setDoc,
  updateDoc,
  deleteField,
  serverTimestamp,
} from 'firebase/firestore';
import { db } from '../firebase/config';
import type { WallpaperPattern } from '../components/WallpaperCard';
import { parseWallpaperPattern } from './wallpaperPermissions';

export function subscribeGlobalWallpaper(
  onUpdate: (pattern: WallpaperPattern | null) => void
): () => void {
  return onSnapshot(
    doc(db, 'ecosystem_settings', 'appearance'),
    (snap) => {
      onUpdate(snap.exists() ? parseWallpaperPattern(snap.data()?.wallpaper) : null);
    },
    () => {
      onUpdate(null);
    }
  );
}

export function subscribeAssociationWallpaper(
  groupId: string,
  onUpdate: (pattern: WallpaperPattern | null, resolvedDocId: string) => void
): () => void {
  const lowerId = groupId.toLowerCase();
  let unsubFallback: (() => void) | undefined;

  const unsubPrimary = onSnapshot(
    doc(db, 'associations', groupId),
    (snap) => {
      if (snap.exists()) {
        onUpdate(parseWallpaperPattern(snap.data()?.wallpaper), groupId);
        return;
      }
      if (lowerId !== groupId && !unsubFallback) {
        unsubFallback = onSnapshot(
          doc(db, 'associations', lowerId),
          (lowSnap) => {
            onUpdate(
              lowSnap.exists() ? parseWallpaperPattern(lowSnap.data()?.wallpaper) : null,
              lowSnap.exists() ? lowerId : groupId
            );
          },
          () => {}
        );
        return;
      }
      onUpdate(null, groupId);
    },
    () => {}
  );

  return () => {
    unsubPrimary();
    if (unsubFallback) unsubFallback();
  };
}

export async function writeGlobalWallpaper(pattern: WallpaperPattern): Promise<void> {
  await setDoc(
    doc(db, 'ecosystem_settings', 'appearance'),
    { wallpaper: pattern, updatedAt: serverTimestamp() },
    { merge: true }
  );
}

export async function writeGroupWallpaper(
  groupDocId: string,
  pattern: WallpaperPattern
): Promise<void> {
  await updateDoc(doc(db, 'associations', groupDocId), { wallpaper: pattern });
}

export async function clearGroupWallpaper(groupDocId: string): Promise<void> {
  await updateDoc(doc(db, 'associations', groupDocId), { wallpaper: deleteField() });
}
