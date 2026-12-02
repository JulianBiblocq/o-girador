/**
 * squadStageBackdrop.ts — Filigrane des AUTRES pupitres de la Roda pour le cône embarqué du Mini-Mixeur (< 60 lignes).
 * Sélecteur Zustand 100 % primitif (`string`) : 0 re-rendu pendant le glisser des musiciens du pupitre actif.
 */
import type { TrackGroup } from '../../../types';
import { mixParamsToStagePointPx } from '../../../utils/stagePlaceBidirectionalMath';
import { buildGlobalStagePawns } from './globalStagePawnModel';

export interface SquadBackdropPawn {
  id: string;
  instId: string;
  code: string;
  pxX: number;
  pxY: number;
}

const ENTRY_SEP = '|';
const FIELD_SEP = '~';

export function buildSquadBackdropKey(tracks: readonly TrackGroup[], trackId: number, globalBypass: unknown): string {
  const pawns = buildGlobalStagePawns(tracks, globalBypass, 100, 100, (id) => id);
  const parts: string[] = [];
  for (const p of pawns) {
    if (p.trackId === trackId || p.isMuted) continue;
    const instId = p.iconUrl.split('/').pop()?.replace('.svg', '') ?? '';
    parts.push([p.id, instId, p.panVal, p.faderDb.toFixed(1)].join(FIELD_SEP));
  }
  return parts.join(ENTRY_SEP);
}

export function parseSquadBackdropKey(key: string, widthPx: number, heightPx: number): SquadBackdropPawn[] {
  if (!key) return [];
  return key.split(ENTRY_SEP).map((entry) => {
    const [id, instId, panStr, dbStr] = entry.split(FIELD_SEP);
    const pt = mixParamsToStagePointPx(Number(panStr) || 0, Number(dbStr) || 0, widthPx, heightPx);
    return { id, instId, code: instId.slice(0, 3).toUpperCase(), pxX: pt.pxX, pxY: pt.pxY };
  });
}
