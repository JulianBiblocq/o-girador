import { GuideActionCard, GuideMediaKind } from './guideTypes';

export type GuideCardMediaMeta = Required<
  Pick<GuideActionCard, 'mediaLightSrc' | 'mediaDarkSrc' | 'mediaKind' | 'mediaAltFr' | 'mediaAltPt'>
>;

export function makeGuideMediaMeta(
  id: string,
  mediaKind: GuideMediaKind,
  mediaAltFr: string,
  mediaAltPt: string
): GuideCardMediaMeta {
  const ext = mediaKind === 'loop' ? 'webm' : 'webp';
  return {
    mediaLightSrc: `/guide/${id}-light.${ext}`,
    mediaDarkSrc: `/guide/${id}-dark.${ext}`,
    mediaKind,
    mediaAltFr,
    mediaAltPt,
  };
}

export const GUIDE_MEDIA_MANIFEST_MIDI: Record<string, GuideCardMediaMeta> = {
  'p2-5': makeGuideMediaMeta(
    'p2-5',
    'loop',
    'Apprentissage MIDI dans A Oficina associant les frappes D et e au Patchbay avec flash sur les pastilles',
    'Aprendizado MIDI em A Oficina associando os toques D e e ao Patchbay com destaque luminoso nos selos'
  ),
  'p2-6': makeGuideMediaMeta(
    'p2-6',
    'loop',
    'Enregistrement ARM et REC en boucle dans le Détail Instrument avec surimpression Overdub et gomme Live Erase',
    'Gravação ARM e REC em loop no Detalhe do Instrumento com sobreposição Overdub e limpeza Live Erase'
  ),
  'p4-1': makeGuideMediaMeta(
    'p4-1',
    'image',
    'Banc de Lutherie 48 kHz dans A Oficina avec accordage fin en demi-tons, Hz et tenue de peau',
    'Bancada de Lutheria 48 kHz em A Oficina com afinação fina em semitons, Hz e sustentação de pele'
  ),
  'p4-2': makeGuideMediaMeta(
    'p4-2',
    'image',
    'Éditeur de Balanço micro-temporel à 16 pas dans A Oficina',
    'Editor de Balanço microtemporal de 16 passos em A Oficina'
  ),
  'p4-3': makeGuideMediaMeta(
    'p4-3',
    'loop',
    'Console Mixeur en lecture avec faders de Bus, VU-mètres animés, inversion de phase Ø et jauge ambrée GR',
    'Mesa Mixador em reprodução com faders de Bus, medidores VU animados, inversão de fase Ø e medidor âmbar GR'
  ),
  'p4-4': makeGuideMediaMeta(
    'p4-4',
    'image',
    'Assistant de calibration visuelle Bluetooth et réglages du Mode Éco dans A Oficina',
    'Assistente de calibração visual Bluetooth e ajustes do Modo Eco em A Oficina'
  ),
  'p4-5': makeGuideMediaMeta(
    'p4-5',
    'image',
    'Panneau Contrôleurs MIDI dans A Oficina avec pastille verte active, Patchbay et commandes de transport MCU',
    'Painel Controladores MIDI em A Oficina com indicador verde ativo, Patchbay e controles de transporte MCU'
  ),
  'p4-6': makeGuideMediaMeta(
    'p4-6',
    'loop',
    'Mixeur piloté au fader MIDI avec repli de Bus, 8 cartouches de numéros illuminés en terracotta et navigation de banques',
    'Mixer controlado por faders MIDI com pasta de Bus recolhida, 8 selos numéricos destacados em terracota e navegação de bancos'
  ),
  'p5-1': makeGuideMediaMeta(
    'p5-1',
    'image',
    'Aperçu d’une Planche de Mini-Rodas A4 éco-encre dans La Presse d’A Oficina',
    'Pré-visualização de uma Prancha de Mini-Rodas A4 eco-tinta em A Prensa d’A Oficina'
  ),
  'p5-2': makeGuideMediaMeta(
    'p5-2',
    'image',
    'Modale Atelier Papier réunissant l’impression de fiches vierges A4 et la détection optique par scan',
    'Modal Atelier Papel reunindo impressão de folhas em branco A4 e detecção óptica por digitalização'
  ),
  'p5-3': makeGuideMediaMeta(
    'p5-3',
    'image',
    'Galerie des Signes du Mestre et Labo Photo en gravure Cordel depuis A Oficina',
    'Galeria de Sinais do Mestre e Labo Foto em gravura Cordel a partir d’A Oficina'
  ),
  'p5-4': makeGuideMediaMeta(
    'p5-4',
    'image',
    'Modale d’exportation Tablature et rendu hors-ligne WAV -14 LUFS du morceau ou d’un cycle du Baque',
    'Modal de exportação de Partitura e renderização offline WAV -14 LUFS da música ou de um ciclo do Baque'
  ),
};
