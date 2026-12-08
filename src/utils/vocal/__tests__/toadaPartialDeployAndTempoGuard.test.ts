/**
 * toadaPartialDeployAndTempoGuard.test.ts
 * Tests unitaires Lot 9c (Chantiers 2 & 3) :
 * - Déroulé partiel depuis un slot intermédiaire k avec cohabitation Puxador + Coro.
 * - Préservation des phrases avant targetMeasureIdx et après la plage déroulée.
 * - Désambiguïsation des refrains répétés par contexte de la mesure précédente.
 * - Arrêt automatique devant une frontière de tempo > 30 % (55 -> 110 BPM et 110 -> 55 BPM).
 * - Pose manuelle hors tempo sans auto-ouverture du prompt + non-duplication lasso bus Toada + enfants.
 */
import assert from 'node:assert/strict';
import { deployToadaCycleFromSlot, resolveToadaCandidatesForPlacement } from '../../toadaArrangement';
import { evaluateVocalTempoCompatibility } from '../vocalTempoCompatibility';
import { copyTimelineSelectionState } from '../../../stores/helpers/timelineClipboardCopyCutHelper';
import { pasteTimelineClipboardState } from '../../../stores/helpers/timelineClipboardPasteHelper';
import { duplicateSelectedCellsState } from '../../../stores/helpers/timelineCellDuplicateHelper';
import type { ToadaConductorSlot } from '../../../types/store.types';

function makePat(id: number, name: string, assigned: boolean[], sampleBpm?: number) {
  return {
    id, name, steps: 16, activeSteps: Array(16).fill(0), lyrics: Array(16).fill(''), notes: Array(16).fill(''),
    measureAssignments: [...assigned],
    ...(sampleBpm ? { vocalMode: 'micro' as const, vocalBaseBpm: sampleBpm, vocalClip: { baseBpm: sampleBpm, sampleBpm, recordedBpm: sampleBpm, trimStartSec: 0, trimEndSec: 2, nudgeMs: 0, anacrusisBeats: 0 } } : {}),
  };
}

function makeBaseState(totalMeasures: number, bpm: number, measureBpms: number[], slots: ToadaConductorSlot[], puxAssigns: Record<number, boolean[]>, coroAssigns: Record<number, boolean[]>) {
  return {
    bpm, timeSig: '4/4', totalMeasures, measureBpms,
    measureTimeSigs: Array(totalMeasures).fill('4/4'), measureVols: Array(totalMeasures).fill(100),
    measureBpmTransitions: Array(totalMeasures).fill('immediate'), measureVolTransitions: Array(totalMeasures).fill('immediate'),
    measureSignals: Array(totalMeasures).fill(null), tracksVersion: 1, toadaConductorSlots: slots,
    tracks: [
      { id: 900, instrumentIdx: 12, isBusFolder: true, customName: 'Toada', patterns: [], isMute: false, isSolo: false, isHidden: false, volumeVal: 75, selectedPatternId: -1 },
      { id: 10, instrumentIdx: 10, busId: '900', isMute: false, isSolo: false, isHidden: false, volumeVal: 80, selectedPatternId: 101,
        patterns: [
          makePat(101, 'Intro', puxAssigns[101] || Array(totalMeasures).fill(false), 55),
          makePat(102, 'Refrain', puxAssigns[102] || Array(totalMeasures).fill(false), 55),
          makePat(103, 'Couplet 2', puxAssigns[103] || Array(totalMeasures).fill(false), 55),
        ] },
      { id: 11, instrumentIdx: 11, busId: '900', isMute: false, isSolo: false, isHidden: false, volumeVal: 80, selectedPatternId: 201,
        patterns: [
          makePat(201, 'Coro Refrain', coroAssigns[201] || Array(totalMeasures).fill(false), 55),
          makePat(202, 'Coro Fin', coroAssigns[202] || Array(totalMeasures).fill(false), 55),
        ] },
    ],
  };
}

// 1. Déroulé partiel depuis slot k=1 (cohabitation Puxador 102 + Coro 201) + préservation avant/après
const slotsRepeated: ToadaConductorSlot[] = [
  { puxadorPatternId: 101, measuresCount: 1, advanceMeasures: 1 },
  { puxadorPatternId: 102, coroPatternId: 201, measuresCount: 1, advanceMeasures: 1 },
  { isSilenceSlot: true, measuresCount: 1, advanceMeasures: 1 },
  { puxadorPatternId: 103, measuresCount: 1, advanceMeasures: 1 },
  { puxadorPatternId: 102, coroPatternId: 201, measuresCount: 1, advanceMeasures: 1 },
  { coroPatternId: 202, measuresCount: 1, advanceMeasures: 1 },
];
const statePartial = makeBaseState(8, 55, Array(8).fill(55), slotsRepeated,
  { 101: [true, false, false, false, false, false, true, false] },
  { 202: [false, false, false, false, false, false, false, true] }
);
const partialRes = deployToadaCycleFromSlot(statePartial, 1, 2);
assert.equal(partialRes.deployedSlotsCount, 5);
assert.equal(partialRes.deployedMeasures, 5);
assert.equal(partialRes.stoppedAtTempoBoundary, false);
const puxAfter = partialRes.statePatch.tracks.find((t: any) => t.id === 10);
const coroAfter = partialRes.statePatch.tracks.find((t: any) => t.id === 11);
assert.equal(puxAfter.patterns.find((p: any) => p.id === 101).measureAssignments[0], true, 'Avant targetM préservé');
assert.equal(puxAfter.patterns.find((p: any) => p.id === 102).measureAssignments[2], true, 'Slot k=1 posé en M3');
assert.equal(coroAfter.patterns.find((p: any) => p.id === 201).measureAssignments[2], true, 'Contre-rôle Coro cohabitant posé en M3');
assert.equal(puxAfter.patterns.find((p: any) => p.id === 102).measureAssignments[3], false, 'Silence slot k=2 en M4');
assert.equal(puxAfter.patterns.find((p: any) => p.id === 103).measureAssignments[4], true, 'Slot k=3 posé en M5');
assert.equal(puxAfter.patterns.find((p: any) => p.id === 102).measureAssignments[5], true, 'Slot k=4 posé en M6');
assert.equal(coroAfter.patterns.find((p: any) => p.id === 202).measureAssignments[6], true, 'Slot k=5 posé en M7');
assert.equal(coroAfter.patterns.find((p: any) => p.id === 202).measureAssignments[7], true, 'Phrase après la plage déroulée intacte en M8');

// 2. Désambiguïsation de refrains répétés (k=1 précédé de 101 vs k=4 précédé de 103)
const stateAmbiguous = makeBaseState(10, 55, Array(10).fill(55), slotsRepeated,
  {
    103: [false, false, true, false, false, false, false, false, false, false],
    102: [false, false, false, true, false, false, false, false, false, false],
  },
  {}
);
const candFromToada = resolveToadaCandidatesForPlacement(stateAmbiguous, 900, 102, 3);
assert.ok(candFromToada && candFromToada.candidates.length === 2, 'Les 2 occurrences du refrain doivent être proposées depuis le bus Toada');
assert.equal(candFromToada.selectedSlotIdx, 4, 'Doit pré-sélectionner slot #5 (k=4) car M3 porte 103');

// 3. Arrêt automatique devant une frontière de tempo incompatible (> 30 %) : 55 -> 110 BPM et 110 -> 55 BPM
const bpmsOpanije = [55, 55, 55, 110, 110, 110, 110, 110];
const stateOpanije = makeBaseState(8, 55, bpmsOpanije, slotsRepeated, {}, {});
const stopRes = deployToadaCycleFromSlot(stateOpanije, 0, 0);
assert.equal(stopRes.stoppedAtTempoBoundary, true);
assert.equal(stopRes.stoppedMeasureIdx, 3);
assert.equal(stopRes.deployedSlotsCount, 3, 'Slots 0, 1, 2 (M1..M3 à 55 BPM) déroulés, arrêt avant slot 3 en M4 à 110 BPM');

const patFast = makePat(301, 'Fast', [true], 110);
assert.equal(evaluateVocalTempoCompatibility(patFast, 55).isIncompatible, true, '110 -> 55 BPM incompatible');
assert.equal(evaluateVocalTempoCompatibility(patFast, 80).isIncompatible, false, '110 -> 80 BPM (27.3 %) compatible');
assert.equal(evaluateVocalTempoCompatibility(makePat(302, 'Synth', [true]), 140).isIncompatible, false, 'Synthétique sans BPM vocal toléré');

// Pose manuelle sur mesure déjà hors tempo => ne déclenche pas automatiquement ToadaQuickDeployPrompt
const stateOutOfTempo = makeBaseState(8, 110, Array(8).fill(110), slotsRepeated, { 101: [true] }, {});
assert.equal(resolveToadaCandidatesForPlacement(stateOutOfTempo, 10, 101, 0), null);

// 4. Non-duplication copier/coller/dupliquer quand bus Toada + Puxador/Coro sont sélectionnés ensemble au lasso
const hybridCells = [
  { trackId: 900, mIdx: 2 },
  { trackId: 10, mIdx: 2 },
  { trackId: 11, mIdx: 2 },
];
const copied = copyTimelineSelectionState({
  selectedTimelineCells: hybridCells,
  activeTimelineCell: { trackId: 900, measureIdx: 2 },
  tracks: partialRes.statePatch.tracks,
});
assert.ok(copied && copied.timelineClipboard.entries.length === 1, 'Bus Toada sélectionné + enfants ne doit copier qu une entrée bus');
const pasted = pasteTimelineClipboardState(
  { tracks: partialRes.statePatch.tracks, activeTimelineCell: { trackId: 900, measureIdx: 6 }, selectedTimelineCells: [], tracksVersion: 1, totalMeasures: 8 },
  copied.timelineClipboard,
  6
);
const pastedPux = pasted.tracks.find((t: any) => t.id === 10);
assert.equal(pastedPux.patterns.length, 3, 'Aucun motif cloné en double');
const dupRes = duplicateSelectedCellsState(
  { ...statePartial, tracks: partialRes.statePatch.tracks, selectedTimelineCells: hybridCells, activeTimelineCell: { trackId: 900, measureIdx: 2 } },
  hybridCells
);
assert.equal(dupRes.tracks.find((t: any) => t.id === 10).patterns.find((p: any) => p.id === 102).measureAssignments[3], true);
assert.equal(dupRes.tracks.find((t: any) => t.id === 11).patterns.find((p: any) => p.id === 201).measureAssignments[3], true);

console.log('toadaPartialDeployAndTempoGuard.test.ts: ALL ASSERTIONS PASSED');
