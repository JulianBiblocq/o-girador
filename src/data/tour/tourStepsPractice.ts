import { SHOW_DANCADOR } from '../../constants/featureFlags';
import { TourStepDef } from './tourTypes';
import { ensureRodaSurface } from './tourStepPrepareHelpers';

export const TOUR_STEPS_PRACTICE: TourStepDef[] = [
  {
    id: 'prac-menu',
    targetTourId: 'header-menu-btn',
    badgeFr: 'Répertoire & Modes',
    badgePt: 'Repertório & Modos',
    titleFr: 'Choisir son morceau et son parcours',
    titlePt: 'Escolher sua música e seu modo',
    bodyFr: SHOW_DANCADOR
      ? 'Ouvrez MENU pour charger un baque du catalogue de votre groupe ou de la Vitrine publique, et basculer vers le Mode Studio, Dançador ou Cantador.'
      : 'Ouvrez MENU pour charger un baque du catalogue de votre groupe ou de la Vitrine publique, et basculer vers le Mode Studio ou Cantador.',
    bodyPt: SHOW_DANCADOR
      ? 'Abra o MENU para carregar um baque do catálogo do seu grupo ou da Vitrine pública, e alternar entre Modo Estúdio, Dançador ou Cantador.'
      : 'Abra o MENU para carregar um baque do catálogo do seu grupo ou da Vitrine pública, e alternar entre Modo Estúdio ou Cantador.',
    prepare: () => ensureRodaSurface(false),
  },
  {
    id: 'prac-roda',
    targetTourId: 'roda-canvas',
    badgeFr: 'Lecture 360° & Pas-à-Pas',
    badgePt: 'Leitura 360° & Passo a Passo',
    titleFr: 'Roda circulaire, flèches ← / → & Popover de frappe',
    titlePt: 'Roda circular, setas ← / → & Popover de toque',
    bodyFr: 'La Roda est 100 % protégée contre les fausses manipulations : explorez cran par cran aux flèches ← / → en Pause, ou cliquez sur un pas pour ouvrir sa fiche pédagogique.',
    bodyPt: 'A Roda é 100 % protegida contra cliques acidentais: explore passo a passo com as setas ← / → em Pausa, ou clique em qualquer passo para abrir sua ficha pedagógica.',
    prepare: () => ensureRodaSurface(false),
  },
  {
    id: 'prac-pistes',
    targetTourId: 'header-tab-pistes',
    fallbackTourIds: ['pistas-grid'],
    badgeFr: 'Partition Linéaire',
    badgePt: 'Partitura Linear',
    titleFr: 'Vue Pistes synchronisée',
    titlePt: 'Visão Pistas sincronizada',
    bodyFr: 'Basculez sur PISTES pour lire tous les pupitres à plat mesure par mesure, avec le même Popover pédagogique au clic sur chaque coup.',
    bodyPt: 'Alterne para PISTAS para ler todos os naipes horizontalmente compasso por compasso, com o mesmo Popover pedagógico em cada toque.',
    prepare: () => ensureRodaSurface(true),
  },
  {
    id: 'prac-tracks',
    targetTourId: 'workspace-track-column',
    fallbackTourIds: ['workspace-focus-btn'],
    badgeFr: 'Focus 1 Clic & Ao Vivo',
    badgePt: 'Focus 1 Clique & Ao Vivo',
    titleFr: 'Isoler son pupitre d’un clic sur son badge',
    titlePt: 'Isolar seu naipe com um clique no selo',
    bodyFr: 'Cliquez directement sur le badge coloré du nom d’un instrument (ou sur Focus, M, S) pour l’isoler, et activez les baguettes Ao Vivo ainsi que les paroles de la Toada.',
    bodyPt: 'Clique diretamente no selo colorido do nome do instrumento (ou em Focus, M, S) para isolá-lo, e ative as baquetas Ao Vivo e a letra da Toada.',
    prepare: () => ensureRodaSurface(false),
  },
  {
    id: 'prac-trainer',
    targetTourId: 'transport-speed-trainer',
    fallbackTourIds: ['transport-play-btn'],
    badgeFr: 'Répétition Guidée',
    badgePt: 'Treino Guiado',
    titleFr: 'Tocar Junto & Speed Trainer',
    titlePt: 'Tocar Junto & Treinador de Velocidade',
    bodyFr: 'Lancez la lecture [Espace], ajustez le BPM, coupez uniquement votre pupitre pour jouer avec le Batuque (Tocar Junto) ou accélérez palier par palier.',
    bodyPt: 'Inicie com [Espaço], ajuste o BPM, silencie apenas seu naipe para tocar com o Batuque (Tocar Junto) ou acelere gradualmente.',
    prepare: () => ensureRodaSurface(false),
  },
  {
    id: 'prac-profile',
    targetTourId: 'header-profile-btn',
    badgeFr: 'Préférences Personnelles',
    badgePt: 'Preferências Pessoais',
    titleFr: 'Profil, Instrument favori & Mode Gaucher',
    titlePt: 'Perfil, Instrumento favorito & Modo Canhoto',
    bodyFr: 'Tout à droite, ouvrez Mon Profil & Préférences pour mémoriser votre instrument de travail et votre latéralité (Droitier ou Gaucher).',
    bodyPt: 'À direita da barra superior, abra Meu Perfil & Preferências para definir seu instrumento principal e sua lateralidade (Destro ou Canhoto).',
    prepare: () => ensureRodaSurface(false),
  },
];
