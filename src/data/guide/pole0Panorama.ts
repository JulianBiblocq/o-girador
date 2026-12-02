import { SHOW_AFINADOR, SHOW_DANCADOR } from '../../constants/featureFlags';
import { GuidePanoramaAppBridge, GuidePanoramaTrack, GuidePoleDef } from './guideTypes';

export const PANORAMA_TRACKS: GuidePanoramaTrack[] = [
  {
    badgeFr: 'Parcours Pratique · Élève, Rue & Découverte',
    badgePt: 'Percurso Prática · Aluno, Rua & Descoberta',
    titleFr: 'Écouter, comprendre le geste et répéter sans jamais dérégler la partition',
    titlePt: 'Ouvir, compreender o gesto e ensaiar sem risco de alterar a partitura',
    pointsFr: [
      'Roda 360° (balayage Progressif au balai de paille à 6h ou Par mesure à 12h), exploration pas-à-pas aux flèches ← / → en Pause et vue Pistes 100 % protégées en lecture pure.',
      'Popover pédagogique au clic sur chaque pas : écoute du coup isolé, description technique du geste et inversion intégrale Droitier / Gaucher.',
      'Isolation Focus instantanée au clic sur le badge coloré du nom de votre instrument, baguettes animées Ao Vivo et paroles de Toada synchronisées au centre.',
      'Accès libre sans inscription sur la Vitrine en écoute intégrale (création découverte jusqu’à 30 mesures), Tocar Junto, Speed Trainer par paliers BPM et PWA 100 % hors-ligne.',
    ],
    pointsPt: [
      'Roda 360° (varredura Progressiva com vassoura em 6h ou Por compasso às 12h), exploração passo a passo com ← / → em Pausa e visão Pistas 100 % protegidas em leitura pura.',
      'Popover pedagógico ao clicar em cada passo: escuta isolada do toque, postura técnica e inversão integral Destro / Canhoto.',
      'Isolamento Focus imediato ao clicar no selo colorido do nome do seu instrumento, baquetas animadas Ao Vivo e letra da Toada sincronizada no centro.',
      'Acesso livre sem cadastro na Vitrine em escuta integral (criação descoberta até 30 compassos), Tocar Junto, Speed Trainer por patamares de BPM e PWA 100 % offline.',
    ],
  },
  {
    badgeFr: 'Parcours Studio · Mestre & Arrangeur',
    badgePt: 'Percurso Estúdio · Mestre & Arranjador',
    titleFr: 'Composer, sculpter les peaux 48 kHz, arranger, scanner et publier sur 1 ou 2 écrans',
    titlePt: 'Compor, esculpir peles em 48 kHz, arranjar, digitalizar e publicar em 1 ou 2 telas',
    pointsFr: [
      'Onglet Éditeur Plein Écran : peinture clic gauche glissé, gomme clic droit glissé (1 Undo), Ciseau [a, b], plages Ctrl+C/X/V/D, Patchbay MIDI Learn et enregistrement ARM & REC Overdub (Live Erase).',
      'Architecture vivante : groupes liés Maître [M] / Esclave [E] à opacité différentielle, variations d’entrée de bloc 1ª VEZ, tirages (%) et Sections Globales bidirectionnelles (10 <-> 6 instruments).',
      'Timeline DAW, Console Master & Contrôle MIDI MCU : inversion de phase [ Ø ], Bus parallèles compressés (jauge GR), mixage physique 8 + 1 faders (8 cartouches de numéros illuminés en terracotta) et Fenêtre Satellite [ 2 ÉCRANS ].',
      'A Oficina [O] : Banc de Lutherie (referencePitchHz), Balanço, Contrôleurs MIDI, La Presse A4 Éco-Encre & Mini-Rodas, Atelier Papier & Scan optique, Galerie des Signes & Brouillons Cloud (isDraft).',
      'Roda prête avant d’écrire : Nouveau Morceau (Roda vide, Gabarit de Batuque, Assistant du Mestre en 3 étapes), escouades ×2 à ×5 avec Meneur #1 et La Place 140° en miroir de la Console.',
    ],
    pointsPt: [
      'Aba Editor em Tela Cheia: pintura com arrasto esquerdo, borracha direita (1 Undo), Tesoura [a, b], trechos Ctrl+C/X/V/D, Patchbay MIDI Learn e gravação ARM & REC Overdub (Live Erase).',
      'Arquitetura viva: grupos Mestre [M] / Escravo [E] com opacidade diferencial, variações de entrada de bloco 1ª VEZ, sorteios (%) e Seções Globais bidirecionais (10 <-> 6 instrumentos).',
      'Timeline DAW, Console Master & Controle MIDI MCU: inversão de fase [ Ø ], Bus paralelos com compressor (medidor GR), mixagem física 8 + 1 faders (8 selos numéricos destacados em terracota) e Janela Satélite [ 2 TELAS ].',
      'A Oficina [O]: Bancada de Lutheria (referencePitchHz), Balanço, Controladores MIDI, A Prensa A4 Eco-Tinta & Mini-Rodas, Atelier Papel & Scan óptico, Galeria de Sinais & Rascunhos em Nuvem (isDraft).',
      'Roda pronta antes de escrever: Nova Toada (Roda vazia, Modelo de Batuque, Assistente do Mestre em 3 etapas), naipes multiplicados ×2 a ×5 com Líder #1 e A Praça 140° em espelho da Mesa.',
    ],
  },
];

export const PANORAMA_ECOSYSTEM: GuidePanoramaAppBridge[] = [
  {
    appName: 'Orquestrador',
    roleFr: 'Portail central & gouvernance SSOT',
    rolePt: 'Portal central & governança SSOT',
    bridgeFr: 'Authentification unique (SSO), gestion des groupes/Nações, rôles Mestre / Éditeur / Membre et paramètres partagés.',
    bridgePt: 'Autenticação única (SSO), gestão dos grupos/Nações, perfis Mestre / Editor / Membro e configurações compartilhadas.',
  },
  {
    appName: 'Organizador & Mostrador',
    roleFr: 'Vie du groupe, répertoire & vitrine',
    rolePt: 'Vida do grupo, repertório & vitrine',
    bridgeFr: 'Relie chaque morceau sauvegardé dans Sequenciador aux fiches élèves du Varal, à l’agenda de répétition et au portail public Mostrador.',
    bridgePt: 'Conecta cada música salva no Sequenciador às fichas do Varal dos alunos, à agenda de ensaios e à vitrine pública Mostrador.',
  },
  {
    appName: 'Cantador',
    roleFr: 'Laboratoire vocal des Toadas',
    rolePt: 'Laboratório vocal das Toadas',
    bridgeFr: 'Partage la Grammaire Vocale Unifiée v2 (P, C, _ mélisme lié, / soudure, 0 silence explicite, anacrouse) et les prises vocales du groupe.',
    bridgePt: 'Compartilha a Gramática Vocal Unificada v2 (P, C, _ melisma ligado, / soldadura, 0 silêncio explícito, anacruse) e gravações vocais.',
  },
  ...(SHOW_DANCADOR
    ? [
        {
          appName: 'Dançador',
          roleFr: 'Atelier chorégraphique synchronisé',
          rolePt: 'Oficina coreográfica sincronizada',
          bridgeFr: 'Reçoit en 1 clic le Cloud Bounce audio et le découpage exact des mesures, tempos et sections publié depuis Sequenciador.',
          bridgePt: 'Recebe em 1 clique o Cloud Bounce de áudio e o mapa exato de compassos, andamentos e seções publicado pelo Sequenciador.',
        },
      ]
    : []),
  ...(SHOW_AFINADOR
    ? [
        {
          appName: 'Afinador',
          roleFr: 'Accordage & lutherie acoustique',
          rolePt: 'Afinação & lutheria acústica',
          bridgeFr: 'Partage le diapason de référence (referencePitchHz) et les hauteurs cibles des peaux et cloches avec le Banc de Lutherie de Sequenciador.',
          bridgePt: 'Compartilha o diapasão de referência (referencePitchHz) e as notas-alvo de peles e campanas com a Bancada de Lutheria do Sequenciador.',
        },
      ]
    : []),
];

export const POLE_0_PANORAMA: GuidePoleDef = {
  id: 'panorama',
  num: '00',
  titleFr: 'Panorama Général',
  titlePt: 'Panorama Geral',
  subtitleFr: 'Vue d’ensemble de l’architecture de Sequenciador (Pratique & Studio) et de ses passerelles 100 % Cloud au sein de la suite O Girador.',
  subtitlePt: 'Visão geral da arquitetura do Sequenciador (Prática & Estúdio) e de suas pontes 100 % em Nuvem na suíte O Girador.',
  cards: [],
};
