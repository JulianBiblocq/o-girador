import { TourPrepareCallbacks } from './tourTypes';
import { useSequencerStore, isToadaChild } from '../../stores/useSequencerStore';
import { useSequencerSettingsStore } from '../../stores/useSequencerSettingsStore';
import { useDesktopWorkspaceStore } from '../../stores/useDesktopWorkspaceStore';

export function ensureRodaSurface(openPistas = false): void {
  useSequencerSettingsStore.getState().setIsSettingsOpen(false);
  useSequencerStore.getState().closeDetailEditor();
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('app-change-view-mode', { detail: { viewMode: 'roda' } }));
  }
  useSequencerStore.setState({ isTracksCollapsed: !openPistas });
}

export function resetToCleanStudioRoda(): void {
  const settings = useSequencerSettingsStore.getState();
  if (settings.isSettingsOpen) settings.setIsSettingsOpen(false);
  const seq = useSequencerStore.getState();
  if (seq.editingTrackId !== null && !useDesktopWorkspaceStore.getState().isSatelliteOpen) {
    seq.closeDetailEditor();
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('app-change-view-mode', { detail: { viewMode: 'roda' } }));
  }
  useSequencerStore.setState({ isTracksCollapsed: true });
}

export function ensureEditorOpenForTour(cb?: TourPrepareCallbacks): void {
  useSequencerSettingsStore.getState().setIsSettingsOpen(false);
  const seq = useSequencerStore.getState();
  if (seq.editingTrackId === null) {
    const first =
      seq.tracks.find((tr) => !isToadaChild(tr, seq.tracks) && (!tr.isBusFolder || tr.isLinkFolder)) ||
      seq.tracks[0];
    if (first) {
      seq.setEditingTrackId(first.id);
      cb?.markEditorOpened();
    }
  }
}

export function ensureOficinaOpenForTour(cb?: TourPrepareCallbacks): void {
  const seq = useSequencerStore.getState();
  if (seq.editingTrackId !== null && !useDesktopWorkspaceStore.getState().isSatelliteOpen) {
    seq.closeDetailEditor();
  }
  const settings = useSequencerSettingsStore.getState();
  if (!settings.isSettingsOpen) {
    settings.setActiveSection('lutherie');
    settings.setIsSettingsOpen(true);
    cb?.markOficinaOpened();
  }
}
