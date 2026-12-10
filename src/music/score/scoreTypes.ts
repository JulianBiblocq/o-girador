/**
 * Modèle canonique intermédiaire (IR) pour la gravure solfégique A4 et l'export MusicXML 4.0.
 * 1 noire = 144 divisions ; 1 tick Sequenciador (1/96 de ronde = 1/24 de noire) = 6 divisions.
 */
import type { AlfaiaSecondaryStickType, PreRollSettings, RhythmSignal, SongMarker, SongSection, TimeSignature } from '../../types';

export const SCORE_DIVISIONS = 144;
export const TICKS_TO_DIV = 6;
export const DRY_STROKE_MAX_DIV = 144;

export type ScoreClef = 'treble' | 'percussion';
export type ScoreStaffLines = 1 | 5;
export type ScoreCompressionMode = 'condensed' | 'unfolded';
export type ScoreMeasuresPerLine = 'auto' | 1 | 2 | 3 | 4;

export interface ScoreSvgRenderOptions {
  lang: 'fr' | 'pt';
  showBula: boolean;
  measuresPerLine?: ScoreMeasuresPerLine;
}

export interface ScoreMusicXmlOptions {
  measuresPerLine?: ScoreMeasuresPerLine;
}

export type ScoreNoteheadType =
  | 'normal'
  | 'x'
  | 'circle-x'
  | 'slash'
  | 'slashed'
  | 'triangle'
  | 'inverted triangle'
  | 'diamond'
  | 'arrow-left'
  | 'arrow-right';

export type ScoreXmlNoteheadType =
  | 'normal'
  | 'x'
  | 'circle-x'
  | 'slash'
  | 'slashed'
  | 'triangle'
  | 'inverted triangle'
  | 'diamond';

export type ScoreRhythmicType =
  | 'whole'
  | 'half'
  | 'quarter'
  | 'eighth'
  | '16th'
  | '32nd';

export interface ScorePitch {
  step: 'C' | 'D' | 'E' | 'F' | 'G' | 'A' | 'B';
  alter: number;
  octave: number;
  accidental?: 'sharp' | 'flat' | 'natural';
}

export interface ScoreStrokeSpec {
  rawSymbol: string;
  visualSymbol: string;
  instId: string;
  displayStep: 'C' | 'D' | 'E' | 'F' | 'G' | 'A' | 'B';
  displayOctave: number;
  svgNotehead: ScoreNoteheadType;
  svgFilled: boolean;
  xmlDisplayStep: 'C' | 'D' | 'E' | 'F' | 'G' | 'A' | 'B';
  xmlDisplayOctave: number;
  xmlNotehead: ScoreXmlNoteheadType;
  xmlFilled: boolean;
  cue: boolean;
  accent: boolean;
  stemDirection: 'up' | 'down' | 'auto';
  tremolo?: 3;
  graceSlash?: boolean;
  timbalHand?: '□' | '•';
  maxDurationDiv?: number;
}

export interface ScoreLyricEvent {
  text: string;
  syllabic: 'single' | 'begin' | 'middle' | 'end';
  extend?: boolean;
}

export interface ScoreNoteEvent {
  id: string;
  isRest: boolean;
  isGrace?: boolean;
  graceSlash?: boolean;
  offsetDiv: number;
  durationDiv: number;
  rhythmicType: ScoreRhythmicType;
  dots: 0 | 1 | 2;
  tuplet?: {
    actualNotes: number;
    normalNotes: number;
    start?: boolean;
    stop?: boolean;
  };
  pitch?: ScorePitch;
  displayStep?: 'C' | 'D' | 'E' | 'F' | 'G' | 'A' | 'B';
  displayOctave?: number;
  svgNotehead: ScoreNoteheadType;
  svgFilled: boolean;
  xmlDisplayStep?: 'C' | 'D' | 'E' | 'F' | 'G' | 'A' | 'B';
  xmlDisplayOctave?: number;
  xmlNotehead: ScoreXmlNoteheadType;
  xmlFilled: boolean;
  cue: boolean;
  accent: boolean;
  stemDirection: 'up' | 'down' | 'auto';
  tremolo?: 3;
  tieStart?: boolean;
  tieStop?: boolean;
  slurStart?: boolean;
  slurStop?: boolean;
  wedge?: 'crescendo' | 'diminuendo' | 'stop';
  lyric?: ScoreLyricEvent;
  timbalHand?: '□' | '•';
  instrumentTupleKey?: string;
}

export interface ScoreMeasureRepeatMark {
  slashes: 1 | 2;
  kind: 'single' | 'start' | 'stop';
}

export interface ScoreMeasureBarlines {
  repeatStart?: boolean;
  repeatEndCount?: number;
  voltaStart?: string;
  voltaStop?: string;
  voltaDiscontinue?: boolean;
}

export interface ScoreMeasure {
  measureIndex: number;
  measureNumber: number;
  isPickup: boolean;
  timeSig: TimeSignature;
  capacityDiv: number;
  bpm?: number;
  keyFifths?: number;
  keyMode?: 'major' | 'minor';
  sectionLabel?: string;
  markerLabel?: string;
  signalLabel?: string;
  events: ScoreNoteEvent[];
  repeatMark?: ScoreMeasureRepeatMark;
  barlines?: ScoreMeasureBarlines;
}

export interface ScorePart {
  partId: string;
  trackId: number;
  trackIds: number[];
  instId: string;
  displayName: string;
  isVoice: boolean;
  isRhythmOnlyVocal?: boolean;
  isPalmasFallback?: boolean;
  clef: ScoreClef;
  staffLines: ScoreStaffLines;
  stemDirection: 'up' | 'down' | 'auto';
  alfaiaEquipment?: AlfaiaSecondaryStickType;
  midiChannel: number;
  midiProgram: number;
  midiVolume: number;
  measures: ScoreMeasure[];
}

export interface ScoreDocumentIR {
  title: string;
  nacao?: string;
  compositor?: string;
  ritmo?: string;
  bpm: number;
  divisions: number;
  keyFifths: number;
  keyMode: 'major' | 'minor';
  keyLabel: string;
  isLeftHanded: boolean;
  hasPickup: boolean;
  totalMeasures: number;
  compressionMode: ScoreCompressionMode;
  parts: ScorePart[];
  songSections: SongSection[];
  songMarkers: SongMarker[];
  measureTimeSigs: TimeSignature[];
  measureBpms: number[];
  measureSignals: Array<{ id: string; name: string } | null>;
  preRollSettings?: PreRollSettings;
  isLoopRegionActive: boolean;
  loopStartMeasure: number | null;
  loopEndMeasure: number | null;
  loopMode?: 'infinite' | number;
}

export interface ScoreAdapterOptions {
  selectedTrackIds?: Set<number> | number[];
  compressionMode?: ScoreCompressionMode;
  alfaiaUnison?: boolean;
  isLeftHanded?: boolean;
  lang?: 'fr' | 'pt';
}

export interface ScoreStoreInput {
  tracks: any[];
  totalMeasures: number;
  bpm: number;
  timeSig: TimeSignature;
  measureTimeSigs?: TimeSignature[];
  measureBpms?: number[];
  songSections?: SongSection[];
  songMarkers?: SongMarker[];
  measureSignals?: (string | null)[];
  mestreSignals?: RhythmSignal[];
  metadata?: Record<string, any>;
  rodaTrackOrder?: number[];
  vocalTransposeSteps?: number;
  isLeftHanded?: boolean;
  isLoopRegionActive?: boolean;
  loopStartMeasure?: number | null;
  loopEndMeasure?: number | null;
  loopMode?: 'infinite' | number;
}
