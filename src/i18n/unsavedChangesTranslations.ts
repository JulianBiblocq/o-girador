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
};

export type UnsavedChangesI18nKey = keyof typeof unsavedChangesTranslationsFr;

/**
 * Résout une clé de traduction bilingue FR / BR (`'fr' | 'pt'`).
 */
export function tUnsaved(lang: string | undefined, key: UnsavedChangesI18nKey): string {
  const dict = lang === 'pt' ? unsavedChangesTranslationsPt : unsavedChangesTranslationsFr;
  return dict[key] || unsavedChangesTranslationsFr[key];
}
