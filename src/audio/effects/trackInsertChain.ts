import { channels, trackInputs, lowCutNodes, eqNodes } from './effectsChainNodes';
import { useSequencerStore } from '../../stores/useSequencerStore';
import { applyInsertEqTargets, createInsertEqNodes, createLowCutFilter } from './insertEqTargets';

interface WiredTrackState {
  input: any;
  channel: any;
  mode: 'bypass' | 'active';
}

const wiredInsertChains = new Map<string | number, WiredTrackState>();

export function isInsertEqPhysicallyNeutral(track: any, disableEq: boolean): boolean {
  if (disableEq) return true;
  if (track?.lowCut) return false;
  const b = track?.eqBands;
  if (!b) return true;
  return Math.abs(b.low?.g ?? 0) < 0.05 && Math.abs(b.mid?.g ?? 0) < 0.05 && Math.abs(b.high?.g ?? 0) < 0.05;
}

export function clearWiredTrackInsert(trackId: string | number): void {
  wiredInsertChains.delete(trackId);
}

export function syncTrackInsertChain(trackId: number, track: any) {
  const inputNode = trackInputs[trackId];
  const channelNode = channels[trackId];
  if (!inputNode || !channelNode) return;

  const st = useSequencerStore.getState();
  const disableEq = Boolean(st.ecoConfig?.disableEq);
  const neutral = isInsertEqPhysicallyNeutral(track, disableEq);
  const wired = wiredInsertChains.get(trackId);

  // Garde DAW Pro : en lecture avec filtres déjà câblés, on lisse les gains sans recâbler à la volée
  if (neutral && !(st.isPlaying && wired?.mode === 'active' && wired.input === inputNode && wired.channel === channelNode)) {
    if (!wired || wired.mode !== 'bypass' || wired.input !== inputNode || wired.channel !== channelNode) {
      try { inputNode.disconnect(); } catch (_) {}
      try { lowCutNodes[trackId]?.disconnect(); } catch (_) {}
      try { eqNodes[trackId]?.high?.disconnect(); } catch (_) {}
      inputNode.connect(channelNode);
      wiredInsertChains.set(trackId, { input: inputNode, channel: channelNode, mode: 'bypass' });
    }
    return;
  }

  let currentLowCut = lowCutNodes[trackId];
  if (!currentLowCut) {
    currentLowCut = createLowCutFilter(track, disableEq);
    lowCutNodes[trackId] = currentLowCut;
  }
  let currentEQ = eqNodes[trackId];
  if (!currentEQ) {
    currentEQ = createInsertEqNodes(track.eqBands);
    eqNodes[trackId] = currentEQ;
  }

  if (!wired || wired.mode !== 'active' || wired.input !== inputNode || wired.channel !== channelNode) {
    try { inputNode.disconnect(); } catch (_) {}
    try { currentLowCut.disconnect(); currentEQ.high.disconnect(); } catch (_) {}
    inputNode.connect(currentLowCut);
    currentLowCut.connect(currentEQ.low);
    currentEQ.low.connect(currentEQ.mid);
    currentEQ.mid.connect(currentEQ.high);
    currentEQ.high.connect(channelNode);
    wiredInsertChains.set(trackId, { input: inputNode, channel: channelNode, mode: 'active' });
  }

  applyInsertEqTargets(currentLowCut, currentEQ, track, disableEq);
}
