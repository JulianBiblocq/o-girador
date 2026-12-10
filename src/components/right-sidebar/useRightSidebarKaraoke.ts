/**
 * useRightSidebarKaraoke.ts — Synchronisation Letra du panneau latéral via `subscribeToVisualFrame`
 * (`VisualTimelineCursor` / `audibleSec`, zéro `setState` React en `rAF`, surlignage simultané `Puxador + Coro`).
 */
import React from 'react';
import type { VisualTimelineCursor } from '../../audio/clock/measureTimeline';
import { subscribeToVisualFrame, unsubscribeFromVisualFrame } from '../../audio/visualTickBuffer';
import { useSequencerStore } from '../../stores/useSequencerStore';
import { useTransportStore } from '../../stores/useTransportStore';
import { resolveLetraVoiceStateAtVisualFrame } from '../circle-sequencer/letraVisualFrameResolver';
import type { VoiceRoleResolvedState } from '../circle-sequencer/resolveActiveVoiceState';

function applyRoleHighlight(
  container: HTMLElement,
  sub: VoiceRoleResolvedState | null,
  activeTokens: HTMLElement[]
): void {
  if (!sub || !sub.isActiveNow) return;
  const roleBg = sub.role === 'puxador' ? 'var(--cordel-voice-puxador)' : 'var(--cordel-voice-coro)';
  const tokens = container.querySelectorAll<HTMLElement>(`[data-karaoke-token][data-role="${sub.role}"]`);
  tokens.forEach((el) => {
    const patternId = Number(el.dataset.patternId);
    if (patternId !== sub.pattern.id) return;
    const stepIdx = Number(el.dataset.stepIdx);
    const endStepIdx = el.dataset.endStepIdx !== undefined ? Number(el.dataset.endStepIdx) : stepIdx;
    if (sub.globalStep >= stepIdx && sub.globalStep <= endStepIdx) {
      el.classList.add('scale-110');
      el.style.backgroundColor = roleBg;
      el.style.color = 'var(--cordel-voice-ink-on-fill)';
      el.style.opacity = '1';
      activeTokens.push(el);
    }
  });
}

export function useRightSidebarKaraoke(
  visible: boolean,
  subTab: string,
  karaokeContainerRef: React.RefObject<HTMLDivElement | null>
): void {
  const activeTokensRef = React.useRef<HTMLElement[]>([]);

  React.useEffect(() => {
    const clearActiveTokens = () => {
      activeTokensRef.current.forEach((el) => {
        el.classList.remove('scale-110', 'cordel-border-sm', 'px-1');
        el.style.backgroundColor = 'transparent';
        el.style.color = 'var(--cordel-text)';
        el.style.opacity = '';
        el.style.boxShadow = 'none';
      });
      activeTokensRef.current = [];
    };

    const resetBlocksOpacity = (container: HTMLElement | null) => {
      if (!container) return;
      const puxBlock = container.querySelector<HTMLElement>('[data-role-block="puxador"]');
      const coroBlock = container.querySelector<HTMLElement>('[data-role-block="coro"]');
      if (puxBlock) puxBlock.style.opacity = '0.88';
      if (coroBlock) coroBlock.style.opacity = '0.88';
    };

    if (!visible || subTab !== 'toada') {
      clearActiveTokens();
      resetBlocksOpacity(karaokeContainerRef.current);
      return;
    }

    let lastDiscreteKey = '';

    const syncDomAtFrame = (ctxTimeSec: number, cursor?: VisualTimelineCursor | null) => {
      const container = karaokeContainerRef.current;
      if (!container) {
        if (activeTokensRef.current.length > 0) clearActiveTokens();
        lastDiscreteKey = '';
        return;
      }

      const snap = resolveLetraVoiceStateAtVisualFrame(ctxTimeSec, cursor);
      if (snap.discreteKey === lastDiscreteKey) return;
      lastDiscreteKey = snap.discreteKey;

      clearActiveTokens();
      if (!snap.isPlayheadActive) {
        resetBlocksOpacity(container);
        return;
      }

      const { activeRole, puxador, coro } = snap.voiceState;
      const puxBlock = container.querySelector<HTMLElement>('[data-role-block="puxador"]');
      const coroBlock = container.querySelector<HTMLElement>('[data-role-block="coro"]');

      if (puxBlock) {
        puxBlock.style.opacity =
          activeRole === 'puxador' || activeRole === 'both' ? '1' : activeRole === 'coro' ? '0.52' : '0.68';
      }
      if (coroBlock) {
        coroBlock.style.opacity =
          activeRole === 'coro' || activeRole === 'both' ? '1' : activeRole === 'puxador' ? '0.52' : '0.68';
      }

      if (activeRole === 'both') {
        applyRoleHighlight(container, puxador, activeTokensRef.current);
        applyRoleHighlight(container, coro, activeTokensRef.current);
      } else if (activeRole === 'puxador') {
        applyRoleHighlight(container, puxador, activeTokensRef.current);
      } else if (activeRole === 'coro') {
        applyRoleHighlight(container, coro, activeTokensRef.current);
      }
    };

    const handleVisualFrame = (ctxTimeSec: number, cursor?: VisualTimelineCursor | null) => {
      syncDomAtFrame(ctxTimeSec, cursor);
    };

    syncDomAtFrame(0, null);
    subscribeToVisualFrame(handleVisualFrame);

    const unsubSeq = useSequencerStore.subscribe((st, prev) => {
      if (st.isPlaying !== prev.isPlaying || st.currentMeasure !== prev.currentMeasure || st.tracksVersion !== prev.tracksVersion) {
        syncDomAtFrame(0, null);
      }
    });
    const unsubTr = useTransportStore.subscribe((st, prev) => {
      if (st.isPlaying !== prev.isPlaying) syncDomAtFrame(0, null);
    });

    return () => {
      unsubscribeFromVisualFrame(handleVisualFrame);
      unsubSeq();
      unsubTr();
      clearActiveTokens();
      resetBlocksOpacity(karaokeContainerRef.current);
    };
  }, [visible, subTab, karaokeContainerRef]);
}
