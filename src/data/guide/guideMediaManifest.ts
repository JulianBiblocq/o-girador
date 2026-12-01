import { GuideActionCard, GuideMediaKind } from './guideTypes';

export type GuideCardMediaMeta = Required<
  Pick<GuideActionCard, 'mediaLightSrc' | 'mediaDarkSrc' | 'mediaKind' | 'mediaAltFr' | 'mediaAltPt'>
>;

function m(id: string, mediaKind: GuideMediaKind, mediaAltFr: string, mediaAltPt: string): GuideCardMediaMeta {
  const ext = mediaKind === 'loop' ? 'webm' : 'webp';
  return {
    mediaLightSrc: `/guide/${id}-light.${ext}`,
    mediaDarkSrc: `/guide/${id}-dark.${ext}`,
    mediaKind,
    mediaAltFr,
    mediaAltPt,
  };
}

export const GUIDE_MEDIA_MANIFEST: Record<string, GuideCardMediaMeta> = {
  'p1-1': m(
    'p1-1',
    'loop',
    'Roda 360° en lecture fluide avec baguettes Ao Vivo et ouverture du Popover pédagogique sur un pas',
    'Roda 360° em reprodução fluida com baquetas Ao Vivo e abertura do Popover pedagógico num passo'
  ),
  'p1-2': m(
    'p1-2',
    'image',
    'Grille linéaire Pistes affichant l’alignement vertical des mesures M et M+1 du Batuque',
    'Grade linear Pistas exibindo o alinhamento vertical dos compassos M e M+1 do Batuque'
  ),
  'p1-3': m(
    'p1-3',
    'image',
    'Mode Focus actif sur un pupitre avec contrôles Solo et Mute, baguettes Ao Vivo et affichage Gaucher',
    'Modo Focus ativo num naipe com controles Solo e Mudo, baquetas Ao Vivo e exibição Canhoto'
  ),
  'p1-4': m(
    'p1-4',
    'loop',
    'Atelier Entraînement combinant Tocar Junto et Speed Trainer avec réglage des paliers BPM',
    'Oficina de Treino combinando Tocar Junto e Speed Trainer com ajuste dos patamares de BPM'
  ),
  'p2-1': m(
    'p2-1',
    'loop',
    'Éditeur Détail montrant la peinture glissée de pas, la gomme et la scission en double coup Ra au Ciseau',
    'Editor Detalhado mostrando pintura arrastada de passos, borracha e divisão em toque duplo Rá com a Tesoura'
  ),
  'p2-2': m(
    'p2-2',
    'loop',
    'Sélection d’une plage de pas en surbrillance puis duplication immédiate sur les temps suivants',
    'Seleção de um trecho de passos em destaque seguida de duplicação imediata nos tempos seguintes'
  ),
  'p2-3': m(
    'p2-3',
    'image',
    'Inspecteur latéral de frappe réglant le Volume autour de 70 %, le Decay et l’assignation MIDI Learn',
    'Inspetor lateral de golpe ajustando Volume em torno de 70 %, Decay e mapeamento MIDI Learn'
  ),
  'p2-4': m(
    'p2-4',
    'image',
    'Variations 1ª VEZ et pourcentages de tirage avec opacité différentielle Maître et Esclave',
    'Variações 1ª VEZ e probabilidades em porcentagem com opacidade diferencial Mestre e Escravo'
  ),
  'p3-1': m(
    'p3-1',
    'loop',
    'Conducteur Timeline DAW avec sections colorées et arbitrage Insérer ou Écraser sur une plage occupée',
    'Condutor na Linha do Tempo DAW com seções coloridas e escolha Inserir ou Sobrescrever em área ocupada'
  ),
  'p3-2': m(
    'p3-2',
    'image',
    'Signatures métriques libres par mesure et courbes d’automation de Tempo et de Volume sur la Timeline',
    'Fórmulas de compasso livres e curvas de automação de Andamento e Volume na Linha do Tempo'
  ),
  'p3-3': m(
    'p3-3',
    'image',
    'Bus Toada dans l’Éditeur Détail réunissant Puxador et Coro, pré-roll d’anacrouse et paroles v2',
    'Bus Toada no Editor Detalhado reunindo Puxador e Coro, pré-roll de anacruse e letras v2'
  ),
  'p3-4': m(
    'p3-4',
    'image',
    'Menu Multi-Écrans Studio ouvert depuis le bouton 2 ÉCRANS de l’en-tête principal',
    'Menu Multi-Telas Estúdio aberto a partir do botão 2 TELAS no cabeçalho principal'
  ),
  'p4-1': m(
    'p4-1',
    'image',
    'Banc de Lutherie 48 kHz dans A Oficina avec accordage fin en demi-tons, Hz et tenue de peau',
    'Bancada de Lutheria 48 kHz em A Oficina com afinação fina em semitons, Hz e sustentação de pele'
  ),
  'p4-2': m(
    'p4-2',
    'image',
    'Éditeur de Balanço micro-temporel à 16 pas dans A Oficina',
    'Editor de Balanço microtemporal de 16 passos em A Oficina'
  ),
  'p4-3': m(
    'p4-3',
    'loop',
    'Console Mixeur en lecture avec faders de Bus, VU-mètres animés, inversion de phase Ø et jauge ambrée GR',
    'Mesa Mixador em reprodução com faders de Bus, medidores VU animados, inversão de fase Ø e medidor âmbar GR'
  ),
  'p4-4': m(
    'p4-4',
    'image',
    'Assistant de calibration visuelle Bluetooth et réglages du Mode Éco dans A Oficina',
    'Assistente de calibração visual Bluetooth e ajustes do Modo Eco em A Oficina'
  ),
  'p5-1': m(
    'p5-1',
    'image',
    'Aperçu d’une Planche de Mini-Rodas A4 éco-encre dans La Presse d’A Oficina',
    'Pré-visualização de uma Prancha de Mini-Rodas A4 eco-tinta em A Prensa d’A Oficina'
  ),
  'p5-2': m(
    'p5-2',
    'image',
    'Modale Atelier Papier réunissant l’impression de fiches vierges A4 et la détection optique par scan',
    'Modal Atelier Papel reunindo impressão de folhas em branco A4 e detecção óptica por digitalização'
  ),
  'p5-3': m(
    'p5-3',
    'image',
    'Galerie des Signes du Mestre et Labo Photo en gravure Cordel depuis A Oficina',
    'Galeria de Sinais do Mestre e Labo Foto em gravura Cordel a partir d’A Oficina'
  ),
  'p5-4': m(
    'p5-4',
    'image',
    'Modale d’exportation Tablature et rendu hors-ligne WAV -14 LUFS du morceau ou d’un cycle du Baque',
    'Modal de exportação de Partitura e renderização offline WAV -14 LUFS da música ou de um ciclo do Baque'
  ),
};
