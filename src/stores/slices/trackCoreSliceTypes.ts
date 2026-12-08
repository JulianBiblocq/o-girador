import { TrackGroup, ToadaConductorSlot } from '../../types';
import type {
  DeployToadaCycleResult,
  PendingToadaQuickDeploy,
} from '../../utils/toadaArrangement';

export interface TrackCoreSlice {
  tracks: TrackGroup[];
  rodaTrackOrder: number[];
  showLinkedTracksOnRoda: boolean;
  activeAoVivoTrackId: number | null;
  isLetraActive: boolean;
  tracksVersion: number;
  armedTrackId: number | null;
  armedPatternId: number | null;
  isPatternRecording: boolean;
  toadaConductorSlots: ToadaConductorSlot[];
  pendingToadaQuickDeploy: PendingToadaQuickDeploy | null;

  setToadaConductorSlots: (slots: ToadaConductorSlot[]) => void;
  setPendingToadaQuickDeploy: (val: PendingToadaQuickDeploy | null) => void;
  deployToadaCycleAtMeasure: (startMeasureIdx: number, startSlotIdx?: number) => DeployToadaCycleResult;
  toggleArmPattern: (trackId: number, patternId: number) => void;
  disarmAllPatterns: () => void;
  setIsPatternRecording: (val: boolean | ((prev: boolean) => boolean)) => void;
  togglePatternRecording: () => void;
  updatePatternStep: (trackId: number, patternId: number, stepIdx: number, char: string | number | [string, string]) => void;
  setTracks: (tracks: TrackGroup[] | ((prev: TrackGroup[]) => TrackGroup[])) => void;
  setSelectedPatternId: (trackIdOrPatternId: number, patternId?: number) => void;
  setRodaTrackOrder: (order: number[] | ((prev: number[]) => number[])) => void;
  setActiveAoVivoTrackId: (id: number | null) => void;
  setIsLetraActive: (val: boolean | ((prev: boolean) => boolean)) => void;
  toggleLetraActive: () => void;
  handleTrackInstrumentIdxChange: (id: number, targetInstIdx: number) => void;
  handleTrackMuteToggle: (id: number) => void;
  handleTrackSoloToggle: (id: number) => void;
  handleRodaTrackMuteToggle: (id: number) => void;
  handleRodaTrackSoloToggle: (id: number) => void;
  setShowLinkedTracksOnRoda: (val: boolean) => void;
  toggleShowLinkedTracksOnRoda: () => void;
  handleTrackHideToggle: (id: number) => void;
  handleTrackDelete: (id: number) => void;
  duplicateTrack: (trackId: number) => number | null;
}
