export type WallpaperTranslationKey =
  | 'scopeLabel'
  | 'scopeGlobal'
  | 'scopeGroup'
  | 'resetGroupOverride'
  | 'inheritGlobal'
  | 'defaultEcosystem'
  | 'overrideActiveHint'
  | 'groupScopeInfo'
  | 'saving'
  | 'saveError';

export const WALLPAPER_TRANSLATIONS_FR: Record<WallpaperTranslationKey, string> = {
  scopeLabel: "Portée de l'application",
  scopeGlobal: 'Global (Tout O Girador)',
  scopeGroup: 'Groupe actif',
  resetGroupOverride: 'Réinitialiser la surcharge du groupe',
  inheritGlobal: 'Hériter du global',
  defaultEcosystem: 'Par défaut (Écosystème)',
  overrideActiveHint: 'Ce groupe surcharge actuellement le motif global.',
  groupScopeInfo: 'Appliqué à tous les membres du groupe actif.',
  saving: 'Enregistrement...',
  saveError: "Erreur lors de l'enregistrement du papier peint.",
};

export const WALLPAPER_TRANSLATIONS_PT: Record<WallpaperTranslationKey, string> = {
  scopeLabel: 'Alcance da aplicação',
  scopeGlobal: 'Global (Todo o O Girador)',
  scopeGroup: 'Grupo ativo',
  resetGroupOverride: 'Redefinir sobrecarga do grupo',
  inheritGlobal: 'Herdar do global',
  defaultEcosystem: 'Padrão (Ecossistema)',
  overrideActiveHint: 'Este grupo sobrescreve o padrão global no momento.',
  groupScopeInfo: 'Aplicado a todos os membros do grupo ativo.',
  saving: 'Salvando...',
  saveError: 'Erro ao salvar o papel de parede.',
};

export function getWallpaperTranslations(isPt: boolean): Record<WallpaperTranslationKey, string> {
  return isPt ? WALLPAPER_TRANSLATIONS_PT : WALLPAPER_TRANSLATIONS_FR;
}
