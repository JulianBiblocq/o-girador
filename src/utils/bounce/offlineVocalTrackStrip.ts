/**
 * offlineVocalTrackStrip.ts — Résolution de buffer vocal offline et élargissement Haas Coro (< 45 lignes utiles).
 */
import { base64ToBlob } from '../../contexts/audio/audioVocalBase64';
import { getVocalBufferForPattern } from '../../hooks/audio-sync/vocalSampleHelpers';
import { useAudioStore } from '../../stores/useAudioStore';

/** Résout l'AudioBuffer maître d'un pattern vocal depuis la RAM ou son payload blob/base64. */
export async function resolveOfflinePatternVocalBuffer(
  ctx: BaseAudioContext,
  trackId: number | string,
  pattern: any
): Promise<AudioBuffer | undefined> {
  const existing = getVocalBufferForPattern(trackId, pattern);
  if (existing) return existing;
  const store = useAudioStore.getState();
  const key = `${trackId}_${pattern.id}`;
  const blob = store.vocalBlobs?.[key] || store.vocalBlobs?.[pattern.id];
  if (blob) {
    try {
      return await ctx.decodeAudioData((await blob.arrayBuffer()).slice(0));
    } catch {
      /* ignore */
    }
  }
  if (typeof pattern.vocalAudioData === 'string' && pattern.vocalAudioData.length > 32) {
    try {
      return await ctx.decodeAudioData((await base64ToBlob(pattern.vocalAudioData).arrayBuffer()).slice(0));
    } catch {
      /* ignore */
    }
  }
  return undefined;
}

/** Applique le routage mono ou stéréo élargi Haas sur une source vocale Coro hors-ligne. */
export function connectCoroHaasIfNeeded(
  ctx: OfflineAudioContext,
  src: AudioNode,
  dest: AudioNode,
  isCoro: boolean,
  disableFx: boolean
): void {
  if (!isCoro || disableFx) {
    src.connect(dest);
    return;
  }
  const monoIn = ctx.createGain();
  monoIn.channelCount = 1;
  monoIn.channelCountMode = 'explicit';
  const delay = ctx.createDelay(0.05);
  delay.delayTime.value = 0.018;
  const hpf = ctx.createBiquadFilter();
  hpf.type = 'highpass';
  hpf.frequency.value = 280;
  const sL = ctx.createGain();
  const sR = ctx.createGain();
  const merge = ctx.createChannelMerger(2);
  sL.gain.value = 0.38;
  sR.gain.value = -0.38;
  src.connect(monoIn);
  monoIn.connect(merge, 0, 0);
  monoIn.connect(merge, 0, 1);
  monoIn.connect(delay);
  delay.connect(hpf);
  hpf.connect(sL);
  hpf.connect(sR);
  sL.connect(merge, 0, 0);
  sR.connect(merge, 0, 1);
  merge.connect(dest);
}
