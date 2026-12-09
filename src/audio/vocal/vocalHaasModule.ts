/**
 * O Girador - Vocal Haas Effect Stereo Widener Module for Coro
 * Architecture Mid/Side (M/S) avec annulation de phase parfaite en mono.
 * Bypass doux Palier 2 Eco : les gains Side rampent a 0 (signal Mid intact), 0 recablage.
 */

import * as Tone from 'tone';
import { masterVolumeNode } from '../effectsChain';
import { ActiveVocal, activeVocals } from './vocalTypes';

const HAAS_SIDE_GAIN = 0.38;
const HAAS_RAMP_TAU = 0.008; // ~25 ms pour atteindre la cible (3 tau)
const registeredHaasModules = new Set<NonNullable<ActiveVocal['haasNodes']>>();

export function createNativeHaasModule(
  rawCtx: AudioContext,
  destNode: AudioNode,
  isSideMuted = false
): NonNullable<ActiveVocal['haasNodes']> {
  const haasInput = rawCtx.createGain();
  haasInput.channelCount = 1;
  haasInput.channelCountMode = 'explicit';

  const delayNode = rawCtx.createDelay(0.05);
  delayNode.delayTime.value = 0.018;

  const filterNode = rawCtx.createBiquadFilter();
  filterNode.type = 'highpass';
  filterNode.frequency.value = 280;

  const sideGainLeft = rawCtx.createGain();
  sideGainLeft.gain.value = isSideMuted ? 0 : HAAS_SIDE_GAIN;

  const sideGainRight = rawCtx.createGain();
  sideGainRight.gain.value = isSideMuted ? 0 : -HAAS_SIDE_GAIN;

  const merger = rawCtx.createChannelMerger(2);
  haasInput.connect(merger, 0, 0);
  haasInput.connect(merger, 0, 1);
  haasInput.connect(delayNode);
  delayNode.connect(filterNode);
  filterNode.connect(sideGainLeft);
  filterNode.connect(sideGainRight);
  sideGainLeft.connect(merger, 0, 0);
  sideGainRight.connect(merger, 0, 1);
  merger.connect(destNode);

  const nodes: NonNullable<ActiveVocal['haasNodes']> = {
    input: haasInput,
    delay: delayNode,
    filter: filterNode,
    sideGainLeft,
    sideGainRight,
    merger,
  };
  registeredHaasModules.add(nodes);
  return nodes;
}

export function createHaasModule(mainGain: Tone.Gain, resolvedOutput: any, isSideMuted = false): ActiveVocal['haasNodes'] {
  const rawCtx = (Tone.getContext()?.rawContext || Tone.context) as AudioContext;
  const destNode = (resolvedOutput && (resolvedOutput.input || resolvedOutput)) ||
    (masterVolumeNode && (masterVolumeNode.input || masterVolumeNode));
  const nodes = createNativeHaasModule(rawCtx, destNode, isSideMuted);
  mainGain.connect(nodes.input);
  return nodes;
}

function rampHaasModuleSide(n: NonNullable<ActiveVocal['haasNodes']>, isSideMuted: boolean): void {
  try {
    const now = n.sideGainLeft.context.currentTime;
    n.sideGainLeft.gain.setTargetAtTime(isSideMuted ? 0 : HAAS_SIDE_GAIN, now, HAAS_RAMP_TAU);
    n.sideGainRight.gain.setTargetAtTime(isSideMuted ? 0 : -HAAS_SIDE_GAIN, now, HAAS_RAMP_TAU);
  } catch (err) {
    console.error('[VocalHaas] Eco side-gain ramp failed:', err);
  }
}

/** Rampe douce (setTargetAtTime) des gains Side de tous les modules Haas actifs. */
export function applyVocalHaasEco(isSideMuted: boolean): void {
  activeVocals.forEach((entry) => {
    if (entry.haasNodes) rampHaasModuleSide(entry.haasNodes, isSideMuted);
  });
  registeredHaasModules.forEach((nodes) => rampHaasModuleSide(nodes, isSideMuted));
}

export function disposeHaasNodes(nodes?: ActiveVocal['haasNodes']): void {
  if (!nodes) return;
  registeredHaasModules.delete(nodes);
  try {
    nodes.input.disconnect();
    nodes.delay.disconnect();
    nodes.filter.disconnect();
    nodes.sideGainLeft.disconnect();
    nodes.sideGainRight.disconnect();
    nodes.merger.disconnect();
  } catch (_) {}
}
