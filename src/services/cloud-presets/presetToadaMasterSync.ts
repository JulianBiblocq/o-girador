/**
 * Synchronisation maître Toada à la sauvegarde officielle d'un preset dans Sequenciador (Option B1).
 * Met à jour `/toada_packs/{toadaPackId}` et `/documents/{toadaDocId}` (Organizador) sans bloquer
 * la sauvegarde du preset et sans jamais altérer `patterns` ni `packTranspositionSemitones`.
 */
import { doc, getDoc, setDoc, updateDoc } from 'firebase/firestore';
import { db } from '../../firebase/config';
import type { Preset } from '../../types';
import { resolveOfficialPresetBpm } from '../../utils/resolveOfficialPresetBpm';
import { CLOUD_PRESETS_COLLECTION, presetCache } from './presetCache';
import { cleanOptionalString, resolvePresetTonalitySnapshot } from './presetTopLevelFieldsBuilder';
import { buildOrganizadorDocSyncPayload, buildToadaPackSyncPayload } from './presetToadaSyncPayloads';

export { buildOrganizadorDocSyncPayload, buildToadaPackSyncPayload };

export interface ToadaMasterSyncFirestoreAdapter {
  readPack: (packId: string) => Promise<Record<string, any> | null>;
  updatePack: (packId: string, payload: Record<string, any>) => Promise<void>;
  updateDocument: (docId: string, payload: Record<string, any>) => Promise<void>;
  updatePresetDocId: (presetId: string, toadaDocId: string) => Promise<void>;
}

export interface SyncPresetMasterToToadaParams {
  presetId: string;
  presetData: Preset;
  isDraft: boolean;
  canPropagateMaster: boolean;
  firestoreAdapter?: ToadaMasterSyncFirestoreAdapter;
}

export interface SyncPresetMasterToToadaResult {
  synced: boolean;
  resolvedDocId: string | null;
  documentSynced: boolean;
  officialBpm?: number;
  troupeKey?: string;
}

function createDefaultFirestoreAdapter(): ToadaMasterSyncFirestoreAdapter {
  return {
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
    async updatePresetDocId(presetId, toadaDocId) {
      await setDoc(doc(db, CLOUD_PRESETS_COLLECTION, presetId), { toadaDocId }, { merge: true });
    },
  };
}

export async function syncPresetMasterToToadaCloud({
  presetId, presetData, isDraft, canPropagateMaster, firestoreAdapter,
}: SyncPresetMasterToToadaParams): Promise<SyncPresetMasterToToadaResult> {
  const toadaPackId = cleanOptionalString(presetData?.metadata?.toadaPackId);
  if (isDraft === true || !canPropagateMaster || !toadaPackId || !cleanOptionalString(presetId)) {
    return { synced: false, resolvedDocId: null, documentSynced: false };
  }

  const adapter = firestoreAdapter ?? createDefaultFirestoreAdapter();
  const packData = await adapter.readPack(toadaPackId).catch((err) => {
    console.warn(`[presetToadaMasterSync] Lecture /toada_packs/${toadaPackId} impossible :`, err);
    return null;
  });
  if (!packData) {
    console.warn(`[presetToadaMasterSync] Pack /toada_packs/${toadaPackId} introuvable ; propagation ignorée.`);
    return { synced: false, resolvedDocId: null, documentSynced: false };
  }

  const officialBpm = resolveOfficialPresetBpm(presetData);
  const tonality = resolvePresetTonalitySnapshot(presetData, packData);
  const existingDocId = cleanOptionalString(presetData.metadata?.toadaDocId);
  const resolvedDocId =
    existingDocId || cleanOptionalString(packData.documentId) || cleanOptionalString(packData.toadaMeta?.id) || null;
  const now = Date.now();

  let packSynced = false;
  try {
    const packPayload = buildToadaPackSyncPayload(packData, {
      presetId, officialBpm, transpositionSemitones: tonality.totalTransposition, troupeKey: tonality.troupeKey, now,
    });
    await adapter.updatePack(toadaPackId, packPayload);
    packSynced = true;
  } catch (err) {
    console.warn(`[presetToadaMasterSync] Échec mise à jour /toada_packs/${toadaPackId} :`, err);
  }

  if (resolvedDocId && !existingDocId) {
    try {
      await adapter.updatePresetDocId(presetId, resolvedDocId);
      const cached = presetCache.get(presetId);
      if (cached) presetCache.set(presetId, { ...cached, metadata: { ...(cached.metadata as any), toadaDocId: resolvedDocId } });
    } catch (err) {
      console.warn(`[presetToadaMasterSync] Backfill toadaDocId sur /presets/${presetId} ignoré :`, err);
    }
  }

  let documentSynced = false;
  if (resolvedDocId) {
    try {
      const docPayload = buildOrganizadorDocSyncPayload({
        presetId, officialBpm, transpositionSemitones: tonality.totalTransposition, troupeKey: tonality.troupeKey, now,
      });
      await adapter.updateDocument(resolvedDocId, docPayload);
      documentSynced = true;
    } catch (err) {
      console.warn(`[presetToadaMasterSync] Mise à jour /documents/${resolvedDocId} non-bloquante ignorée :`, err);
    }
  }

  return { synced: packSynced, resolvedDocId, documentSynced, officialBpm, troupeKey: tonality.troupeKey };
}
