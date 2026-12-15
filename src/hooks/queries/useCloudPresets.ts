import { useQuery } from '@tanstack/react-query';
import { CloudPreset } from '../../types';
import { normalizePresetName } from '../../services/cloud-presets/presetCache';

export { normalizePresetName };

interface UseCloudPresetsProps {
  userUid: string | null;
  userRole: 'admin' | 'mestre' | 'eleve' | 'membre' | 'visiteur' | string;
  mestreId: string | null;
  groupId?: string | null;
  groupName?: string | null;
  canWriteSequenciador?: boolean;
}

export function useCloudPresets({
  userUid,
  userRole,
  mestreId,
  groupId,
  canWriteSequenciador,
}: UseCloudPresetsProps) {
  const safeGroupId = userUid ? groupId : null;
  const normalizedGroupId = safeGroupId?.trim() || null;
  const effectiveMestreId = userUid ? mestreId || null : null;
  const effectiveRole = userUid ? userRole || 'visiteur' : 'visiteur';

  return useQuery<CloudPreset[]>({
    queryKey: [
      'cloudPresets',
      'v5',
      userUid,
      normalizedGroupId,
      effectiveMestreId,
      effectiveRole,
      canWriteSequenciador,
    ],
    queryFn: async () => {
      const { fetchCloudPresets } = await import('../../cloudLibrary');
      let firestorePresets: CloudPreset[] = [];
      try {
        firestorePresets = await fetchCloudPresets(
          userUid,
          effectiveRole,
          effectiveMestreId,
          normalizedGroupId,
          canWriteSequenciador
        );
      } catch (reason) {
        console.warn('[useCloudPresets] Firestore presets query failed:', reason);
      }

      const seenIds = new Set<string>();
      const seenNormalizedNames = new Set<string>();
      const merged: CloudPreset[] = [];

      for (const p of firestorePresets) {
        const normName = normalizePresetName(p.name);
        const normId = normalizePresetName(p.id);
        if (!seenIds.has(p.id)) {
          seenIds.add(p.id);
          if (normId) seenIds.add(normId);
          if (normName) seenNormalizedNames.add(normName);
          merged.push(p);
        }
      }

      return merged;
    },
    staleTime: 5 * 60 * 1000,
    gcTime: 30 * 60 * 1000,
    refetchOnWindowFocus: false,
    enabled: true,
  });
}
