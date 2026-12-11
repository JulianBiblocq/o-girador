/**
 * Dictionnaire bilingue FR / BR (clé interne `pt`) pour le bouclier anti-perte
 * des modifications non enregistrées et la copie Chantier co-auteur.
 */

export const unsavedChangesTranslationsFr = {
  badgeLabel: 'Non enregistré',
  badgeTooltip: 'Modifications non enregistrées — cliquer pour sauvegarder',
  modalTitle: 'Modifications non enregistrées',
  modalSubtitle: 'Votre partition actuelle contient des changements non sauvegardés sur le Cloud.',
  coauthorNoticePrefix: 'Vous avez modifié une base de « ',
  coauthorNoticeSuffix:
    ' ». Donnez un nouveau titre pour enregistrer une copie à votre nom (en Chantier, masqué aux élèves).',
  newSongNotice:
    'Ce morceau n’est pas encore enregistré sur le Cloud. Saisissez un titre pour créer un nouveau Chantier.',
  renameCopyNotice:
    'Titre modifié : la sauvegarde créera une nouvelle copie en Chantier sans écraser l’original.',
  lockedPresetNoticePrefix: 'Le morceau officiel « ',
  lockedPresetNoticeSuffix:
    ' » est verrouillé. Passez par la sauvegarde complète pour le déverrouiller volontairement, ou saisissez un titre distinct pour créer une copie en Chantier.',
  titleDivergenceNotice:
    'Le titre de la partition diffère du morceau lié précédemment : le lien Cloud a été détaché pour éviter tout écrasement croisé.',
  openFullSaveModal: 'Ouvrir la sauvegarde complète',
  titleLabel: 'Titre du morceau',
  titlePlaceholder: 'Donnez un titre à votre nouveau chantier…',
  homonymConflict:
    'Ce titre est déjà utilisé par un morceau du Mestre dans ce groupe. Veuillez choisir un titre distinct.',
  saveAndContinue: 'Sauvegarder et continuer',
  saveDraftAndContinue: 'Enregistrer en chantier et continuer',
  saving: 'Enregistrement…',
  discardChanges: 'Ignorer les modifications',
  cancel: 'Annuler',
  saveSuccessToast: 'Sauvegardé dans le Cloud !',
  saveGenericError: 'Impossible d’enregistrer les modifications pour le moment.',
  closeAria: 'Fermer',
  backupBannerTitle: 'Brouillon ignoré récupérable',
  backupUntitled: 'Sans titre',
  backupMeasuresShort: 'mes.',
  backupRestoreAction: 'Restaurer',
  backupDismissAria: 'Supprimer le brouillon récupérable',
  reloadModalTitle: "ACTUALISER L'ATELIER ?",
  reloadModalMessage:
    'Vos dernières modifications ne sont pas encore sauvegardées dans le catalogue Cloud. Votre brouillon local reste préservé sur cet appareil.',
  reloadSaveAction: 'Sauvegarder',
  reloadConfirmAction: 'Actualiser',
  reloadingAction: 'Actualisation…',
};

export const unsavedChangesTranslationsPt: Record<keyof typeof unsavedChangesTranslationsFr, string> = {
  badgeLabel: 'Não salvo',
  badgeTooltip: 'Alterações não salvas — clique para salvar',
  modalTitle: 'Alterações não salvas',
  modalSubtitle: 'Sua partitura atual contém mudanças não salvas na Nuvem.',
  coauthorNoticePrefix: 'Você modificou uma base de « ',
  coauthorNoticeSuffix:
    ' ». Dê um novo título para salvar uma cópia em seu nome (em Obras, oculto aos alunos).',
  newSongNotice:
    'Esta música ainda não foi salva na Nuvem. Digite um título para criar um novo rascunho.',
  renameCopyNotice:
    'Título alterado: salvar criará uma nova cópia em Obras sem sobrescrever o original.',
  lockedPresetNoticePrefix: 'A música oficial « ',
  lockedPresetNoticeSuffix:
    ' » está bloqueada. Abra o salvamento completo para desbloqueá-la voluntariamente ou digite um título distinto para criar uma cópia em Obras.',
  titleDivergenceNotice:
    'O título da partitura difere da música vinculada anteriormente: o vínculo na Nuvem foi desacoplado para evitar sobrescrita cruzada.',
  openFullSaveModal: 'Abrir salvamento completo',
  titleLabel: 'Título da música',
  titlePlaceholder: 'Dê um título ao seu novo rascunho…',
  homonymConflict:
    'Este título já é usado por uma música do Mestre neste grupo. Escolha um título distinto.',
  saveAndContinue: 'Salvar e continuar',
  saveDraftAndContinue: 'Salvar em obras e continuar',
  saving: 'Salvando…',
  discardChanges: 'Ignorar alterações',
  cancel: 'Cancelar',
  saveSuccessToast: 'Salvo na Nuvem!',
  saveGenericError: 'Não foi possível salvar as alterações no momento.',
  closeAria: 'Fechar',
  backupBannerTitle: 'Rascunho ignorado recuperável',
  backupUntitled: 'Sem título',
  backupMeasuresShort: 'comp.',
  backupRestoreAction: 'Restaurar',
  backupDismissAria: 'Descartar rascunho recuperável',
  reloadModalTitle: 'ATUALIZAR O ATELIÊ?',
  reloadModalMessage:
    'Suas últimas alterações ainda não foram salvas no catálogo na Nuvem. Seu rascunho local permanece preservado neste dispositivo.',
  reloadSaveAction: 'Salvar',
  reloadConfirmAction: 'Atualizar',
  reloadingAction: 'Atualizando…',
};

export type UnsavedChangesI18nKey = keyof typeof unsavedChangesTranslationsFr;

/**
 * Résout une clé de traduction bilingue FR / BR (`'fr' | 'pt'`).
 */
export function tUnsaved(lang: string | undefined, key: UnsavedChangesI18nKey): string {
  const dict = lang === 'pt' ? unsavedChangesTranslationsPt : unsavedChangesTranslationsFr;
  return dict[key] || unsavedChangesTranslationsFr[key];
}
