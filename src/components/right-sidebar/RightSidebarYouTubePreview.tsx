import React, { useEffect, useState } from 'react';
import { Monitor, Smartphone, Video } from 'lucide-react';
import type { Language, VideoOrientationPreference } from '../../types';
import { useSequencerStore } from '../../stores/useSequencerStore';
import { useVideoOrientation } from '../../hooks/useVideoOrientation';
import { resolveVideoMediaSource } from '../../utils/videoOrientationHelpers';

interface RightSidebarYouTubePreviewProps {
  youtubeUrl: string;
  videoOrientation?: VideoOrientationPreference;
  onVideoOrientationChange?: (next: VideoOrientationPreference) => void;
  lang: Language;
}

/**
 * Lecteur vidéo Cordel à orientation auto-adaptée & sauvegardable (9:16 Portrait / 16:9 Paysage) :
 * - Façade légère miniature sur YouTube (0 `<iframe>` avant clic, démontage automatique en lecture).
 * - Supporte YouTube (`/shorts/` converti en `/embed/`), Vimeo et fichiers `<video>` directs.
 * - La détection automatique ne mute jamais `metadata` ni `isDirty`.
 */
export const RightSidebarYouTubePreview: React.FC<RightSidebarYouTubePreviewProps> = ({
  youtubeUrl,
  videoOrientation,
  onVideoOrientationChange,
  lang,
}) => {
  const isPlaying = useSequencerStore((s) => s.isPlaying);
  const [isIframeRequested, setIsIframeRequested] = useState(false);

  const { orientation, preference, handleVideoLoadedMetadata } = useVideoOrientation({
    url: youtubeUrl,
    savedOrientation: videoOrientation,
  });

  useEffect(() => {
    setIsIframeRequested(false);
  }, [youtubeUrl]);

  useEffect(() => {
    if (isPlaying && isIframeRequested) setIsIframeRequested(false);
  }, [isPlaying, isIframeRequested]);

  const media = resolveVideoMediaSource(youtubeUrl);
  if (!media) return null;

  const isPortrait = orientation === 'portrait';
  const showIframe = isIframeRequested && !isPlaying;
  const frameBoxClass = isPortrait
    ? 'aspect-[9/16] max-h-[460px] w-auto mx-auto rounded-none border-2 border-[var(--cordel-border)] shadow-[2px_2px_0px_var(--cordel-shadow-color)]'
    : 'aspect-video w-full rounded-none border-2 border-[var(--cordel-border)] shadow-[2px_2px_0px_var(--cordel-shadow-color)]';

  const options: Array<{ id: VideoOrientationPreference; label: string; icon?: 'portrait' | 'landscape' }> = [
    { id: 'auto', label: 'Auto' },
    { id: 'portrait', label: lang === 'pt' ? 'Retrato' : 'Portrait', icon: 'portrait' },
    { id: 'landscape', label: lang === 'pt' ? 'Paisagem' : 'Paysage', icon: 'landscape' },
  ];

  return (
    <div className="mt-2.5 flex flex-col items-center w-full gap-1.5">
      <div className="w-full flex items-center justify-between gap-1.5 flex-wrap">
        <span className="text-[10px] font-bold text-[var(--cordel-text)] uppercase font-cactus opacity-80 flex items-center gap-1 truncate">
          <Video className="w-3.5 h-3.5 shrink-0 opacity-75" />
          <span className="truncate">
            {isPortrait ? '9:16' : '16:9'}
          </span>
        </span>

        {onVideoOrientationChange && (
          <div
            role="group"
            aria-label={lang === 'pt' ? 'Formato do vídeo' : 'Format vidéo'}
            className="inline-flex items-stretch border-2 border-[var(--cordel-border)] bg-[var(--cordel-bg)] shadow-[2px_2px_0px_var(--cordel-shadow-color)] rounded-none"
          >
            {options.map((opt, idx) => {
              const active = preference === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => onVideoOrientationChange(opt.id)}
                  className={`px-1.5 py-0.5 text-[10px] font-cactus font-bold uppercase rounded-none flex items-center gap-1 cursor-pointer transition-colors ${
                    idx > 0 ? 'border-l border-[var(--cordel-border)]' : ''
                  } ${
                    active
                      ? 'bg-[var(--cordel-text)] text-[var(--cordel-bg)]'
                      : 'bg-[var(--cordel-bg)] text-[var(--cordel-text)] hover:bg-[var(--cordel-surface-elevated)]'
                  }`}
                >
                  {opt.icon === 'portrait' && <Smartphone size={11} className="shrink-0" />}
                  {opt.icon === 'landscape' && <Monitor size={11} className="shrink-0" />}
                  <span>{opt.label}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      <div className={`overflow-hidden relative bg-[var(--cordel-surface)] ${frameBoxClass}`}>
        {media.kind === 'direct' ? (
          <video
            src={media.directUrl}
            controls
            playsInline
            preload="metadata"
            onLoadedMetadata={handleVideoLoadedMetadata}
            className="w-full h-full object-contain bg-black"
          />
        ) : media.kind === 'vimeo' ? (
          <iframe
            width="100%"
            height="100%"
            src={media.embedUrl}
            title="Vimeo Video"
            frameBorder="0"
            allow="autoplay; fullscreen; picture-in-picture"
            allowFullScreen
          />
        ) : showIframe ? (
          <iframe
            width="100%"
            height="100%"
            src={media.embedUrl}
            title="YouTube Video"
            frameBorder="0"
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
            allowFullScreen
          />
        ) : (
          <button
            type="button"
            onClick={() => setIsIframeRequested(true)}
            aria-label={lang === 'fr' ? 'Charger la vidéo de référence' : 'Carregar vídeo de referência'}
            className="relative w-full h-full block cursor-pointer group focus:outline-none"
          >
            <img
              src={media.thumbUrl}
              alt=""
              loading="lazy"
              decoding="async"
              className="w-full h-full object-cover opacity-90 group-hover:opacity-100 transition-opacity"
            />
            <span className="absolute inset-0 flex items-center justify-center pointer-events-none">
              <span className="w-12 h-12 rounded-none bg-[var(--cordel-parchment-bg)] text-[var(--cordel-ink-dark)] border-2 border-[var(--cordel-ink-dark)] shadow-[3px_3px_0px_var(--cordel-ink-dark)] flex items-center justify-center group-hover:bg-[var(--cordel-wood)] group-hover:text-[var(--cordel-parchment-bg)] group-hover:-translate-y-0.5 transition-all">
                <svg viewBox="0 0 24 24" className="w-5 h-5 fill-current translate-x-[1px]" aria-hidden="true">
                  <polygon points="5,3.5 20,12 5,20.5" />
                </svg>
              </span>
            </span>
          </button>
        )}
      </div>
    </div>
  );
};
