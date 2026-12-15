/**
 * aoVivoLabTabsConfig.ts — Onglets et modes d'aperçu localisés FR/PT-BR de la barre Lab Ao Vivo.
 */

import { AlfaiaLeftStickMode } from '../../audio/animations/alfaiaKinematics';
import { AoVivoMobileFamily } from '../../audio/animations/aoVivoMobileOffsets';
import { GonguePosePreview } from '../../audio/animations/gongueKinematics';
import { TimbalPosePreview } from '../../audio/animations/timbalKinematics';
import { AgbeLabTabId } from './AoVivoAgbeLabSliders';
import { CaixaLabTabId } from './AoVivoCaixaLabSliders';
import { GongueLabTabId } from './AoVivoGongueLabSliders';
import { MineiroLabTabId } from './AoVivoMineiroLabSliders';
import { AlfaiaLabTabId } from './AoVivoSticksLabSliders';
import { TimbalLabTabId } from './AoVivoTimbalLabSliders';
import { getAoVivoLabUiStrings } from './aoVivoLabUiI18n';
import { TesterFamily } from './aoVivoTesterCatalog';
import { normalizeAoVivoFamily } from './resolveAoVivoFamily';

export const detectAoVivoLabFamily = (id: string): TesterFamily => {
  const fam = normalizeAoVivoFamily(id);
  if (fam === 'caixa' || fam === 'tarol') return 'caixa';
  if (fam === 'gongue' || fam === 'timbal' || fam === 'agbe' || fam === 'mineiro') return fam;
  return 'alfaia';
};

export const LAB_INSTRUMENT_BUTTONS: { id: AoVivoMobileFamily; label: string }[] = [
  { id: 'alfaia', label: 'Alfaia' }, { id: 'caixa', label: 'Caixa' }, { id: 'tarol', label: 'Tarol' },
  { id: 'gongue', label: 'Gonguê' }, { id: 'timbal', label: 'Timbal' }, { id: 'agbe', label: 'Agbê' }, { id: 'mineiro', label: 'Mineiro' },
];

export function getAoVivoLabTabsAndModes(lang: string) {
  const s = getAoVivoLabUiStrings(lang);
  const alfaiaModes: { id: AlfaiaLeftStickMode; label: string }[] = [
    { id: 'auto', label: "Auto ('I')" }, { id: 'macaneta', label: s.modeMacaneta }, { id: 'fina', label: s.modeFina }, { id: 'bacalhau', label: 'Bacalhau' },
  ];
  const gongueModes: { id: GonguePosePreview; label: string }[] = [
    { id: 'auto', label: 'Auto' }, { id: 'grave_impact', label: 'Imp. G' }, { id: 'grave_windup', label: s.modeWindupG }, { id: 'aigu_impact', label: 'Imp. A' }, { id: 'aigu_windup', label: s.modeWindupA },
  ];
  const timbalModes: { id: TimbalPosePreview; label: string }[] = [
    { id: 'auto', label: 'Auto' }, { id: 'rest', label: s.modeRest }, { id: 'grave', label: s.modeGrave }, { id: 'slap', label: 'Slap (S)' }, { id: 'aberto', label: 'Aberto (A)' },
  ];
  const alfaiaTabs: { id: AlfaiaLabTabId; label: string }[] = [
    { id: 'macaneta', label: s.tabMacaneta }, { id: 'fina', label: s.tabFina }, { id: 'bacalhau', label: s.tabBacalhau }, { id: 'transitions', label: s.tabTransitions }, { id: 'motion', label: s.tabMotion }, { id: 'special', label: s.tabSpecial },
  ];
  const caixaTabs: { id: CaixaLabTabId; label: string }[] = [
    { id: 'stick', label: s.tabStick }, { id: 'rimshot', label: s.tabRimshot }, { id: 'rufada', label: s.tabRufada }, { id: 'transitions', label: s.tabTransitions }, { id: 'motion', label: s.tabMotion }, { id: 'special', label: s.tabSpecial },
  ];
  const gongueTabs: { id: GongueLabTabId; label: string }[] = [
    { id: 'hand', label: s.tabHand }, { id: 'grave', label: s.tabGraveTip }, { id: 'aigu', label: s.tabAiguTip }, { id: 'metal', label: s.tabMetal },
  ];
  const timbalTabs: { id: TimbalLabTabId; label: string }[] = [
    { id: 'anatomy', label: s.tabAnatomy }, { id: 'grave_aberto', label: s.tabGraveAberto }, { id: 'slap_preso', label: s.tabSlapPreso }, { id: 'transitions', label: s.tabTransitions }, { id: 'flas_physics', label: s.tabFlasPhysics },
  ];
  const agbeTabs: { id: AgbeLabTabId; label: string }[] = [
    { id: 'pendulum', label: s.tabPendulum }, { id: 'salto_volta', label: s.tabSaltoVolta }, { id: 'kinematics', label: s.tabAgbeKin },
  ];
  const mineiroTabs: { id: MineiroLabTabId; label: string }[] = [
    { id: 'push', label: s.tabPush }, { id: 'pull_lado', label: s.tabPullLado }, { id: 'kinematics', label: s.tabMineiroKin },
  ];
  return { alfaiaModes, gongueModes, timbalModes, alfaiaTabs, caixaTabs, gongueTabs, timbalTabs, agbeTabs, mineiroTabs };
}
