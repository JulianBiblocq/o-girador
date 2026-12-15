import { ref, uploadBytesResumable, getDownloadURL } from 'firebase/storage';
import { storage } from '../../firebase/config';
import { buildStorageUploadMetadata } from '../storageUploadMetadata';
import { getVocalRecording } from '../../db';
import { Preset } from '../../types';
import { useAudioStore } from '../../stores/useAudioStore';

export interface PendingVocalUploadItem {
  pattern: any;
  clipId: string | number | undefined;
  blob: Blob;
}

export async function collectPendingVocalUploads(preset: Preset): Promise<PendingVocalUploadItem[]> {
  const pending: PendingVocalUploadItem[] = [];
  for (const track of preset.tracks || []) {
    for (const pattern of track.patterns || []) {
      const canonicalKey = `${track.id}_${pattern.id}`;
      const clipId = pattern.vocalClip?.id;
      const storeBlobs = useAudioStore.getState().vocalBlobs;
      const blob =
        (await getVocalRecording(canonicalKey, { trackId: track.id, patternId: pattern.id, vocalClipId: clipId })) ||
        storeBlobs[canonicalKey] ||
        storeBlobs[pattern.id] ||
        storeBlobs[String(pattern.id)] ||
        (clipId !== undefined ? storeBlobs[`${track.id}_${clipId}`] || storeBlobs[clipId] || storeBlobs[String(clipId)] : null);

      const needsUpload = Boolean(
        blob && (!pattern.vocalAudioUrl || !pattern.vocalAudioUrl.startsWith('https://firebasestorage.googleapis.com/'))
      );
      if (needsUpload && blob) {
        pending.push({ pattern, clipId, blob });
      }
    }
  }
  return pending;
}

export async function uploadPendingVocalRecordings(
  preset: Preset,
  onProgress?: (pct: number, labelFr: string, labelPt: string) => void,
  pctRange: { start: number; end: number } = { start: 78, end: 96 },
  groupId?: string | null
): Promise<Map<string | number, string>> {
  const updatedMap = new Map<string | number, string>();
  let pending: PendingVocalUploadItem[] = [];
  try {
    pending = await collectPendingVocalUploads(preset);
  } catch (e) {
    console.error('savePresetToCloud - Échec inspection vocale:', e);
    return updatedMap;
  }
  if (pending.length === 0) return updatedMap;

  const totalBytes = pending.reduce((sum, item) => sum + Math.max(1, item.blob.size || 0), 0);
  let completedBytes = 0;
  onProgress?.(pctRange.start, 'Envoi des pistes vocales (0 %)...', 'Enviando faixas vocais (0 %)...');

  for (const item of pending) {
    const itemSize = Math.max(1, item.blob.size || 0);
    try {
      const timestamp = Date.now();
      const storageRef = ref(storage, `vocalRecordings/${item.pattern.id}_${timestamp}.wav`);
      const uploadMetadata = buildStorageUploadMetadata('audio/wav', {
        groupId: groupId ?? (preset as { groupId?: string })?.groupId,
      });
      const uploadTask = uploadBytesResumable(storageRef, item.blob, uploadMetadata);
      uploadTask.on('state_changed', (snap) => {
        const curTotal = Math.max(1, snap.totalBytes || itemSize);
        const curDone = Math.min(curTotal, snap.bytesTransferred || 0);
        const ratio = Math.min(1, Math.max(0, (completedBytes + (curDone / curTotal) * itemSize) / totalBytes));
        const pct = Math.min(pctRange.end, Math.round(pctRange.start + ratio * (pctRange.end - pctRange.start)));
        const xfer = Math.round(ratio * 100);
        onProgress?.(pct, `Envoi des pistes vocales (${xfer} %)...`, `Enviando faixas vocais (${xfer} %)...`);
      });
      await uploadTask;
      completedBytes += itemSize;
      const downloadUrl = await getDownloadURL(storageRef);
      item.pattern.vocalAudioUrl = downloadUrl;
      updatedMap.set(item.pattern.id, downloadUrl);
      if (item.clipId !== undefined) updatedMap.set(item.clipId, downloadUrl);
    } catch (e) {
      completedBytes += itemSize;
      console.error(`savePresetToCloud - Échec upload vocal pour motif ${item.pattern.id}:`, e);
    }
  }
  return updatedMap;
}
