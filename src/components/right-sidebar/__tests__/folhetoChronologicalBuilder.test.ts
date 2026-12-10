// @ts-ignore
import { describe, expect, it } from 'vitest';
import {
  buildChronologicalFolheto,
  buildContinuousPatternPhrase,
  matchFolhetoLineForMeasure,
} from '../../../utils/vocalFolhetoBuilder';
import { makeToadaTracksFixture } from '../../circle-sequencer/__tests__/rodaToadaTestHelpers';

function makeVocalPattern(params: {
  id: number;
  steps?: number;
  preRoll?: Array<[number, string]>;
  main: Array<[number, string]>;
  tail?: Array<[number, string]>;
  measures: boolean[];
}) {
  const steps = params.steps ?? 16;
  const activeSteps = Array(steps).fill(0);
  const lyrics = Array(steps).fill('');
  const notes = Array(steps).fill('');
  for (const [idx, syl] of params.main) {
    activeSteps[idx] = 'P';
    lyrics[idx] = syl;
    notes[idx] = 'A3';
  }
  const preRollActiveSteps = Array(16).fill(0);
  const preRollLyrics = Array(16).fill('');
  const preRollNotes = Array(16).fill('');
  for (const [idx, syl] of params.preRoll ?? []) {
    preRollActiveSteps[idx] = 'P';
    preRollLyrics[idx] = syl;
    preRollNotes[idx] = 'G3';
  }
  const tailActiveSteps = Array(4).fill(0);
  const tailLyrics = Array(4).fill('');
  const tailNotes = Array(4).fill('');
  for (const [idx, syl] of params.tail ?? []) {
    tailActiveSteps[idx] = 'P';
    tailLyrics[idx] = syl;
    tailNotes[idx] = 'G3';
  }
  return {
    id: params.id,
    name: `Pat-${params.id}`,
    steps,
    timeSignature: '4/4',
    cantadorPatternId: `c-${params.id}`,
    activeSteps,
    lyrics,
    notes,
    preRollActiveSteps,
    preRollLyrics,
    preRollNotes,
    tailActiveSteps,
    tailLyrics,
    tailNotes,
    measureAssignments: params.measures,
  };
}

describe('Lot 3-ter — Folheto Cordel Chronologique (Phrases Continues & Regroupement ×K)', () => {
  it('reconstruit des phrases naturelles continues sans syllabes éclatées (anacrouse + corps + chute +1T)', () => {
    const patLuanda = makeVocalPattern({
      id: 801,
      steps: 32,
      preRoll: [[10, 'Ne-'], [12, 'gro'], [14, 'vem'], [15, 'de']],
      main: [
        [0, 'Lu-'], [1, 'an-'], [2, 'da,'],
        [4, 'tra-'], [6, 'zen-'], [8, "do'o"],
        [10, 'ba-'], [12, 'que'],
        [16, 'vi-'], [18, 'ra-'], [20, 'do'],
        [24, 'Na-'], [26, '───'], [28, 'ção'],
      ],
      measures: [true, true],
    });
    expect(buildContinuousPatternPhrase(patLuanda as any, 16)).toBe(
      "Negro vem de Luanda, trazendo'o baque virado Nação"
    );

    const patTambor = makeVocalPattern({
      id: 802,
      steps: 32,
      main: [
        [0, 'A'], [2, 'ma-'], [4, 'ra-'], [6, 'cá'], [8, "e'o"],
        [10, 'tam-'], [12, 'bor'], [13, '───'], [16, '───'], [24, '───'],
      ],
      measures: [true, true],
    });
    expect(buildContinuousPatternPhrase(patTambor as any, 16)).toBe("A maracá e'o tambor");
  });

  it('regroupe un couple Appel/Réponse consécutif [Puxador, Coro] ×2 tout en conservant la correspondance exacte mesure -> strophe active', () => {
    // 12 mesures :
    // M0-M1 Puxador A, M2-M3 Coro A, M4-M5 Puxador A, M6-M7 Coro A (couple ×2)
    // M8-M9 Puxador B ("A maracá e'o tambor"), M10-M11 Coro B ("A maracá e'o tambor")
    const assign = (idxs: number[]) => Array.from({ length: 12 }, (_, m) => idxs.includes(m));

    const puxA = makeVocalPattern({
      id: 901,
      steps: 32,
      preRoll: [[12, 'Lu-']],
      main: [[0, 'an-'], [2, 'da']],
      measures: assign([0, 1, 4, 5]),
    });
    const coroA = makeVocalPattern({
      id: 902,
      steps: 32,
      preRoll: [[12, 'Lu-']],
      main: [[0, 'an-'], [2, 'da']],
      measures: assign([2, 3, 6, 7]),
    });
    const puxB = makeVocalPattern({
      id: 903,
      steps: 32,
      main: [[0, 'A'], [2, 'ma-'], [4, 'ra-'], [6, 'cá'], [8, "e'o"], [10, 'tam-'], [12, 'bor']],
      measures: assign([8, 9]),
    });
    const coroB = makeVocalPattern({
      id: 904,
      steps: 32,
      main: [[0, 'A'], [2, 'ma-'], [4, 'ra-'], [6, 'cá'], [8, "e'o"], [10, 'tam-'], [12, 'bor']],
      measures: assign([10, 11]),
    });

    const { pux, coro } = makeToadaTracksFixture([puxA, puxB], [coroA, coroB]);
    const groups = buildChronologicalFolheto({ tracks: [pux, coro], totalMeasures: 12, timeSig: '4/4' });

    // 3 groupes : [Pux A, Coro A] ×2, puis Pux B ×1, puis Coro B ×1
    expect(groups.length).toBe(3);
    expect(groups[0].repeatCount).toBe(2);
    expect(groups[0].lines.length).toBe(2);
    expect(groups[0].lines[0].role).toBe('puxador');
    expect(groups[0].lines[0].text).toBe('Luanda');
    expect(groups[0].lines[0].measures).toEqual([0, 1, 4, 5]);
    expect(groups[0].lines[1].role).toBe('coro');
    expect(groups[0].lines[1].text).toBe('Luanda');
    expect(groups[0].lines[1].measures).toEqual([2, 3, 6, 7]);

    expect(groups[1].repeatCount).toBe(1);
    expect(groups[1].lines[0].text).toBe("A maracá e'o tambor");
    expect(groups[1].lines[0].measures).toEqual([8, 9]);

    expect(groups[2].repeatCount).toBe(1);
    expect(groups[2].lines[0].role).toBe('coro');
    expect(groups[2].lines[0].measures).toEqual([10, 11]);

    // Correspondance exacte mesure -> strophe active sur toutes les répétitions
    expect(matchFolhetoLineForMeasure(groups, 0, 'puxador', 901)?.id).toBe(groups[0].lines[0].id);
    expect(matchFolhetoLineForMeasure(groups, 5, 'puxador', 901)?.id).toBe(groups[0].lines[0].id);
    expect(matchFolhetoLineForMeasure(groups, 2, 'coro', 902)?.id).toBe(groups[0].lines[1].id);
    expect(matchFolhetoLineForMeasure(groups, 7, 'coro', 902)?.id).toBe(groups[0].lines[1].id);
    expect(matchFolhetoLineForMeasure(groups, 9, 'puxador', 903)?.id).toBe(groups[1].lines[0].id);
    expect(matchFolhetoLineForMeasure(groups, 11, 'coro', 904)?.id).toBe(groups[2].lines[0].id);
  });
});
