/**
 * VocalPsolaWorkletManager.ts
 * Orchestrateur Main Thread du processeur AudioWorklet vocal TD-PSOLA (`virtual:vocal-psola-worklet-code`).
 * Gère l'initialisation `Blob` URL, le transfert des assets élastiques, le miroir d'horizon tempo `C⁰`
 * et le déclenchement polyphonique par `voiceId`.
 */
import vocalWorkletIIFECode from 'virtual:vocal-psola-worklet-code';
import { useSequencerStore } from '../../stores/useSequencerStore';
import { unwrapNativeAudioContext } from '../../utils/audio/unwrapNativeAudioContext';
import {
  type ElasticVocalAsset,
  registerElasticAssetCallbacks,
  setVocalWorkletActiveFlag,
} from '../vocalDsp/elasticVocalAssetCache';
import {
  type LoadVocalAssetMessage,
  type TriggerVocalVoiceMessage,
  type VocalTempoHorizonSegment,
  type VocalWorkletInboundMessage,
  type VocalWorkletOutboundMessage,
} from './vocalPsolaWorkletTypes';
import { VocalPsolaWorkletRouter } from './vocalPsolaWorkletRouter';
import {
  type CompiledVocalHorizonSegment,
  compileTempoHorizonSegments,
  evaluateTempoHorizonAtFrame,
} from './vocalTempoHorizonMath';

export class VocalPsolaWorkletManager {
  public readonly router = new VocalPsolaWorkletRouter();

  private audioContext: AudioContext | null = null;
  private nativeCtx: AudioContext | null = null;
  private workletNode: AudioWorkletNode | null = null;
  private _isReady = false;
  private initPromise: Promise<boolean> | null = null;
  private nextVoiceId = 1;
  private readonly loadedAssetKeys = new Set<string>();
  private readonly voiceFinishedCallbacks = new Map<number, () => void>();
  private compiledHorizon: CompiledVocalHorizonSegment[] = [];
  private unsubscribeAssetCallbacks: (() => void) | null = null;

  public get isReady(): boolean {
    return this._isReady && this.workletNode !== null;
  }

  public isBusRouted(busIndex: 0 | 1): boolean {
    return this.isReady && this.router.isBusRouted(busIndex);
  }

  public hasAssetLoaded(assetKey: string): boolean {
    return this.loadedAssetKeys.has(assetKey);
  }

  public getLoadedAssetKeys(): ReadonlySet<string> {
    return this.loadedAssetKeys;
  }

  public getSampleRate(): number {
    return this.nativeCtx?.sampleRate ?? this.audioContext?.sampleRate ?? 48000;
  }

  public getCompiledHorizon(): readonly CompiledVocalHorizonSegment[] {
    return this.compiledHorizon;
  }

  private ensureAssetListeners(): void {
    if (this.unsubscribeAssetCallbacks) return;
    this.unsubscribeAssetCallbacks = registerElasticAssetCallbacks({
      onReady: (asset) => {
        if (this.isReady) this.uploadElasticAsset(asset);
      },
      onEvictKeys: (keys) => {
        for (const key of keys) this.evictAsset(key);
      },
      onClear: () => {
        for (const key of Array.from(this.loadedAssetKeys)) this.evictAsset(key);
      },
    });
  }

  public init(audioContext: AudioContext): Promise<boolean> {
    this.ensureAssetListeners();
    if (this._isReady && this.workletNode) return Promise.resolve(true);
    if (this.initPromise) return this.initPromise;

    const hasWin = typeof window !== 'undefined';
    const isSecure = hasWin ? window.isSecureContext !== false : true;
    const nativeCtx = unwrapNativeAudioContext(audioContext);
    const NativeCtxCtor = hasWin ? (window.AudioContext || (window as any).webkitAudioContext) : null;
    const isNativeCtx = Boolean(
      nativeCtx && (!hasWin || (NativeCtxCtor && nativeCtx instanceof window.BaseAudioContext && nativeCtx.constructor === NativeCtxCtor))
    );
    if (!isSecure || !isNativeCtx || !nativeCtx?.audioWorklet?.addModule) {
      this._isReady = false;
      return Promise.resolve(false);
    }

    this.audioContext = audioContext;
    this.nativeCtx = nativeCtx;
    const blobUrl = URL.createObjectURL(new Blob([vocalWorkletIIFECode], { type: 'application/javascript; charset=utf-8' }));

    const p = nativeCtx.audioWorklet
      .addModule(blobUrl)
      .then(() => {
        const WorkletNodeCtor = (hasWin && window.AudioWorkletNode) || AudioWorkletNode;
        const node = new WorkletNodeCtor(nativeCtx, 'vocal-psola-processor', {
          numberOfInputs: 0,
          numberOfOutputs: 2,
          outputChannelCount: [1, 1],
        });
        node.onprocessorerror = (err) => {
          console.error('[VocalPsolaWorklet] Processor runtime error:', err);
          this._isReady = false;
          setVocalWorkletActiveFlag(false);
          try { node.disconnect(); } catch (_) {}
          this.workletNode = null;
        };
        node.port.onmessage = (event: MessageEvent<VocalWorkletOutboundMessage>) => {
          const msg = event.data;
          if (msg?.type === 'VOICE_FINISHED') {
            const cb = this.voiceFinishedCallbacks.get(msg.voiceId);
            if (cb) {
              this.voiceFinishedCallbacks.delete(msg.voiceId);
              try { cb(); } catch (_) {}
            }
          }
        };

        this.workletNode = node;
        const isFxDisabled = Boolean(useSequencerStore.getState().ecoConfig?.disableFx);
        this.router.attachWorkletNode(audioContext, nativeCtx, node, isFxDisabled);
        this.loadedAssetKeys.clear();
        if (this.compiledHorizon.length > 0) {
          this.postMessage({ type: 'SET_TEMPO_HORIZON', segments: this.compiledHorizon });
        }
        this._isReady = true;
        setVocalWorkletActiveFlag(true);
        return true;
      })
      .catch((err) => {
        console.error('[VocalPsolaWorklet] Failed to initialize AudioWorklet:', err);
        this._isReady = false;
        this.workletNode = null;
        return false;
      })
      .finally(() => {
        try { URL.revokeObjectURL(blobUrl); } catch (_) {}
        this.initPromise = null;
      });

    this.initPromise = p;
    return p;
  }

  public setOutputTarget(busIndex: 0 | 1, audioContext: AudioContext, target: unknown): boolean {
    const nativeCtx = unwrapNativeAudioContext(audioContext) ?? this.nativeCtx;
    if (!nativeCtx) return false;
    this.audioContext = audioContext;
    this.nativeCtx = nativeCtx;
    const isFxDisabled = Boolean(useSequencerStore.getState().ecoConfig?.disableFx);
    return this.router.setBusTarget(busIndex, audioContext, nativeCtx, target, isFxDisabled);
  }

  public releaseOutputTarget(busIndex: 0 | 1): void {
    this.router.releaseBusTarget(busIndex);
  }

  public uploadElasticAsset(asset: ElasticVocalAsset): void {
    if (!this.isReady || this.loadedAssetKeys.has(asset.assetKey)) return;
    const pcmCopy = new Float32Array(asset.pcm);
    const epochsCopy = new Float32Array(asset.epochs);
    const periodsCopy = new Float32Array(asset.epochPeriods);
    const voicedCopy = new Uint8Array(asset.epochVoiced ?? 0);
    const spanStarts = new Int32Array(asset.protectedSpans.length);
    const spanEnds = new Int32Array(asset.protectedSpans.length);
    for (let i = 0; i < asset.protectedSpans.length; i++) {
      spanStarts[i] = asset.protectedSpans[i].startSample;
      spanEnds[i] = asset.protectedSpans[i].endSample;
    }

    const msg: LoadVocalAssetMessage = {
      type: 'LOAD_ASSET',
      assetKey: asset.assetKey,
      sampleRate: asset.sampleRate,
      pcm: pcmCopy,
      epochs: epochsCopy,
      epochPeriods: periodsCopy,
      epochVoiced: voicedCopy,
      protectedSpanStarts: spanStarts,
      protectedSpanEnds: spanEnds,
      isPolyphonic: asset.isPolyphonic,
    };
    try {
      this.workletNode!.port.postMessage(msg, [
        pcmCopy.buffer,
        epochsCopy.buffer,
        periodsCopy.buffer,
        voicedCopy.buffer,
        spanStarts.buffer,
        spanEnds.buffer,
      ]);
      this.loadedAssetKeys.add(asset.assetKey);
    } catch (err) {
      console.error('[VocalPsolaWorklet] uploadElasticAsset failed:', err);
    }
  }

  public evictAsset(assetKey: string): void {
    this.loadedAssetKeys.delete(assetKey);
    this.postMessage({ type: 'EVICT_ASSET', assetKey });
  }

  public setTempoHorizon(segments: VocalTempoHorizonSegment[]): void {
    this.compiledHorizon = compileTempoHorizonSegments(segments);
    this.postMessage({ type: 'SET_TEMPO_HORIZON', segments });
  }

  public resolveAbsBeatsAtTimeSec(timeSec: number, measureIdx?: number | null): number {
    const sr = this.getSampleRate();
    const frame = Math.round(timeSec * sr);
    if (measureIdx !== undefined && measureIdx !== null && this.compiledHorizon.length > 0) {
      const tolFrames = Math.round(0.2 * sr);
      let bestSeg: CompiledVocalHorizonSegment | null = null;
      let bestDist = Infinity;
      for (let i = 0; i < this.compiledHorizon.length; i++) {
        const s = this.compiledHorizon[i];
        const isSplitContinuation =
          Boolean(s.isMidMeasureSplit) ||
          (i > 0 && s.seqId !== undefined && this.compiledHorizon[i - 1].seqId === s.seqId);
        if (isSplitContinuation) continue;
        if (s.measureIdx === measureIdx) {
          const dist = Math.abs(s.startFrame - frame);
          if (dist <= tolFrames && dist < bestDist) {
            bestDist = dist;
            bestSeg = s;
          }
        }
      }
      if (bestSeg) return bestSeg.startAbsBeats;
    }
    return evaluateTempoHorizonAtFrame(this.compiledHorizon, frame, sr).absBeats;
  }

  public triggerVoice(
    params: Omit<TriggerVocalVoiceMessage, 'type' | 'voiceId'>,
    onFinished?: () => void
  ): number | null {
    if (!this.isReady) return null;
    const voiceId = this.nextVoiceId++;
    if (onFinished) this.voiceFinishedCallbacks.set(voiceId, onFinished);
    this.postMessage({ type: 'TRIGGER_VOICE', voiceId, ...params });
    return voiceId;
  }

  public stopVoice(voiceId: number, atAudioSec?: number): void {
    const stopAtFrame = atAudioSec !== undefined && Number.isFinite(atAudioSec)
      ? Math.round(atAudioSec * this.getSampleRate())
      : undefined;
    this.postMessage({ type: 'STOP_VOICE', voiceId, stopAtFrame });
    if (stopAtFrame === undefined) {
      const cb = this.voiceFinishedCallbacks.get(voiceId);
      this.voiceFinishedCallbacks.delete(voiceId);
      if (cb) {
        try { cb(); } catch (_) {}
      }
    }
  }

  public stopTrackVoices(trackId: number): void {
    this.postMessage({ type: 'STOP_TRACK_VOICES', trackId });
  }

  public stopAllVoices(resetHorizon = false): void {
    this.voiceFinishedCallbacks.clear();
    if (resetHorizon) this.setTempoHorizon([]);
    this.postMessage({ type: 'STOP_ALL_VOICES' });
  }

  private postMessage(msg: VocalWorkletInboundMessage): void {
    if (!this.workletNode) return;
    try {
      this.workletNode.port.postMessage(msg);
    } catch (_) {}
  }

  public dispose(): void {
    this._isReady = false;
    setVocalWorkletActiveFlag(false);
    this.initPromise = null;
    this.stopAllVoices();
    this.loadedAssetKeys.clear();
    this.compiledHorizon = [];
    if (this.unsubscribeAssetCallbacks) {
      this.unsubscribeAssetCallbacks();
      this.unsubscribeAssetCallbacks = null;
    }
    if (this.workletNode) {
      try {
        this.workletNode.port.onmessage = null;
        this.workletNode.disconnect();
      } catch (_) {}
      this.workletNode = null;
    }
    this.router.dispose();
  }
}

let singletonVocalWorkletManager: VocalPsolaWorkletManager | null = null;

export function getVocalPsolaWorkletManager(): VocalPsolaWorkletManager {
  if (!singletonVocalWorkletManager) {
    singletonVocalWorkletManager = new VocalPsolaWorkletManager();
  }
  return singletonVocalWorkletManager;
}
