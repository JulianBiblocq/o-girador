import {
  GUIDE_MEDIA_MANIFEST_MIDI,
  GuideCardMediaMeta,
  makeGuideMediaMeta as m,
} from './guideMediaManifestMidi';
import { GUIDE_MEDIA_MANIFEST_SPATIAL } from './guideMediaManifestSpatial';

export type { GuideCardMediaMeta };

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
    'Onglet Éditeur montrant la peinture glissée de pas, la gomme et la scission en double coup Ra au Ciseau',
    'Aba Editor mostrando pintura arrastada de passos, borracha e divisão em toque duplo Rá com a Tesoura'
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
    'Inspecteur latéral de frappe réglant le Volume nominal 70 %, le Decay et les nuances fines par pas',
    'Inspetor lateral de golpe ajustando o Volume nominal de 70 %, o Decay e as nuances finas por passo'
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
    'Bus Toada dans l’onglet Éditeur réunissant Puxador et Coro, pré-roll d’anacrouse et paroles v2',
    'Bus Toada na aba Editor reunindo Puxador e Coro, pré-roll de anacruse e letras v2'
  ),
  'p3-4': m(
    'p3-4',
    'image',
    'Menu Multi-Écrans Studio ouvert depuis le bouton 2 ÉCRANS de l’en-tête principal',
    'Menu Multi-Telas Estúdio aberto a partir do botão 2 TELAS no cabeçalho principal'
  ),
  ...GUIDE_MEDIA_MANIFEST_MIDI,
  ...GUIDE_MEDIA_MANIFEST_SPATIAL,
};
