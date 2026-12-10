/**
 * Hook d'état et de génération IR / SVG A4 pour `ScoreSheetContainer`.
 */
import { useMemo, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { instrumentsConfig } from '../../../data';
import { exportScoreToMusicXml } from '../../../music/score/musicXmlExporter';
import type { ScoreCompressionMode, ScoreMeasuresPerLine } from '../../../music/score/scoreTypes';
import { buildScoreDocumentFromStore } from '../../../music/score/sequenciadorScoreAdapter';
import { renderScoreToA4SvgPages } from '../../../music/score/svg/svgScoreRenderer';
import { useSequencerStore } from '../../../stores/useSequencerStore';
import { getTrackDisplayName } from '../../../utils/colorHelpers';
import { sortTracksByRodaOrder } from '../../circle-sequencer/sortTracksByRodaOrder';
import type { ScoreSelectableTrack } from './ScoreSheetToolbar';

export function useScoreSheetState(lang: 'fr' | 'pt') {
  const store = useSequencerStore(
    useShallow((s) => ({
      tracks: s.tracks,
      rodaTrackOrder: s.rodaTrackOrder,
      totalMeasures: s.totalMeasures,
      bpm: s.bpm,
      timeSig: s.timeSig,
      measureTimeSigs: s.measureTimeSigs,
      measureBpms: s.measureBpms,
      songSections: s.songSections,
      songMarkers: s.songMarkers,
      measureSignals: s.measureSignals,
      mestreSignals: s.mestreSignals,
      metadata: s.metadata,
      vocalTransposeSteps: s.vocalTransposeSteps,
      isLeftHanded: s.isLeftHanded,
      isLoopRegionActive: s.isLoopRegionActive,
      loopStartMeasure: s.loopStartMeasure,
      loopEndMeasure: s.loopEndMeasure,
      loopMode: s.loopMode,
    }))
  );

  const selectableTracks = useMemo<ScoreSelectableTrack[]>(() => {
    const leaves = (store.tracks || []).filter(
      (t) => !t.isBusFolder && !t.isLinkFolder && !(t as any).isToadaBus && t.instrumentIdx !== undefined
    );
    const voices = leaves.filter((t) => instrumentsConfig[t.instrumentIdx]?.type === 'voice');
    const percs = sortTracksByRodaOrder(
      leaves.filter((t) => instrumentsConfig[t.instrumentIdx]?.type !== 'voice'),
      store.rodaTrackOrder || []
    );
    return [...voices, ...percs].map((t) => ({
      id: t.id,
      displayName: getTrackDisplayName(t as any, store.tracks as any),
      isVoice: instrumentsConfig[t.instrumentIdx]?.type === 'voice',
    }));
  }, [store.tracks, store.rodaTrackOrder]);

  const [selectedTrackIds, setSelectedTrackIds] = useState<Set<number>>(() => new Set(selectableTracks.map((t) => t.id)));
  const [compressionMode, setCompressionMode] = useState<ScoreCompressionMode>('condensed');
  const [measuresPerLine, setMeasuresPerLine] = useState<ScoreMeasuresPerLine>('auto');
  const [showBula, setShowBula] = useState<boolean>(true);
  const [alfaiaUnison, setAlfaiaUnison] = useState<boolean>(false);
  const [leftHanded, setLeftHanded] = useState<boolean>(store.isLeftHanded);

  const scoreDoc = useMemo(() => {
    if (selectedTrackIds.size === 0) return null;
    return buildScoreDocumentFromStore(
      { ...store, isLeftHanded: leftHanded },
      { selectedTrackIds, compressionMode, alfaiaUnison, isLeftHanded: leftHanded, lang }
    );
  }, [selectedTrackIds, store, compressionMode, alfaiaUnison, leftHanded, lang]);

  const svgPages = useMemo(() => {
    if (!scoreDoc || scoreDoc.parts.length === 0) return [];
    return renderScoreToA4SvgPages(scoreDoc, { lang, showBula, measuresPerLine });
  }, [scoreDoc, lang, showBula, measuresPerLine]);

  const handleToggleTrack = (trackId: number) => {
    setSelectedTrackIds((prev) => {
      const next = new Set(prev);
      if (next.has(trackId)) next.delete(trackId);
      else next.add(trackId);
      return next;
    });
  };

  const handleSelectPreset = (preset: 'all' | 'percussion' | 'vocal') => {
    if (preset === 'all') setSelectedTrackIds(new Set(selectableTracks.map((t) => t.id)));
    else if (preset === 'percussion') setSelectedTrackIds(new Set(selectableTracks.filter((t) => !t.isVoice).map((t) => t.id)));
    else setSelectedTrackIds(new Set(selectableTracks.filter((t) => t.isVoice).map((t) => t.id)));
  };

  const loopRangeLabel = store.isLoopRegionActive && store.loopStartMeasure !== null && store.loopEndMeasure !== null
    ? `M.${store.loopStartMeasure + 1}–${store.loopEndMeasure + 1}`
    : null;

  return {
    selectableTracks,
    selectedTrackIds,
    compressionMode,
    setCompressionMode,
    measuresPerLine,
    setMeasuresPerLine,
    showBula,
    toggleShowBula: () => setShowBula((v) => !v),
    alfaiaUnison,
    toggleAlfaiaUnison: () => setAlfaiaUnison((v) => !v),
    leftHanded,
    toggleLeftHanded: () => setLeftHanded((v) => !v),
    scoreDoc,
    svgPages,
    handleToggleTrack,
    handleSelectPreset,
    isLoopRegionActive: store.isLoopRegionActive,
    loopRangeLabel,
    hasPreRoll: Boolean(store.metadata?.preRollSettings?.enabled),
    buildMusicXml: () => (scoreDoc ? exportScoreToMusicXml(scoreDoc, { measuresPerLine }) : ''),
  };
}
