/**
 * vocalPsolaEngineProcessor.ts
 * Processeur AudioWorklet vocal polyphonique TD-PSOLA à tempo élastique (< 220 lignes utiles) :
 * - 2 sorties mono (0 = Puxador, 1 = Coro), pool interne de 12 voix par `voiceId` (chutes +1T sans coupure).
 * - Rendu streaming par blocs de 128 frames asservi à la table d'horizon `SET_TEMPO_HORIZON`.
 * - Testable directement en Node (`npx tsx`) et compilé en bundle IIFE autonome (`virtual:vocal-psola-worklet-code`).
 */
import {
  createElasticPsolaVoiceState,
  type ElasticPsolaVoiceState,
  type ElasticVocalKernelAsset,
  renderElasticTdPsolaFrames,
  requestElasticVoiceStop,
} from '../vocalDsp/elasticTdPsolaKernel';
import {
  MAX_VOCAL_WORKLET_VOICES,
  VOCAL_WORKLET_RENDER_QUANTUM,
  type TriggerVocalVoiceMessage,
  type VocalWorkletInboundMessage,
  type VocalWorkletOutboundMessage,
} from './vocalPsolaWorkletTypes';
import {
  type CompiledVocalHorizonSegment,
  compileTempoHorizonSegments,
  evaluateTempoHorizonInto,
  type TempoHorizonEvalOut,
} from './vocalTempoHorizonMath';

interface WorkletMessagePort {
  onmessage: ((event: { data: VocalWorkletInboundMessage }) => void) | null;
  postMessage: (msg: VocalWorkletOutboundMessage) => void;
}

declare const AudioWorkletProcessor: (new () => { port: WorkletMessagePort }) | undefined;
declare function registerProcessor(name: string, processorCtor: new () => unknown): void;
declare const currentFrame: number;
declare const sampleRate: number;

const BaseWorkletProcessor: new () => { port: WorkletMessagePort } =
  typeof AudioWorkletProcessor === 'function'
    ? AudioWorkletProcessor
    : class {
        readonly port: WorkletMessagePort = {
          onmessage: null,
          postMessage: () => {},
        };
      };

interface ActiveWorkletVoice {
  voiceId: number;
  trackId: number;
  outputBusIndex: 0 | 1;
  assetKey: string;
  targetT1AbsBeats: number;
  gainLinear: number;
  timeShiftFrames: number;
  scheduledStopFrame: number;
  state: ElasticPsolaVoiceState;
}

export class VocalPsolaEngineProcessor extends BaseWorkletProcessor {
  private readonly assets = new Map<string, ElasticVocalKernelAsset>();
  private readonly voices: ActiveWorkletVoice[] = [];
  private compiledHorizon: CompiledVocalHorizonSegment[] = [];
  private relBeatsScratch = new Float64Array(VOCAL_WORKLET_RENDER_QUANTUM);
  private liveBpmScratch = new Float32Array(VOCAL_WORKLET_RENDER_QUANTUM);
  private readonly horizonEvalScratch: TempoHorizonEvalOut = { absBeats: 0, liveBpm: 100 };

  constructor() {
    super();
    this.port.onmessage = (event) => {
      this.handleMessage(event.data);
    };
  }

  public get activeVoiceCount(): number {
    return this.voices.length;
  }

  public hasAsset(assetKey: string): boolean {
    return this.assets.has(assetKey);
  }

  public handleMessage(msg: VocalWorkletInboundMessage, srOverride?: number): void {
    const sr = srOverride ?? (typeof sampleRate === 'number' && sampleRate > 0 ? sampleRate : 48000);
    switch (msg.type) {
      case 'LOAD_ASSET': {
        const protectedSpans = Array.from({ length: msg.protectedSpanStarts.length }, (_, idx) => ({
          startSample: msg.protectedSpanStarts[idx],
          endSample: msg.protectedSpanEnds[idx],
        }));
        this.assets.set(msg.assetKey, {
          pcm: msg.pcm,
          sampleRate: msg.sampleRate > 0 ? msg.sampleRate : sr,
          epochs: msg.epochs,
          epochPeriods: msg.epochPeriods,
          epochVoiced: msg.epochVoiced,
          protectedSpans,
          isPolyphonic: Boolean(msg.isPolyphonic),
        });
        break;
      }
      case 'EVICT_ASSET': {
        this.assets.delete(msg.assetKey);
        break;
      }
      case 'SET_TEMPO_HORIZON': {
        this.compiledHorizon = compileTempoHorizonSegments(msg.segments || []);
        break;
      }
      case 'TRIGGER_VOICE': {
        this.triggerVoice(msg, sr);
        break;
      }
      case 'STOP_VOICE': {
        const hasFutureStop = msg.stopAtFrame !== undefined && Number.isFinite(msg.stopAtFrame);
        for (let i = 0; i < this.voices.length; i++) {
          const v = this.voices[i];
          if (v.voiceId === msg.voiceId) {
            if (hasFutureStop) {
              const targetFrame = Math.round(msg.stopAtFrame!);
              if (v.scheduledStopFrame < 0 || targetFrame < v.scheduledStopFrame) {
                v.scheduledStopFrame = targetFrame;
              }
            } else {
              requestElasticVoiceStop(v.state, sr, 0.005);
            }
          }
        }
        break;
      }
      case 'STOP_TRACK_VOICES': {
        for (let i = 0; i < this.voices.length; i++) {
          if (this.voices[i].trackId === msg.trackId) {
            requestElasticVoiceStop(this.voices[i].state, sr, 0.005);
          }
        }
        break;
      }
      case 'STOP_ALL_VOICES': {
        for (let i = 0; i < this.voices.length; i++) {
          requestElasticVoiceStop(this.voices[i].state, sr, 0.005);
        }
        break;
      }
    }
  }

  private triggerVoice(msg: TriggerVocalVoiceMessage, sr: number): void {
    const asset = this.assets.get(msg.assetKey);
    if (!asset) return;

    // Éjecte la plus ancienne voix déjà en arrêt (ou la plus ancienne tout court) si le pool de 12 est plein
    while (this.voices.length >= MAX_VOCAL_WORKLET_VOICES) {
      const stoppingIdx = this.voices.findIndex((v) => v.state.stopping);
      const dropIdx = stoppingIdx >= 0 ? stoppingIdx : 0;
      const dropped = this.voices.splice(dropIdx, 1)[0];
      if (dropped) {
        this.port.postMessage({ type: 'VOICE_FINISHED', voiceId: dropped.voiceId, trackId: dropped.trackId });
      }
    }

    const outputBusIndex: 0 | 1 = msg.outputBusIndex === 1 ? 1 : 0;
    const state = createElasticPsolaVoiceState(
      {
        recordedBpm: msg.recordedBpm,
        t1OffsetSec: msg.t1OffsetSec,
        trimStartSec: msg.trimStartSec,
        trimEndSec: msg.trimEndSec,
        isPolyphonic: outputBusIndex === 1 || Boolean(asset.isPolyphonic),
        pitchRatio: msg.pitchRatio,
      },
      asset,
      sr
    );

    this.voices.push({
      voiceId: msg.voiceId,
      trackId: msg.trackId,
      outputBusIndex,
      assetKey: msg.assetKey,
      targetT1AbsBeats: msg.targetT1AbsBeats,
      gainLinear: Number.isFinite(msg.gainLinear) ? Math.max(0, msg.gainLinear) : 1.0,
      timeShiftFrames: Number.isFinite(msg.timeShiftFrames) ? Number(msg.timeShiftFrames) : 0,
      scheduledStopFrame: -1,
      state,
    });
  }

  /**
   * Rend un bloc audio de longueur `blockLen` (128 frames en AudioWorklet) sur les 2 sorties mono.
   */
  public renderBlock(outputs: Float32Array[][], blockStartFrame: number, sr: number): void {
    const out0 = outputs[0]?.[0];
    const out1 = outputs[1]?.[0];
    const blockLen = out0?.length ?? out1?.length ?? VOCAL_WORKLET_RENDER_QUANTUM;
    if (out0) out0.fill(0);
    if (out1) out1.fill(0);
    if (this.voices.length === 0) return;

    if (this.relBeatsScratch.length < blockLen) {
      this.relBeatsScratch = new Float64Array(blockLen);
      this.liveBpmScratch = new Float32Array(blockLen);
    }

    for (let vIdx = this.voices.length - 1; vIdx >= 0; vIdx--) {
      const voice = this.voices[vIdx];
      const asset = this.assets.get(voice.assetKey);
      const targetOut = voice.outputBusIndex === 1 ? out1 : out0;

      if (!asset || !targetOut) {
        this.voices.splice(vIdx, 1);
        this.port.postMessage({ type: 'VOICE_FINISHED', voiceId: voice.voiceId, trackId: voice.trackId });
        continue;
      }

      const shift = voice.timeShiftFrames;
      const ev = this.horizonEvalScratch;
      for (let i = 0; i < blockLen; i++) {
        evaluateTempoHorizonInto(this.compiledHorizon, blockStartFrame + i - shift, sr, ev);
        this.relBeatsScratch[i] = ev.absBeats - voice.targetT1AbsBeats;
        this.liveBpmScratch[i] = ev.liveBpm;
      }

      let stopAtBlockIdx = -1;
      if (voice.scheduledStopFrame >= 0 && !voice.state.stopping) {
        if (blockStartFrame >= voice.scheduledStopFrame) {
          stopAtBlockIdx = 0;
        } else if (blockStartFrame + blockLen > voice.scheduledStopFrame) {
          stopAtBlockIdx = voice.scheduledStopFrame - blockStartFrame;
        }
      }

      renderElasticTdPsolaFrames(
        voice.state,
        asset,
        targetOut,
        this.relBeatsScratch,
        this.liveBpmScratch,
        blockLen,
        sr,
        voice.gainLinear,
        stopAtBlockIdx
      );

      if (voice.state.finished) {
        this.voices.splice(vIdx, 1);
        this.port.postMessage({ type: 'VOICE_FINISHED', voiceId: voice.voiceId, trackId: voice.trackId });
      }
    }
  }

  public process(
    _inputs: Float32Array[][],
    outputs: Float32Array[][],
    _parameters: Record<string, Float32Array>
  ): boolean {
    const frame = typeof currentFrame === 'number' ? currentFrame : 0;
    const sr = typeof sampleRate === 'number' && sampleRate > 0 ? sampleRate : 48000;
    this.renderBlock(outputs, frame, sr);
    return true;
  }
}

if (typeof registerProcessor === 'function') {
  registerProcessor('vocal-psola-processor', VocalPsolaEngineProcessor);
}
