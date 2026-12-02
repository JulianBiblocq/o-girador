import { GuideActionCard } from './guideTypes';
import { GUIDE_MEDIA_MANIFEST } from './guideMediaManifest';

export const POLE_5_NEW_SONG_CARDS: GuideActionCard[] = [
  {
    id: 'p5-5',
    poleId: 'pole-5',
    level: 'studio',
    ...GUIDE_MEDIA_MANIFEST['p5-5'],
    shortcut: 'MENU > Créer une roda',
    shortcutPt: 'MENU > Criar uma roda',
    titleFr: 'Créer et préparer sa Roda : Roda vide, Gabarit de Batuque, Assistant du Mestre & Partition',
    titlePt: 'Criar e preparar sua Roda: Roda vazia, Modelo de Batuque, Assistente do Mestre & Partitura',
    goalFr: 'Choisir la bonne porte d’entrée avant d’écrire le premier pas et partir d’une Roda déjà équilibrée.',
    goalPt: 'Escolher a porta de entrada certa antes de escrever o primeiro passo e partir de uma Roda já equilibrada.',
    contextFr: 'Avant la partition, il faut une formation : qui joue, où, à quel niveau, avec quel Balanço. La fenêtre Nouveau Morceau réunit quatre portes d’entrée selon que vous partez de rien, d’un Baque déjà mixé, d’une mise en scène guidée ou d’une feuille de papier.',
    contextPt: 'Antes da partitura, é preciso uma formação: quem toca, onde, em que nível, com qual Balanço. A janela Nova Toada reúne quatro portas de entrada conforme você parta do zero, de um Baque já mixado, de uma montagem guiada ou de uma folha de papel.',
    stepsFr: [
      'Ouvrez MENU > Créer une roda (Mode Studio) : la fenêtre Nouveau Morceau propose Créer Roda vide, Assistant du Mestre, Partir d’un gabarit et Importer Partition. Créer Roda vide efface tout et repart d’une page blanche : sauvegardez d’abord le morceau en cours.',
      'Partir d’un Gabarit de Batuque : choisissez un gabarit de la liste (Studio ou privé) puis Charger ce gabarit. Vous obtenez les pistes, volumes, pans, EQ, FX, liaisons Bus et ordre de la Roda déjà mixés, avec une grille vierge prête à remplir. Sans gabarit mémorisé, un message vous l’indique.',
      'Assistant du Mestre en 3 étapes : 1. La Place (posez ou glissez les instruments sur le cône 140°, Formations Express, Apito, Chant, et écoutez leur place en stéréo et en profondeur) ; 2. Son & Balanço (fondation rythmique, jeu des Alfaias, Banc de Lutherie, adhérence du Balanço par pupitre) ; 3. Structure & Signes (squelette de la Timeline, identité du morceau, Signes du Mestre). Terminez par Faire sonner la Roda !',
      'Importer Partition numérise une feuille manuscrite ou imprimée dans l’Atelier Papier (fiche P5-2). Astuce : une fois votre formation au point, mémorisez-la en Gabarit avec le bouton Gabarit du Baque de la tranche Master, ou depuis A Oficina [O] > Mes Gabarits (fiche P5-4), pour la retrouver en 1 clic.',
    ],
    stepsPt: [
      'Abra MENU > Criar uma roda (Modo Estúdio): a janela Nova Toada oferece Criar Roda vazia, Assistente do Mestre, Partir de um modelo e Importar Partitura. Criar Roda vazia apaga tudo e recomeça do zero: salve antes a música em andamento.',
      'Partir de um Modelo de Batuque: escolha um modelo da lista (Estúdio ou privado) e use Carregar este modelo. Você recebe faixas, volumes, pans, EQ, FX, vínculos de Bus e ordem da Roda já mixados, com uma grade vazia pronta para preencher. Sem modelo memorizado, uma mensagem avisa.',
      'Assistente do Mestre em 3 etapas: 1. O Palco (posicione ou arraste os instrumentos no cone 140°, Formações Rápidas, Apito, Canto, e ouça o lugar deles em estéreo e em profundidade); 2. Som & Balanço (fundação rítmica, jogo das Alfaias, Bancada de Lutheria, aderência ao Balanço por naipe); 3. Estrutura & Sinais (esqueleto da Linha do Tempo, identidade da música, Sinais do Mestre). Termine com Fazer soar a Roda!',
      'Importar Partitura digitaliza uma folha manuscrita ou impressa no Atelier Papel (ficha P5-2). Dica: com a formação afinada, memorize-a como Modelo pelo botão Modelo do Baque da faixa Master, ou em A Oficina [O] > Meus Modelos (ficha P5-4), para reencontrá-la em 1 clique.',
    ],
    tipFr: 'Dans l’Assistant, Écouter ma Roda joue la formation en direct avant de valider : déplacez un pion pendant l’écoute pour régler le stéréo et la profondeur, exactement comme sur La Place.',
    tipPt: 'No Assistente, Ouvir minha Roda toca a formação ao vivo antes de validar: mova um pino durante a escuta para acertar o estéreo e a profundidade, exatamente como n’A Praça.',
  },
];
