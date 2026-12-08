/**
 * ensureToadaBusHelper.ts
 * Normalisation canonique du dossier bus Toada (12) et de ses pistes feuilles
 * Puxador (10) et Coro (11) sans doublon ni pistes fantômes (< 110 L utiles).
 */
import { instrumentsConfig } from '../../data';
import type { TrackGroup } from '../../types/store.types';

export interface EnsureToadaBusResult {
  tracks: TrackGroup[];
  toadaBus: TrackGroup | null;
  puxTrack: TrackGroup | null;
  coroTrack: TrackGroup | null;
}

const BASE_VOCAL_TRACK_DEFAULTS = {
  isMute: false,
  isSolo: false,
  isHidden: false,
  reverbVal: 0,
  panVal: 0,
  pan: 0,
  fxSends: { reverb: 0, distortion: 0 },
};

function resolveToadaIndices() {
  const toada = instrumentsConfig.findIndex((c) => c.id === 'toada');
  const pux = instrumentsConfig.findIndex((c) => c.id === 'puxador');
  const coro = instrumentsConfig.findIndex((c) => c.id === 'coro');
  return {
    toadaIdx: toada !== -1 ? toada : 12,
    puxIdx: pux !== -1 ? pux : 10,
    coroIdx: coro !== -1 ? coro : 11,
  };
}

function isAnyToadaBusFolder(track: TrackGroup, toadaIdx: number): boolean {
  return Boolean(
    track.isBusFolder &&
      (track.customName === 'Toada' ||
        String(track.id) === 'toada' ||
        track.instrumentIdx === toadaIdx ||
        Boolean((track as any).isToadaBus))
  );
}

function isVocalLeaf(track: TrackGroup, role: 'puxador' | 'coro', expectedIdx: number): boolean {
  if (track.isBusFolder || track.isLinkFolder) return false;
  return instrumentsConfig[track.instrumentIdx]?.id === role || track.instrumentIdx === expectedIdx;
}

/**
 * Garantit la présence d'un unique bus dossier Toada (instrumentIdx: 12)
 * regroupant les pistes Puxador (10) et Coro (11) avec leur `busId` renseigné.
 */
export function ensureToadaBusAndVocalTracks(
  tracks: readonly TrackGroup[],
  options?: { createMissing?: boolean }
): EnsureToadaBusResult {
  const { toadaIdx, puxIdx, coroIdx } = resolveToadaIndices();
  const createMissing = Boolean(options?.createMissing);

  const existingBuses = tracks.filter((t) => isAnyToadaBusFolder(t, toadaIdx));
  const rawPuxLeaves = tracks.filter((t) => isVocalLeaf(t, 'puxador', puxIdx));
  const rawCoroLeaves = tracks.filter((t) => isVocalLeaf(t, 'coro', coroIdx));
  const hasAnyVocal = existingBuses.length > 0 || rawPuxLeaves.length > 0 || rawCoroLeaves.length > 0;

  if (!createMissing && !hasAnyVocal) {
    return { tracks: [...tracks], toadaBus: null, puxTrack: null, coroTrack: null };
  }

  let nextIdCursor = Math.max(100, ...tracks.map((t) => Number(t.id) || 0)) + 1;
  const allocId = () => nextIdCursor++;

  const primaryBus = existingBuses[0];
  const normalizedBus: TrackGroup = primaryBus
    ? {
        ...primaryBus,
        instrumentIdx: toadaIdx,
        isBusFolder: true,
        isLinkFolder: false,
        customName: 'Toada',
        patterns: [],
      }
    : {
        ...BASE_VOCAL_TRACK_DEFAULTS,
        id: allocId(),
        instrumentIdx: toadaIdx,
        patterns: [],
        volumeVal: 75,
        selectedPatternId: -1,
        isBusFolder: true,
        isLinkFolder: false,
        isFolded: false,
        isSequencerFolded: false,
        customName: 'Toada',
      };

  const busIdStr = String(normalizedBus.id);
  const vocalFamilyIds = new Set<string>([
    busIdStr,
    ...existingBuses.map((b) => String(b.id)),
    ...rawPuxLeaves.map((t) => String(t.id)),
    ...rawCoroLeaves.map((t) => String(t.id)),
  ]);
  const makeLeaf = (instIdx: number): TrackGroup => ({
    ...BASE_VOCAL_TRACK_DEFAULTS,
    id: allocId(),
    instrumentIdx: instIdx,
    busId: busIdStr,
    patterns: [],
    volumeVal: 80,
    selectedPatternId: 0,
    tuning: 0,
  });
  const normalizeLeaf = (t: TrackGroup, instIdx: number): TrackGroup => {
    const linkedToVocalFamily = Boolean(t.linkedToTrackId && vocalFamilyIds.has(String(t.linkedToTrackId)));
    return {
      ...t,
      instrumentIdx: instIdx,
      busId: busIdStr,
      isLinkFolder: false,
      ...(linkedToVocalFamily ? { linkedToTrackId: undefined, isLinkMaster: false } : {}),
    };
  };

  const puxLeaves: TrackGroup[] = rawPuxLeaves.map((t) => normalizeLeaf(t, puxIdx));
  const coroLeaves: TrackGroup[] = rawCoroLeaves.map((t) => normalizeLeaf(t, coroIdx));
  if (createMissing && puxLeaves.length === 0) puxLeaves.push(makeLeaf(puxIdx));
  if (createMissing && coroLeaves.length === 0) coroLeaves.push(makeLeaf(coroIdx));

  const isVocalRelated = (t: TrackGroup) =>
    isAnyToadaBusFolder(t, toadaIdx) || isVocalLeaf(t, 'puxador', puxIdx) || isVocalLeaf(t, 'coro', coroIdx);

  const nonVocalTracks = tracks.filter((t) => !isVocalRelated(t));
  const firstVocalIdx = tracks.findIndex(isVocalRelated);
  const insertAt = firstVocalIdx === -1
    ? nonVocalTracks.length
    : tracks.slice(0, firstVocalIdx).filter((t) => !isVocalRelated(t)).length;

  const vocalGroup = [normalizedBus, ...puxLeaves, ...coroLeaves];
  const nextTracks = [
    ...nonVocalTracks.slice(0, insertAt),
    ...vocalGroup,
    ...nonVocalTracks.slice(insertAt),
  ];

  return {
    tracks: nextTracks,
    toadaBus: normalizedBus,
    puxTrack: puxLeaves[0] ?? null,
    coroTrack: coroLeaves[0] ?? null,
  };
}
