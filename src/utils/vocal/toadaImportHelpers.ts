/**
 * toadaImportHelpers.ts
 * Utilitaires d'assistance pour l'import de packs Toada (< 60 lignes).
 */
import { instrumentsConfig } from '../../data';
import type { TrackGroup, Pattern } from '../../types/store.types';
import { ensureToadaBusAndVocalTracks } from './ensureToadaBusHelper';

export { ensureToadaBusAndVocalTracks };

function isWrittenStepValue(step: unknown): boolean {
  if (Array.isArray(step)) {
    return step.some((sub) => isWrittenStepValue(sub));
  }
  if (step === 0 || step === '0' || step === '𝄽' || step === '' || step === null || step === undefined) {
    return false;
  }
  return Boolean(step);
}

function hasAssignedMeasure(measureAssignments: unknown): boolean {
  if (Array.isArray(measureAssignments)) {
    return measureAssignments.some(Boolean);
  }
  if (measureAssignments && typeof measureAssignments === 'object') {
    return Object.values(measureAssignments as Record<string, unknown>).some(Boolean);
  }
  return false;
}

export function isBlankPattern(p?: Pattern): boolean {
  if (!p) return true;
  const hasNotes = p.notes?.some((n) => n && n !== '' && n !== '───' && n !== '0' && n !== '𝄽');
  const hasActive = p.activeSteps?.some(isWrittenStepValue);
  const hasPreRoll = p.preRollActiveSteps?.some(isWrittenStepValue);
  const hasAudio = Boolean(
    p.hasVocalAudio ||
      p.vocalAudioUrl ||
      p.vocalClip ||
      p.vocalMode === 'micro' ||
      p.vocalMode === 'recorded' ||
      p.vocalMode === 'audio'
  );
  return !hasNotes && !hasActive && !hasPreRoll && !hasAudio;
}

/**
 * Indique si le morceau actif comporte déjà du contenu musical écrit
 * (assignations de mesures actives avec pas ou audio vocal sur au moins une piste).
 */
export function hasWrittenMusicalContent(tracks: readonly TrackGroup[]): boolean {
  if (!Array.isArray(tracks) || tracks.length === 0) return false;
  return tracks.some((track) => {
    if (!track || track.isBusFolder || track.isLinkFolder) return false;
    return (track.patterns || []).some(
      (pat) => hasAssignedMeasure(pat?.measureAssignments) && !isBlankPattern(pat)
    );
  });
}

export function getOrCreateTrack(tracks: TrackGroup[], role: 'puxador' | 'coro'): TrackGroup {
  const found = tracks.find((t) => instrumentsConfig[t.instrumentIdx]?.id === role);
  if (found) return found;
  const idx = instrumentsConfig.findIndex((i) => i.id === role);
  const maxId = Math.max(100, ...tracks.map((t) => Number(t.id) || 0));
  return {
    id: maxId + (role === 'puxador' ? 1 : 2),
    instrumentIdx: idx !== -1 ? idx : (role === 'puxador' ? 10 : 11),
    patterns: [],
    isMute: false,
    isSolo: false,
    isHidden: false,
    volumeVal: 80,
    selectedPatternId: 0,
    reverbVal: 0,
    panVal: 0,
    pan: 0,
    tuning: 0,
    fxSends: { reverb: 0, distortion: 0 },
  };
}

export function resolveToadaPackHeaderMeta(pack: any, fallbackBpm: number) {
  const packBpm = Number(pack.project?.bpm || pack.bpm || fallbackBpm || 88);
  const packIgnoreMelodyPitch = Boolean(
    pack.ignoreMelodyPitch ?? pack.project?.ignoreMelodyPitch ?? (pack.sequenciadorExportMode === 'rhythm_only')
  );
  const bakedPatternSt = pack.patterns?.find((p: any) => p?.transpositionSemitones !== undefined)?.transpositionSemitones;
  const packTranspositionSt = Number(
    pack.packTranspositionSemitones ??
      pack.project?.packTranspositionSemitones ??
      bakedPatternSt ??
      pack.transpositionSemitones ??
      pack.project?.transpositionSemitones ??
      0
  );
  const totalTranspositionSt = Number(
    pack.transpositionSemitones ?? pack.project?.transpositionSemitones ?? packTranspositionSt
  );
  return {
    packBpm,
    packIgnoreMelodyPitch,
    packTranspositionSt,
    totalTranspositionSt,
    toadaDocId: pack.documentId || pack.toadaMeta?.id || undefined,
    sungKey: pack.sungKey || pack.project?.sungKey || pack.toadaMeta?.tonaliteChanteeOrigine,
    troupeKey: pack.troupeKey || pack.project?.troupeKey || pack.toadaMeta?.tonaliteDefaut,
  };
}

export function buildImportedToadaMetadata(
  currentMeta: any,
  pack: any,
  header: ReturnType<typeof resolveToadaPackHeaderMeta>
) {
  return {
    ...currentMeta,
    toada: pack.project?.title || pack.title || currentMeta.toada,
    toadaPackId: pack.id || pack.project?.id,
    toadaDocId: header.toadaDocId,
    ignoreMelodyPitch: header.packIgnoreMelodyPitch,
    sequenciadorExportMode: header.packIgnoreMelodyPitch ? 'rhythm_only' : 'with_notes',
    sungKey: header.sungKey,
    troupeKey: header.troupeKey,
    sungScaleMode: pack.sungScaleMode,
    packTranspositionSemitones: header.packTranspositionSt,
    transpositionSemitones: header.totalTranspositionSt,
    vocalTransposeSteps: header.totalTranspositionSt,
    savedCloudTranspositionSemitones: header.totalTranspositionSt,
  };
}

export function resolveImportedT1OffsetSec(
  p: any,
  variant: any,
  trimStartSec: number,
  hasAnacrusis: boolean,
  anacrusisDurationSec: number,
  effectiveBpm: number,
  audioBuffer: AudioBuffer,
  isStepActiveFn: (s: any) => boolean
): number {
  const rawStartOffset = p.startOffsetSec ?? variant?.startOffsetSec;
  const rawT1 = p.t1OffsetSec ?? variant?.t1OffsetSec;
  let t1OffsetSec = rawT1 !== undefined && (Number(rawT1) !== 0 || rawStartOffset === undefined)
    ? Number(rawT1)
    : (rawStartOffset !== undefined ? (trimStartSec - Number(rawStartOffset)) : (hasAnacrusis ? (trimStartSec + anacrusisDurationSec) : trimStartSec));

  if (!hasAnacrusis && Math.abs(t1OffsetSec - trimStartSec) < 0.02 && audioBuffer) {
    const mainSteps: any[] = p.mainSteps || [];
    const firstActiveIdx = mainSteps.findIndex(isStepActiveFn);
    if (firstActiveIdx > 0 && firstActiveIdx < 16) {
      const expectedRestSec = firstActiveIdx * (60 / Math.max(30, effectiveBpm) / 4);
      if (expectedRestSec >= 0.30) {
        const ch = audioBuffer.getChannelData(0), sr = audioBuffer.sampleRate;
        const startSample = Math.max(0, Math.floor(trimStartSec * sr));
        const winSamples = Math.max(1, Math.floor(0.025 * sr));
        let peakRms = 0;
        const rmsList: Array<{ sec: number; rms: number }> = [];
        for (let s = startSample; s + winSamples <= ch.length; s += winSamples) {
          let sumSq = 0;
          for (let k = 0; k < winSamples; k++) sumSq += ch[s + k] * ch[s + k];
          const rms = Math.sqrt(sumSq / winSamples);
          if (rms > peakRms) peakRms = rms;
          rmsList.push({ sec: (s - startSample) / sr, rms });
        }
        const thresh = Math.max(0.012, peakRms * 0.16);
        const firstOnset = rmsList.find((w) => w.rms >= thresh)?.sec ?? expectedRestSec;
        if (firstOnset < expectedRestSec - 0.22) {
          t1OffsetSec = Number((trimStartSec - (expectedRestSec - firstOnset)).toFixed(6));
        }
      }
    }
  }
  return t1OffsetSec;
}
