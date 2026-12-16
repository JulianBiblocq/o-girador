import * as Tone from 'tone';
import { ref, uploadBytesResumable, getDownloadURL } from 'firebase/storage';
import { doc, setDoc, serverTimestamp } from 'firebase/firestore';
import { storage, db } from '../../firebase/config';
import { telemetryService } from '../../services/telemetryService';
import { buildStorageUploadMetadata } from '../../services/storageUploadMetadata';
import { normalizeAudioBuffer, audioBufferToWav } from '../../utils/audioBufferUtils';
import {
  createBounceAbortError,
  isBounceAbortError,
  resolveSignalAbortReason,
  throwIfBounceAborted,
} from '../../utils/bounceAbortController';
import { resolveOfficialPresetBpm } from '../../utils/resolveOfficialPresetBpm';
import { PresetTimingCalculation } from './cloudPresetTimingCalculator';
import {
  unrollSongMarkersForAudioMaster,
  unrollSongSectionsForAudioMaster,
} from './unrollAudioMasterSections';

/** Normalise (optionnellement), téléverse sur Storage de manière annulable et met à jour Firestore. */
export async function normalizeAndUploadPresetAudio(
  audioBlob: Blob,
  presetId: string,
  timing: PresetTimingCalculation,
  presetData: any,
  baseBpm: number,
  onProgress: (pct: number, labelFr?: string, labelPt?: string) => void,
  opts?: { skipNormalization?: boolean; pctStart?: number; pctEnd?: number; signal?: AbortSignal }
): Promise<string | null> {
  const signal = opts?.signal;
  throwIfBounceAborted(signal);

  let finalAudioBlob: Blob = audioBlob;
  if (!opts?.skipNormalization) {
    try {
      const arrayBuffer = await audioBlob.arrayBuffer();
      throwIfBounceAborted(signal);
      const rawCtx = (Tone.getContext().rawContext || Tone.context) as AudioContext;
      if (rawCtx && typeof rawCtx.decodeAudioData === 'function') {
        const decoded = await rawCtx.decodeAudioData(arrayBuffer.slice(0));
        throwIfBounceAborted(signal);
        normalizeAudioBuffer(decoded, -0.5);
        finalAudioBlob = audioBufferToWav(decoded);
      }
    } catch (normErr) {
      if (isBounceAbortError(normErr)) throw normErr;
      console.warn("[Cloud Bounce] Normalisation non bloquante ignorée sur erreur :", normErr);
    }
  }

  throwIfBounceAborted(signal);

  let audioUrl: string | null = null;
  const isWav = finalAudioBlob.type.includes('wav');
  const ext = isWav ? 'wav' : 'webm';
  const storageRef = ref(storage, `bounces/presets/${presetId}.${ext}`);
  const blobType = finalAudioBlob.type || (isWav ? 'audio/wav' : 'audio/webm;codecs=opus');
  const pctStart = opts?.pctStart ?? 78;
  const pctEnd = opts?.pctEnd ?? 96;
  const uploadMetadata = buildStorageUploadMetadata(blobType, {
    groupId: presetData?.groupId || presetData?.metadata?.tenantId || timing?.safeTenantId,
  });
  const uploadTask = uploadBytesResumable(storageRef, finalAudioBlob, uploadMetadata);

  const unsubscribe = uploadTask.on('state_changed', (snapshot) => {
    if (signal?.aborted || snapshot.totalBytes <= 0) return;
    const ratio = Math.min(1, Math.max(0, snapshot.bytesTransferred / snapshot.totalBytes));
    const pct = Math.min(pctEnd, Math.round(pctStart + ratio * (pctEnd - pctStart)));
    const xfer = Math.round(ratio * 100);
    onProgress(
      pct,
      `Envoi de l'audio sur le Cloud (${xfer} %)...`,
      `Enviando áudio para a nuvem (${xfer} %)...`
    );
  });

  const onAbort = () => {
    unsubscribe?.();
    try { uploadTask.cancel(); } catch { /* ignore */ }
  };
  if (signal) {
    signal.addEventListener('abort', onAbort, { once: true });
  }

  try {
    await uploadTask;
    throwIfBounceAborted(signal);
    audioUrl = await getDownloadURL(storageRef);
  } catch (uploadErr: any) {
    if (signal?.aborted || uploadErr?.code === 'storage/canceled' || isBounceAbortError(uploadErr)) {
      throw createBounceAbortError(resolveSignalAbortReason(signal));
    }
    telemetryService.logError(uploadErr, 'useCloudAudioBounce_Preset_StorageUpload');
    audioUrl = null;
  } finally {
    unsubscribe?.();
    signal?.removeEventListener('abort', onAbort);
  }

  // Protection absolue de l'ancien audioUrl : ne jamais écraser Firestore avec null si le bounce échoue ou est annulé.
  if (!audioUrl || signal?.aborted) {
    return null;
  }

  try {
    const documentRef = doc(db, 'presets', presetId);
    await setDoc(documentRef, { audioUrl, updatedAt: serverTimestamp() }, { merge: true });
  } catch (docErr) {
    console.warn("[Cloud Bounce] Échec mise à jour document Firestore presets :", docErr);
  }

  const cleanPresetId = (presetId || '').trim();
  if (cleanPresetId && cleanPresetId !== 'undefined') {
    try {
      const documentId = `${timing.safeTenantId}_${cleanPresetId}`;
      const audioMasterRef = doc(db, 'audio_masters', documentId);
      const titre = presetData.metadata?.toada || presetData.name || 'Morceau sans titre';
      const bpmPrincipal = resolveOfficialPresetBpm(presetData, timing.measureBpmsAbsolus[0] || baseBpm || 120);
      const songSectionsUnrolled = unrollSongSectionsForAudioMaster(
        presetData?.songSections,
        timing.expandedMeasures
      );
      const songMarkersUnrolled = unrollSongMarkersForAudioMaster(
        presetData?.songMarkers,
        timing.expandedMeasures
      );

      const payloadDanse: any = {
        id: presetId,
        tenantId: timing.safeTenantId,
        nom: titre,
        titre: titre,
        audioUrl,
        bpm: bpmPrincipal,
        totalMesures: timing.expandedMeasures.length,
        sinaisDoMestre: timing.sinaisDoMestreAbsolus,
        expandedMeasures: timing.expandedMeasuresData,
        measureBpms: timing.measureBpmsAbsolus,
        measureBpmTransitions: timing.measureBpmTransitionsAbsolus,
        measureTimeSigs: timing.measureTimeSigsAbsolus,
        songSections: songSectionsUnrolled.length > 0 ? songSectionsUnrolled : undefined,
        songMarkers: songMarkersUnrolled.length > 0 ? songMarkersUnrolled : undefined,
        toada: presetData.metadata?.toada || null,
        nacao: presetData.metadata?.nacao || null,
        compositor: presetData.metadata?.compositor || null,
        ritmo: presetData.metadata?.ritmo || null,
        videoUrl: presetData.metadata?.youtubeUrl || presetData.metadata?.link || null,
        timeSig: presetData.timeSig || '4/4',
        mestreId: presetData.metadata?.mestreId || null,
        updatedAt: serverTimestamp(),
      };
      const cleanPayload = Object.fromEntries(Object.entries(payloadDanse).filter(([_, v]) => v !== undefined));
      await setDoc(audioMasterRef, cleanPayload, { merge: true });
    } catch (dancaErr) {
      console.warn("[Cloud Bounce] Échec mise à jour audio_masters :", dancaErr);
    }
  }

  return audioUrl;
}
