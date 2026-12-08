import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useSequencerStore, isToadaBus, isToadaChild, canPasteTimelineClipboard } from '../stores/useSequencerStore';
import { instrumentsConfig } from '../data';
import { getPasteDisabledReason } from '../utils/patternPasteNormalizer';
import { TimelinePatternMiniCard } from './timeline/TimelinePatternMiniCard';
import { resolveActivePatternForCell, cloneAndIsolatePatternOnMeasure } from '../utils/timelinePatternResolver';
import { resolveToadaCandidatesForPlacement } from '../utils/toadaArrangement';
import { evaluateVocalTempoCompatibility, formatVocalTempoMismatchTooltip, resolveEffectiveMeasureBpm } from '../utils/vocal/vocalTempoCompatibility';
import { TimelineContextMenuHeader } from './timeline/TimelineContextMenuHeader';
import { TimelineContextMenuItems } from './timeline/TimelineContextMenuItems';

export const TimelineContextMenu: React.FC = () => {
  const menuData = useSequencerStore((s) => s.timelineContextMenu);
  const closeMenu = useSequencerStore((s) => s.closeTimelineContextMenu);
  const duplicate = useSequencerStore((s) => s.duplicateMeasurePattern);
  const duplicateSelectedCells = useSequencerStore((s) => s.duplicateSelectedCells);
  const selectedCells = useSequencerStore((s) => s.selectedTimelineCells);
  const repeat = useSequencerStore((s) => s.repeatPatternRange);
  const assign = useSequencerStore((s) => s.handleTimelinePatternAssign);
  const lang = useSequencerStore((s) => s.lang);
  const tracks = useSequencerStore((s) => s.tracks);
  const isLeftHanded = useSequencerStore((s) => s.isLeftHanded);
  const totalMeasures = useSequencerStore((s) => s.totalMeasures);
  const copyTimelineSelection = useSequencerStore((s) => s.copyTimelineSelection);
  const cutTimelineSelection = useSequencerStore((s) => s.cutTimelineSelection);
  const pasteTimelineClipboard = useSequencerStore((s) => s.pasteTimelineClipboard);
  const deleteSelected = useSequencerStore((s) => s.deleteSelectedTimelineCells);
  const clipboard = useSequencerStore((s) => s.timelineClipboard);
  const toadaSlots = useSequencerStore((s) => s.toadaConductorSlots);
  const deployToada = useSequencerStore((s) => s.deployToadaCycleAtMeasure);
  const bpm = useSequencerStore((s) => s.bpm);
  const measureBpms = useSequencerStore((s) => s.measureBpms);
  const officialBpm = useSequencerStore((s) => s.metadata?.officialBpm);

  const menuRef = useRef<HTMLDivElement>(null);
  const [coords, setCoords] = useState<{ x: number; y: number } | null>(null);

  useEffect(() => {
    if (!menuData) { setCoords(null); return; }
    const { activePattern } = resolveActivePatternForCell(menuData.trackId, menuData.measureIdx, menuData.patternId, useSequencerStore.getState().tracks);
    const hasCard = useSequencerStore.getState().selectedTimelineCells.length <= 1 && activePattern !== null;
    const mW = hasCard ? 240 : 190, mH = hasCard ? 440 : 290, pad = 12;
    setCoords({ x: Math.max(pad, Math.min(menuData.x, window.innerWidth - mW - pad)), y: Math.max(pad, Math.min(menuData.y, window.innerHeight - mH - pad)) });

    const onDown = (e: PointerEvent) => { if (menuRef.current && !menuRef.current.contains(e.target as Node)) closeMenu(); };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); closeMenu(); } };
    window.addEventListener('pointerdown', onDown); window.addEventListener('keydown', onKey, { capture: true });
    return () => { window.removeEventListener('pointerdown', onDown); window.removeEventListener('keydown', onKey, { capture: true }); };
  }, [menuData, closeMenu]);

  if (!menuData || !coords) return null;

  const targetTrack = tracks.find((t) => t.id === menuData.trackId);
  const { activePattern, ownerTrack } = resolveActivePatternForCell(menuData.trackId, menuData.measureIdx, menuData.patternId, tracks);
  const effOwner = ownerTrack || targetTrack;
  const inst = targetTrack ? instrumentsConfig[targetTrack.instrumentIdx] : null;
  const cardInst = effOwner ? instrumentsConfig[effOwner.instrumentIdx] : inst;
  const trackTitle = targetTrack?.customName || inst?.name || (lang === 'fr' ? 'Piste' : 'Faixa');
  const isOverridden = false;
  const hasMulti = selectedCells.length > 1;
  const isToada = Boolean(targetTrack && (isToadaBus(targetTrack) || isToadaChild(targetTrack, tracks) || instrumentsConfig[targetTrack.instrumentIdx]?.id === 'puxador' || instrumentsConfig[targetTrack.instrumentIdx]?.id === 'coro' || String(targetTrack.id) === 'toada'));
  const hasClipEntries = Boolean(clipboard && clipboard.entries.length > 0);
  const canPaste = canPasteTimelineClipboard(tracks, clipboard, menuData.trackId);
  const pasteDisabledReason = getPasteDisabledReason(hasClipEntries, canPaste, lang, clipboard?.entries?.[0]?.sourceInstId, inst?.id);

  const notifyToadaDeploy = (res: ReturnType<typeof deployToada>, isPartial: boolean) => {
    const mNum = menuData.measureIdx + 1;
    let msg: string;
    if (res.deployedSlotsCount === 0 && res.stoppedAtTempoBoundary && res.stoppedMeasureIdx !== null) {
      msg = lang === 'fr'
        ? `Insertion bloquée en M${res.stoppedMeasureIdx + 1} (écart de tempo > 30 %)`
        : `Inserção bloqueada em M${res.stoppedMeasureIdx + 1} (diferença de tempo > 30 %)`;
    } else if (res.stoppedAtTempoBoundary && res.stoppedMeasureIdx !== null) {
      msg = lang === 'fr'
        ? `Toada insérée dès M${mNum} — arrêt avant M${res.stoppedMeasureIdx + 1} (tempo > 30 %)`
        : `Toada inserida a partir de M${mNum} — parada antes de M${res.stoppedMeasureIdx + 1} (tempo > 30 %)`;
    } else if (isPartial) {
      msg = lang === 'fr'
        ? `Suite de la Toada insérée dès M${mNum}`
        : `Restante da Toada inserido a partir de M${mNum}`;
    } else {
      msg = lang === 'fr'
        ? `Tour complet de Toada inséré dès M${mNum}`
        : `Volta completa da Toada inserida a partir de M${mNum}`;
    }
    window.dispatchEvent(new CustomEvent('app-toast', { detail: { type: res.deployedSlotsCount > 0 ? 'success' : 'error', message: msg } }));
  };

  const storeSnap = useSequencerStore.getState();
  let continuationCandidate = !hasMulti && isToada && activePattern && toadaSlots?.length
    ? resolveToadaCandidatesForPlacement(storeSnap, menuData.trackId, activePattern.id, menuData.measureIdx)
    : null;
  if (!continuationCandidate && !hasMulti && targetTrack && isToadaBus(targetTrack) && toadaSlots?.length) {
    const coroTrack = tracks.find((t) => instrumentsConfig[t.instrumentIdx]?.id === 'coro');
    const coroPat = coroTrack?.patterns?.find((p) => Boolean(p.measureAssignments?.[menuData.measureIdx]));
    if (coroPat) {
      continuationCandidate = resolveToadaCandidatesForPlacement(storeSnap, menuData.trackId, coroPat.id, menuData.measureIdx);
    }
  }

  const effMeasureBpm = resolveEffectiveMeasureBpm(menuData.measureIdx, measureBpms, bpm);
  const activeTempoCompat = isToada && activePattern
    ? evaluateVocalTempoCompatibility(activePattern, effMeasureBpm, officialBpm)
    : null;
  const tempoWarningText = activeTempoCompat?.isIncompatible && activeTempoCompat.patternRefBpm !== null
    ? formatVocalTempoMismatchTooltip(activeTempoCompat.patternRefBpm, activeTempoCompat.effectiveMeasureBpm, lang)
    : null;

  const handleDeployToada = () => {
    const res = deployToada(menuData.measureIdx, 0);
    closeMenu();
    notifyToadaDeploy(res, false);
  };

  const handleDeployToadaContinuation = () => {
    if (!continuationCandidate) return;
    const res = deployToada(menuData.measureIdx, continuationCandidate.selectedSlotIdx);
    closeMenu();
    notifyToadaDeploy(res, true);
  };

  const handleMakeUniqueAndEdit = () => {
    if (!activePattern || !effOwner || !targetTrack) return;
    closeMenu(); useSequencerStore.getState().pushUndoState();
    const { updatedTracks, newPatternId } = cloneAndIsolatePatternOnMeasure(effOwner, targetTrack, activePattern, menuData.measureIdx, totalMeasures, lang, useSequencerStore.getState().tracks);
    useSequencerStore.getState().setTracks(updatedTracks);
    useSequencerStore.getState().setSelectedPatternId(effOwner.id, newPatternId);
    useSequencerStore.getState().setEditingTrackId(effOwner.id);
  };

  return createPortal(
    <div
      ref={menuRef}
      className={`fixed z-50 bg-[var(--cordel-parchment-bg)] text-[var(--cordel-ink-dark)] border-2 border-[var(--cordel-ink-dark)] shadow-[4px_4px_0px_var(--cordel-ink-dark)] p-1.5 ${!hasMulti && activePattern ? 'w-[240px]' : 'min-w-[190px]'} max-h-[calc(100vh-24px)] overflow-y-auto select-none text-xs font-cactus animate-in fade-in zoom-in-95 duration-75`}
      style={{ left: `${coords.x}px`, top: `${coords.y}px` }}
      onClick={(e) => e.stopPropagation()} onContextMenu={(e) => { e.preventDefault(); e.stopPropagation(); }}
    >
      <TimelineContextMenuHeader trackTitle={trackTitle} hasMultiSelect={hasMulti} selectedCellsCount={selectedCells.length} measureIdx={menuData.measureIdx} lang={lang} />
      {!hasMulti && activePattern && effOwner && (
        <>
          <TimelinePatternMiniCard pattern={activePattern} track={effOwner} inst={cardInst} measureIdx={menuData.measureIdx} lang={lang} isLeftHanded={isLeftHanded} onEditPattern={() => { closeMenu(); useSequencerStore.getState().setSelectedPatternId(effOwner.id, activePattern.id); useSequencerStore.getState().setEditingTrackId(effOwner.id); }} onMakeUniqueAndEdit={handleMakeUniqueAndEdit} />
          <div className="my-1 border-b border-[var(--cordel-ink-dark)]/30" />
        </>
      )}
      {tempoWarningText && (
        <div className="mb-1 px-2 py-1 border border-[var(--cordel-ink-dark)] bg-[var(--vu-level-warn)]/20 text-[10px] font-sans font-bold flex items-center gap-1.5 text-[var(--cordel-ink-dark)]">
          <svg viewBox="0 0 16 16" className="w-3.5 h-3.5 shrink-0 text-[var(--vu-level-warn)]" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
            <path d="M8 2L14.5 13.5H1.5L8 2Z" />
            <line x1="8" y1="6.2" x2="8" y2="9.8" />
            <circle cx="8" cy="11.7" r="0.6" fill="currentColor" />
          </svg>
          <span className="leading-tight">{tempoWarningText}</span>
        </div>
      )}
      <TimelineContextMenuItems
        hasMultiSelect={hasMulti} selectedCellsCount={selectedCells.length} timelineClipboard={clipboard}
        canPaste={canPaste} pasteDisabledReason={pasteDisabledReason}
        showToadaDeploy={!hasMulti && isToada && Boolean(toadaSlots?.length)}
        showToadaContinuation={Boolean(continuationCandidate)}
        measureIdx={menuData.measureIdx}
        isOverridden={isOverridden} lang={lang}
        onCopy={() => { if (!hasMulti) useSequencerStore.getState().setActiveTimelineCell({ trackId: menuData.trackId, measureIdx: menuData.measureIdx }); copyTimelineSelection(); closeMenu(); }}
        onCut={() => { if (!hasMulti) useSequencerStore.getState().setActiveTimelineCell({ trackId: menuData.trackId, measureIdx: menuData.measureIdx }); cutTimelineSelection(); closeMenu(); }}
        onPaste={() => { if (!canPaste) return; useSequencerStore.getState().setActiveTimelineCell({ trackId: menuData.trackId, measureIdx: menuData.measureIdx }); pasteTimelineClipboard(); closeMenu(); }}
        onDuplicate={() => { if (hasMulti) duplicateSelectedCells(); else { duplicate(menuData.trackId, menuData.measureIdx, menuData.measureIdx + 1); useSequencerStore.getState().setActiveTimelineCell({ trackId: menuData.trackId, measureIdx: menuData.measureIdx + 1 }); } closeMenu(); }}
        onRepeat={(count) => { repeat(menuData.trackId, menuData.measureIdx, count); closeMenu(); }}
        onDeployToada={handleDeployToada}
        onDeployToadaContinuation={handleDeployToadaContinuation}
        onResetToMaster={() => { assign(menuData.trackId, undefined, menuData.measureIdx); closeMenu(); }}
        onClear={() => { deleteSelected(); closeMenu(); }}
      />
    </div>,
    document.body
  );
};
