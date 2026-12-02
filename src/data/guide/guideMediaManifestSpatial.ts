import { GuideCardMediaMeta, makeGuideMediaMeta } from './guideMediaManifestMidi';

export const GUIDE_MEDIA_MANIFEST_SPATIAL: Record<string, GuideCardMediaMeta> = {
  'p4-7': makeGuideMediaMeta(
    'p4-7',
    'loop',
    'Mini-Mixeur de Pupitre unifié : Bascule Globale recentrée, cône 140° avec filigrane de la Roda et lecture Écart -> Sortie par musicien',
    'Mini-Mixer do Naipe unificado: Eixo Global recentralizado, cone 140° com marca d’água da Roda e leitura Desvio -> Saída por músico'
  ),
  'p4-8': makeGuideMediaMeta(
    'p4-8',
    'loop',
    'La Place 140° ouverte depuis le Master : glisser un pupitre en angle et en distance avec lecture du panoramique et du fader en miroir de la Console',
    'A Praça 140° aberta pelo Master: arrastar um naipe em ângulo e distância com leitura de pan e fader em espelho da Mesa'
  ),
  'p5-5': makeGuideMediaMeta(
    'p5-5',
    'loop',
    'Fenêtre Nouveau Morceau avec ses quatre portes d’entrée puis ouverture de l’Assistant du Mestre sur La Place',
    'Janela Nova Toada com as quatro portas de entrada e abertura do Assistente do Mestre no Palco'
  ),
};
