/**
 * SectionSquadMiniMixerModal.tsx — Mini-Mixeur de Pupitre UNIFIÉ : Cône 140° (PC) + Bascule Globale (Pan Tranche) + tranches `#1..#N` (< 135 lignes).
 * Fenêtre HÔTE (Écran 1 ou Satellite) : portail, viewport, ResizeObserver et rAF passent par `WindowContext`.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Users, X } from 'lucide-react';
import { DEFAULT_SOLO_PLAYER_PLACEMENT, getMaxSectionPlayers, isNeutralDefaultSectionPlayers } from '../../../constants/sectionEnsembleLimits';
import { usePortalRoot, useWindow } from '../../../contexts/WindowContext';
import { instrumentsConfig } from '../../../data';
import { audioEngine } from '../../../hooks/useAudioSync';
import { DESKTOP_MIN_WIDTH_PX, useHostViewport } from '../../../hooks/useHostViewport';
import { useHostElementSize } from '../../../hooks/useHostElementSize';
import { useSequencerStore } from '../../../stores/useSequencerStore';
import type { SectionPlayerPlacement, TrackGroup } from '../../../types';
import { isAutomationBypassed } from '../../../utils/automationBypassHelper';
import { hasActiveTrackAutomation } from '../../../utils/automationDetectHelper';
import { buildSectionPresetLayout, resizeSectionPlayers, SectionStageLayoutPreset } from '../../../utils/sectionStagePresets';
import { SectionSquadGlobalPanBar } from './SectionSquadGlobalPanBar';
import { SectionSquadPlayerStrip } from './SectionSquadPlayerStrip';
import { SectionSquadToolbar, type SquadModalTab } from './SectionSquadToolbar';
import { SectionStageConeCanvas } from './SectionStageConeCanvas';
import { applyStagePointToPlayer } from './sectionSquadStageMath';
import type { SquadStageMoveHandler } from './useSquadStageDrag';

const FALLBACK_SOLO_PLAYERS: SectionPlayerPlacement[] = [{ ...DEFAULT_SOLO_PLAYER_PLACEMENT }];
const PAD_PX = 8;
const PANEL_FALLBACK = { width: 0, height: 460 };

export const SectionSquadMiniMixerModal: React.FC<{ trackId: number; anchorRect: DOMRect; onClose: () => void }> = ({
  trackId, anchorRect, onClose,
}) => {
  const portalRoot = usePortalRoot(), hostWin = useWindow();
  const panelRef = useRef<HTMLDivElement>(null), lastLiveSyncRef = useRef(0);
  const [tab, setTab] = useState<SquadModalTab>('mixer');
  const selectTrack = useCallback((s: { tracks: TrackGroup[] }) => s.tracks.find((t) => t.id === trackId), [trackId]);
  const track = useSequencerStore(selectTrack);
  const lang = useSequencerStore((s) => s.lang), isStrictAudioEco = useSequencerStore((s) => Boolean(s.ecoConfig?.disableFx));
  const globalBypass = useSequencerStore((s) => s.globalAutomationBypass);
  const setTrackSectionPlayers = useSequencerStore((s) => s.setTrackSectionPlayers);
  const isFr = lang === 'fr';
  const viewport = useHostViewport(), isDesktop = viewport.width >= DESKTOP_MIN_WIDTH_PX;
  const { height: panelH } = useHostElementSize(panelRef, PANEL_FALLBACK);

  const inst = track ? instrumentsConfig[track.instrumentIdx] : undefined;
  const instId = inst?.id || 'caixa', maxPlayers = getMaxSectionPlayers(instId, inst?.type);
  const effectivePlayers = track?.sectionPlayers && track.sectionPlayers.length > 0 ? track.sectionPlayers : FALLBACK_SOLO_PLAYERS;
  const count = effectivePlayers.length;
  const trackPan = track?.panVal ?? track?.pan ?? 0, trackVol = track?.volumeVal ?? 75;
  const lockPan = Boolean(track && !isAutomationBypassed(track, 'pan', globalBypass) && hasActiveTrackAutomation(track, 'pan'));

  const modalW = Math.min(viewport.width - PAD_PX * 2, Math.max(isDesktop ? 372 : 300, count * 96 + 28));
  const left = Math.max(PAD_PX, Math.min(anchorRect.left - modalW * 0.35, viewport.width - modalW - PAD_PX));
  const fitsBelow = anchorRect.bottom + 6 + panelH <= viewport.height - PAD_PX;
  const top = fitsBelow ? anchorRect.bottom + 6 : Math.max(PAD_PX, anchorRect.top - panelH - 6);

  useEffect(() => {
    const doc = hostWin.document;
    const onDown = (e: MouseEvent | TouchEvent) => { if (panelRef.current && e.target && !panelRef.current.contains(e.target as Node)) onClose(); };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); onClose(); } };
    doc.addEventListener('mousedown', onDown); doc.addEventListener('touchstart', onDown); doc.addEventListener('keydown', onKey, { capture: true });
    return () => { doc.removeEventListener('mousedown', onDown); doc.removeEventListener('touchstart', onDown); doc.removeEventListener('keydown', onKey, { capture: true }); };
  }, [onClose, hostWin]);

  if (!track || instId.toLowerCase() === 'apito' || maxPlayers <= 1) return null;

  const undo = () => useSequencerStore.getState().pushUndoState();
  const syncLive = (next: SectionPlayerPlacement[], force: boolean) => {
    const now = performance.now();
    if (!force && now - lastLiveSyncRef.current < 25) return;
    lastLiveSyncRef.current = now;
    const st = useSequencerStore.getState();
    audioEngine?.syncTracksToWorklet(st.tracks.map((t) => (t.id === trackId ? { ...t, sectionPlayers: next } : t)));
  };
  const handleCountDelta = (delta: number) => {
    const nextN = Math.max(1, Math.min(maxPlayers, count + delta));
    if (nextN === count) return;
    undo(); setTrackSectionPlayers(trackId, resizeSectionPlayers(track.sectionPlayers, nextN, instId));
  };
  const handleApplyPreset = (preset: SectionStageLayoutPreset) => {
    undo(); setTrackSectionPlayers(trackId, buildSectionPresetLayout(preset, count <= 1 ? Math.min(maxPlayers, 2) : count, instId, effectivePlayers.map((p) => p.id), effectivePlayers));
  };
  const handleAudioDragVol = (idx: number, volPos: number) => syncLive(effectivePlayers.map((p, i) => (i === idx ? { ...p, volumeVal: volPos } : p)), false);
  const handleCommitVol = (idx: number, volPos: number) => { undo(); setTrackSectionPlayers(trackId, effectivePlayers.map((p, i) => (i === idx ? { ...p, volumeVal: volPos } : { ...p }))); };
  const handleCommitPan = (idx: number, panVal: number) => {
    undo();
    const x = Math.round(Math.max(4, Math.min(96, 50 + panVal * 0.5)) * 10) / 10;
    setTrackSectionPlayers(trackId, effectivePlayers.map((p, i) => (i === idx ? { ...p, panVal, x } : { ...p })));
  };
  const handleStageMove: SquadStageMoveHandler = (idx, effPan, effDb, isFinal) => {
    const tr = useSequencerStore.getState().tracks.find((t) => t.id === trackId);
    if (!tr) return;
    const base = tr.sectionPlayers?.length ? tr.sectionPlayers : FALLBACK_SOLO_PLAYERS;
    const next = base.map((p, i) => (i === idx ? applyStagePointToPlayer(p, tr.panVal ?? tr.pan ?? 0, tr.volumeVal ?? 75, effPan, effDb) : { ...p }));
    syncLive(next, isFinal); setTrackSectionPlayers(trackId, next);
  };

  const showCone = isDesktop || tab === 'cone', showStrips = isDesktop || tab === 'mixer';
  return createPortal(
    <div
      ref={panelRef} data-testid="section-squad-mini-mixer-modal" data-layout={isDesktop ? 'desktop' : 'mobile'}
      style={{ position: 'fixed', top: `${top}px`, left: `${left}px`, width: `${modalW}px`, maxHeight: `${viewport.height - PAD_PX * 2}px` }}
      onMouseDown={(e) => e.stopPropagation()} onClick={(e) => e.stopPropagation()}
      className="z-[100040] overflow-y-auto bg-[var(--cordel-parchment-bg)] text-[var(--cordel-ink-dark)] border-2 border-[var(--cordel-ink-dark)] shadow-[4px_4px_0px_var(--cordel-ink-dark)] p-2.5 flex flex-col gap-2 select-none font-cactus"
    >
      <div className="flex items-center justify-between gap-1.5 border-b border-[var(--cordel-ink-dark)]/25 pb-1.5">
        <div className="flex items-center gap-1.5 min-w-0">
          <Users size={13} className="text-[var(--cordel-wood)] shrink-0" />
          <span className="text-[11px] font-bold uppercase tracking-wider truncate">{isFr ? 'Mini-Mixeur de Pupitre' : 'Mini-Mixer do Naipe'} — {track.customName || inst?.name}</span>
        </div>
        <button type="button" onClick={onClose} className="w-5 h-5 flex items-center justify-center cordel-border-sm bg-[var(--cordel-surface)] text-[var(--cordel-text)] hover:bg-[var(--cordel-wood)] hover:text-[var(--cordel-on-accent)] cursor-pointer shrink-0"><X size={11} /></button>
      </div>

      <SectionSquadToolbar
        count={count} maxPlayers={maxPlayers} isFr={isFr} showReset={!isNeutralDefaultSectionPlayers(track.sectionPlayers)} isDesktop={isDesktop}
        tab={tab} onTabChange={setTab} onCountDelta={handleCountDelta} onPreset={handleApplyPreset}
        onReset={() => { undo(); setTrackSectionPlayers(trackId, undefined); }}
      />
      {isDesktop && showCone && (
        <SectionStageConeCanvas trackId={trackId} players={effectivePlayers} trackPanVal={trackPan} trackVolumeVal={trackVol} isFr={isFr} onDragStart={undo} onMovePlayer={handleStageMove} />
      )}
      <SectionSquadGlobalPanBar trackId={trackId} panVal={trackPan} isFr={isFr} isLocked={lockPan} />
      {!isDesktop && showCone && (
        <SectionStageConeCanvas trackId={trackId} players={effectivePlayers} trackPanVal={trackPan} trackVolumeVal={trackVol} isFr={isFr} onDragStart={undo} onMovePlayer={handleStageMove} />
      )}
      {showStrips && (
        <div className="flex items-stretch justify-start sm:justify-center gap-1.5 overflow-x-auto py-0.5">
          {effectivePlayers.map((p, idx) => (
            <SectionSquadPlayerStrip key={p.id || idx} player={p} playerIdx={idx} trackPanVal={trackPan} isEcoMuted={Boolean(isStrictAudioEco && idx >= 2)} isFr={isFr} onAudioDragVol={handleAudioDragVol} onCommitVol={handleCommitVol} onCommitPan={handleCommitPan} />
          ))}
        </div>
      )}
    </div>,
    portalRoot
  );
};
