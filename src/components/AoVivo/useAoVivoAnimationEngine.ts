/**
 * useAoVivoAnimationEngine.ts — Moteur analytique `Ao Vivo` calé sur `MeasureTimeline` (`0` WAAPI, `0` lookahead 48 Hz, < 120 L).
 */
import React, { useEffect, useRef } from 'react';
import { CONFIG_ALFAIA_STICKS } from '../../audio/animations/alfaiaStickConfig';
import { evaluateAndApplyAoVivoPose } from '../../audio/animations/aoVivoPoseEvaluator';
import {
  getLockedVisualDelaySec, subscribeToVisualFrame, unsubscribeFromVisualFrame, VisualTimelineCursor,
} from '../../audio/visualTickBuffer';
import { useSequencer } from '../../contexts/SequencerContext';
import { subscribeToTick, unsubscribeFromTick } from '../../hooks/useAudioSync';
import { useSequencerStore } from '../../stores/useSequencerStore';
import { useTransportStore } from '../../stores/useTransportStore';
import { getPhysicalStepFromRatio } from '../circle-sequencer/measurePatternHelpers';
import { computeAoVivoHitLeadMs } from './aoVivoHitTiming';
import { AoVivoTimelineCache, resolveCachedAoVivoTimeline } from './aoVivoHitTable';
import { resolveAoVivoMeasureBarData } from './aoVivoMeasureLookahead';
import { stopAoVivoPreviewRunner, triggerAoVivoPreviewSteps } from './aoVivoPreviewRunner';
import { resetAoVivoRestPosition } from './aoVivoReset';
import { cancelAoVivoShockwave } from './AoVivoShockwave';
import { createAoVivoDomWriteCache } from './aoVivoTimelineTypes';
import { AoVivoResolvedFamily } from './resolveAoVivoFamily';
import { recordPerfAoVivoHits } from '../../utils/perfTelemetryHud';

export { computeAoVivoHitLeadMs };

export function useAoVivoAnimationEngine(
  activeAoVivoTrackId: string | number | null, isLeftHanded: boolean, activeTrack: any,
  family: AoVivoResolvedFamily | null, isSyntheticPreview: boolean,
  geometryRef: React.MutableRefObject<{ targetX: number; targetY: number; width: number; height: number }>,
  leftStickRef: React.RefObject<SVGSVGElement | null>, rightStickRef: React.RefObject<SVGSVGElement | null>,
  mineiroStickRef: React.RefObject<SVGSVGElement | null>, agbeWholeRef: React.RefObject<SVGGElement | null>,
  gongueStickRef: React.RefObject<SVGSVGElement | null>, haloRef: React.RefObject<HTMLDivElement | null>,
  _voiceWrapperRef: React.RefObject<HTMLDivElement | null>
) {
  const isPreRolling = useSequencerStore((state) => state.isPreRolling);
  const { activeVariationsRef } = useSequencer();
  const leftAnimRef = useRef<Animation | null>(null), rightAnimRef = useRef<Animation | null>(null);
  const timelineCacheRef = useRef<AoVivoTimelineCache | null>(null);
  const domCacheRef = useRef(createAoVivoDomWriteCache());
  const livePropsRef = useRef({ activeAoVivoTrackId, isLeftHanded, activeTrack, family, isSyntheticPreview, isPreRolling });
  livePropsRef.current = { activeAoVivoTrackId, isLeftHanded, activeTrack, family, isSyntheticPreview, isPreRolling };
  const prevIdentityRef = useRef<string | null>(null);
  const leftStickMode = CONFIG_ALFAIA_STICKS.leftStickMode;

  const getDomRefs = () => ({
    leftStickEl: leftStickRef.current, rightStickEl: rightStickRef.current,
    mineiroStickEl: mineiroStickRef.current, agbeWholeEl: agbeWholeRef.current,
    gongueStickEl: gongueStickRef.current, haloEl: haloRef.current, geometry: geometryRef.current,
  });

  const resetEngineToRest = () => {
    stopAoVivoPreviewRunner();
    recordPerfAoVivoHits(0);
    timelineCacheRef.current = null;
    domCacheRef.current = createAoVivoDomWriteCache();
    cancelAoVivoShockwave(haloRef.current);
    const p = livePropsRef.current;
    resetAoVivoRestPosition(p.family ?? undefined, p.isLeftHanded, leftStickRef, rightStickRef, gongueStickRef, mineiroStickRef, agbeWholeRef, p.activeTrack);
  };

  useEffect(() => {
    window.addEventListener('o-girador-playback-stopped', resetEngineToRest);
    return () => window.removeEventListener('o-girador-playback-stopped', resetEngineToRest);
  }, [leftStickRef, rightStickRef, gongueStickRef, mineiroStickRef, agbeWholeRef, haloRef]);

  useEffect(() => {
    const identityKey = `${String(activeAoVivoTrackId ?? '')}|${family ?? ''}|${isLeftHanded ? 'L' : 'R'}|${leftStickMode}`;
    const changed = prevIdentityRef.current !== identityKey;
    prevIdentityRef.current = identityKey;
    if (isPreRolling || !useSequencerStore.getState().isPlaying || changed) resetEngineToRest();
  }, [activeAoVivoTrackId, family, isLeftHanded, leftStickMode, isPreRolling]);

  useEffect(() => {
    const onVisualFrame = (visCtxSec: number, cursor?: VisualTimelineCursor | null) => {
      const p = livePropsRef.current, st = useSequencerStore.getState();
      const isPlayingNow = Boolean(st.isPlaying || useTransportStore.getState().isPlaying);
      if (!isPlayingNow || st.isPreRolling || !cursor?.valid || cursor.isPreRoll || !p.family || p.isSyntheticPreview || !p.activeTrack) return;
      stopAoVivoPreviewRunner();
      const timeline = resolveCachedAoVivoTimeline({
        cacheRef: timelineCacheRef, cursor, activeTrack: p.activeTrack, family: p.family,
        isLeftHanded: p.isLeftHanded, varMap: activeVariationsRef?.current, state: st,
      });
      if (!timeline) return;
      const audibleSec = Math.max(0, visCtxSec - getLockedVisualDelaySec());
      evaluateAndApplyAoVivoPose(audibleSec, timeline, getDomRefs(), domCacheRef.current);
    };

    const onDiscreteTick = (d: any) => {
      const p = livePropsRef.current;
      if (d.step < 0 || d.isNavigation || Boolean(d.isPreRoll)) { if (!useSequencerStore.getState().isPlaying) resetEngineToRest(); return; }
      if (!d.isStepPreview || !p.family || p.isSyntheticPreview || !p.activeTrack) return;
      const st = useSequencerStore.getState(), soloId = useTransportStore.getState().soloPatternPlayId ?? null;
      const bar = resolveAoVivoMeasureBarData({ activeTrack: p.activeTrack, allTracks: st.tracks, measure: d.measure ?? 0, soloPlayId: soloId, varMap: activeVariationsRef?.current, state: st });
      if (!bar.pattern || !bar.effectivePattern) return;
      const ratio = d.ratio ?? (d.maxTicks > 0 ? d.step / d.maxTicks : 0);
      const stepInM = Math.max(0, getPhysicalStepFromRatio(ratio, bar.effectivePattern, bar.stepsPerMeasure, bar.beatsCount, bar.beatRes));
      const rawVal = bar.currSlice[stepInM], nextVal = bar.lookaheadSteps[stepInM + 1] ?? 0;
      if (!rawVal || rawVal === 0 || rawVal === '0' || rawVal === '-') { resetEngineToRest(); return; }
      triggerAoVivoPreviewSteps({
        family: p.family, activeTrack: p.activeTrack, isLeftHanded: p.isLeftHanded,
        steps: [rawVal, nextVal], stepDurMs: bar.currStepDursMs[stepInM] ?? 180, getRefs: getDomRefs,
      });
    };

    subscribeToVisualFrame(onVisualFrame);
    subscribeToTick(onDiscreteTick);
    return () => { unsubscribeFromVisualFrame(onVisualFrame); unsubscribeFromTick(onDiscreteTick); stopAoVivoPreviewRunner(); };
  }, [geometryRef, leftStickRef, rightStickRef, mineiroStickRef, agbeWholeRef, gongueStickRef, haloRef, activeVariationsRef]);

  return { leftAnimRef, rightAnimRef };
}
