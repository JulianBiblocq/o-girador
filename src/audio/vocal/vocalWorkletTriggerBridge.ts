/**
 * vocalWorkletTriggerBridge.ts
 * Pont de déclenchement entre `VocalSequencerPlayer` et `VocalPsolaWorkletManager` :
 * - Résout le gain d'automation de mesure sans jamais doubler le fader statique de `channels[track.id]`.
 * - Charge/vérifie l'asset élastique indépendant du BPM et renvoie un handle polyphonique compatible,
 *   ou `null` pour un repli transparent sur `Tone.Player` si le Worklet ou l'asset n'est pas encore prêt.
 */
import type { Pattern, Track } from '../../types';
import { useSequencerStore } from '../../stores/useSequencerStore';
import { faderPositionToGain } from '../../utils/audioMath';
import { isAutomationBypassed } from '../../utils/automationBypassHelper';
import { hasActiveTrackAutomation } from '../../utils/automationDetectHelper';
import { channels, trackInputs } from '../effectsChain';
import {
  getCachedElasticVocalAsset,
  getLatestCachedElasticVocalAssetForPattern,
  requestElasticVocalAssetAsync,
} from '../vocalDsp/elasticVocalAssetCache';
import { getVocalPsolaWorkletManager } from '../worklet/VocalPsolaWorkletManager';

export interface VocalWorkletPlaybackHandle {
  mainPlayer: null;
  voiceId: number;
  patternId: number;
  hasTailBeat: boolean;
  isWorkletVoice: true;
  stop: (atAudioSec?: number) => void;
}

/**
 * Calcule le gain linéaire à appliquer dans le Worklet :
 * `1.0` lorsque `channels[track.id]` porte déjà le fader statique et les rampes `measureVols`,
 * avec compensation uniquement si un `measureVols` plat est présent ou si aucun canal piste n'existe.
 */
export function resolveWorkletVoiceGain(
  track: Track,
  trackVolPct: number,
  measureIdx?: number | null
): number {
  const hasChannel = Boolean(channels[track.id] || trackInputs[track.id]);
  if (!hasChannel) {
    return faderPositionToGain(trackVolPct);
  }
  const seqSt = useSequencerStore.getState();
  const bypassVol = isAutomationBypassed(track, 'volume', seqSt.globalAutomationBypass);
  if (
    !bypassVol &&
    measureIdx !== undefined &&
    measureIdx !== null &&
    Array.isArray(track.measureVols) &&
    track.measureVols[measureIdx] !== undefined &&
    !hasActiveTrackAutomation(track, 'volume')
  ) {
    const baseGain = Math.max(1e-4, faderPositionToGain(track.volumeVal ?? 75));
    const measureGain = faderPositionToGain(track.measureVols[measureIdx]);
    return Math.max(0, Math.min(4, measureGain / baseGain));
  }
  return 1.0;
}

export function tryTriggerVocalWorklet(params: {
  track: Track;
  pattern: Pattern;
  baseAudioBuffer: AudioBuffer;
  slotMeasureT1Time: number;
  recordedBpm: number;
  currentBpm: number;
  vocalTransposeSteps: number;
  trackVolPct: number;
  isCoroTrack: boolean;
  nudgeMs: number;
  balancoOffsetSec: number;
  measureIdx?: number | null;
  onStop?: () => void;
}): VocalWorkletPlaybackHandle | null {
  const mgr = getVocalPsolaWorkletManager();
  if (!mgr.isReady) return null;

  const outputBusIndex: 0 | 1 = params.isCoroTrack ? 1 : 0;
  if (!mgr.isBusRouted(outputBusIndex)) return null;

  const canonicalKey = `${params.track.id}_${params.pattern.id}`;
  const clip = params.pattern.vocalClip;
  const packTranspositionSt = Number(params.pattern.packTranspositionSemitones ?? clip?.packTranspositionSemitones ?? 0);
  const trackTuningSt = Math.round(params.track.tuning ?? 0);
  const targetTranspositionSt = Math.round(Number(params.vocalTransposeSteps ?? 0) + trackTuningSt);
  const deltaSemitones = Math.max(-12, Math.min(12, targetTranspositionSt - Math.round(packTranspositionSt)));
  const anchors = params.pattern.vocalSyllableAnchors ?? clip?.vocalSyllableAnchors;

  let asset = getCachedElasticVocalAsset(
    canonicalKey,
    params.baseAudioBuffer.sampleRate,
    deltaSemitones,
    params.isCoroTrack
  );
  if (!asset) {
    void requestElasticVocalAssetAsync(
      canonicalKey,
      params.baseAudioBuffer,
      deltaSemitones,
      anchors,
      params.recordedBpm,
      params.isCoroTrack,
      { priority: 0 }
    );
    // Continuité live : si le nouvel asset Signalsmith +N est encore en calcul dans le Worker,
    // on joue le dernier asset chargé avec le pitchRatio résiduel pour chanter juste sans coupure.
    asset = getLatestCachedElasticVocalAssetForPattern(
      canonicalKey,
      params.baseAudioBuffer.sampleRate,
      params.isCoroTrack,
      mgr.getLoadedAssetKeys()
    );
    if (!asset) return null;
  }

  // Zéro double-découpage : quand l'asset Signalsmith est prêt (`bakedSemitones === deltaSemitones`),
  // `residualSemitones === 0` => `pitchRatio === 1.0` (`wantBypass === true` à tempo nominal).
  const residualSemitones = deltaSemitones - Number(asset.bakedSemitones ?? 0);
  const pitchRatio = Math.abs(residualSemitones) < 0.01 ? 1.0 : Math.pow(2, residualSemitones / 12);

  if (!mgr.hasAssetLoaded(asset.assetKey)) {
    mgr.uploadElasticAsset(asset);
  }

  const trimStartSec = Math.max(0, Number(clip?.trimStartSec ?? 0));
  const rawEndSec = Number(clip?.trimEndSec ?? 0);
  const trimEndSec = rawEndSec > trimStartSec ? rawEndSec : asset.durationSec;
  const t1OffsetSec = clip?.t1OffsetSec !== undefined ? Number(clip.t1OffsetSec) : trimStartSec;
  const targetT1AbsBeats = mgr.resolveAbsBeatsAtTimeSec(params.slotMeasureT1Time, params.measureIdx);
  const sr = mgr.getSampleRate();
  const timeShiftFrames = Math.round(((params.nudgeMs / 1000) + params.balancoOffsetSec) * sr);
  const gainLinear = resolveWorkletVoiceGain(params.track, params.trackVolPct, params.measureIdx);

  const voiceId = mgr.triggerVoice(
    {
      trackId: Number(params.track.id),
      outputBusIndex,
      assetKey: asset.assetKey,
      targetT1AbsBeats,
      recordedBpm: params.recordedBpm > 0 ? params.recordedBpm : params.currentBpm,
      t1OffsetSec,
      trimStartSec,
      trimEndSec,
      gainLinear,
      pitchRatio,
      timeShiftFrames,
    },
    params.onStop
  );

  if (voiceId === null) return null;

  return {
    mainPlayer: null,
    voiceId,
    patternId: params.pattern.id,
    hasTailBeat: Boolean(params.pattern.hasTailBeat || clip?.hasTailBeat),
    isWorkletVoice: true,
    stop: (atAudioSec?: number) => {
      mgr.stopVoice(voiceId, atAudioSec);
    },
  };
}
