/**
 * vocalTransposeTestFixtures.ts
 * Fixtures de motifs et pistes vocales (anacrouse + corps + chute `+1T`) pour `vocalTransposeUnifiedModel1.test.ts`.
 */
import type { Pattern, TrackGroup } from '../../../types';

export function makeVocalTestPattern(overrides: Partial<Pattern> = {}): Pattern {
  const activeSteps = Array(16).fill(0);
  const notes = Array(16).fill('');
  const lyrics = Array(16).fill('');
  const preRollActiveSteps = Array(16).fill(0);
  const preRollNotes = Array(16).fill('');
  const preRollLyrics = Array(16).fill('');
  const tailActiveSteps = Array(4).fill(0);
  const tailNotes = Array(4).fill('');
  const tailLyrics = Array(4).fill('');

  preRollActiveSteps[14] = 'P';
  preRollNotes[14] = 'Bb3';
  preRollLyrics[14] = 'Ô-';
  activeSteps[0] = 'P';
  notes[0] = 'C4';
  lyrics[0] = 'lo-';
  activeSteps[4] = 'P';
  notes[4] = 'D4';
  lyrics[4] = 'a';
  tailActiveSteps[0] = 'P';
  tailNotes[0] = 'G4';
  tailLyrics[0] = 'ô';

  return {
    id: 101,
    name: 'Frase 1',
    steps: 16,
    activeSteps,
    notes,
    lyrics,
    preRollActiveSteps,
    preRollNotes,
    preRollLyrics,
    tailActiveSteps,
    tailNotes,
    tailLyrics,
    measureAssignments: [true, false, false, false],
    ...overrides,
  } as Pattern;
}

export function makeVoiceTestTracks(puxPat: Pattern, coroPat?: Pattern): TrackGroup[] {
  const list: TrackGroup[] = [
    {
      id: 10,
      instrumentIdx: 10,
      patterns: [puxPat],
      selectedPatternId: puxPat.id,
      isMute: false,
      isSolo: false,
      isHidden: false,
      volumeVal: 80,
      reverbVal: 0,
      tuning: 0,
    },
  ];
  if (coroPat) {
    list.push({
      id: 11,
      instrumentIdx: 11,
      patterns: [coroPat],
      selectedPatternId: coroPat.id,
      isMute: false,
      isSolo: false,
      isHidden: false,
      volumeVal: 80,
      reverbVal: 0,
      tuning: 0,
    });
  }
  return list;
}
