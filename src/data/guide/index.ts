import { GuidePoleDef } from './guideTypes';
import { POLE_0_PANORAMA } from './pole0Panorama';
import { POLE_1_LISTEN_PRACTICE } from './pole1ListenPractice';
import { POLE_2_WRITE_RHYTHMS } from './pole2WriteRhythms';
import { POLE_2_MIDI_AND_REC_CARDS } from './pole2MidiAndLiveRec';
import { POLE_3_ARRANGE_SING } from './pole3ArrangeSing';
import { POLE_4_TUNE_GROOVE_MIX } from './pole4TuneGrooveMix';
import { POLE_4_MIDI_CONTROL_AND_MIX_CARDS } from './pole4MidiControlAndMix';
import { POLE_4_SPATIAL_AND_SQUADS_CARDS } from './pole4SpatialAndSquads';
import { POLE_5_CREATE_SCAN_EXPORT } from './pole5CreateScanExport';
import { POLE_5_NEW_SONG_CARDS } from './pole5NewSongAndWizard';

export const GUIDE_POLES: GuidePoleDef[] = [
  POLE_0_PANORAMA,
  POLE_1_LISTEN_PRACTICE,
  { ...POLE_2_WRITE_RHYTHMS, cards: [...POLE_2_WRITE_RHYTHMS.cards, ...POLE_2_MIDI_AND_REC_CARDS] },
  POLE_3_ARRANGE_SING,
  {
    ...POLE_4_TUNE_GROOVE_MIX,
    cards: [...POLE_4_TUNE_GROOVE_MIX.cards, ...POLE_4_MIDI_CONTROL_AND_MIX_CARDS, ...POLE_4_SPATIAL_AND_SQUADS_CARDS],
  },
  // La création de la Roda précède logiquement l'impression, le scan et l'export : p5-5 ouvre le Pôle 5.
  { ...POLE_5_CREATE_SCAN_EXPORT, cards: [...POLE_5_NEW_SONG_CARDS, ...POLE_5_CREATE_SCAN_EXPORT.cards] },
];
