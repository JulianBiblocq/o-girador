/**
 * O Girador - Vocal Player Instance Pooling & Lifecycle
 * Zéro GrainPlayer : utilise exclusivement `Tone.Player` (`AudioBufferSourceNode` natif) à `playbackRate = 1.0`
 * sur les buffers haute définition calculés par le moteur DSP Studio (`vocalDsp`) (< 115 lignes).
 */

import * as Tone from 'tone';
import { useSequencerStore } from '../../stores/useSequencerStore';
import { masterVolumeNode } from '../effectsChain';
import { resolveVocalOutputNode } from './vocalOutputNode';
import { ActiveVocal, activeVocals } from './vocalTypes';
import { createHaasModule, disposeHaasNodes } from './vocalHaasModule';

export class VocalPlayerPool {
  /**
   * Sélectionne un slot libre A/B (`vocalKey` ou `${vocalKey}__slotB`) pour permettre
   * le chevauchement sans collision `_restart()` entre la chute +1T d'un bloc et
   * l'anacrouse entrante du bloc suivant sur le même motif.
   */
  public static acquireSlot(
    vocalKey: string,
    audioBuffer: AudioBuffer,
    outputNode: any,
    isCoroTrack: boolean = false,
    trackId?: string | number,
    scheduleStartSec: number = 0
  ): ActiveVocal {
    const slotAKey = vocalKey;
    const slotBKey = `${vocalKey}__slotB`;
    const slotA = activeVocals.get(slotAKey);
    const slotB = activeVocals.get(slotBKey);
    const busyA = Boolean(slotA && (slotA.busyUntilSec ?? 0) > scheduleStartSec + 0.002);
    const busyB = Boolean(slotB && (slotB.busyUntilSec ?? 0) > scheduleStartSec + 0.002);

    let chosenKey = slotAKey;
    if (busyA && !busyB) {
      chosenKey = slotBKey;
    } else if (busyA && busyB) {
      chosenKey = (slotA!.busyUntilSec ?? 0) <= (slotB!.busyUntilSec ?? 0) ? slotAKey : slotBKey;
    }
    return this.getOrCreate(chosenKey, audioBuffer, outputNode, isCoroTrack, trackId, true);
  }

  public static getOrCreate(
    vocalKey: string,
    audioBuffer: AudioBuffer,
    outputNode: any,
    isCoroTrack: boolean = false,
    trackId?: string | number,
    _useDirectPlayer: boolean = true
  ): ActiveVocal {
    const resolvedOutput = outputNode && outputNode !== Tone.Destination && outputNode !== (Tone as any).getDestination?.()
      ? outputNode
      : resolveVocalOutputNode(trackId, isCoroTrack);

    let entry = activeVocals.get(vocalKey);
    if (entry) {
      if (entry.currentBuffer !== audioBuffer) {
        entry.mainPlayer.buffer.set(audioBuffer);
        entry.currentBuffer = audioBuffer;
      }
      entry.mainPlayer.playbackRate = 1.0;
      entry.mainPlayer.loop = false;
      entry.mainPlayer.onstop = () => {};
      return entry;
    }

    const mainGain = new Tone.Gain(1);
    const isFxLightened = Boolean(useSequencerStore.getState().ecoConfig?.disableFx);
    let haasNodes: ActiveVocal['haasNodes'];

    if (isCoroTrack) {
      haasNodes = createHaasModule(mainGain, resolvedOutput, isFxLightened);
    } else {
      const dest = (resolvedOutput && (resolvedOutput.input || resolvedOutput)) || (masterVolumeNode && (masterVolumeNode.input || masterVolumeNode));
      mainGain.connect(dest);
    }

    const mainPlayer = new Tone.Player(audioBuffer);
    mainPlayer.volume.value = 0;
    mainPlayer.playbackRate = 1.0;
    mainPlayer.loop = false;
    mainPlayer.fadeIn = 0.004;
    mainPlayer.fadeOut = 0.015;
    mainPlayer.onstop = () => {};
    mainPlayer.connect(mainGain);

    entry = {
      mainPlayer,
      mainGain,
      currentBuffer: audioBuffer,
      busyUntilSec: 0,
      haasNodes,
    };
    activeVocals.set(vocalKey, entry);
    return entry;
  }

  public static disposePlayer(trackIdOrKey: string | number, patternId?: number): void {
    const keys = new Set<string>();
    if (patternId !== undefined) {
      const prefix = `${trackIdOrKey}_${patternId}`;
      keys.add(prefix);
      activeVocals.forEach((_, k) => { if (k === prefix || k.startsWith(`${prefix}__`)) keys.add(k); });
    } else {
      const s = String(trackIdOrKey);
      keys.add(s);
      activeVocals.forEach((_, k) => {
        if (k.endsWith(`_${s}`) || k.includes(`_${s}__`) || k === s || k.startsWith(`${s}__`)) keys.add(k);
      });
    }
    keys.forEach((k) => {
      const e = activeVocals.get(k);
      if (e) { this.disposeEntry(e); activeVocals.delete(k); }
    });
  }

  public static disposeAll(): void {
    activeVocals.forEach((e) => this.disposeEntry(e));
    activeVocals.clear();
  }

  private static disposeEntry(e: ActiveVocal): void {
    try { e.mainPlayer.onstop = () => {}; e.mainPlayer.stop(); e.mainPlayer.disconnect(); e.mainPlayer.dispose(); } catch (_) {}
    try { e.mainGain.disconnect(); e.mainGain.dispose(); } catch (_) {}
    disposeHaasNodes(e.haasNodes);
  }

  public static stopPattern(patternId: number | string, trackId?: string | number): void {
    const filter = trackId !== undefined ? `${trackId}_${patternId}` : null;
    const patStr = String(patternId);
    activeVocals.forEach((entry, k) => {
      const matches = filter
        ? (k === filter || k.startsWith(`${filter}__`))
        : (k.endsWith(`_${patStr}`) || k.includes(`_${patStr}__`) || k === patStr || k.startsWith(`${patStr}__`));
      if (matches) {
        entry.busyUntilSec = 0;
        try { entry.mainPlayer.stop(); } catch (_) {}
      }
    });
  }

  public static stopAll(): void {
    activeVocals.forEach((entry) => {
      entry.busyUntilSec = 0;
      try { entry.mainPlayer.onstop = () => {}; entry.mainPlayer.stop(); } catch (_) {}
    });
  }
}
