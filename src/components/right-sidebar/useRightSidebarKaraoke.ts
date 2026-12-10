/**
 * useRightSidebarKaraoke.ts — Suivi discret de la strophe active du Folheto & auto-scroll doux :
 * - Abonnement `subscribeToVisualFrame` (`VisualTimelineCursor` / `audibleSec`, zéro `setState` en `rAF`).
 * - Filet vertical `3px` + teinte parchemin `var(--cordel-folheto-active-tint)` uniquement sur changement de strophe.
 * - Zéro estompage des strophes inactives (lisibilité 100 % permanente) et auto-scroll fluide sans saut.
 */
import React from 'react';
import type { VisualTimelineCursor } from '../../audio/clock/measureTimeline';
import { subscribeToVisualFrame, unsubscribeFromVisualFrame } from '../../audio/visualTickBuffer';
import { useSequencerStore } from '../../stores/useSequencerStore';
import { useTransportStore } from '../../stores/useTransportStore';
import { resolveLetraVoiceStateAtVisualFrame } from '../circle-sequencer/letraVisualFrameResolver';
import type { VoiceRoleResolvedState } from '../circle-sequencer/resolveActiveVoiceState';

function resolveTargetMeasureForSub(
  sub: VoiceRoleResolvedState,
  currentMeasureIdx: number,
  totalMeasures: number,
  isLoopRegionActive: boolean,
  loopStartMeasure: number | null,
  loopEndMeasure: number | null
): number {
  const safeTotal = Math.max(1, totalMeasures || 1);
  if (sub.source === 'anacrusis') {
    if (isLoopRegionActive && loopEndMeasure !== null && currentMeasureIdx === loopEndMeasure) {
      return loopStartMeasure ?? 0;
    }
    return (currentMeasureIdx + 1) % safeTotal;
  }
  if (sub.source === 'tail') {
    if (isLoopRegionActive && loopStartMeasure !== null && currentMeasureIdx === loopStartMeasure) {
      return loopEndMeasure ?? (safeTotal - 1);
    }
    return currentMeasureIdx > 0 ? currentMeasureIdx - 1 : safeTotal - 1;
  }
  return currentMeasureIdx;
}

function parseNumberList(raw: string | undefined): number[] {
  if (!raw) return [];
  return raw.split(',').map((s) => Number(s)).filter((n) => Number.isFinite(n));
}

function findMatchingLineElement(
  lines: NodeListOf<HTMLElement>,
  targetMeasure: number,
  role: 'puxador' | 'coro',
  patternId: number
): HTMLElement | null {
  let fallback: HTMLElement | null = null;
  for (let i = 0; i < lines.length; i++) {
    const el = lines[i];
    const elRole = el.dataset.role;
    if (elRole !== role && elRole !== 'both') continue;
    const measures = parseNumberList(el.dataset.measures);
    const patIds = parseNumberList(el.dataset.patternIds);
    const hasMeasure = measures.includes(targetMeasure);
    const hasPat = patIds.includes(patternId);
    if (hasMeasure && hasPat) return el;
    if (hasMeasure && !fallback) fallback = el;
    if (measures.length === 0 && hasPat && !fallback) fallback = el;
  }
  return fallback;
}

function roleAccentBorderColor(role: 'puxador' | 'coro' | 'both'): string {
  if (role === 'puxador') return 'var(--cordel-folheto-puxador-ink)';
  if (role === 'coro') return 'var(--cordel-folheto-coro-ink)';
  return 'var(--cordel-folheto-ink)';
}

function applySmoothFolhetoScroll(
  container: HTMLElement,
  primaryEl: HTMLElement | null,
  isFirstLine: boolean,
  isLoopStartOrPreRoll: boolean
): void {
  const scrollHeight = container.scrollHeight;
  const clientHeight = container.clientHeight;
  const maxScroll = scrollHeight - clientHeight;
  if (maxScroll <= 4) return;

  const currentTop = container.scrollTop;
  if (isLoopStartOrPreRoll && isFirstLine) {
    if (currentTop > 4) container.scrollTo({ top: 0, behavior: 'smooth' });
    return;
  }
  if (!primaryEl) return;

  const elTop = primaryEl.offsetTop;
  const elHeight = primaryEl.offsetHeight;
  const relTop = elTop - currentTop;
  const relBottom = relTop + elHeight;

  if (relBottom > clientHeight * 0.65 || relTop < 14) {
    const targetTop = Math.max(0, Math.min(maxScroll, elTop - clientHeight * 0.25));
    container.scrollTo({ top: targetTop, behavior: 'smooth' });
  }
}

export function useRightSidebarKaraoke(
  visible: boolean,
  subTab: string,
  karaokeContainerRef: React.RefObject<HTMLDivElement | null>
): void {
  const activeLinesRef = React.useRef<HTMLElement[]>([]);

  React.useEffect(() => {
    const clearActiveLines = () => {
      activeLinesRef.current.forEach((el) => {
        el.style.borderLeftColor = 'transparent';
        el.style.backgroundColor = 'transparent';
      });
      activeLinesRef.current = [];
    };

    if (!visible || subTab !== 'toada') {
      clearActiveLines();
      return;
    }

    let lastStanzaKey = '';

    const syncFolhetoAtFrame = (ctxTimeSec: number, cursor?: VisualTimelineCursor | null) => {
      const container = karaokeContainerRef.current;
      if (!container) {
        if (activeLinesRef.current.length > 0) clearActiveLines();
        lastStanzaKey = '';
        return;
      }

      const snap = resolveLetraVoiceStateAtVisualFrame(ctxTimeSec, cursor);
      if (!snap.isPlayheadActive) {
        const restMeasure = useSequencerStore.getState().currentMeasure ?? 0;
        const restKey = `stopped:${restMeasure}`;
        if (lastStanzaKey !== restKey) {
          lastStanzaKey = restKey;
          clearActiveLines();
          if (restMeasure === 0) {
            if (container.scrollTop > 0) container.scrollTop = 0;
          } else {
            const lines = container.querySelectorAll<HTMLElement>('[data-folheto-line="true"]');
            for (let i = 0; i < lines.length; i++) {
              if (parseNumberList(lines[i].dataset.measures).includes(restMeasure)) {
                applySmoothFolhetoScroll(container, lines[i], i === 0, false);
                break;
              }
            }
          }
        }
        return;
      }

      const st = useSequencerStore.getState();
      const { activeRole, puxador, coro } = snap.voiceState;
      const subs: VoiceRoleResolvedState[] = [];
      if (activeRole === 'both') {
        if (puxador) subs.push(puxador);
        if (coro) subs.push(coro);
      } else if (activeRole === 'puxador' && puxador) {
        subs.push(puxador);
      } else if (activeRole === 'coro' && coro) {
        subs.push(coro);
      }

      const lines = container.querySelectorAll<HTMLElement>('[data-folheto-line="true"]');
      const matched: Array<{ el: HTMLElement; role: 'puxador' | 'coro' | 'both' }> = [];
      const seenIds = new Set<string>();

      for (let i = 0; i < subs.length; i++) {
        const sub = subs[i];
        const targetM = resolveTargetMeasureForSub(
          sub,
          snap.measureIdx,
          st.totalMeasures || 1,
          Boolean(st.isLoopRegionActive),
          st.loopStartMeasure,
          st.loopEndMeasure
        );
        const found = findMatchingLineElement(lines, targetM, sub.role, sub.pattern.id);
        if (found) {
          const lineId = found.dataset.lineId || '';
          if (!seenIds.has(lineId)) {
            seenIds.add(lineId);
            const resolvedRole = found.dataset.role === 'both' ? 'both' : sub.role;
            matched.push({ el: found, role: resolvedRole });
          }
        }
      }

      const isLoopStartOrPreRoll = snap.measureIdx === 0 || snap.isPreRollNow;
      const stanzaKey = `${Array.from(seenIds).join(',')}|${isLoopStartOrPreRoll ? 1 : 0}`;
      if (stanzaKey === lastStanzaKey) return;
      lastStanzaKey = stanzaKey;

      const primaryEl = matched.length > 0 ? matched[0].el : null;
      const isFirstLine = Boolean(primaryEl && lines.length > 0 && primaryEl === lines[0]);

      // 1. Lecture géométrique & auto-scroll avant mutation CSS pour zéro layout thrashing
      applySmoothFolhetoScroll(container, primaryEl, isFirstLine, isLoopStartOrPreRoll);

      // 2. Mutation directe du filet discret sur la strophe active
      clearActiveLines();
      matched.forEach(({ el, role }) => {
        el.style.borderLeftColor = roleAccentBorderColor(role);
        el.style.backgroundColor = 'var(--cordel-folheto-active-tint)';
        activeLinesRef.current.push(el);
      });
    };

    const handleVisualFrame = (ctxTimeSec: number, cursor?: VisualTimelineCursor | null) => {
      syncFolhetoAtFrame(ctxTimeSec, cursor);
    };

    syncFolhetoAtFrame(0, null);
    subscribeToVisualFrame(handleVisualFrame);

    const unsubSeq = useSequencerStore.subscribe((st, prev) => {
      if (st.isPlaying !== prev.isPlaying || st.currentMeasure !== prev.currentMeasure || st.tracksVersion !== prev.tracksVersion) {
        syncFolhetoAtFrame(0, null);
      }
    });
    const unsubTr = useTransportStore.subscribe((st, prev) => {
      if (st.isPlaying !== prev.isPlaying) syncFolhetoAtFrame(0, null);
    });

    const handlePlaybackStopped = () => {
      lastStanzaKey = '';
      syncFolhetoAtFrame(0, null);
    };
    if (typeof window !== 'undefined') {
      window.addEventListener('o-girador-playback-stopped', handlePlaybackStopped);
    }

    return () => {
      if (typeof window !== 'undefined') {
        window.removeEventListener('o-girador-playback-stopped', handlePlaybackStopped);
      }
      unsubscribeFromVisualFrame(handleVisualFrame);
      unsubSeq();
      unsubTr();
      clearActiveLines();
    };
  }, [visible, subTab, karaokeContainerRef]);
}
