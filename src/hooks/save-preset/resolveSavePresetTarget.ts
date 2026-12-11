/**
 * Résolution sécurisée de la cible de sauvegarde Cloud, blocage des doublons homonymes
 * et bouclier anti-écrasement croisé actif même pour le Mestre.
 */
import { CloudPreset } from '../../types';
import { fetchCloudPresets } from '../../cloudLibrary';
import { normalizePresetName } from '../queries/useCloudPresets';
import {
  SANCTUARIZED_PRESET_IDS,
  PresetPermissionProfile,
  isMestreOrAdminProfile,
  canMutatePreset,
  findMestrePresetNameConflict,
} from '../../utils/presetPermissions';
import {
  type CloudSaveSource,
  type LoadedCloudPresetAnchor,
  evaluateSaveTargetIntegrity,
  isPresetLockedOrSanctuarized,
} from '../../utils/presetTargetIntegrity';

interface ResolveTargetParams {
  presetName: string;
  metadataToada?: string | null;
  loadedAnchor?: LoadedCloudPresetAnchor | null;
  saveSource?: CloudSaveSource;
  explicitUnlockConfirmed?: boolean;
  userProfile: PresetPermissionProfile & { uid: string; role: string };
  effectiveMestreId?: string | null;
  effectiveGroupId?: string;
  matchedPreset: CloudPreset | null;
  loadedMorceauId: string | null;
  cloudPresets: CloudPreset[];
  forceNew?: boolean;
  lang: 'fr' | 'pt';
  alertAsync: (msg: string) => Promise<void>;
}

export interface ResolvedSaveTargetResult {
  aborted: boolean;
  targetDocId?: string;
  targetPreset?: CloudPreset;
}

function findCatalogTargetByNormalizedName(
  catalog: CloudPreset[],
  presetName: string,
  isMestre: boolean,
  userProfile: PresetPermissionProfile & { uid: string },
  effectiveMestreId?: string | null
): CloudPreset | undefined {
  const norm = normalizePresetName(presetName);
  if (!norm) return undefined;
  if (isMestre) {
    return (
      catalog.find((p) => isPresetLockedOrSanctuarized(p) && normalizePresetName(p.name) === norm) ||
      catalog.find((p) => normalizePresetName(p.name) === norm && p.ownerId === userProfile.uid) ||
      (effectiveMestreId
        ? catalog.find(
            (p) =>
              normalizePresetName(p.name) === norm &&
              (p.mestreId === effectiveMestreId || p.ownerId === effectiveMestreId)
          )
        : undefined) ||
      catalog.find((p) => normalizePresetName(p.name) === norm)
    );
  }
  return catalog.find((p) => normalizePresetName(p.name) === norm && canMutatePreset(p, userProfile));
}

export async function resolveSavePresetTarget({
  presetName,
  metadataToada,
  loadedAnchor,
  saveSource = 'modal',
  explicitUnlockConfirmed = false,
  userProfile,
  effectiveMestreId,
  effectiveGroupId,
  matchedPreset,
  loadedMorceauId,
  cloudPresets,
  forceNew,
  lang,
  alertAsync,
}: ResolveTargetParams): Promise<ResolvedSaveTargetResult> {
  const isMestre = isMestreOrAdminProfile(userProfile);

  let catalog = cloudPresets;
  if (catalog.length === 0 || (!matchedPreset && !forceNew)) {
    const fresh = await fetchCloudPresets(
      userProfile.uid, userProfile.role, effectiveMestreId ?? null, effectiveGroupId, userProfile.canWriteSequenciador
    );
    if (fresh.length > 0) catalog = fresh;
  }

  if (!isMestre) {
    const conflict = findMestrePresetNameConflict(catalog, presetName, userProfile, effectiveMestreId, effectiveGroupId);
    if (conflict) {
      await alertAsync(
        lang === 'fr'
          ? `Le titre "${presetName}" est déjà utilisé par un morceau du Mestre dans ce groupe. Veuillez saisir un titre distinct.`
          : `O título "${presetName}" já é usado por uma música do Mestre neste grupo. Digite um título distinto.`
      );
      return { aborted: true };
    }
  }

  const activeLoaded = loadedMorceauId ? catalog.find((p) => p.id === loadedMorceauId) : undefined;
  const isForeignLoaded = Boolean(
    !isMestre && (
      (activeLoaded && !canMutatePreset(activeLoaded, userProfile)) ||
      (!activeLoaded && loadedMorceauId && SANCTUARIZED_PRESET_IDS.has(loadedMorceauId))
    )
  );

  if (forceNew || isForeignLoaded) {
    return { aborted: false, targetDocId: undefined, targetPreset: undefined };
  }

  let candidate: CloudPreset | undefined = matchedPreset ?? undefined;
  if (!candidate && activeLoaded && canMutatePreset(activeLoaded, userProfile)) {
    candidate = activeLoaded;
  }

  if (candidate) {
    const initialVerdict = evaluateSaveTargetIntegrity({
      requestedName: presetName,
      metadataToada,
      targetPreset: candidate,
      catalog,
      loadedAnchor,
      saveSource,
      explicitUnlockConfirmed,
    });
    if (initialVerdict.action === 'detach_to_name_lookup') {
      candidate = undefined;
    }
  }

  if (!candidate) {
    candidate = findCatalogTargetByNormalizedName(catalog, presetName, isMestre, userProfile, effectiveMestreId);
  }

  if (candidate && !canMutatePreset(candidate, userProfile)) {
    return { aborted: false, targetDocId: undefined, targetPreset: undefined };
  }

  if (candidate) {
    const finalVerdict = evaluateSaveTargetIntegrity({
      requestedName: presetName,
      metadataToada,
      targetPreset: candidate,
      catalog,
      loadedAnchor,
      saveSource,
      explicitUnlockConfirmed,
    });
    if (finalVerdict.action === 'block_locked') {
      await alertAsync(
        lang === 'fr'
          ? `Le morceau officiel « ${candidate.name} » est verrouillé. Déverrouillez le cadenas dans la fenêtre de sauvegarde complète pour autoriser sa mise à jour.`
          : `A música oficial « ${candidate.name} » está bloqueada. Desbloqueie o cadeado na janela de salvamento completo para autorizar a atualização.`
      );
      return { aborted: true };
    }
    if (finalVerdict.action === 'detach_to_name_lookup') {
      return { aborted: false, targetDocId: undefined, targetPreset: undefined };
    }
  }

  return { aborted: false, targetDocId: candidate?.id, targetPreset: candidate };
}
