import React from 'react';
import { useSequencer } from '../contexts/SequencerContext';
import { useAudio } from '../contexts/AudioContext';
import { useSequencerStore } from '../stores/useSequencerStore';
import { useDesktopWorkspaceStore } from '../stores/useDesktopWorkspaceStore';
import { CordelContextMenu } from './ui/CordelContextMenu';
import { HeaderBrand } from './header/HeaderBrand';
import { UndoIcon, RedoIcon } from './header/HeaderIcons';
import { HeaderMobileBar } from './header/HeaderMobileBar';
import { HeaderDesktopMenu } from './header/HeaderDesktopMenu';
import { HeaderViewSwitcher } from './header/HeaderViewSwitcher';
import { HeaderAuxiliaryControls } from './header/HeaderAuxiliaryControls';
import { useHeaderTabMenu } from './header/useHeaderTabMenu';
import { useHeaderProject } from './header/useHeaderProject';
import { HeaderProps } from './header/headerTypes';
import { useAuth } from '../contexts/AuthContext';
import { isMestreOrAdminProfile } from '../utils/presetPermissions';
import { UnsavedIndicatorBadge } from './header/UnsavedIndicatorBadge';

export type { HeaderProps };

const HeaderComponent: React.FC<HeaderProps> = (props) => {
  const { lang, setLang, handleUndo, handleRedo } = useSequencer();
  const { activePresetName: preset, handlePresetSelect } = useAudio();
  const { userProfile, currentUser } = useAuth();

  const canUndo = useSequencerStore((s) => s.tracksHistory.length > 0);
  const canRedo = useSequencerStore((s) => s.tracksRedoHistory.length > 0);
  const isPracticeMode = useSequencerStore((s) => s.isPracticeMode);
  const metadata = useSequencerStore((s) => s.metadata);
  const storeEditingTrackId = useSequencerStore((s) => s.editingTrackId);
  const isSatelliteEditor = useDesktopWorkspaceStore((s) => s.isSatelliteOpen && s.satelliteMode === 'editor');
  const isEditorOpen = storeEditingTrackId !== null && !isSatelliteEditor;

  const { tabContextMenu, setTabContextMenu, createTabTouchHandlers, getTabMenuItems } =
    useHeaderTabMenu(lang);

  const project = useHeaderProject(props.cloudPresets, preset);
  const onLangToggle = () => setLang(lang === 'pt' ? 'fr' : 'pt');
  const effectiveProfile = userProfile
    ? { ...userProfile, uid: userProfile.uid || currentUser?.uid || '' }
    : (currentUser ? { uid: currentUser.uid } : null);

  const sharedProjectProps = {
    lang,
    preset,
    songTitle: metadata?.toada,
    publicCloudPresets: project.publicCloudPresets,
    privateCloudPresets: project.privateCloudPresets,
    localPresets: props.localPresets || [],
    isCloudPresetsLoading: Boolean(props.isCloudPresetsLoading),
    showGroupCatalogue: project.showGroupCatalogue,
    groupLabel: project.groupLabel,
    groupLogo: project.groupLogo,
    defaultPresetId: project.groupDefaultPresetId,
    canSetDefaultPreset: isMestreOrAdminProfile(effectiveProfile) && project.canSetDefaultPreset,
    canEdit: project.isEditor,
    canToggleDraftPreset: project.canTogglePresetDraft,
    onSetDefaultPreset: project.handleSetDefaultPreset,
    onToggleDraft: project.handleToggleDraft,
    onPresetChange: handlePresetSelect,
    onExportTablature: props.onExportTablature,
    onOpenPaperWorkshop: props.onOpenPaperWorkshop,
    onCloudSave: props.onCloudSave,
    onToggleRightPanel: props.onToggleRightPanel,
    onViewModeToggle: props.onViewModeToggle,
    onOpenWallpaperModal: props.onOpenWallpaperModal,
    onAdminClick: props.onAdminClick,
  };

  if (props.isMobile) {
    return (
      <HeaderMobileBar
        props={props}
        sharedProjectProps={sharedProjectProps}
        onLangToggle={onLangToggle}
        handleUndo={handleUndo}
        handleRedo={handleRedo}
        canUndo={canUndo}
        canRedo={canRedo}
        isEditorOpen={isEditorOpen}
        metadata={metadata}
        preset={preset}
        lang={lang}
      />
    );
  }

  return (
    <div id="top-bar" className="w-full min-h-[68px] bg-[var(--cordel-bg)] border-b-2 border-[var(--cordel-border)] flex flex-wrap lg:flex-nowrap items-center justify-between px-3 xl:px-5 py-2 gap-1.5 xl:gap-2.5 z-[250] relative select-none shrink-0">
      <div className="flex xl:flex-1 min-w-0 items-center flex-nowrap gap-1.5 xl:gap-2.5 shrink-0">
        <HeaderBrand version={props.version} />
        <HeaderDesktopMenu {...sharedProjectProps} />
        {!isPracticeMode && (
          <div className="inline-flex items-center rounded-none shadow-[2px_2px_0px_var(--cordel-shadow-color)] ml-0.5 xl:ml-1.5 shrink-0">
            <button type="button" onClick={handleUndo} disabled={!canUndo} className="w-7 xl:w-8 h-8 flex items-center justify-center font-bold cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed bg-[var(--cordel-bg)] text-[var(--cordel-text)] hover:bg-[var(--cordel-text)] hover:text-[var(--cordel-bg)] border-2 border-r border-[var(--cordel-border)] transition-colors" title={lang === 'pt' ? 'Desfazer (Ctrl+Z)' : 'Annuler (Ctrl+Z)'}>
              <UndoIcon className="w-4 h-4" />
            </button>
            <button type="button" onClick={handleRedo} disabled={!canRedo} className="w-7 xl:w-8 h-8 flex items-center justify-center font-bold cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed bg-[var(--cordel-bg)] text-[var(--cordel-text)] hover:bg-[var(--cordel-text)] hover:text-[var(--cordel-bg)] border-2 border-l-0 border-[var(--cordel-border)] transition-colors" title={lang === 'pt' ? 'Refazer (Ctrl+Y)' : 'Rétablir (Ctrl+Y)'}>
              <RedoIcon className="w-4 h-4" />
            </button>
          </div>
        )}
        <UnsavedIndicatorBadge lang={lang} onCloudSave={props.onCloudSave} />
      </div>
      <HeaderViewSwitcher lang={lang} viewMode={props.viewMode} onViewModeToggle={props.onViewModeToggle} isEditorOpen={isEditorOpen} createTabTouchHandlers={createTabTouchHandlers} onOpenInstrumentEditor={props.onOpenInstrumentEditor} />
      <HeaderAuxiliaryControls
        lang={lang}
        isDarkMode={props.isDarkMode}
        onToggleDarkMode={props.onToggleDarkMode}
        onLangToggle={onLangToggle}
        showInstallButton={props.showInstallButton}
        onInstallClick={props.onInstallClick}
        onOpenWallpaperModal={props.onOpenWallpaperModal}
        onAdminClick={props.onAdminClick}
      />
      {tabContextMenu && (
        <CordelContextMenu x={tabContextMenu.x} y={tabContextMenu.y} title={tabContextMenu.title} items={getTabMenuItems()} onClose={() => setTabContextMenu(null)} />
      )}
    </div>
  );
};

export const Header = React.memo(HeaderComponent);
