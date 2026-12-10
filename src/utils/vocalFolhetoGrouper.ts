/**
 * vocalFolhetoGrouper.ts — Regroupement consécutif `×K` (solo ou couple Appel/Réponse)
 * et résolution d'une ligne active du Folheto par `(measureIdx, role, patternId)`.
 */
export type FolhetoRole = 'puxador' | 'coro' | 'both';

export interface FolhetoLineEntry {
  id: string;
  role: FolhetoRole;
  text: string;
  secondaryText?: string;
  measures: number[];
  patternIds: number[];
}

export interface FolhetoStanzaGroup {
  id: string;
  repeatCount: number;
  lines: FolhetoLineEntry[];
}

export interface RawFolhetoEntry {
  sig: string;
  role: FolhetoRole;
  text: string;
  secondaryText?: string;
  measures: number[];
  patternIds: number[];
}

export function mergeUniqueSortedNumbers(base: number[], extra: number[]): number[] {
  const set = new Set<number>(base);
  for (let i = 0; i < extra.length; i++) set.add(extra[i]);
  return Array.from(set).sort((a, b) => a - b);
}

/**
 * Regroupe les répétitions immédiates à l'identique (`A × K` ou couple `[Puxador, Coro] × K`)
 * tout en rattachant toutes les mesures correspondantes à chaque strophe.
 */
export function groupConsecutiveFolhetoEntries(entries: readonly RawFolhetoEntry[]): FolhetoStanzaGroup[] {
  const groups: FolhetoStanzaGroup[] = [];
  let i = 0;

  while (i < entries.length) {
    // 1. Couple Appel/Réponse consécutif [A, B] répété K >= 2 fois
    if (
      i + 3 < entries.length &&
      entries[i].role !== entries[i + 1].role &&
      entries[i].role !== 'both' &&
      entries[i + 1].role !== 'both' &&
      entries[i].sig === entries[i + 2].sig &&
      entries[i + 1].sig === entries[i + 3].sig
    ) {
      let repeats = 1;
      let measuresA = [...entries[i].measures];
      let measuresB = [...entries[i + 1].measures];
      while (
        i + repeats * 2 + 1 < entries.length &&
        entries[i + repeats * 2].sig === entries[i].sig &&
        entries[i + repeats * 2 + 1].sig === entries[i + 1].sig
      ) {
        measuresA = mergeUniqueSortedNumbers(measuresA, entries[i + repeats * 2].measures);
        measuresB = mergeUniqueSortedNumbers(measuresB, entries[i + repeats * 2 + 1].measures);
        repeats++;
      }
      const gIdx = groups.length;
      groups.push({
        id: `fg-${gIdx}`,
        repeatCount: repeats,
        lines: [
          {
            id: `fl-${gIdx}-0`,
            role: entries[i].role,
            text: entries[i].text,
            secondaryText: entries[i].secondaryText,
            measures: measuresA,
            patternIds: entries[i].patternIds,
          },
          {
            id: `fl-${gIdx}-1`,
            role: entries[i + 1].role,
            text: entries[i + 1].text,
            secondaryText: entries[i + 1].secondaryText,
            measures: measuresB,
            patternIds: entries[i + 1].patternIds,
          },
        ],
      });
      i += repeats * 2;
      continue;
    }

    // 2. Phrase solo (ou simultanée) identique répétée K >= 1 fois d'affilée
    let repeats = 1;
    let mergedMeasures = [...entries[i].measures];
    while (i + repeats < entries.length && entries[i + repeats].sig === entries[i].sig) {
      mergedMeasures = mergeUniqueSortedNumbers(mergedMeasures, entries[i + repeats].measures);
      repeats++;
    }
    const gIdx = groups.length;
    groups.push({
      id: `fg-${gIdx}`,
      repeatCount: repeats,
      lines: [
        {
          id: `fl-${gIdx}-0`,
          role: entries[i].role,
          text: entries[i].text,
          secondaryText: entries[i].secondaryText,
          measures: mergedMeasures,
          patternIds: entries[i].patternIds,
        },
      ],
    });
    i += repeats;
  }

  return groups;
}

/**
 * Retourne la ligne Folheto correspondant à `(measureIdx, role, patternId)`.
 */
export function matchFolhetoLineForMeasure(
  groups: readonly FolhetoStanzaGroup[],
  measureIdx: number,
  role: 'puxador' | 'coro',
  patternId?: number | null
): FolhetoLineEntry | null {
  let fallback: FolhetoLineEntry | null = null;
  for (let g = 0; g < groups.length; g++) {
    const lines = groups[g].lines;
    for (let l = 0; l < lines.length; l++) {
      const line = lines[l];
      if (line.role !== role && line.role !== 'both') continue;
      const hasMeasure = line.measures.includes(measureIdx);
      const hasPattern = patternId !== undefined && patternId !== null && line.patternIds.includes(patternId);
      if (hasMeasure && (!patternId || hasPattern)) return line;
      if (hasMeasure && !fallback) fallback = line;
      if (line.measures.length === 0 && hasPattern && !fallback) fallback = line;
    }
  }
  return fallback;
}
