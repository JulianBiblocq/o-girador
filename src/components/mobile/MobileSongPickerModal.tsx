
import React from 'react';
import { X } from 'lucide-react';
import { PresetAccordionSelector } from '../PresetAccordionSelector';
import { useHeaderProject } from '../header/useHeaderProject';
import { useSequencerStore } from '../../stores/useSequencerStore';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  localPresets: any[];
  cloudPresets: any[];
  activePreset: string;
  onPresetChange: (val: string) => void;
  lang: 'fr' | 'pt';
}

export const MobileSongPickerModal: React.FC<Props> = ({
  isOpen,
  onClose,
  localPresets,
  cloudPresets,
  activePreset,
  onPresetChange,
  lang,
}) => {
  const metadata = useSequencerStore((s) => s.metadata);
  const project = useHeaderProject(cloudPresets, activePreset);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-3 backdrop-blur-xs select-none">
      <div className="bg-[var(--cordel-bg)] text-[var(--cordel-text)] border-2 border-[var(--cordel-border)] w-full max-w-sm max-h-[80vh] flex flex-col shadow-2xl overflow-hidden">
        <div className="p-2.5 border-b-2 border-[var(--cordel-border)] flex items-center justify-between bg-[var(--cordel-surface)]">
          <span className="font-cactus font-bold text-xs uppercase tracking-wider text-[var(--cordel-text)]">
            {lang === 'pt' ? 'Escolher uma música' : 'Choisir un morceau'}
          </span>
          <button type="button" onClick={onClose} className="p-1 text-[var(--cordel-text)] hover:text-[var(--cordel-accent-readable)]" aria-label={lang === 'pt' ? 'Fechar' : 'Fermer'}>
            <X size={16} />
          </button>
        </div>
        <div className="p-2 overflow-y-auto flex-1">
          <PresetAccordionSelector
            lang={lang}
            activePreset={activePreset}
            currentSongTitle={metadata?.toada}
            publicCloudPresets={project.publicCloudPresets}
            privateCloudPresets={project.privateCloudPresets}
            localPresets={localPresets}
            isCloudPresetsLoading={false}
            showGroupCatalogue={project.showGroupCatalogue}
            groupLabel={project.groupLabel}
            groupLogo={project.groupLogo}
            defaultPresetId={project.groupDefaultPresetId}
            canSetDefaultPreset={project.canSetDefaultPreset}
            canEdit={project.isEditor}
            canToggleDraftPreset={project.canTogglePresetDraft}
            onSetDefaultPreset={project.handleSetDefaultPreset}
            onToggleDraft={project.handleToggleDraft}
            onSelectPreset={(val) => { onPresetChange(val); onClose(); }}
            onCloseMenu={onClose}
          />
        </div>
      </div>
    </div>
  );
};
