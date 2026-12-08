import { TrackGroup } from '../../types';
import { instrumentsConfig } from '../../data';
import { migrateCirclesToTracks } from '../../migration';
import { CURRENT_AUDIO_SCALE_VERSION, normalizeToFaderPosition, sanitizeFaderPosition } from '../../utils/audioMath';
import { normalizePatternData } from './audioPatternNormalizer';
import { sanitizeVocalTransposeSteps } from './presetSerializationHelpers';
import { hasActiveTrackAutomation } from '../../utils/automationDetectHelper';
import { sanitizeTrackLinkingAndBuses } from './audioPresetLinkSanitizer';
import { CURRENT_LUTHERIE_VERSION, normalizePresetAcousticsOnLoad } from './acousticNormalizer';
import { sanitizeSectionPlayers } from '../../constants/sectionEnsembleLimits';
import { migrateLegacySlavePatternOverrides } from '../../utils/legacySlaveOverridesMigrator';
import { reconcileAllLinkedTracks } from '../../utils/trackLinkingSync';
import { isSlaveTrack, resolveMasterTrack } from '../../utils/trackMasterResolver';
import { ensureToadaBusAndVocalTracks } from '../../utils/vocal/ensureToadaBusHelper';

export function migrateAndSanitizePresetTracks(p: any, loadedMeasures: number, isAudioV2Override?: boolean): TrackGroup[] {
  const isAudioV2 = isAudioV2Override ?? (p.audioScaleVersion === CURRENT_AUDIO_SCALE_VERSION);
  const isLutherieV3 = typeof p.lutherieVersion === 'number' && p.lutherieVersion >= CURRENT_LUTHERIE_VERSION;
  let loadedTracks: TrackGroup[] = [];
  const version = p.version || 1;

  if (p.tracks) {
    loadedTracks = JSON.parse(JSON.stringify(p.tracks));
    if (version < 2) loadedTracks.forEach((t) => { if (t.instrumentIdx >= 4) t.instrumentIdx += 1; });
    if (version < 3) {
      loadedTracks.forEach((t) => {
        const isVoice = t.patterns?.some((pt) => (pt.lyrics && pt.lyrics.length > 0) || (pt.activeSteps && pt.activeSteps.some((s: any) => s === 'P' || s === 'C')));
        if (isVoice) t.instrumentIdx = 10;
        else if (t.instrumentIdx === 8 && t.patterns.some((ptn) => ptn.activeSteps && ptn.activeSteps.some((s) => s === 'W' || s === 'w'))) {
          t.instrumentIdx = 9;
        }
      });
    }
    const normTrackTree = (list: any[]) => {
      list.forEach((t) => {
        if (typeof t.instrumentIdx === 'number' && t.instrumentIdx >= instrumentsConfig.length) t.instrumentIdx = instrumentsConfig.length - 1;
        if (t.vocalTransposeSteps !== undefined && t.vocalTransposeSteps !== null) t.vocalTransposeSteps = sanitizeVocalTransposeSteps(t.vocalTransposeSteps, 0);
        t.patterns?.forEach((ptn: any) => normalizePatternData(ptn, loadedMeasures));
        if (Array.isArray(t.subTracks)) normTrackTree(t.subTracks);
      });
    };
    normTrackTree(loadedTracks);
  } else if (p.circles) {
    const oldCircles = JSON.parse(JSON.stringify(p.circles));
    if (version < 2) oldCircles.forEach((c: any) => { if (c.instrumentIdx >= 4) c.instrumentIdx += 1; });
    if (version < 3) {
      oldCircles.forEach((c: any) => {
        const isVoice = (c.lyrics && c.lyrics.length > 0) || (c.activeSteps && c.activeSteps.some((s: any) => s === 'P' || s === 'C'));
        if (isVoice) c.instrumentIdx = 10;
        else if (c.instrumentIdx === 8 && c.activeSteps && c.activeSteps.some((s: any) => s === 'W' || s === 'w')) c.instrumentIdx = 9;
      });
    }
    oldCircles.forEach((c: any) => {
      if (c.instrumentIdx >= instrumentsConfig.length) c.instrumentIdx = instrumentsConfig.length - 1;
    });
    loadedTracks = migrateCirclesToTracks(oldCircles, loadedMeasures);
    loadedTracks.forEach((t) => t.patterns?.forEach((ptn) => normalizePatternData(ptn, loadedMeasures)));
  }

  p.tracks = loadedTracks;
  normalizePresetAcousticsOnLoad(p, { isAudioV2, isLutherieV3 });

  loadedTracks.forEach((t) => {
    if (t.volumeVal === undefined) {
      const rawVol = (t as any).volume;
      t.volumeVal = normalizeToFaderPosition(rawVol, isAudioV2);
    }

    if (t.measureVols && Array.isArray(t.measureVols)) {
      t.measureVols = t.measureVols.map((v: number) => normalizeToFaderPosition(v, isAudioV2));
      if (!hasActiveTrackAutomation(t, 'volume')) {
        t.measureVols = undefined; t.measureVolTransitions = undefined;
      } else if (t.measureVols.length !== loadedMeasures) {
        const cur = t.measureVols, last = cur[cur.length - 1] ?? (t.volumeVal ?? 75);
        t.measureVols = Array.from({ length: loadedMeasures }, (_, i) => cur[i] ?? last);
      }
    } else { t.measureVols = undefined; t.measureVolTransitions = undefined; }

    if (t.measurePans && Array.isArray(t.measurePans)) {
      if (!hasActiveTrackAutomation(t, 'pan')) {
        t.measurePans = undefined; t.measurePanTransitions = undefined;
      } else if (t.measurePans.length !== loadedMeasures) {
        const cur = t.measurePans, last = cur[cur.length - 1] ?? (t.panVal ?? 0);
        t.measurePans = Array.from({ length: loadedMeasures }, (_, i) => cur[i] ?? last);
      }
    } else { t.measurePans = undefined; t.measurePanTransitions = undefined; }

    if (t.measureReverbSends && Array.isArray(t.measureReverbSends)) {
      if (!hasActiveTrackAutomation(t, 'reverb')) {
        t.measureReverbSends = undefined; t.measureReverbTransitions = undefined;
      } else if (t.measureReverbSends.length !== loadedMeasures) {
        const cur = t.measureReverbSends, last = cur[cur.length - 1] ?? (t.reverbVal ?? 0);
        t.measureReverbSends = Array.from({ length: loadedMeasures }, (_, i) => cur[i] ?? last);
      }
    } else { t.measureReverbSends = undefined; t.measureReverbTransitions = undefined; }
  });

  const nonBusTracks = loadedTracks.filter((t) => !t.isBusFolder);
  if (nonBusTracks.length > 0 && nonBusTracks.every((t) => t.volumeVal <= 3)) {
    loadedTracks.forEach((t) => {
      t.volumeVal = 75;
      if (t.measureVols && Array.isArray(t.measureVols)) t.measureVols = t.measureVols.map(() => 75);
    });
  }

  loadedTracks.forEach((t) => {
    t.volumeVal = sanitizeFaderPosition(t.volumeVal);
    const rawPan = typeof t.panVal === 'number' && !isNaN(t.panVal) ? t.panVal : (typeof t.pan === 'number' ? (Math.abs(t.pan) <= 1 && t.pan !== 0 ? Math.round(t.pan * 100) : t.pan) : 0);
    t.panVal = rawPan; t.pan = rawPan;
    t.isMute = Boolean(t.isMute); t.isSolo = Boolean(t.isSolo);
    if (t.busId !== undefined && t.busId !== null) t.busId = String(t.busId);
    if (t.linkedToTrackId !== undefined && t.linkedToTrackId !== null) t.linkedToTrackId = String(t.linkedToTrackId);
    if (!t.fxSends) t.fxSends = { reverb: t.reverbVal ?? 0, distortion: 0 };
    const inst = instrumentsConfig[t.instrumentIdx];
    t.sectionPlayers = sanitizeSectionPlayers(t.sectionPlayers, inst?.id, inst?.type);
  });

  const linkSanitized = sanitizeTrackLinkingAndBuses(loadedTracks);
  const legacyPromoted = migrateLegacySlavePatternOverrides(linkSanitized, loadedMeasures);
  const sanitizedTracks = reconcileAllLinkedTracks(legacyPromoted).tracks;
  sanitizedTracks.filter((m) => m.isLinkMaster && !m.isBusFolder && !m.isLinkFolder).forEach((m) => {
    const slaves = sanitizedTracks.filter((s) => s.id !== m.id && isSlaveTrack(s, sanitizedTracks) && resolveMasterTrack(s.id, sanitizedTracks)?.id === m.id);
    slaves.forEach((s) => {
      if (m.balancoPresetId !== undefined) s.balancoPresetId = m.balancoPresetId;
      if (m.balancoAmount !== undefined) s.balancoAmount = m.balancoAmount;
      if (m.swingIntensity !== undefined) s.swingIntensity = m.swingIntensity;
    });
  });

  return ensureToadaBusAndVocalTracks(sanitizedTracks, { createMissing: false }).tracks;
}
