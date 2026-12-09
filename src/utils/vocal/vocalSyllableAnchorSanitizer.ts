/**
 * vocalSyllableAnchorSanitizer.ts
 * Assainissement, tri chronologique et synchronisation miroir des ancres syllabiques
 * (`Pattern.vocalSyllableAnchors` <-> `Pattern.vocalClip.vocalSyllableAnchors`).
 */
import type { Pattern, VocalSyllableAnchor } from '../../types/pattern.types';

/**
 * Nettoie, borne et trie par `audioStartSec` croissant un tableau brut d'ancres syllabiques.
 * Garantit `0 <= audioStartSec <= pCenterSec` et `0 <= consonantHeadRatio <= 0.85`.
 */
export function sanitizeVocalSyllableAnchors(raw: unknown): VocalSyllableAnchor[] | undefined {
  if (!Array.isArray(raw) || raw.length === 0) return undefined;

  const cleaned: VocalSyllableAnchor[] = [];
  for (let i = 0; i < raw.length; i++) {
    const item = raw[i] as Partial<VocalSyllableAnchor> | null | undefined;
    if (!item || typeof item !== 'object') continue;

    const rawStep = Number(item.stepIndex);
    const rawStart = Number(item.audioStartSec);
    const rawPCenter = Number(item.pCenterSec);
    if (!Number.isFinite(rawStep) || !Number.isFinite(rawStart) || !Number.isFinite(rawPCenter)) {
      continue;
    }

    const audioStartSec = Math.max(0, rawStart);
    const pCenterSec = Math.max(audioStartSec, rawPCenter);
    const rawRatio = Number(item.consonantHeadRatio);
    const consonantHeadRatio = Number.isFinite(rawRatio)
      ? Math.max(0, Math.min(0.85, rawRatio))
      : 0;

    const anchor: VocalSyllableAnchor = {
      stepIndex: Math.max(0, Math.round(rawStep)),
      audioStartSec,
      pCenterSec,
      consonantHeadRatio,
    };
    if (item.isAnacrusis !== undefined) {
      anchor.isAnacrusis = Boolean(item.isAnacrusis);
    }
    cleaned.push(anchor);
  }

  if (cleaned.length === 0) return undefined;

  cleaned.sort((a, b) => {
    if (a.audioStartSec !== b.audioStartSec) return a.audioStartSec - b.audioStartSec;
    if (a.pCenterSec !== b.pCenterSec) return a.pCenterSec - b.pCenterSec;
    return a.stepIndex - b.stepIndex;
  });

  return cleaned;
}

function cloneAnchors(anchors: readonly VocalSyllableAnchor[]): VocalSyllableAnchor[] {
  return anchors.map((anchor) => ({ ...anchor }));
}

/**
 * Synchronise en miroir `pattern.vocalSyllableAnchors` et `pattern.vocalClip.vocalSyllableAnchors`
 * à partir de `incomingAnchors` ou, à défaut, de l'une des deux sources existantes.
 */
export function syncPatternVocalSyllableAnchors(
  pattern: Pattern,
  incomingAnchors?: unknown
): VocalSyllableAnchor[] | undefined {
  const source =
    incomingAnchors !== undefined
      ? incomingAnchors
      : (pattern.vocalSyllableAnchors ?? pattern.vocalClip?.vocalSyllableAnchors);
  const sanitized = sanitizeVocalSyllableAnchors(source);

  if (!sanitized) {
    delete pattern.vocalSyllableAnchors;
    if (pattern.vocalClip) {
      delete pattern.vocalClip.vocalSyllableAnchors;
    }
    return undefined;
  }

  pattern.vocalSyllableAnchors = cloneAnchors(sanitized);
  if (pattern.vocalClip) {
    pattern.vocalClip.vocalSyllableAnchors = cloneAnchors(sanitized);
  }
  return sanitized;
}
