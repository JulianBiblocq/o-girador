import React from 'react';
import { ASSETS_BASE_URL } from '../../data';
import { useSequencerStore } from '../../stores/useSequencerStore';
import { CircleInfoBadges } from './CircleInfoBadges';
import { CircleCenterOverlay } from './CircleCenterOverlay';
import { CircleDrumstickOverlay } from './CircleDrumstickOverlay';
import { CircleHitAndHaloOverlay } from './CircleHitAndHaloOverlay';
import { CircleSweepBroomOverlay } from './CircleSweepBroomOverlay';
import { CircleVocalToolbar } from './CircleVocalToolbar';
import { AoVivoOverlay } from '../AoVivoOverlay';
import { BluetoothListeningBadge } from '../bluetooth/BluetoothListeningBadge';
import { StrokeInfoPopover } from '../pedagogy/StrokeInfoPopover';

interface CircleSequencerViewProps {
  state: any;
}

export const CircleSequencerView: React.FC<CircleSequencerViewProps> = ({ state }) => {
  const {
    isActive, lang, timeSig, activeBpm, activeVol,
    bgCanvasRef, canvasRef, hitCanvasRef, karaokeCanvasRef, needleGroupRef, broomGroupRef,
    haloGroupRef, haloOuterRef, haloInnerRef, visibleTrackCount,
    centerOverlayRef, centerAfficheurRef, centerOverlayImgRef, centerOverlayTintRef, centerOverlayTextRef,
    isCenterShaking, isLetraActive, toggleLetraActive, vocalMode, setVocalMode,
    handleCanvasPointerDown, pedagogyTarget, setPedagogyTarget, isMobile,
  } = state;
  const mobileViewMode = useSequencerStore((s) => s.mobileViewMode);

  return (
    <div
      id="circle-sequencer-panel"
      onContextMenu={(e) => e.preventDefault()}
      className="flex-grow flex items-center justify-center bg-[var(--cordel-bg)] relative p-2.5 overflow-hidden w-full h-full select-none"
      style={{ display: isActive ? 'flex' : 'none' }}
    >
      <div
        className="absolute inset-0 pointer-events-none bg-cover bg-center bg-no-repeat select-none z-0 invert mix-blend-multiply opacity-20 dark:invert-0 dark:opacity-25 dark:mix-blend-normal"
        style={{ backgroundImage: `url(${ASSETS_BASE_URL}Pictures/atelier.png)` }}
        aria-hidden="true"
      />

      {!isMobile && (
        <CircleInfoBadges
          timeSig={timeSig} activeBpm={activeBpm} activeVol={activeVol}
          lang={lang} hideBpmBadge={mobileViewMode === 'percussion'} hideFormulaBadge={true}
        />
      )}

      <div
        className="relative flex-1 w-full h-full min-w-0 min-h-0 max-w-[800px] flex items-center justify-center overflow-hidden py-2"
        style={{ containerType: 'size' }}
      >
        <div
          className="relative aspect-square shrink-0 flex items-center justify-center"
          style={{ width: 'min(100cqw, 100cqh)', height: 'min(100cqw, 100cqh)', maxWidth: '100%', maxHeight: '100%' }}
        >
          {/* z-0 : Peau d'Alfaia statique, cerclages, anneaux pointillés et noms à 12h (0 FPS en lecture) */}
          <canvas
            ref={bgCanvasRef}
            width={isMobile ? 600 : 1200}
            height={isMobile ? 600 : 1200}
            className="absolute inset-0 w-full h-full block aspect-square pointer-events-none select-none z-0"
            aria-hidden="true"
          />

          {/* z-[1] : Balai Xilogravura +180° au ras de la peau (sous les pastilles, synchronisé à 0.000° sur la baguette) */}
          <CircleSweepBroomOverlay broomGroupRef={broomGroupRef} />

          {/* z-[2] : Pastilles rythmiques discrètes depuis l'Atlas 2048×2048 (zéro clip, 0.00 ms/frame hors changement de pas) */}
          <canvas
            ref={canvasRef}
            data-tour-id="roda-canvas"
            width={isMobile ? 600 : 1200}
            height={isMobile ? 600 : 1200}
            onContextMenu={(e) => { e.preventDefault(); e.stopPropagation(); }}
            onPointerDown={handleCanvasPointerDown}
            className="w-full h-full block aspect-square cursor-pointer select-none relative z-[2]"
            style={{ touchAction: 'none' }}
            role="application"
            aria-label={lang === 'pt' ? 'Roda de maracatu — sequenciador circular' : 'Roda de maracatu — séquenceur circulaire'}
          />

          {/* z-[3] : Rebond 60 FPS Zéro-GC des pas joués et halo métronomique (zéro pollution de stepsCanvas) */}
          <CircleHitAndHaloOverlay
            hitCanvasRef={hitCanvasRef} haloGroupRef={haloGroupRef}
            haloOuterRef={haloOuterRef} haloInnerRef={haloInnerRef} isMobile={isMobile}
          />

          {/* z-[5] : Baguette vectorielle GPU (au-dessus des pastilles, sous le médaillon central) */}
          <CircleDrumstickOverlay needleGroupRef={needleGroupRef} visibleTrackCount={visibleTrackCount ?? 0} />

          {/* z-[8] : Médaillon central Karaoké mis en cache */}
          <canvas
            ref={karaokeCanvasRef}
            width={isMobile ? 600 : 1200}
            height={isMobile ? 600 : 1200}
            className="absolute inset-0 w-full h-full block aspect-square pointer-events-none select-none z-[8]"
            style={{ display: isLetraActive ? 'block' : 'none' }}
            aria-hidden="true"
          />

          {/* z-10 : Signaux Mestre / Précompte / Marqueurs */}
          <CircleCenterOverlay
            centerOverlayRef={centerOverlayRef} centerAfficheurRef={centerAfficheurRef}
            centerOverlayImgRef={centerOverlayImgRef} centerOverlayTintRef={centerOverlayTintRef}
            centerOverlayTextRef={centerOverlayTextRef} isCenterShaking={isCenterShaking} isLetraActive={isLetraActive}
          />
        </div>
      </div>

      {!isMobile && (
        <CircleVocalToolbar
          isLetraActive={isLetraActive} toggleLetraActive={toggleLetraActive}
          vocalMode={vocalMode} setVocalMode={setVocalMode} lang={lang}
        />
      )}

      <BluetoothListeningBadge lang={lang} />
      <AoVivoOverlay />
      <StrokeInfoPopover target={pedagogyTarget} onClose={() => setPedagogyTarget(null)} />
    </div>
  );
};
