/**
 * toadaPackImporter.ts
 * Décodage et injection locale d'un pack Toada (`/toada_packs`) dans Sequenciador.
 * Un seul fichier `.wav` maître par pattern sous la clé canonique `${trackId}_${patternId}`
 * + pré-chauffage proactif du Web Worker DSP Studio (< 125 lignes).
 */
import * as Tone from 'tone';
import { useSequencerStore } from '../stores/useSequencerStore';
import { useAudioStore } from '../stores/useAudioStore';
import { saveVocalRecording } from '../db';
import { buildToadaConductorSlots, deployToadaCycle } from './toadaArrangement';
import { convertToadaPattern, isStepActive } from './toadaPatternConverter';
import {
  isBlankPattern,
  ensureToadaBusAndVocalTracks,
  resolveImportedT1OffsetSec,
  resolveToadaPackHeaderMeta,
  buildImportedToadaMetadata,
} from './vocal/toadaImportHelpers';
import { base64ToBlob, fetchAndDecodeAudioUrl, type DecodedUrlAudio } from './vocal/toadaVariantImporter';
import { prewarmProjectVocalDspBuffers } from '../audio/vocalDsp/vocalDspPrewarmer';
import type { Pattern, VocalClipMeta } from '../types/store.types';

export { buildToadaConductorSlots, deployToadaCycle };

export interface ToadaImportOptions {
  deployStartMeasureIdx?: number | null;
  pack?: any;
  preserveMasterBpm?: boolean;
  suppressToast?: boolean;
}

export async function importToadaPackIntoSequencer(
  file: File | null,
  options: ToadaImportOptions = {}
): Promise<{ success: boolean; count: number }> {
  const pack = options.pack || (file ? JSON.parse(await file.text()) : null);
  if (!pack?.patterns || !Array.isArray(pack.patterns)) throw new Error('Fichier Toada invalide');

  const store = useSequencerStore.getState();
  const ensured = ensureToadaBusAndVocalTracks(store.tracks, { createMissing: true });
  const tracks = ensured.tracks;
  const puxTrack = ensured.puxTrack!;
  const coroTrack = ensured.coroTrack!;
  const rawCtx = (Tone.getContext()?.rawContext || Tone.context) as AudioContext;
  const patIdMap = new Map<string, number>(), convertedPats: Array<{ pat: Pattern; role: 'puxador' | 'coro'; origId: string }> = [];
  const urlCache = new Map<string, DecodedUrlAudio>(), baseId = Date.now() + 10000;

  const header = resolveToadaPackHeaderMeta(pack, store.bpm);
  const { packBpm, packIgnoreMelodyPitch, packTranspositionSt, totalTranspositionSt, sungKey, troupeKey } = header;

  for (let i = 0; i < pack.patterns.length; i++) {
    const p = pack.patterns[i], role: 'puxador' | 'coro' = p.role === 'coro' ? 'coro' : 'puxador', numId = baseId + i * 1000;
    patIdMap.set(p.id, numId);
    const variant = p.variants?.[p.activeVariantKey] || Object.values(p.variants || {})[0] as any;
    let clipMeta: VocalClipMeta | undefined;
    const effectiveBpm = Number(p.recordedBpm || variant?.recordedBpm || p.baseBpm || p.bpm || packBpm);
    const anacrusisDurationSec = (4 * 60) / effectiveBpm;
    const explicitAnac = p.hasAnacrusis !== undefined ? Boolean(p.hasAnacrusis) : null;
    const hasAnacrusis = explicitAnac !== null
      ? explicitAnac
      : ((p.anacrusisSteps || []).some(isStepActive) || (p.mainSteps && p.mainSteps.length > (p.measuresCount || 1) * 16 && p.mainSteps.slice(0, 16).some(isStepActive)));

    const targetTrack = role === 'coro' ? coroTrack : puxTrack;
    const existingNudge = targetTrack.patterns?.find((ep) => ep.name === p.name || String(ep.id) === p.id)?.vocalClip?.nudgeMs ?? 0;

    let wavBlob: Blob | null = null, audioBuffer: AudioBuffer | null = null;
    const rawBase64 = p.audioBase64 || variant?.audioBase64;
    const targetUrl = p.audioUrl || variant?.audioUrl;
    if (rawBase64) {
      wavBlob = base64ToBlob(rawBase64);
      audioBuffer = await rawCtx.decodeAudioData(await wavBlob.arrayBuffer());
    } else if (targetUrl) {
      try {
        const decoded = await fetchAndDecodeAudioUrl(targetUrl, rawCtx, urlCache);
        if (decoded) { wavBlob = decoded.blob; audioBuffer = decoded.buffer; }
      } catch (err) { console.warn('[toadaPackImporter] Échec fetch audioUrl:', err); }
    }

    if (wavBlob && audioBuffer) {
      const canonicalKey = `${targetTrack.id}_${numId}`;
      await saveVocalRecording(canonicalKey, wavBlob);
      const aStore = useAudioStore.getState();
      aStore.setVocalBuffer(canonicalKey, audioBuffer);
      aStore.addVocalBlob(canonicalKey, wavBlob);

      const trimStartSec = Number(p.trimStartSec ?? variant?.trimStartSec ?? 0);
      const trimEndSec = Number(p.trimEndSec ?? variant?.trimEndSec ?? (variant?.durationSec || audioBuffer.duration));
      const t1OffsetSec = resolveImportedT1OffsetSec(p, variant, trimStartSec, hasAnacrusis, anacrusisDurationSec, effectiveBpm, audioBuffer, isStepActive);
      const calculatedStartOffset = trimStartSec - t1OffsetSec, anacSec = Math.max(0, -calculatedStartOffset);
      clipMeta = {
        id: numId, patternId: numId, baseBpm: effectiveBpm, sampleBpm: effectiveBpm, recordedBpm: effectiveBpm,
        trimStartSec, trimEndSec, t1OffsetSec, hasTailBeat: Boolean(p.hasTailBeat || p.exitBeat === 1),
        nudgeMs: existingNudge, anacrusisBeats: anacSec > 0 ? (anacSec / (60 / effectiveBpm)) : 0, anacrusisSec: anacSec,
        startOffsetSec: calculatedStartOffset, updatedAt: Date.now(),
        packTranspositionSemitones: Number(p.transpositionSemitones ?? packTranspositionSt),
      };
    }

    const patIgnorePitch = p.ignoreMelodyPitch !== undefined ? Boolean(p.ignoreMelodyPitch) : packIgnoreMelodyPitch;
    const newPat = convertToadaPattern(p, role, numId, effectiveBpm, store.totalMeasures, clipMeta, Boolean(wavBlob), hasAnacrusis, patIgnorePitch);
    newPat.sungKey = sungKey; newPat.troupeKey = troupeKey;
    convertedPats.push({ pat: newPat, role, origId: p.id });
  }

  store.pushUndoState();
  store.setToadaConductorSlots(buildToadaConductorSlots(pack.slots || pack.arrangementSlots, pack.patterns, patIdMap));

  const nextTracks = tracks.map((t) => {
    if (t.id === puxTrack.id || t.id === coroTrack.id) {
      const isPux = t.id === puxTrack.id, newPats = convertedPats.filter((c) => c.role === (isPux ? 'puxador' : 'coro')).map((c) => c.pat);
      const mergedPats = (t.patterns.length === 1 && isBlankPattern(t.patterns[0])) ? newPats : [...t.patterns, ...newPats];
      return { ...t, patterns: mergedPats, selectedPatternId: newPats[0]?.id ?? t.selectedPatternId };
    }
    return t;
  });

  store.setTracks(nextTracks);
  if (packBpm && !options.preserveMasterBpm) {
    store.setGlobalBpm(packBpm);
    store.setBpm(packBpm);
  }
  store.setMetadata(buildImportedToadaMetadata(store.metadata, pack, header));
  store.setVocalTransposeSteps(totalTranspositionSt, { silentRestore: true });
  const prewarmBpm = options.preserveMasterBpm ? (store.bpm || packBpm) : packBpm;
  prewarmProjectVocalDspBuffers(prewarmBpm, totalTranspositionSt, true);
  useAudioStore.getState().setVocalMode('voice');

  const deployed = options.deployStartMeasureIdx !== null && options.deployStartMeasureIdx !== undefined;
  const deployRes = deployed ? (store.deployToadaCycleAtMeasure(options.deployStartMeasureIdx!) as any) : null;
  if (!options.suppressToast) {
    const lang = store.lang || 'fr';
    const mNum = (options.deployStartMeasureIdx ?? 0) + 1;
    let toastMsg = lang === 'fr'
      ? `Toada importée dans la banque Toada (${pack.patterns.length} phrases)`
      : `Toada importada no banco Toada (${pack.patterns.length} frases)`;
    if (deployed) {
      if (deployRes?.stoppedAtTempoBoundary && deployRes.stoppedMeasureIdx !== null) {
        toastMsg = lang === 'fr'
          ? `Toada déroulée dès M${mNum} — arrêt avant M${deployRes.stoppedMeasureIdx + 1} (tempo incompatible > 30 %)`
          : `Toada posicionada a partir de M${mNum} — parada antes de M${deployRes.stoppedMeasureIdx + 1} (andamento incompatível > 30 %)`;
      } else {
        toastMsg = lang === 'fr'
          ? `Toada déroulée dès M${mNum} (${pack.patterns.length} phrases)`
          : `Toada posicionada a partir de M${mNum} (${pack.patterns.length} frases)`;
      }
    }
    window.dispatchEvent(new CustomEvent('app-toast', { detail: { type: 'success', message: toastMsg } }));
  }

  return { success: true, count: pack.patterns.length };
}
