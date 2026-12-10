
export type StepSculptValue = number | [number, number];

export interface SequencerVocalStepData {
  stepIndex: number;
  active: boolean;
  note: string;
  midiNumber: number | null;
  syllable?: string;
  syllableAttack?: boolean;
  isTie?: boolean;
  isMelisma?: boolean;
  velocity?: number;
  decay?: number;
  microtiming?: number;
}

export interface PatternVariation {
  id: string;
  name: string;
  steps: (string | number | [string, string])[];
  probability: number;
  volumes?: StepSculptValue[];
  decays?: StepSculptValue[];
  microtimings?: StepSculptValue[];
  beatResolutions?: number[];
  playFirstTimeOnly?: boolean;
}

export interface VocalSyllableAnchor {
  stepIndex: number;
  isAnacrusis?: boolean;
  audioStartSec: number;
  pCenterSec: number;
  consonantHeadRatio: number;
}

export interface VocalClipMeta {
  id?: string | number;
  name?: string;
  patternId?: number;
  sampleBpm?: number;
  recordedBpm?: number;
  baseBpm: number;
  trimStartSec: number;
  trimEndSec: number;
  t1OffsetSec?: number;
  hasTailBeat?: boolean;
  nudgeMs: number;
  anacrusisBeats: number;
  anacrusisSec?: number;
  startOffsetSec?: number;
  variantKeys?: string[];
  speedVariants?: Record<string, string>;
  packTranspositionSemitones?: number;
  vocalSyllableAnchors?: VocalSyllableAnchor[];
  offsetStart?: number;
  startTimeDelay?: number;
  bpmSync?: boolean;
  offsetEnd?: number;
  updatedAt?: number;
}

export interface Pattern {
  id: number;
  name: string;
  steps: number;
  length?: number;
  timeSignature?: string;
  activeSteps: (string | number | [string, string])[];
  lyrics: string[];
  notes: string[];
  measureAssignments: boolean[];
  measureAllowVariations?: boolean[];
  volumes?: StepSculptValue[];
  decays?: StepSculptValue[];
  microtimings?: StepSculptValue[];
  vocalMode?: 'synth' | 'micro' | 'audio' | 'recorded';
  vocalLatency?: number;
  vocalBaseBpm?: number;
  vocalBpmSync?: boolean;
  vocalAudioData?: string;
  vocalAudioUrl?: string;
  cantadorPatternId?: string;
  vocalNudge?: number;
  vocalTrimStart?: number;
  vocalClip?: VocalClipMeta;
  vocalSyllableAnchors?: VocalSyllableAnchor[];
  hasVocalAudio?: boolean;
  ignoreMelodyPitch?: boolean;
  hasTailBeat?: boolean;
  vocalTransposeSteps?: number;
  packTranspositionSemitones?: number;
  sungKey?: string;
  troupeKey?: string;
  beatResolutions?: number[];
  swingIntensity?: number;
  balancoPresetId?: string;
  balancoAmount?: number;
  variations?: PatternVariation[];
  preRollActiveSteps?: (string | number | [string, string])[];
  preRollLyrics?: string[];
  preRollNotes?: string[];
  preRollVolumes?: StepSculptValue[];
  preRollDecays?: StepSculptValue[];
  preRollMicrotimings?: StepSculptValue[];
  tailActiveSteps?: (string | number | [string, string])[];
  tailLyrics?: string[];
  tailNotes?: string[];
  hasAnacrusis?: boolean;
  assignedLyricsText?: string;
  vocalVariantKeys?: string[];
}

export interface SavedPattern {
  id: string;
  instrumentId: string;
  name: string;
  folder: string;
  steps: (string | number | [string, string])[];
  variations: PatternVariation[];
  volumes?: StepSculptValue[];
  decays?: StepSculptValue[];
  microtimings?: StepSculptValue[];
  balancoPresetId?: string;
  balancoAmount?: number;
  createdAt: number;
}

export type CatalogVisibility = 'admin_global' | 'mestre_group' | 'private' | 'specific_user' | 'public';

export interface CloudPattern extends SavedPattern {
  ownerId: string;
  visibility: CatalogVisibility;
  mestreId?: string;
  audioUrl?: string | null;
}
