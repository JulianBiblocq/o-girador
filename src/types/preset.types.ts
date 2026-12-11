
import type { TimeSignature, AlfaiaEquipmentMetadata } from './common.types';
import type { TrackGroup, SongSection, SongMarker, MasterFX, ToadaConductorSlot } from './store.types';
import type { CordelOptions } from '../utils/cordelEffect';
import type { GlobalAutomationBypass } from '../utils/automationBypassHelper';

export type SwingMode = 'maracatu' | 'custom' | 'off';

export interface GlobalSwing {
  mode: SwingMode;
  customOffsets: [number, number, number, number]; // e.g. [0, 8, -29, -58]
  swingIntensity?: number; // 0 to 100
}

export interface PreRollSettings {
  enabled: boolean;                      // Précompte actif en session
  measuresCount: 1 | 2;                  // 1 ou 2 mesures de précompte
  startSignalMeasure1Id?: string | null; // Signal pour la 1ère mesure (si 2 mesures choisies)
  startSignalMeasure2Id?: string | null; // Signal pour la mesure d'amorce immédiate (ou mesure unique)
}

export interface RhythmSignal {
  id: string;
  name: string;
  image: string; // base64 JPEG ou URL
  frames?: string[]; // Tableau des trames WebP/base64 Cordel
  rawFrames?: string[]; // Trames sources couleur/webcam compressées (240x240 WebP/JPEG 0.6)
  cordelOptions?: CordelOptions; // Historique des réglages appliqués
  frameOverrides?: Record<number, Partial<CordelOptions>>; // Réglages spécifiques débrayés par trame
  beatsCount?: number; // Nombre dynamique de trames selon la signature (bannir le 4 en dur)
  mirrorHorizontal?: boolean; // Inversion miroir horizontale du signal
  createdAt?: number;
}

export type VideoOrientationPreference = 'auto' | 'portrait' | 'landscape';
export type ResolvedVideoAspect = 'portrait' | 'landscape';

export interface PresetMetadata {
  toada: string;
  nacao: string;
  compositor: string;
  ritmo: string;
  youtubeUrl?: string;
  videoOrientation?: VideoOrientationPreference;
  videoNaturalAspect?: ResolvedVideoAspect;
  partitionImage?: string; // base64 JPEG
  rhythmSignals?: RhythmSignal[];
  description?: string;
  descriptionPt?: string;
  descriptionFr?: string;
  preRollSettings?: PreRollSettings;
  vocalPreset?: string;
  morceauId?: string;
  toadaPackId?: string;
  toadaDocId?: string;
  officialBpm?: number;
  ignoreMelodyPitch?: boolean;
  sequenciadorExportMode?: 'rhythm_only' | 'with_notes';
  sungKey?: string;
  troupeKey?: string;
  sungScaleMode?: string;
  packTranspositionSemitones?: number;
  transpositionSemitones?: number;
  vocalTransposeSteps?: number;
  firstVocalNote?: string;
  savedCloudTranspositionSemitones?: number;
  vocalGrammarVersion?: number;
  alfaiaEquipment?: AlfaiaEquipmentMetadata | null;
  skinChorusAmount?: number;
  rodaBreathingAmount?: number;
  toadaConductorSlots?: ToadaConductorSlot[];
}

export interface Circle {
  id: number;
  steps: number;
  repeats: number;
  activeSteps: (string | number)[];
  instrumentIdx: number;
  lyrics: string[];
  notes: string[];
  isMute: boolean;
  isSolo: boolean;
  isHidden: boolean;
  volumeVal: number;
  radius?: number;
}

export interface Preset {
  bpm: number;
  timeSig: TimeSignature;
  vocalPreset?: string;
  totalMeasures?: number;
  circles?: Circle[]; // Old format
  tracks?: TrackGroup[]; // New format
  letras?: string;
  metadata?: PresetMetadata;
  measureTimeSigs?: TimeSignature[];
  measureBpms?: number[];
  measureBpmTransitions?: ('immediate' | 'ramp' | 'bezier')[];
  measureVols?: number[];
  measureVolTransitions?: ('immediate' | 'ramp' | 'bezier')[];
  songSections?: SongSection[];
  songMarkers?: SongMarker[];
  measureSignals?: (string | null)[]; // signal id par mesure
  preRollSettings?: PreRollSettings;
  masterEQ?: { low: number; mid: number; high: number };
  masterCompressor?: { threshold: number; ratio: number };
  masterVol?: number;
  masterReverbVol?: number;
  reverbDecay?: number;
  masterFX?: MasterFX;
  masterDistortion?: number; // Compat alias (0-100)
  masterDistortionDrive?: number; // Compat alias (0-100)
  isSwingOn?: boolean; // Keep for backward compatibility
  globalSwing?: GlobalSwing;
  loopStartMeasure?: number | null;
  loopEndMeasure?: number | null;
  isLoopRegionActive?: boolean;
  loopMode?: 'infinite' | number;
  isLooping?: boolean;
  isLoopExitRequested?: boolean;
  mestreSignals?: CloudRhythmSignal[];
  defaultDisplayMeasure?: number;
  isDraft?: boolean;
  isShowcase?: boolean;
  version?: number;
  audioScaleVersion?: number;
  rodaTrackOrder?: number[];
  vocalTransposeSteps?: number;
  isMasterVolumeBypassed?: boolean;
  globalAutomationBypass?: GlobalAutomationBypass;
  bypassedAutomationTracks?: number[];
  skinChorusAmount?: number;
  rodaBreathingAmount?: number;
  toadaConductorSlots?: ToadaConductorSlot[];
}

export interface CloudRhythmSignal extends RhythmSignal {
  mestreId: string;
  imageUrl?: string;
  isGlobal?: boolean;
}
