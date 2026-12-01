import React from 'react';
import {
  AlfaiaCordelIcon,
  CaixaCordelIcon,
  GongueCordelIcon,
  AgbeCordelIcon,
  MineiroCordelIcon,
  TimbalCordelIcon,
} from './LandingCordelIcons';

export interface InstrumentStrokeInfo {
  symbol: string;
  labelFr: string;
  labelPt: string;
  file: string;
  gain?: number;
}

export interface BaqueInstrumentDef {
  id: string;
  name: string;
  Icon: React.FC;
  strokes: InstrumentStrokeInfo[];
}

export const BAQUE_INSTRUMENTS_DATA: BaqueInstrumentDef[] = [
  {
    id: 'marcante',
    name: 'Alfaia',
    Icon: AlfaiaCordelIcon,
    strokes: [
      { symbol: 'D', labelFr: 'Main forte', labelPt: 'Mão forte', file: '/Mixdown/Alfaia marcante D 1.ogg' },
      { symbol: 'A', labelFr: 'Son étouffé', labelPt: 'Abafado', file: '/Mixdown/Alfaia marcante A 1.ogg' },
      { symbol: 'I', labelFr: 'Baguette Igarassu', labelPt: 'Baqueta Igarassu', file: '/Mixdown/Alfaia marcante I 1.ogg' },
      { symbol: 'd', labelFr: 'Coup faible', labelPt: 'Toque fraco', file: '/Mixdown/Alfaia marcante d_min 1.ogg', gain: 1.66 },
    ],
  },
  {
    id: 'caixa',
    name: 'Caixa',
    Icon: CaixaCordelIcon,
    strokes: [
      { symbol: 'D', labelFr: 'Coup fort', labelPt: 'Toque forte', file: '/Mixdown/Caixa studio F D 1.ogg' },
      { symbol: 'F', labelFr: 'Fla', labelPt: 'Fla', file: '/Mixdown/Caixa studio F 1.ogg' },
      { symbol: 'R', labelFr: 'Roulement', labelPt: 'Rufada', file: '/Mixdown/Caixa studio R 1.ogg' },
    ],
  },
  {
    id: 'gongue',
    name: 'Gonguê',
    Icon: GongueCordelIcon,
    strokes: [
      { symbol: 'G', labelFr: 'Grave', labelPt: 'Grave', file: '/Mixdown/Gongue G 1.ogg' },
      { symbol: 'A', labelFr: 'Aigu', labelPt: 'Agudo', file: '/Mixdown/Gongue A 1.ogg' },
      { symbol: 'X', labelFr: 'Étouffé', labelPt: 'Abafado', file: '/Mixdown/Gongue X 1.ogg' },
    ],
  },
  {
    id: 'agbe',
    name: 'Agbê',
    Icon: AgbeCordelIcon,
    strokes: [
      { symbol: 'E', labelFr: 'Fort', labelPt: 'Forte', file: '/Mixdown/Agbe F E 1.ogg' },
      { symbol: 'd', labelFr: 'Faible', labelPt: 'Fraco', file: '/Mixdown/Agbe f_min d 1.ogg' },
      { symbol: 'S', labelFr: 'Saut', labelPt: 'Salto', file: '/Mixdown/Agbe S 1.ogg' },
    ],
  },
  {
    id: 'mineiro',
    name: 'Mineiro',
    Icon: MineiroCordelIcon,
    strokes: [
      { symbol: 'P', labelFr: 'Poussé', labelPt: 'Projetar', file: '/Mixdown/Mineiro F P 1.ogg' },
      { symbol: 'T', labelFr: 'Tiré', labelPt: 'Trazer', file: '/Mixdown/Mineiro F T 1.ogg' },
      { symbol: 'L', labelFr: 'Latéral', labelPt: 'Lateral', file: '/Mixdown/Mineiro L 1.ogg' },
    ],
  },
  {
    id: 'timbal',
    name: 'Timbal',
    Icon: TimbalCordelIcon,
    strokes: [
      { symbol: 'A', labelFr: 'Ouvert', labelPt: 'Aberto', file: '/Mixdown/Timbal studio A D 1.ogg' },
      { symbol: 'G', labelFr: 'Grave', labelPt: 'Grave', file: '/Mixdown/Timbal studio G D 1.ogg' },
      { symbol: 'P', labelFr: 'Étouffé', labelPt: 'Abafado', file: '/Mixdown/Timbal studio P D 1.ogg' },
      { symbol: 'S', labelFr: 'Claqué', labelPt: 'Slap', file: '/Mixdown/Timbal studio S D 1.ogg' },
    ],
  },
];
