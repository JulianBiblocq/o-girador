import React from 'react';
import { CSS } from '@dnd-kit/utilities';
import { TrackGroup } from '../../../types';
import { TrackMeta } from '../../../stores/useSequencerStore';
import { instrumentsConfig } from '../../../data';
import {
  getBusColor,
  getBusMemberColors,
  getBusStripeGradient,
  getContrastColor,
  getInstrumentPrimaryStrongColor,
  getRootLinkGroupId,
  getTopParentBusId,
} from '../../../utils/colorHelpers';
import { getTrackGroupVisual } from '../../workspace/trackGroupVisual';
import type { ChannelStripGroupFrameData } from './ChannelStripGroupFrame';

export function computeChannelStripStyles({
  track,
  tracksMeta,
  inst,
  busPosition,
  linkPosition,
  isDragOver,
  transform,
  transition,
  activeWagonSize,
  isWagonMember,
  isDraggingWagon,
}: {
  track: TrackGroup | TrackMeta;
  tracksMeta: TrackMeta[];
  inst: any;
  busPosition: 'first' | 'middle' | 'last' | 'none';
  linkPosition: 'first' | 'middle' | 'last' | 'none';
  isDragOver: boolean;
  transform: any;
  transition: any;
  activeWagonSize: number;
  isWagonMember: boolean;
  isDraggingWagon: boolean;
}) {
  const isInsideBusBlock = busPosition === 'first' || busPosition === 'middle';
  const isInsideLinkBlock = linkPosition === 'first' || linkPosition === 'middle';
  const groupStyle: React.CSSProperties = {
    marginRight: isInsideBusBlock || isInsideLinkBlock ? '0px' : '16px',
  };

  const topBusId = getTopParentBusId(track, tracksMeta);
  const rootLinkId = getRootLinkGroupId(track, tracksMeta);
  const isStandaloneBusFolder = Boolean(
    busPosition === 'none' && linkPosition === 'none' && (track.isBusFolder || track.isLinkFolder)
  );
  const effectiveGroupPos: 'first' | 'middle' | 'last' | 'single' | 'none' =
    busPosition !== 'none' ? busPosition : linkPosition !== 'none' ? linkPosition : (isStandaloneBusFolder ? 'single' : 'none');
  const effectiveGroupId = topBusId || rootLinkId || (isStandaloneBusFolder ? String(track.id) : null);
  const borderPx = isDragOver ? 5 : 3;
  const borderWidth = `${borderPx}px`;
  let groupFrame: ChannelStripGroupFrameData | null = null;

  if (effectiveGroupPos !== 'none' && effectiveGroupId) {
    const memberColors = getBusMemberColors(effectiveGroupId, tracksMeta, instrumentsConfig);
    const busColor = memberColors[0] || 'var(--cordel-wood)';
    const horizBg = getBusStripeGradient(memberColors, 'to right');
    const vertBg = getBusStripeGradient(memberColors, 'to bottom');
    const groupVis = !track.isBusFolder && !track.isLinkFolder
      ? getTrackGroupVisual(track as TrackGroup, tracksMeta as TrackGroup[])
      : null;

    if (isDragOver) {
      groupStyle.backgroundColor = `color-mix(in srgb, var(--cordel-bg) 82%, ${busColor} 18%)`;
      groupStyle.boxShadow = `0 0 22px ${busColor}77, inset 0 0 15px ${busColor}22`;
    }
    groupStyle.borderTop = `${borderWidth} solid transparent`;
    groupStyle.borderBottom = `${borderWidth} solid transparent`;
    if (effectiveGroupPos === 'single') {
      groupStyle.borderLeft = `${borderWidth} solid transparent`;
      groupStyle.borderRight = `${borderWidth} solid transparent`;
    } else if (effectiveGroupPos === 'first') {
      groupStyle.borderLeft = `${borderWidth} solid transparent`;
      groupStyle.borderRight = '1.5px dashed rgba(26, 26, 26, 0.15)';
    } else if (effectiveGroupPos === 'middle') {
      groupStyle.borderLeft = '1.5px dashed rgba(26, 26, 26, 0.15)';
      groupStyle.borderRight = '1.5px dashed rgba(26, 26, 26, 0.15)';
    } else if (effectiveGroupPos === 'last') {
      groupStyle.borderLeft = '1.5px dashed rgba(26, 26, 26, 0.15)';
      groupStyle.borderRight = `${borderWidth} solid transparent`;
    }

    groupFrame = {
      horizBg,
      vertBg,
      thicknessPx: borderPx,
      showLeft: effectiveGroupPos === 'first' || effectiveGroupPos === 'single',
      showRight: effectiveGroupPos === 'last' || effectiveGroupPos === 'single',
      isPilotTrack: Boolean(groupVis?.isMaster),
    };
  }

  const ownInstrumentColor = getInstrumentPrimaryStrongColor(inst, track);
  const linkBorderWidth = isDragOver ? '4px' : '2.5px';
  const linkStyle: React.CSSProperties = {
    position: 'absolute',
    top: '3px',
    bottom: '3px',
    left: '3px',
    right: '3px',
    pointerEvents: 'none',
    zIndex: 2,
    border: `${linkBorderWidth} solid ${ownInstrumentColor}`,
  };

  const faderColor = (effectiveGroupId && (track.isBusFolder || track.isLinkFolder))
    ? getBusColor(effectiveGroupId, tracksMeta, instrumentsConfig)
    : ownInstrumentColor;

  const faderTextColor = getContrastColor(faderColor);
  const hasOuterBorder = effectiveGroupPos === 'none';
  const hasGroupBorder = effectiveGroupPos !== 'none';
  const borderThicknessTop = hasOuterBorder || hasGroupBorder ? (isDragOver ? 5 : 3) : 0;
  const borderThicknessBottom = hasOuterBorder || hasGroupBorder ? (isDragOver ? 5 : 3) : 0;
  const paddingTop = Math.max(0, 3 - borderThicknessTop);
  const paddingBottom = Math.max(0, 3 - borderThicknessBottom);

  const style: React.CSSProperties = {
    transform: transform
      ? activeWagonSize > 1 && !isWagonMember
        ? CSS.Transform.toString({ ...transform, x: transform.x * activeWagonSize })
        : CSS.Transform.toString(transform)
      : undefined,
    transition,
    opacity: isWagonMember && isDraggingWagon ? 0.25 : undefined,
  };

  return { groupStyle, groupFrame, linkStyle, faderColor, faderTextColor, paddingTop, paddingBottom, style };
}
