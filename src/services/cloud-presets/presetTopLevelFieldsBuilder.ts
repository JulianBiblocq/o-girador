/**
 * Constructeur pur de champs racine et de normalisation avant sauvegarde Cloud `/presets/{presetId}`.
 * Préserve `packTranspositionSemitones` (cuite dans les `.wav` par Cantador) et calcule
 * `officialBpm`, `transpositionSemitones` total et `troupeKey` officielle.
 */
import { deleteField } from 'firebase/firestore';
import type { Preset } from '../../types';
import { VOCAL_GRAMMAR_VERSION } from '../../utils/vocalGrammarV2';
import { resolvePresetAlfaiaEquipment } from '../../utils/alfaiaEquipmentResolver';
import { sanitizeVocalTransposeSteps } from '../../contexts/audio/presetSerializationHelpers';
import { isMeasureBpmsUniform, resolveOfficialPresetBpm } from '../../utils/resolveOfficialPresetBpm';
import { computeTransposedTroupeKey } from '../cloudToadas';

export function cleanOptionalString(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

export interface PresetTonalitySnapshot {
  totalTransposition: number;
  packTransposition?: number;
  sungKey?: string;
  troupeKey?: string;
}

/**
 * Calcule la tonalité officielle de la troupe et la transposition totale sans jamais
 * écraser `packTranspositionSemitones`.
 */
export function resolvePresetTonalitySnapshot(
  preset: Partial<Preset>,
  packFallback?: Record<string, any> | null
): PresetTonalitySnapshot {
  const meta = preset.metadata;
  const totalTransposition = sanitizeVocalTransposeSteps(
    preset.vocalTransposeSteps ?? meta?.vocalTransposeSteps ?? meta?.transpositionSemitones,
    0
  );
  const packTransposition = typeof meta?.packTranspositionSemitones === 'number'
    ? meta.packTranspositionSemitones
    : undefined;
  const sungKey =
    cleanOptionalString(meta?.sungKey) ??
    cleanOptionalString(packFallback?.sungKey) ??
    cleanOptionalString(packFallback?.project?.sungKey) ??
    cleanOptionalString(packFallback?.toadaMeta?.tonaliteChanteeOrigine);

  const troupeKey = sungKey
    ? computeTransposedTroupeKey(sungKey, totalTransposition)
    : (
      cleanOptionalString(meta?.troupeKey) ??
      cleanOptionalString(packFallback?.troupeKey) ??
      cleanOptionalString(packFallback?.project?.troupeKey) ??
      cleanOptionalString(packFallback?.toadaMeta?.tonaliteDefaut)
    );

  return { totalTransposition, packTransposition, sungKey, troupeKey };
}

/**
 * Prépare le clone du preset avant compression LZString :
 * - ne mute jamais `measureBpms` ;
 * - réaligne `preset.bpm` si `measureBpms` est uniforme, sinon préserve `preset.bpm` ;
 * - enregistre `metadata.officialBpm`, `transpositionSemitones` total et `troupeKey`.
 */
export function preparePresetForCloudSave(
  presetData: Preset,
  wasForeignTargetReset: boolean
): { presetToSave: Preset; alfaiaEquipment: ReturnType<typeof resolvePresetAlfaiaEquipment> | null; officialBpm: number } {
  const presetToSave: Preset = JSON.parse(JSON.stringify(presetData));
  const alfaiaEquipment = resolvePresetAlfaiaEquipment(presetToSave) ?? null;
  const officialBpm = resolveOfficialPresetBpm(presetToSave);

  if (wasForeignTargetReset && presetToSave.metadata) {
    delete presetToSave.metadata.morceauId;
  }
  if (isMeasureBpmsUniform(presetToSave)) {
    presetToSave.bpm = officialBpm;
  }

  const tonality = resolvePresetTonalitySnapshot(presetToSave);
  presetToSave.vocalTransposeSteps = tonality.totalTransposition;
  presetToSave.metadata = {
    ...(presetToSave.metadata || ({} as any)),
    vocalGrammarVersion: VOCAL_GRAMMAR_VERSION,
    alfaiaEquipment,
    officialBpm,
    vocalTransposeSteps: tonality.totalTransposition,
    transpositionSemitones: tonality.totalTransposition,
    ...(tonality.troupeKey ? { troupeKey: tonality.troupeKey } : {}),
  };

  return { presetToSave, alfaiaEquipment, officialBpm };
}

/**
 * Construit les champs racine à écrire sur `/presets/{presetId}` pour les lectures directes
 * d'Organizador et des catalogues sans décompression LZString.
 */
export function buildPresetTopLevelFields(
  preset: Partial<Preset>,
  options?: { isMergeUpdate?: boolean; deleteSentinel?: unknown }
): Record<string, any> {
  const fields: Record<string, any> = {
    bpm: resolveOfficialPresetBpm(preset),
  };
  const meta = preset.metadata;
  const toadaPackId = cleanOptionalString(meta?.toadaPackId);

  if (toadaPackId) {
    const tonality = resolvePresetTonalitySnapshot(preset);
    const toadaDocId = cleanOptionalString(meta?.toadaDocId);
    fields.toadaPackId = toadaPackId;
    fields.transpositionSemitones = tonality.totalTransposition;
    if (toadaDocId) fields.toadaDocId = toadaDocId;
    if (tonality.sungKey) fields.sungKey = tonality.sungKey;
    if (tonality.troupeKey) fields.troupeKey = tonality.troupeKey;
    return fields;
  }

  if (options?.isMergeUpdate) {
    const sentinel = options.deleteSentinel ?? deleteField();
    fields.toadaPackId = sentinel;
    fields.toadaDocId = sentinel;
    fields.sungKey = sentinel;
    fields.troupeKey = sentinel;
    fields.transpositionSemitones = sentinel;
  }
  return fields;
}
