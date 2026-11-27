import * as Tone from 'tone';
import { busInputs, busChannels, busCompTaps, busCompFallbacks, lowCutNodes, eqNodes } from './effectsChainNodes';
import { useSequencerStore } from '../../stores/useSequencerStore';
import { applyInsertEqTargets, createInsertEqNodes, createLowCutFilter } from './insertEqTargets';
import { isInsertEqPhysicallyNeutral } from './trackInsertChain';

interface WiredBusState {
  input: any;
  tap: any;
  fallback: any;
  channel: any;
  mode: 'bypass' | 'active';
}

const wiredBusInsertChains = new Map<string | number, WiredBusState>();

export function clearWiredBusInsert(busId: string | number): void {
  wiredBusInsertChains.delete(busId);
}

/**
 * Chaîne d'insert de Bus avec Auto-Bypass physique des 4 BiquadFilterNodes en amont de `tap`,
 * sans jamais rompre le pont aval `tap -> fallback / BusCompressorWorklet -> channelNode`.
 */
export function syncBusInsertChain(busId: string | number, track: any) {
  const inputNode = busInputs[busId];
  const channelNode = busChannels[busId];
  if (!inputNode || !channelNode) return;

  if (!busCompTaps[busId]) busCompTaps[busId] = new Tone.Gain(1);
  if (!busCompFallbacks[busId]) busCompFallbacks[busId] = new Tone.Gain(1);
  const tap = busCompTaps[busId];
  const fallback = busCompFallbacks[busId];

  const st = useSequencerStore.getState();
  const disableEq = Boolean(st.ecoConfig?.disableEq);
  const neutral = isInsertEqPhysicallyNeutral(track, disableEq);
  const wired = wiredBusInsertChains.get(busId);
  const needsDownstreamWire = !wired || wired.tap !== tap || wired.fallback !== fallback || wired.channel !== channelNode;

  if (needsDownstreamWire) {
    try { fallback.disconnect(); } catch (_) {}
    tap.connect(fallback);
    fallback.connect(channelNode);
  }

  if (neutral && !(st.isPlaying && wired?.mode === 'active' && wired.input === inputNode && !needsDownstreamWire)) {
    if (!wired || wired.mode !== 'bypass' || wired.input !== inputNode || needsDownstreamWire) {
      try { inputNode.disconnect(); } catch (_) {}
      try { lowCutNodes[busId]?.disconnect(); eqNodes[busId]?.high?.disconnect(); } catch (_) {}
      inputNode.connect(tap);
      wiredBusInsertChains.set(busId, { input: inputNode, tap, fallback, channel: channelNode, mode: 'bypass' });
    }
    return;
  }

  let currentLowCut = lowCutNodes[busId];
  if (!currentLowCut) {
    currentLowCut = createLowCutFilter(track, disableEq);
    lowCutNodes[busId] = currentLowCut;
  }
  let currentEQ = eqNodes[busId];
  if (!currentEQ) {
    currentEQ = createInsertEqNodes(track.eqBands);
    eqNodes[busId] = currentEQ;
  }

  if (!wired || wired.mode !== 'active' || wired.input !== inputNode || needsDownstreamWire) {
    try { inputNode.disconnect(); } catch (_) {}
    try { currentLowCut.disconnect(); currentEQ.high.disconnect(); } catch (_) {}
    inputNode.connect(currentLowCut);
    currentLowCut.connect(currentEQ.low);
    currentEQ.low.connect(currentEQ.mid);
    currentEQ.mid.connect(currentEQ.high);
    currentEQ.high.connect(tap);
    wiredBusInsertChains.set(busId, { input: inputNode, tap, fallback, channel: channelNode, mode: 'active' });
  }

  applyInsertEqTargets(currentLowCut, currentEQ, track, disableEq);
}
