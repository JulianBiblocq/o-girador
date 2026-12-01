export interface CordelSwatchItem {
  hex: string;
  labelFr: string;
  labelPt: string;
}

/**
 * Palette unifiée de 15 teintes Cordel (14 teintes chromatiques + gris ardoise)
 * partagée entre les Sections (Niveau 1 & 2) et les Repères de la Timeline.
 */
export const CORDEL_MARKER_SECTION_PALETTE: readonly CordelSwatchItem[] = [
  { hex: '#8b2a1a', labelFr: 'Terracotta profond', labelPt: 'Terracota profundo' },
  { hex: '#c0392b', labelFr: 'Rouge Carmin', labelPt: 'Vermelho Carmim' },
  { hex: '#d96846', labelFr: 'Corail / Terre cuite claire', labelPt: 'Coral / Terracota clara' },
  { hex: '#c25e1a', labelFr: 'Ocre Rouille', labelPt: 'Ocre Ferrugem' },
  { hex: '#d99b26', labelFr: 'Jaune Moutarde', labelPt: 'Amarelo Mostarda' },
  { hex: '#f5cd79', labelFr: 'Ambre Solaire clair', labelPt: 'Âmbar Solar claro' },
  { hex: '#1f6f4a', labelFr: 'Vert Forêt', labelPt: 'Verde Floresta' },
  { hex: '#74b49b', labelFr: 'Vert Sauge clair', labelPt: 'Verde Sálvia claro' },
  { hex: '#0f766e', labelFr: 'Bleu Ciano profond', labelPt: 'Azul Ciano profundo' },
  { hex: '#2b5b84', labelFr: 'Bleu Azulejo', labelPt: 'Azul Azulejo' },
  { hex: '#85b8cb', labelFr: 'Bleu Ciel grisé', labelPt: 'Azul Céu acinzentado' },
  { hex: '#5b3a70', labelFr: 'Violet Prune', labelPt: 'Roxo Ameixa' },
  { hex: '#6d4c3d', labelFr: 'Brun Bois', labelPt: 'Marrom Madeira' },
  { hex: '#d8d0bc', labelFr: 'Parchemin / Sable clair', labelPt: 'Pergaminho / Areia clara' },
  { hex: '#57534e', labelFr: 'Gris Ardoise', labelPt: 'Cinza Ardósia' },
];

export const DEFAULT_SECTION_COLOR = '#8b2a1a';
export const DEFAULT_SUBSECTION_COLOR = '#d8d0bc';
export const DEFAULT_MARKER_COLOR = '#d96846';
