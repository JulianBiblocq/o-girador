/**
 * vocalPsolaWorkletRouter.ts
 * Routeur des 2 sorties mono de `vocal-psola-processor` :
 * - Sortie 0 (Puxador) -> `unwrapNativeAudioNode(trackInputs[puxTrackId])`
 * - Sortie 1 (Coro)    -> `createNativeHaasModule(nativeCtx, unwrapNativeAudioNode(trackInputs[coroTrackId]))`
 * Maintient un `ConstantSourceNode` keep-alive (offset 0) par cible comme `percussionWorkletSlotRouter.ts`.
 */
import { getTone } from '../../ToneLoader';
import { unwrapNativeAudioNode } from '../../utils/audio/unwrapNativeAudioContext';
import { createNativeHaasModule, disposeHaasNodes } from '../vocal/vocalHaasModule';
import type { ActiveVocal } from '../vocal/vocalTypes';

export class VocalPsolaWorkletRouter {
  private readonly bridgeGains: [GainNode | null, GainNode | null] = [null, null];
  private readonly keepAlives: [ConstantSourceNode | null, ConstantSourceNode | null] = [null, null];
  private readonly rawTargets: [unknown, unknown] = [null, null];
  private readonly routedFlag: [boolean, boolean] = [false, false];
  private coroHaasNodes: ActiveVocal['haasNodes'] | undefined;

  public isBusRouted(busIndex: 0 | 1): boolean {
    return this.routedFlag[busIndex];
  }

  private disposeBusKeepAlive(busIndex: 0 | 1): void {
    const ka = this.keepAlives[busIndex];
    if (!ka) return;
    this.keepAlives[busIndex] = null;
    try { ka.stop(); } catch (_) {}
    try { ka.disconnect(); } catch (_) {}
  }

  private disconnectBusOutput(busIndex: 0 | 1): void {
    this.routedFlag[busIndex] = false;
    this.disposeBusKeepAlive(busIndex);
    try { this.bridgeGains[busIndex]?.disconnect(); } catch (_) {}
    if (busIndex === 1 && this.coroHaasNodes) {
      disposeHaasNodes(this.coroHaasNodes);
      this.coroHaasNodes = undefined;
    }
  }

  private wireBusTarget(
    busIndex: 0 | 1,
    audioContext: AudioContext,
    nativeCtx: AudioContext,
    target: unknown,
    isFxDisabled: boolean
  ): boolean {
    const bridge = this.bridgeGains[busIndex];
    if (!bridge || !target) return false;
    const nativeTarget = unwrapNativeAudioNode(target);
    if (!nativeTarget) return false;

    this.disconnectBusOutput(busIndex);

    try {
      if (typeof audioContext.createConstantSource === 'function') {
        const ka = audioContext.createConstantSource();
        ka.offset.value = 0;
        ka.start(0);
        const Tone = getTone();
        if (Tone?.connect) Tone.connect(ka, target as any);
        this.keepAlives[busIndex] = ka;
      }
    } catch (_) {}

    try {
      if (busIndex === 1) {
        this.coroHaasNodes = createNativeHaasModule(nativeCtx, nativeTarget, isFxDisabled);
        bridge.connect(this.coroHaasNodes.input);
      } else {
        bridge.connect(nativeTarget);
      }
      this.routedFlag[busIndex] = true;
      return true;
    } catch (err) {
      console.error('[VocalPsolaWorkletRouter] Native route failed on bus', busIndex, err);
      this.disconnectBusOutput(busIndex);
      return false;
    }
  }

  public attachWorkletNode(
    audioContext: AudioContext,
    nativeCtx: AudioContext,
    workletNode: AudioWorkletNode,
    isFxDisabled: boolean
  ): void {
    this.detachBridges();
    for (const busIndex of [0, 1] as const) {
      const bridge = nativeCtx.createGain();
      bridge.gain.value = 1.0;
      this.bridgeGains[busIndex] = bridge;
      try {
        workletNode.connect(bridge, busIndex, 0);
      } catch (err) {
        console.error('[VocalPsolaWorkletRouter] workletNode.connect failed on bus', busIndex, err);
      }
      if (this.rawTargets[busIndex]) {
        this.wireBusTarget(busIndex, audioContext, nativeCtx, this.rawTargets[busIndex], isFxDisabled);
      }
    }
  }

  public setBusTarget(
    busIndex: 0 | 1,
    audioContext: AudioContext,
    nativeCtx: AudioContext,
    target: unknown,
    isFxDisabled: boolean
  ): boolean {
    if (this.rawTargets[busIndex] === target && this.routedFlag[busIndex]) {
      return true;
    }
    this.rawTargets[busIndex] = target;
    if (!this.bridgeGains[busIndex]) return false;
    return this.wireBusTarget(busIndex, audioContext, nativeCtx, target, isFxDisabled);
  }

  public releaseBusTarget(busIndex: 0 | 1): void {
    this.rawTargets[busIndex] = null;
    this.disconnectBusOutput(busIndex);
  }

  private detachBridges(): void {
    for (const busIndex of [0, 1] as const) {
      this.disconnectBusOutput(busIndex);
      if (this.bridgeGains[busIndex]) {
        try { this.bridgeGains[busIndex]!.disconnect(); } catch (_) {}
        this.bridgeGains[busIndex] = null;
      }
    }
  }

  public dispose(): void {
    this.detachBridges();
    this.rawTargets[0] = null;
    this.rawTargets[1] = null;
  }
}
