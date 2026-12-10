/**
 * vocalTonalityMasterSync.ts
 * Validation officielle de la tonalité de la troupe par le Mestre (`Sequenciador -> Cantador -> Organizador`) :
 * 1. `/presets/{presetId}` : `troupeKey`, `transpositionSemitones`, `vocalTransposeSteps` + miroirs `metadata.*` (`firstVocalNote`).
 * 2. `/toada_packs/{toadaPackId}` : `troupeKey`, `transpositionSemitones`, `toadaMeta.tonaliteDefaut` / `transpositionSemitones`
 *    (sans jamais écraser `sungKey`, `patterns` ni `packTranspositionSemitones`).
 * 3. `/documents/{toadaDocId}` : `tonaliteDefaut`, `transpositionSemitones` (strictement conforme à `firestore.rules`).
 */
import { doc, getDoc, updateDoc } from 'firebase/firestore';
import { db } from '../../firebase/config';
import type { PresetMetadata } from '../../types';
import { computeTransposedTroupeKey } from '../cloudToadas';
import { CLOUD_PRESETS_COLLECTION, presetCache } from './presetCache';
import { cleanOptionalString } from './presetTopLevelFieldsBuilder';

export interface VocalTonalitySyncAdapter {
  updatePreset: (presetId: string, payload: Record<string, any>) => Promise<void>;
  readPack: (packId: string) => Promise<Record<string, any> | null>;
  updatePack: (packId: string, payload: Record<string, any>) => Promise<void>;
  updateDocument: (docId: string, payload: Record<string, any>) => Promise<void>;
}

export interface ValidateGroupVocalTonalityParams {
  presetId?: string | null;
  metadata?: Partial<PresetMetadata> | null;
  vocalTransposeSteps: number;
  firstVocalNote?: string;
  canPropagateMaster: boolean;
  adapter?: VocalTonalitySyncAdapter;
}

export interface ValidateGroupVocalTonalityResult {
  presetSynced: boolean;
  packSynced: boolean;
  documentSynced: boolean;
  resolvedDocId: string | null;
  troupeKey?: string;
  transpositionSemitones: number;
}

export function buildPresetTonalityUpdatePayload(params: {
  transpositionSemitones: number;
  troupeKey?: string;
  firstVocalNote?: string;
  now: number;
}): Record<string, any> {
  const payload: Record<string, any> = {
    transpositionSemitones: params.transpositionSemitones,
    vocalTransposeSteps: params.transpositionSemitones,
    'metadata.vocalTransposeSteps': params.transpositionSemitones,
    'metadata.transpositionSemitones': params.transpositionSemitones,
    updatedAt: params.now,
  };
  if (params.troupeKey) {
    payload.troupeKey = params.troupeKey;
    payload['metadata.troupeKey'] = params.troupeKey;
  }
  if (params.firstVocalNote) {
    payload['metadata.firstVocalNote'] = params.firstVocalNote;
  }
  return payload;
}

export function buildToadaPackTonalityUpdatePayload(
  packData: Record<string, any> | null,
  params: { transpositionSemitones: number; troupeKey?: string; now: number }
): Record<string, any> {
  const payload: Record<string, any> = {
    transpositionSemitones: params.transpositionSemitones,
    'toadaMeta.transpositionSemitones': params.transpositionSemitones,
    updatedAt: params.now,
  };
  if (params.troupeKey) {
    payload.troupeKey = params.troupeKey;
    payload['toadaMeta.tonaliteDefaut'] = params.troupeKey;
  }
  if (packData?.project && typeof packData.project === 'object') {
    payload['project.transpositionSemitones'] = params.transpositionSemitones;
    if (params.troupeKey) payload['project.troupeKey'] = params.troupeKey;
  }
  if (packData?.metadata && typeof packData.metadata === 'object') {
    payload['metadata.transpositionSemitones'] = params.transpositionSemitones;
    if (params.troupeKey) payload['metadata.troupeKey'] = params.troupeKey;
  }
  return payload;
}

export function buildOrganizadorDocTonalityUpdatePayload(params: {
  transpositionSemitones: number;
  troupeKey?: string;
  now: number;
}): Record<string, any> {
  const payload: Record<string, any> = {
    transpositionSemitones: params.transpositionSemitones,
    updatedAt: params.now,
  };
  if (params.troupeKey) {
    payload.tonaliteDefaut = params.troupeKey;
  }
  return payload;
}

function createDefaultTonalityAdapter(): VocalTonalitySyncAdapter {
  return {
    async updatePreset(presetId, payload) {
      await updateDoc(doc(db, CLOUD_PRESETS_COLLECTION, presetId), payload);
    },
    async readPack(packId) {
      const snap = await getDoc(doc(db, 'toada_packs', packId));
      return snap.exists() ? (snap.data() as Record<string, any>) : null;
    },
    async updatePack(packId, payload) {
      await updateDoc(doc(db, 'toada_packs', packId), payload);
    },
    async updateDocument(docId, payload) {
      await updateDoc(doc(db, 'documents', docId), payload);
    },
  };
}

export async function validateGroupVocalTonalityToCloud(
  params: ValidateGroupVocalTonalityParams
): Promise<ValidateGroupVocalTonalityResult> {
  const transpositionSemitones = Math.max(-12, Math.min(12, Math.round(Number(params.vocalTransposeSteps) || 0)));
  const meta = params.metadata;
  const presetId = cleanOptionalString(params.presetId ?? meta?.morceauId);
  const toadaPackId = cleanOptionalString(meta?.toadaPackId);
  let resolvedDocId = cleanOptionalString(meta?.toadaDocId) ?? null;

  const sungKey = cleanOptionalString(meta?.sungKey);
  const troupeKey = sungKey
    ? computeTransposedTroupeKey(sungKey, transpositionSemitones)
    : cleanOptionalString(meta?.troupeKey);

  if (!params.canPropagateMaster || (!presetId && !toadaPackId && !resolvedDocId)) {
    return {
      presetSynced: false,
      packSynced: false,
      documentSynced: false,
      resolvedDocId,
      troupeKey,
      transpositionSemitones,
    };
  }

  const adapter = params.adapter ?? createDefaultTonalityAdapter();
  const now = Date.now();
  let presetSynced = false;
  let packSynced = false;
  let documentSynced = false;

  if (presetId) {
    try {
      const presetPayload = buildPresetTonalityUpdatePayload({
        transpositionSemitones,
        troupeKey,
        firstVocalNote: cleanOptionalString(params.firstVocalNote),
        now,
      });
      await adapter.updatePreset(presetId, presetPayload);
      const cached = presetCache.get(presetId);
      if (cached) {
        presetCache.set(presetId, {
          ...cached,
          vocalTransposeSteps: transpositionSemitones,
          metadata: {
            ...(cached.metadata as any),
            vocalTransposeSteps: transpositionSemitones,
            transpositionSemitones,
            ...(troupeKey ? { troupeKey } : {}),
            ...(params.firstVocalNote ? { firstVocalNote: params.firstVocalNote } : {}),
          },
        });
      }
      presetSynced = true;
    } catch (err) {
      console.warn(`[vocalTonalityMasterSync] Échec mise à jour /presets/${presetId} :`, err);
    }
  }

  let packData: Record<string, any> | null = null;
  if (toadaPackId) {
    packData = await adapter.readPack(toadaPackId).catch(() => null);
    if (!resolvedDocId && packData) {
      resolvedDocId =
        cleanOptionalString(packData.documentId) ?? cleanOptionalString(packData.toadaMeta?.id) ?? null;
    }
    try {
      const packPayload = buildToadaPackTonalityUpdatePayload(packData, {
        transpositionSemitones,
        troupeKey,
        now,
      });
      await adapter.updatePack(toadaPackId, packPayload);
      packSynced = true;
    } catch (err) {
      console.warn(`[vocalTonalityMasterSync] Échec mise à jour /toada_packs/${toadaPackId} :`, err);
    }
  }

  if (resolvedDocId) {
    try {
      const docPayload = buildOrganizadorDocTonalityUpdatePayload({
        transpositionSemitones,
        troupeKey,
        now,
      });
      await adapter.updateDocument(resolvedDocId, docPayload);
      documentSynced = true;
    } catch (err) {
      console.warn(`[vocalTonalityMasterSync] Mise à jour /documents/${resolvedDocId} ignorée :`, err);
    }
  }

  return {
    presetSynced,
    packSynced,
    documentSynced,
    resolvedDocId,
    troupeKey,
    transpositionSemitones,
  };
}
