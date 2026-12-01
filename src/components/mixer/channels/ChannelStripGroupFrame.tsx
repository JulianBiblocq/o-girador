import React from 'react';

export interface ChannelStripGroupFrameData {
  horizBg: string;
  vertBg: string;
  thicknessPx: number;
  showLeft: boolean;
  showRight: boolean;
  isPilotTrack: boolean;
}

/**
 * Cadre multi-membres juxtaposé sans moyenne RGB pour les tranches de Console (115px box-border).
 * N'affecte pas le flux horizontal ; affiche le retour supérieur en « L » sur la piste pilote.
 */
export const ChannelStripGroupFrame: React.FC<{ frame: ChannelStripGroupFrameData | null }> = ({ frame }) => {
  if (!frame) return null;
  const { horizBg, vertBg, thicknessPx: t, showLeft, showRight, isPilotTrack } = frame;

  return (
    <div className="absolute inset-0 pointer-events-none z-[4]" aria-hidden="true">
      <div className="absolute left-0 right-0 top-0" style={{ height: `${t}px`, background: horizBg }} />
      <div className="absolute left-0 right-0 bottom-0" style={{ height: `${t}px`, background: horizBg }} />
      {showLeft && (
        <div className="absolute left-0 top-0 bottom-0" style={{ width: `${t}px`, background: vertBg }} />
      )}
      {showRight && (
        <div className="absolute right-0 top-0 bottom-0" style={{ width: `${t}px`, background: vertBg }} />
      )}
      {isPilotTrack && (
        <>
          <div
            className="absolute left-0 bottom-0"
            style={{ top: `${t}px`, width: '5px', background: vertBg }}
          />
          <div
            className="absolute left-0 right-0"
            style={{ top: `${t}px`, height: '4px', background: horizBg }}
          />
        </>
      )}
    </div>
  );
};
