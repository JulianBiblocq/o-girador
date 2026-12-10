/**
 * Adaptateur SSOT pur sans dépendance React/DOM : convertit l'état du store Sequenciador
 * en modèle canonique `ScoreDocumentIR` (`divisions = 144`, soit `1 tick = 6 divisions`).
 */
import { instrumentsConfig } from '../../data';
import { tScoreSheet } from '../../i18n/scoreSheetTranslations';
import { sortTracksByRodaOrder } from '../../components/circle-sequencer/sortTracksByRodaOrder';
import { getTrackDisplayName } from '../../utils/colorHelpers';
import { getRodaMeasureGeometry, normalizeTimeSig } from '../../utils/rodaTimeSigCore';
import { applyScoreCompression } from './scoreCompression';
import {
  detectAlfaiaEquipmentForTrack,
  detectPalmasOnlyTimbal,
  resolvePercussionTrackMeasures,
} from './scorePercussionResolver';
import { resolveKeySignatureFromLabel } from './scorePitchHelper';
import { quantizeMeasureIntervals, type QuantizableInterval } from './scoreRhythmQuantizer';
import {
  SCORE_DIVISIONS,
  TICKS_TO_DIV,
  type ScoreAdapterOptions,
  type ScoreDocumentIR,
  type ScoreMeasure,
  type ScorePart,
  type ScoreStoreInput,
} from './scoreTypes';
import { resolveVocalTrackMeasures } from './scoreVocalResolver';

const ALFAIA_IDS = new Set(['marcante', 'meiao', 'repique', 'alfaia', 'alfaia_grave', 'alfaia_medio', 'alfaia_agudo']);

function isPlayableLeafTrack(track: any): boolean {
  if (!track || track.isBusFolder || track.isLinkFolder) return false;
  if (track.customName === 'Toada' && track.isBusFolder) return false;
  if (track.isToadaBus) return false;
  return track.instrumentIdx !== undefined;
}

function resolveMeasureSignalsList(input: ScoreStoreInput, totalMeasures: number): Array<{ id: string; name: string } | null> {
  const pool = [...(input.mestreSignals || []), ...(input.metadata?.rhythmSignals || [])];
  const byId = new Map<string, string>();
  for (const sig of pool) {
    if (sig?.id) byId.set(String(sig.id), sig.name || String(sig.id));
  }
  return Array.from({ length: totalMeasures }, (_, m) => {
    const id = input.measureSignals?.[m];
    if (!id) return null;
    return { id: String(id), name: byId.get(String(id)) || String(id) };
  });
}

function buildPartFingerprint(measures: ScoreMeasure[]): string {
  return measures
    .map((m) => m.events.map((e) => `${e.offsetDiv}:${e.durationDiv}:${e.displayStep || ''}:${e.svgNotehead}:${e.cue ? 1 : 0}`).join(','))
    .join('|');
}

function mergeAlfaiaUnisonParts(parts: ScorePart[], lang: 'fr' | 'pt'): ScorePart[] {
  const alfaiaParts = parts.filter((p) => ALFAIA_IDS.has(p.instId));
  if (alfaiaParts.length <= 1) return parts;

  const groups = new Map<string, ScorePart[]>();
  for (const p of alfaiaParts) {
    const fp = buildPartFingerprint(p.measures);
    const list = groups.get(fp) || [];
    list.push(p);
    groups.set(fp, list);
  }

  const replaced = new Map<string, ScorePart>();
  const skipIds = new Set<string>();
  for (const group of groups.values()) {
    if (group.length > 1) {
      const lead = group[0];
      const merged: ScorePart = {
        ...lead,
        displayName: tScoreSheet(lang, 'alfaiaUnisonLabel'),
        trackIds: group.flatMap((g) => g.trackIds),
      };
      replaced.set(lead.partId, merged);
      for (let i = 1; i < group.length; i++) skipIds.add(group[i].partId);
    }
  }

  return parts.filter((p) => !skipIds.has(p.partId)).map((p) => replaced.get(p.partId) || p);
}

export function buildScoreDocumentFromStore(
  input: ScoreStoreInput,
  options: ScoreAdapterOptions = {}
): ScoreDocumentIR {
  const lang = options.lang === 'fr' ? 'fr' : 'pt';
  const totalMeasures = Math.max(1, Number(input.totalMeasures) || 1);
  const defaultSig = normalizeTimeSig(input.timeSig || '4/4');
  const measureTimeSigs = Array.from({ length: totalMeasures }, (_, m) => normalizeTimeSig(input.measureTimeSigs?.[m] || defaultSig));
  const measureBpms = Array.from({ length: totalMeasures }, (_, m) => Number(input.measureBpms?.[m] || input.bpm || 90));
  const isLeftHanded = options.isLeftHanded ?? Boolean(input.isLeftHanded);
  const compressionMode = options.compressionMode ?? 'condensed';
  const alfaiaUnison = Boolean(options.alfaiaUnison);

  const vocalTransposeSteps = Number(input.vocalTransposeSteps ?? input.metadata?.vocalTransposeSteps ?? 0);
  const keyInfo = resolveKeySignatureFromLabel(input.metadata?.troupeKey, input.metadata?.sungKey, vocalTransposeSteps);
  const signals = resolveMeasureSignalsList(input, totalMeasures);
  const songSections = input.songSections || [];
  const songMarkers = input.songMarkers || [];

  const allTracks = input.tracks || [];
  const leafTracks = allTracks.filter(isPlayableLeafTrack);
  const voiceTracks = leafTracks.filter((t) => instrumentsConfig[t.instrumentIdx]?.type === 'voice');
  const percTracks = sortTracksByRodaOrder(
    leafTracks.filter((t) => instrumentsConfig[t.instrumentIdx]?.type !== 'voice'),
    input.rodaTrackOrder || []
  );
  const orderedTracks = [...voiceTracks, ...percTracks];

  const selectedSet = options.selectedTrackIds
    ? (options.selectedTrackIds instanceof Set ? options.selectedTrackIds : new Set(options.selectedTrackIds))
    : null;
  const activeTracks = selectedSet ? orderedTracks.filter((t) => selectedSet.has(t.id)) : orderedTracks;

  const rawParts: Array<{
    part: ScorePart;
    preRollIntervals: QuantizableInterval[];
    preRollSteps: number;
  }> = [];
  let nextVoiceChannel = 1;

  for (let i = 0; i < activeTracks.length; i++) {
    const track = activeTracks[i];
    const inst = instrumentsConfig[track.instrumentIdx] || instrumentsConfig[0];
    const instId = (inst?.id || 'marcante').toLowerCase();
    const isVoice = inst?.type === 'voice';
    const partId = `P${i + 1}`;
    const displayName = getTrackDisplayName(track, allTracks);

    if (isVoice) {
      const vRes = resolveVocalTrackMeasures({
        track,
        totalMeasures,
        measureTimeSigs,
        measureBpms,
        vocalTransposeSteps,
        metadata: input.metadata,
        keyFifths: keyInfo.fifths,
        keyMode: keyInfo.mode,
      });
      const midiChannel = nextVoiceChannel++;
      rawParts.push({
        part: {
          partId,
          trackId: track.id,
          trackIds: [track.id],
          instId,
          displayName,
          isVoice: true,
          isRhythmOnlyVocal: vRes.isRhythmOnlyVocal,
          clef: vRes.isRhythmOnlyVocal ? 'percussion' : 'treble',
          staffLines: vRes.isRhythmOnlyVocal ? 1 : 5,
          stemDirection: vRes.isRhythmOnlyVocal ? 'up' : 'auto',
          midiChannel,
          midiProgram: 1,
          midiVolume: vRes.isRhythmOnlyVocal ? 0 : 85,
          measures: vRes.measures,
        },
        preRollIntervals: vRes.preRollIntervals,
        preRollSteps: vRes.preRollSteps,
      });
    } else {
      const isPalmasFallback = detectPalmasOnlyTimbal(track, allTracks, totalMeasures, instId);
      const alfaiaEquipment = detectAlfaiaEquipmentForTrack(track, allTracks, instId);
      const pRes = resolvePercussionTrackMeasures({
        track,
        allTracks,
        instId,
        totalMeasures,
        measureTimeSigs,
        measureBpms,
        isLeftHanded,
        isPalmasFallback,
      });
      const staffLines: 1 | 5 = instId === 'timbal' && !isPalmasFallback ? 5 : 1;
      const stemDirection = pRes.measures[0]?.events[0]?.stemDirection ?? 'down';
      rawParts.push({
        part: {
          partId,
          trackId: track.id,
          trackIds: [track.id],
          instId,
          displayName: isPalmasFallback ? tScoreSheet(lang, 'palmasStaffLabel') : displayName,
          isVoice: false,
          isPalmasFallback,
          clef: 'percussion',
          staffLines,
          stemDirection,
          alfaiaEquipment,
          midiChannel: 10,
          midiProgram: 1,
          midiVolume: 0,
          measures: pRes.measures,
        },
        preRollIntervals: pRes.preRollIntervals,
        preRollSteps: pRes.preRollSteps,
      });
    }
  }

  // Alignement d'une Mesure 0 implicite (Anacrouse) sur toutes les portées cochées si au moins 1 pré-roll précède M1
  const pickupParts = rawParts.filter((r) => r.preRollIntervals.length > 0);
  const hasPickup = pickupParts.length > 0;
  if (hasPickup) {
    const geom0 = getRodaMeasureGeometry(measureTimeSigs[0] || defaultSig);
    const fullM0Cap = geom0.maxTicks * TICKS_TO_DIV;
    const minStart = Math.min(...pickupParts.flatMap((r) => r.preRollIntervals.map((iv) => iv.startDiv)));
    const alignedStart = Math.floor(minStart / SCORE_DIVISIONS) * SCORE_DIVISIONS;
    const pickupCap = Math.max(SCORE_DIVISIONS, fullM0Cap - alignedStart);

    for (const r of rawParts) {
      const shifted = r.preRollIntervals
        .map((iv) => ({ ...iv, startDiv: iv.startDiv - alignedStart, endDiv: iv.endDiv - alignedStart }))
        .filter((iv) => iv.endDiv > 0 && iv.startDiv < pickupCap);
      const pickupEvents = quantizeMeasureIntervals(shifted, pickupCap, [], r.part.stemDirection);
      const pickupMeasure: ScoreMeasure = {
        measureIndex: -1,
        measureNumber: 0,
        isPickup: true,
        timeSig: geom0.timeSig,
        capacityDiv: pickupCap,
        bpm: measureBpms[0],
        keyFifths: r.part.isVoice && !r.part.isRhythmOnlyVocal ? keyInfo.fifths : undefined,
        keyMode: r.part.isVoice && !r.part.isRhythmOnlyVocal ? keyInfo.mode : undefined,
        events: pickupEvents,
      };
      r.part.measures = [pickupMeasure, ...r.part.measures];
    }
  }

  // Annotation structurelle (sections, marqueurs, signaux) sur les mesures M1..MN
  for (const r of rawParts) {
    for (const m of r.part.measures) {
      if (m.isPickup) continue;
      const idx = m.measureIndex;
      const sec = songSections.find((s) => s.startMeasure === idx);
      const mk = songMarkers.find((mkItem) => mkItem.measure === idx);
      const sig = signals[idx];
      if (sec?.name) m.sectionLabel = sec.name.trim();
      if (mk?.name) m.markerLabel = mk.name.replace(/\s+/g, ' ').trim();
      if (sig?.name) m.signalLabel = sig.name;
    }
  }

  let parts = rawParts.map((r) => r.part);
  if (alfaiaUnison) parts = mergeAlfaiaUnisonParts(parts, lang);

  const rawDoc: ScoreDocumentIR = {
    title: input.metadata?.toada?.trim() || tScoreSheet(lang, 'defaultScoreTitle'),
    nacao: input.metadata?.nacao?.trim() || undefined,
    compositor: input.metadata?.compositor?.trim() || undefined,
    ritmo: input.metadata?.ritmo?.trim() || undefined,
    bpm: Number(input.bpm || 90),
    divisions: SCORE_DIVISIONS,
    keyFifths: keyInfo.fifths,
    keyMode: keyInfo.mode,
    keyLabel: keyInfo.label,
    isLeftHanded,
    hasPickup,
    totalMeasures,
    compressionMode,
    parts,
    songSections,
    songMarkers,
    measureTimeSigs,
    measureBpms,
    measureSignals: signals,
    preRollSettings: input.metadata?.preRollSettings,
    isLoopRegionActive: Boolean(input.isLoopRegionActive),
    loopStartMeasure: input.loopStartMeasure ?? null,
    loopEndMeasure: input.loopEndMeasure ?? null,
    loopMode: input.loopMode,
  };

  return applyScoreCompression(rawDoc);
}
