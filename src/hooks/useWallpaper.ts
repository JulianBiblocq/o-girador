import { useState, useEffect, useCallback } from 'react';
import { useAuth } from '../contexts/AuthContext';
import type { WallpaperPattern } from '../components/WallpaperCard';
import {
  parseWallpaperPattern,
  isStrictSystemAdmin,
  resolveActiveGroupId,
  canManageAssociationWallpaper,
} from '../utils/wallpaperPermissions';
import {
  subscribeGlobalWallpaper,
  subscribeAssociationWallpaper,
  writeGlobalWallpaper,
  writeGroupWallpaper,
  clearGroupWallpaper,
} from '../utils/wallpaperFirestore';

const WALLPAPER_STORAGE_KEY = 'ogirador-wallpaper';
const ALL_WALLPAPER_CLASSES = [
  'has-wallpaper-none',
  'has-wallpaper-rosace',
  'has-wallpaper-damas',
  'has-wallpaper-gravure',
];

export const DEFAULT_WALLPAPER: WallpaperPattern = 'damas';

export function useWallpaper() {
  const { currentUser, userProfile } = useAuth();
  const [cachedWallpaper] = useState<WallpaperPattern>(() => {
    try {
      return parseWallpaperPattern(localStorage.getItem(WALLPAPER_STORAGE_KEY)) ?? DEFAULT_WALLPAPER;
    } catch {
      return DEFAULT_WALLPAPER;
    }
  });
  const [globalWallpaper, setGlobalWallpaper] = useState<WallpaperPattern | null>(null);
  const [hasGlobalSync, setHasGlobalSync] = useState(false);
  const [associationWallpaper, setAssociationWallpaper] = useState<WallpaperPattern | null>(null);
  const [resolvedAssocDocId, setResolvedAssocDocId] = useState<string | null>(null);
  const [isWallpaperModalOpen, setIsWallpaperModalOpen] = useState(false);

  const isSystemAdmin = Boolean(currentUser) && isStrictSystemAdmin(userProfile);
  const activeGroupId = resolveActiveGroupId(userProfile);
  const activeGroupName = String(userProfile?.groupName || activeGroupId || '').trim() || null;
  const canManageGroupWallpaper = Boolean(currentUser) && canManageAssociationWallpaper(userProfile);
  const canManageWallpaper = isSystemAdmin || canManageGroupWallpaper;

  useEffect(() => {
    return subscribeGlobalWallpaper((pattern) => {
      setGlobalWallpaper(pattern);
      setHasGlobalSync(true);
    });
  }, []);

  useEffect(() => {
    if (!activeGroupId) {
      setAssociationWallpaper(null);
      setResolvedAssocDocId(null);
      return undefined;
    }
    return subscribeAssociationWallpaper(activeGroupId, (pattern, docId) => {
      setAssociationWallpaper(pattern);
      setResolvedAssocDocId(docId);
    });
  }, [activeGroupId]);

  const wallpaper: WallpaperPattern = hasGlobalSync
    ? (associationWallpaper ?? globalWallpaper ?? DEFAULT_WALLPAPER)
    : cachedWallpaper;

  useEffect(() => {
    ALL_WALLPAPER_CLASSES.forEach((cls) => document.body.classList.remove(cls));
    document.body.classList.add(`has-wallpaper-${wallpaper}`);
    try {
      localStorage.setItem(WALLPAPER_STORAGE_KEY, wallpaper);
    } catch {
      // Ignore localStorage errors
    }
  }, [wallpaper]);

  useEffect(() => {
    if (!canManageWallpaper && isWallpaperModalOpen) {
      setIsWallpaperModalOpen(false);
    }
  }, [canManageWallpaper, isWallpaperModalOpen]);

  const saveGlobalWallpaper = useCallback(async (newPattern: WallpaperPattern) => {
    if (!isSystemAdmin) return;
    await writeGlobalWallpaper(newPattern);
  }, [isSystemAdmin]);

  const saveGroupWallpaper = useCallback(async (newPattern: WallpaperPattern) => {
    const targetId = resolvedAssocDocId || activeGroupId;
    if (!targetId || !canManageWallpaper) return;
    await writeGroupWallpaper(targetId, newPattern);
  }, [resolvedAssocDocId, activeGroupId, canManageWallpaper]);

  const resetGroupWallpaper = useCallback(async () => {
    const targetId = resolvedAssocDocId || activeGroupId;
    if (!targetId || !canManageWallpaper) return;
    await clearGroupWallpaper(targetId);
  }, [resolvedAssocDocId, activeGroupId, canManageWallpaper]);

  const setWallpaper = useCallback(
    (newPattern: WallpaperPattern) => {
      if (isSystemAdmin) {
        void saveGlobalWallpaper(newPattern);
      } else if (canManageGroupWallpaper) {
        void saveGroupWallpaper(newPattern);
      }
    },
    [isSystemAdmin, canManageGroupWallpaper, saveGlobalWallpaper, saveGroupWallpaper]
  );

  const openWallpaperModal = useCallback(() => {
    if (!canManageWallpaper) return;
    setIsWallpaperModalOpen(true);
  }, [canManageWallpaper]);

  const closeWallpaperModal = useCallback(() => {
    setIsWallpaperModalOpen(false);
  }, []);

  return {
    wallpaper,
    globalWallpaper,
    associationWallpaper,
    isSystemAdmin,
    activeGroupId,
    activeGroupName,
    canManageWallpaper,
    setWallpaper,
    saveGlobalWallpaper,
    saveGroupWallpaper,
    resetGroupWallpaper,
    isWallpaperModalOpen,
    openWallpaperModal,
    closeWallpaperModal,
  };
}
