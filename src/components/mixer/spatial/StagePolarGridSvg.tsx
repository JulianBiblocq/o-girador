/**
 * StagePolarGridSvg.tsx — Fond polaire 140° PARTAGÉ (SSOT géométrique) de « La Place » : rayons limites, graduations
 * G/E-C-D, arcs +6..-18 dB et, en option, rayon d'AXE du pupitre (Pan Global de la tranche) (< 100 lignes).
 * Fragment SVG (sans balise <svg>) : composé par `GlobalStageLinksSvg` (modale globale) et `SectionStageConeCanvas`.
 */
import React from 'react';
import { formatPanCartouche, getLeftPanPrefix } from '../../controls/panKnobMath';
import { CONE_MAX_RAD, CONE_MIN_RAD } from '../../wizard/wizardStageGeometry';
import {
  dbToStageRadiusNorm, panValToStageThetaRad, STAGE_ZERO_DB_RADIUS_NORM,
} from '../../../utils/stagePlaceBidirectionalMath';

interface StagePolarGridSvgProps {
  widthPx: number;
  heightPx: number;
  lang: string;
  compact?: boolean;
  sectionAxisPanVal?: number | null;
}

const DB_ARCS = [6, 0, -6, -12, -18] as const;
const ANGLE_TICKS = [-100, -50, 0, 50, 100] as const;

export const StagePolarGridSvg: React.FC<StagePolarGridSvgProps> = ({
  widthPx: W, heightPx: H, lang, compact = false, sectionAxisPanVal = null,
}) => {
  const coneLen = Math.max(W, H) * 1.35;
  const leftPrefix = getLeftPanPrefix(lang);
  const labelArcR = H * 0.93;
  const fs = compact ? 8 : 9.5;
  const ray = (theta: number, len: number) => ({ x2: W / 2 + len * Math.cos(theta), y2: H - len * Math.sin(theta) });
  const hasAxis = typeof sectionAxisPanVal === 'number' && Number.isFinite(sectionAxisPanVal);
  const axisTheta = hasAxis ? panValToStageThetaRad(sectionAxisPanVal as number) : 0;
  const axisEnd = ray(axisTheta, H * 0.98);
  const axisLbl = ray(axisTheta, H * 0.86);

  return (
    <>
      <line x1={W / 2} y1={H} x2={W / 2} y2={0} stroke="currentColor" strokeWidth="1.2" strokeOpacity="0.22" strokeDasharray="4 4" />
      <line x1={W / 2} y1={H} {...ray(CONE_MAX_RAD, coneLen)} stroke="currentColor" strokeWidth="1.8" strokeOpacity="0.36" />
      <line x1={W / 2} y1={H} {...ray(CONE_MIN_RAD, coneLen)} stroke="currentColor" strokeWidth="1.8" strokeOpacity="0.36" />

      {ANGLE_TICKS.map((panTick) => {
        const theta = panValToStageThetaRad(panTick);
        const lx = Math.max(compact ? 16 : 22, Math.min(W - (compact ? 16 : 22), W / 2 + labelArcR * Math.cos(theta)));
        const ly = Math.max(13, Math.min(H - 18, H - labelArcR * Math.sin(theta)));
        const lbl = panTick === 0 ? 'C' : panTick < 0 ? `${leftPrefix}${Math.abs(panTick)}` : `D${panTick}`;
        return (
          <g key={panTick}>
            {panTick !== 0 && Math.abs(panTick) < 100 && (
              <line x1={W / 2} y1={H} {...ray(theta, coneLen)} stroke="currentColor" strokeWidth="0.9" strokeOpacity="0.14" strokeDasharray="2 4" />
            )}
            <text x={lx} y={ly} textAnchor="middle" fill="currentColor" fontSize={fs} fontFamily="monospace" fontWeight="bold" opacity={panTick === 0 ? '0.85' : '0.62'}>{lbl}</text>
          </g>
        );
      })}

      {DB_ARCS.map((db) => {
        const rNorm = db === 0 ? STAGE_ZERO_DB_RADIUS_NORM : dbToStageRadiusNorm(db);
        const r = H * rNorm, isZero = db === 0;
        const x1 = W / 2 + r * Math.cos(CONE_MIN_RAD), y1 = H - r * Math.sin(CONE_MIN_RAD);
        const x2 = W / 2 + r * Math.cos(CONE_MAX_RAD), y2 = H - r * Math.sin(CONE_MAX_RAD);
        return (
          <g key={db}>
            <path d={`M ${x1} ${y1} A ${r} ${r} 0 0 0 ${x2} ${y2}`} fill="none" stroke={isZero ? 'var(--cordel-wood)' : 'currentColor'} strokeWidth={isZero ? '2' : '1'} strokeOpacity={isZero ? '0.65' : '0.2'} strokeDasharray={isZero ? '0' : '3 3'} />
            <text x={W / 2 + 6} y={Math.max(22, H - r - 3)} fill={isZero ? 'var(--cordel-wood)' : 'currentColor'} fontSize={compact ? 7.5 : 8.5} fontWeight="bold" opacity={isZero ? '0.9' : '0.45'}>{db > 0 ? `+${db}` : db} dB</text>
          </g>
        );
      })}

      {hasAxis && (
        <g data-testid="stage-section-axis" data-axis-pan={sectionAxisPanVal as number}>
          <line x1={W / 2} y1={H} x2={axisEnd.x2} y2={axisEnd.y2} stroke="var(--cordel-wood)" strokeWidth="2.2" strokeOpacity="0.85" strokeDasharray="7 3" />
          <circle cx={axisEnd.x2} cy={axisEnd.y2} r="3.2" fill="var(--cordel-wood)" />
          <text x={axisLbl.x2} y={axisLbl.y2} textAnchor="middle" fill="var(--cordel-wood)" fontSize={fs} fontFamily="monospace" fontWeight="bold">
            {lang === 'fr' ? 'Axe ' : 'Eixo '}{formatPanCartouche(sectionAxisPanVal as number, lang)}
          </text>
        </g>
      )}
    </>
  );
};
