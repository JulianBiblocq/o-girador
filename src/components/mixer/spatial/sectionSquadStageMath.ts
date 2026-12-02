/**
 * sectionSquadStageMath.ts — Pur : combinaison `Axe du pupitre (Pan Tranche)` + `Écart individuel #1..#N`,
 * position réelle de chaque musicien sur « La Place » 140° et inversion (point du cône -> écart + trim) (< 110 lignes).
 * Formule identique à `globalStagePawnModel` / `computePlayerCombinedPan` :
 *   Sortie = clamp(Écart + Pan Tranche, -100, +100)    |    dB = clamp(dB tranche + dB musicien, -18, +6)
 */
import type { SectionPlayerPlacement } from '../../../types';
import { dbToFaderPosition, faderPositionToDb } from '../../../utils/audio-math/faderMath';
import { formatPanCartouche } from '../../controls/panKnobMath';
import {
  faderPosToClampedStageDb, mixParamsToStagePointPx, STAGE_MAX_DB, STAGE_MIN_DB,
} from '../../../utils/stagePlaceBidirectionalMath';

const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);

export function resolveOwnPan(p: SectionPlayerPlacement): number {
  return typeof p.panVal === 'number' && Number.isFinite(p.panVal)
    ? clamp(Math.round(p.panVal), -100, 100)
    : clamp(Math.round(((Number.isFinite(p.x) ? p.x : 50) - 50) * 2), -100, 100);
}

export function computeSquadOutputPan(p: SectionPlayerPlacement, trackPanVal: number): number {
  return clamp(Math.round(resolveOwnPan(p) + (Number.isFinite(trackPanVal) ? trackPanVal : 0)), -100, 100);
}

export function computeSquadOutputDb(p: SectionPlayerPlacement, trackVolumeVal: number): number {
  const ownDb = faderPositionToDb(typeof p.volumeVal === 'number' && Number.isFinite(p.volumeVal) ? p.volumeVal : 75);
  if (!Number.isFinite(ownDb)) return STAGE_MIN_DB;
  return clamp(faderPosToClampedStageDb(trackVolumeVal) + ownDb, STAGE_MIN_DB, STAGE_MAX_DB);
}

/** Vrai si l'addition Écart + Pan Tranche déborde du plafond stéréo (musicien « collé » à G100/E100 ou D100). */
export function isSquadPanAtCeiling(p: SectionPlayerPlacement, trackPanVal: number): boolean {
  return Math.abs(resolveOwnPan(p) + (Number.isFinite(trackPanVal) ? trackPanVal : 0)) >= 100;
}

export function formatSquadOffset(ownPan: number): string {
  const v = Math.round(ownPan);
  return v > 0 ? `+${v}` : String(v);
}

export function formatSquadOutput(p: SectionPlayerPlacement, trackPanVal: number, lang: string): string {
  return formatPanCartouche(computeSquadOutputPan(p, trackPanVal), lang);
}

export function squadPlayerStagePoint(
  p: SectionPlayerPlacement, trackPanVal: number, trackVolumeVal: number, widthPx: number, heightPx: number
) {
  const effPan = computeSquadOutputPan(p, trackPanVal);
  const effDb = computeSquadOutputDb(p, trackVolumeVal);
  const pt = mixParamsToStagePointPx(effPan, effDb, widthPx, heightPx);
  return { effPan, effDb, pxX: pt.pxX, pxY: pt.pxY };
}

/** Inversion : un point du cône (Pan de sortie, dB de sortie) devient (Écart, trim) du musicien, sans toucher aux autres. */
export function applyStagePointToPlayer(
  p: SectionPlayerPlacement, trackPanVal: number, trackVolumeVal: number, targetEffPan: number, targetEffDb: number
): SectionPlayerPlacement {
  const ownPan = clamp(Math.round(targetEffPan - (Number.isFinite(trackPanVal) ? trackPanVal : 0)), -100, 100);
  const ownDb = clamp(targetEffDb - faderPosToClampedStageDb(trackVolumeVal), STAGE_MIN_DB, STAGE_MAX_DB);
  const volumeVal = Number(dbToFaderPosition(ownDb).toFixed(2));
  const x = Math.round(clamp(50 + ownPan * 0.5, 4, 96) * 10) / 10;
  return { ...p, panVal: ownPan, x, volumeVal };
}
