import { useState, useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useAuth } from '../../contexts/AuthContext';
import { useSequencer } from '../../contexts/SequencerContext';
import { useSequencerStore } from '../../stores/useSequencerStore';
import { subscribeToGroupDefaultPreset, setDefaultGroupPreset } from '../../cloudGroups';
import { resolveGroupBrandingFromCloud } from '../../services/cloud-groups/cloudGroupVariants';
import { togglePresetDraftStatus } from '../../cloudPresetsStorage';
import { areGroupIdsEquivalent } from '../../utils/tenantGroupHelpers';
import { isMestreOrAdminProfile, canMutatePreset } from '../../utils/presetPermissions';

export function useHeaderProject(cloudPresets: any[] = [], activePresetName: string) {
  const sequencer = useSequencer();
  const { userProfile, isAdmin, currentUser } = useAuth();
  const metadata = useSequencerStore((state) => state.metadata);
  const queryClient = useQueryClient();

  const effectiveProfile = userProfile
    ? { ...userProfile, uid: userProfile.uid || currentUser?.uid || '' }
    : currentUser
      ? { uid: currentUser.uid }
      : null;

  const rawGroupId = (userProfile?.groupId || '').trim();
  const [cloudGroupName, setCloudGroupName] = useState<string | null>(null);
  const [cloudGroupLogo, setCloudGroupLogo] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    if (!rawGroupId) {
      setCloudGroupName(null);
      setCloudGroupLogo(null);
      return;
    }
    if (userProfile?.groupName && userProfile?.groupLogoUrl) {
      setCloudGroupName(null);
      setCloudGroupLogo(null);
      return;
    }
    resolveGroupBrandingFromCloud(rawGroupId).then((branding) => {
      if (!cancelled) {
        setCloudGroupName(branding.name);
        setCloudGroupLogo(branding.logoUrl);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [rawGroupId, userProfile?.groupName, userProfile?.groupLogoUrl]);

  const groupLabel = userProfile?.groupName || cloudGroupName || rawGroupId || '';
  const groupLogo = userProfile?.groupLogoUrl || cloudGroupLogo || '/o-girador-logo.webp';

  const isPublicPreset = (p: { visibility?: string; isShowcase?: boolean }) =>
    p.visibility === 'admin_global' || p.visibility === 'public' || p.isShowcase === true;

  const belongsToCurrentGroup = (p: any) => {
    if (p.visibility === 'private' && !p.groupId) {
      return Boolean(effectiveProfile?.uid && p.ownerId === effectiveProfile.uid);
    }
    const pGrp = p.groupId || p.groupName || '';
    if (areGroupIdsEquivalent(rawGroupId, pGrp)) {
      return true;
    }
    const userMestreId = userProfile?.mestreId || null;
    return Boolean(
      !pGrp &&
        rawGroupId &&
        userMestreId &&
        (p.mestreId === userMestreId || p.ownerId === userMestreId)
    );
  };

  const publicCloudPresets = (cloudPresets || []).filter(isPublicPreset);
  const privateCloudPresets = (cloudPresets || []).filter(
    (p) => belongsToCurrentGroup(p) || (!isPublicPreset(p) && !rawGroupId)
  );
  const showGroupCatalogue = Boolean(rawGroupId && groupLabel);

  const [groupDefaultPresetId, setGroupDefaultPresetId] = useState<string | null>(null);

  useEffect(() => {
    if (!rawGroupId) {
      setGroupDefaultPresetId(null);
      return;
    }
    const unsub = subscribeToGroupDefaultPreset(rawGroupId, (id) => setGroupDefaultPresetId(id));
    return () => unsub();
  }, [rawGroupId]);

  const isMestreOrAdmin = isMestreOrAdminProfile(effectiveProfile, isAdmin);
  const canSetDefaultPreset = isMestreOrAdmin;
  const isEditor = Boolean(isMestreOrAdmin || userProfile?.canWriteSequenciador);
  const canTogglePresetDraft = (preset: { id: string; ownerId?: string }) =>
    canMutatePreset(preset, effectiveProfile);

  const activePresetId = activePresetName?.startsWith('cloud:')
    ? activePresetName.replace('cloud:', '')
    : activePresetName;
  const loadedGroupPreset = privateCloudPresets.find(
    (p) =>
      p.id === activePresetId ||
      (metadata?.toada && p.name.trim().toLowerCase() === metadata.toada.trim().toLowerCase())
  );
  const loadedPublicPreset = publicCloudPresets.find(
    (p) =>
      p.id === activePresetId ||
      (metadata?.toada && p.name.trim().toLowerCase() === metadata.toada.trim().toLowerCase())
  );
  const currentLoadedPreset = loadedGroupPreset || loadedPublicPreset;

  const handleToggleDraft = async (presetId: string, currentDraft: boolean) => {
    const target = (cloudPresets || []).find((p: any) => p.id === presetId);
    if (target && !canMutatePreset(target, effectiveProfile)) return;
    if (!target && !isMestreOrAdmin) return;

    const nextDraft = !currentDraft;
    queryClient.setQueriesData({ queryKey: ['cloudPresets'] }, (oldData: any) => {
      if (!Array.isArray(oldData)) return oldData;
      return oldData.map((p: any) => (p.id === presetId ? { ...p, isDraft: nextDraft } : p));
    });

    const roleForDraft = isMestreOrAdmin
      ? userProfile?.role === 'admin' || userProfile?.dbRole === 'admin'
        ? 'admin'
        : 'mestre'
      : userProfile?.role || undefined;

    try {
      await togglePresetDraftStatus(
        presetId,
        currentDraft,
        roleForDraft,
        effectiveProfile?.uid || undefined,
        Boolean(userProfile?.canWriteSequenciador)
      );
    } catch (err: any) {
      console.error('Failed to toggle preset draft status:', err);
      await sequencer.alertAsync(
        err?.message ||
          (sequencer.lang === 'pt'
            ? 'Erro ao alterar visibilidade'
            : 'Erreur lors de la modification de la visibilité')
      );
    } finally {
      await queryClient.invalidateQueries({ queryKey: ['cloudPresets'] });
    }
  };

  const handleSetDefaultPreset = async (presetId: string | null) => {
    if (!userProfile?.groupId || !isMestreOrAdmin) return;
    const roleForGroup = userProfile.role === 'admin' || userProfile.dbRole === 'admin' ? 'admin' : 'mestre';
    try {
      await setDefaultGroupPreset(userProfile.groupId, presetId, roleForGroup);
    } catch (err: any) {
      console.error('Failed to set default group preset:', err);
      await sequencer.alertAsync(
        err.message ||
          (sequencer.lang === 'pt'
            ? 'Erro ao atualizar a música de trabalho'
            : 'Erreur lors de la mise à jour du morceau de travail')
      );
    }
  };

  return {
    groupLabel,
    groupLogo,
    publicCloudPresets,
    privateCloudPresets,
    showGroupCatalogue,
    groupDefaultPresetId,
    canSetDefaultPreset,
    isEditor,
    canTogglePresetDraft,
    currentLoadedPreset,
    handleToggleDraft,
    handleSetDefaultPreset,
  };
}
