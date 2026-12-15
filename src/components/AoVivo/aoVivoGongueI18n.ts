/**
 * aoVivoGongueI18n.ts — Libellés FR/PT-BR des curseurs Gonguê.
 */

const FR = {
  gonGlobalX: 'Décalage global X (Ext.)',
  gonGlobalY: 'Décalage global Y',
  gonHandGraveX: 'Main Grave X',
  gonHandGraveY: 'Main Grave Y',
  gonHandGraveScale: 'Main Grave — Grossissement',
  gonHandAiguX: 'Main Aigu X',
  gonHandAiguY: 'Main Aigu Y',
  gonHandAiguScale: 'Main Aigu — Grossissement',
  gonWindUpLiftY: 'Élan Main Levée Y',
  gonWindUpScale: 'Élan Main Scale',
  gonHandBaseWidth: 'Épaisseur base Main',
  gonTipGraveX: 'Bout Grave X',
  gonTipGraveY: 'Bout Grave Y (Haut)',
  gonTipAiguX: 'Bout Aigu X',
  gonTipAiguY: 'Bout Aigu Y (Bas)',
  gonTipLiftY: "Hauteur levée à l'élan",
  gonTipWindUpScale: 'Grossissement Élan',
  gonTipImpactScale: 'Grossissement Impact',
  gonTipBaseWidth: 'Largeur base Bout plat',
  gonWeakRatio: 'Ratio Coups Faibles (g/a)',
  gonStrikeDur: 'Durée frappe (ms)',
  gonReturnSpeed: 'Vitesse retour',
  gonStayLow: 'Maintien bas (→g/a)',
  gonLiftHigh: 'Armé haut (→G/A)',
  gonMetalCrush: 'Écrasement métal',
  gonMetalRebound: 'Rebond métal',
  gonBevel: 'Tranche bout',
  gonShadowDepth: 'Prof. ombre',
  gonShadowOpac: 'Opac. ombre',
};

const PT: typeof FR = {
  gonGlobalX: 'Desloc. global X (Ext.)',
  gonGlobalY: 'Desloc. global Y',
  gonHandGraveX: 'Mão Grave X',
  gonHandGraveY: 'Mão Grave Y',
  gonHandGraveScale: 'Mão Grave — Escala',
  gonHandAiguX: 'Mão Agudo X',
  gonHandAiguY: 'Mão Agudo Y',
  gonHandAiguScale: 'Mão Agudo — Escala',
  gonWindUpLiftY: 'Impulso Mão Altura Y',
  gonWindUpScale: 'Impulso Mão Escala',
  gonHandBaseWidth: 'Espessura base Mão',
  gonTipGraveX: 'Ponta Grave X',
  gonTipGraveY: 'Ponta Grave Y (Cima)',
  gonTipAiguX: 'Ponta Agudo X',
  gonTipAiguY: 'Ponta Agudo Y (Baixo)',
  gonTipLiftY: 'Altura de impulso',
  gonTipWindUpScale: 'Escala Impulso',
  gonTipImpactScale: 'Escala Impacto',
  gonTipBaseWidth: 'Largura ponta plana',
  gonWeakRatio: 'Razão Golpes Fracos (g/a)',
  gonStrikeDur: 'Duração golpe (ms)',
  gonReturnSpeed: 'Velocidade retorno',
  gonStayLow: 'Manter baixo (→g/a)',
  gonLiftHigh: 'Armar alto (→G/A)',
  gonMetalCrush: 'Compressão metal',
  gonMetalRebound: 'Rebote metal',
  gonBevel: 'Chanfro ponta',
  gonShadowDepth: 'Prof. sombra',
  gonShadowOpac: 'Opac. sombra',
};

export type AoVivoGongueStrings = typeof FR;
export function getAoVivoGongueStrings(lang: string): AoVivoGongueStrings {
  return lang === 'pt' ? PT : FR;
}
