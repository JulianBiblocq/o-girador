import { useMemo } from 'react';
import { DispositionPreset } from '../../../types/disposition.types';
import { areGroupIdsEquivalent } from '../../../utils/tenantGroupHelpers';

export type TabType = 'mine' | 'group' | 'public';

interface FilterParams {
  dispositions: DispositionPreset[];
  activeTab: TabType;
  userUid: string;
  groupId: string | null;
}

export function useFilteredDispositions({
  dispositions,
  activeTab,
  userUid,
  groupId,
}: FilterParams): DispositionPreset[] {
  return useMemo(() => {
    return dispositions.filter((d) => {
      if (activeTab === 'mine') {
        return d.ownerId === userUid || d.ownerId === 'local' || d.authorId === userUid;
      }
      if (activeTab === 'group') {
        const matchVisibility = d.visibility === 'mestre_group';
        const matchGroup = areGroupIdsEquivalent(groupId, d.groupId);
        return groupId ? matchGroup : matchVisibility;
      }
      if (activeTab === 'public') {
        return d.visibility === 'public' || d.visibility === 'admin_global';
      }
      return true;
    });
  }, [dispositions, activeTab, userUid, groupId]);
}
