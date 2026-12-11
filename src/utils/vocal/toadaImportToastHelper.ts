/**
 * Notification toast bilingue FR / BR après import d'un pack Toada.
 */

export function notifyToadaPackImportToast(params: {
  lang: string;
  patternsCount: number;
  isNonDestructiveReimport: boolean;
  deployed: boolean;
  deployStartMeasureIdx?: number | null;
  deployRes?: any;
}): void {
  if (typeof window === 'undefined' || typeof CustomEvent === 'undefined') return;
  const { lang, patternsCount, isNonDestructiveReimport, deployed, deployStartMeasureIdx, deployRes } = params;
  const mNum = (deployStartMeasureIdx ?? 0) + 1;
  let toastMsg = isNonDestructiveReimport
    ? lang === 'fr'
      ? `Toada mise à jour en conservant les placements (${patternsCount} phrases)`
      : `Toada atualizada preservando os posicionamentos (${patternsCount} frases)`
    : lang === 'fr'
      ? `Toada importée dans la banque Toada (${patternsCount} phrases)`
      : `Toada importada no banco Toada (${patternsCount} frases)`;
  if (deployed) {
    if (deployRes?.stoppedAtTempoBoundary && deployRes.stoppedMeasureIdx !== null) {
      toastMsg =
        lang === 'fr'
          ? `Toada déroulée dès M${mNum} — arrêt avant M${deployRes.stoppedMeasureIdx + 1} (tempo incompatible > 30 %)`
          : `Toada posicionada a partir de M${mNum} — parada antes de M${deployRes.stoppedMeasureIdx + 1} (andamento incompatível > 30 %)`;
    } else {
      toastMsg =
        lang === 'fr'
          ? `Toada déroulée dès M${mNum} (${patternsCount} phrases)`
          : `Toada posicionada a partir de M${mNum} (${patternsCount} frases)`;
    }
  }
  window.dispatchEvent(new CustomEvent('app-toast', { detail: { type: 'success', message: toastMsg } }));
}
