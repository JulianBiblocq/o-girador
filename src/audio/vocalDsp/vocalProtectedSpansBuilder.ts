/**
 * vocalProtectedSpansBuilder.ts
 * Carte hybride de protection 1:1 des consonnes (`ProtectedConsonantSpan[]`) :
 * fusionne en intervalles triés non chevauchants les têtes consonantiques explicites
 * (`vocalSyllableAnchors`) et les régions transitoires acoustiques non voisées (`<= 140 ms`).
 * Module 100 % pur (zéro DOM, zéro Tone, zéro virtual:*).
 */
import type { VocalSyllableAnchor } from '../../types/pattern.types';
import { type VocalFrameClassification, extractTransientRegions } from './vocalTransientSeparator';

export interface ProtectedConsonantSpan {
  startSample: number;
  endSample: number;
}

export interface BuildVocalProtectedSpansParams {
  totalSamples: number;
  sampleRate: number;
  frames: VocalFrameClassification[];
  vocalSyllableAnchors?: readonly VocalSyllableAnchor[];
  recordedBpm?: number;
  isPolyphonic?: boolean;
}

const MAX_INFERRED_HEAD_SEC = 0.09;
const MAX_EXPLICIT_HEAD_SEC = 0.09;
const MIN_INFERRED_HEAD_SEC = 0.01;
const EXPLICIT_ANCHOR_GUARD_SEC = 0.08;

function clampSample(val: number, maxSamples: number): number {
  return Math.max(0, Math.min(maxSamples, Math.round(val)));
}

/**
 * Vérifie que la tête `[startSample, endSample]` d'une ancre syllabique explicite
 * porte réellement un transitoire ou une consonne non voisée (exclut les liaisons vocaliques
 * voisées telles que « Lu-an » au Temps 1 afin de ne jamais couper une voyelle).
 */
function hasConsonantOrTransientEvidence(
  frames: readonly VocalFrameClassification[],
  startSample: number,
  endSample: number
): boolean {
  if (frames.length === 0) return true;
  let count = 0;
  let hnrSum = 0;
  let maxZcr = 0;
  let maxHfRatio = 0;
  let maxOnsetFlux = 0;

  for (let i = 0; i < frames.length; i++) {
    const fr = frames[i];
    if (fr.endSample <= startSample) continue;
    if (fr.startSample >= endSample) break;
    if (fr.rms < 0.0025) continue;
    count++;
    hnrSum += fr.hnr;
    if (fr.zcr > maxZcr) maxZcr = fr.zcr;
    if (fr.hfRatio > maxHfRatio) maxHfRatio = fr.hfRatio;
    if (fr.onsetFlux > maxOnsetFlux) maxOnsetFlux = fr.onsetFlux;
  }

  if (count === 0) return false;
  const meanHnr = hnrSum / count;
  const isPureVoicedLiaison =
    meanHnr >= 0.58 && maxZcr < 0.16 && maxHfRatio < 0.35 && maxOnsetFlux < 2.2;
  return !isPureVoicedLiaison;
}

function extractExplicitAnchorSpans(
  anchors: readonly VocalSyllableAnchor[] | undefined,
  frames: readonly VocalFrameClassification[],
  totalSamples: number,
  sampleRate: number,
  recordedBpm?: number
): ProtectedConsonantSpan[] {
  if (!Array.isArray(anchors) || anchors.length === 0) return [];
  const safeBpm = recordedBpm && recordedBpm > 0 ? recordedBpm : 100;
  const sixteenthSec = 60 / (safeBpm * 4);
  const maxExplicitSamples = Math.round(MAX_EXPLICIT_HEAD_SEC * sampleRate);
  const out: ProtectedConsonantSpan[] = [];

  for (let i = 0; i < anchors.length; i++) {
    const a = anchors[i];
    if (!a || !Number.isFinite(a.audioStartSec) || !Number.isFinite(a.pCenterSec)) continue;
    const endSample = clampSample(a.pCenterSec * sampleRate, totalSamples);
    let startSample = clampSample(a.audioStartSec * sampleRate, endSample);
    const ratio = Number.isFinite(a.consonantHeadRatio) ? Math.max(0, Math.min(0.85, a.consonantHeadRatio)) : 0;

    if (endSample <= startSample && ratio > 0 && endSample > 0) {
      const estSec = Math.min(MAX_INFERRED_HEAD_SEC, Math.max(MIN_INFERRED_HEAD_SEC, ratio * sixteenthSec));
      startSample = Math.max(0, endSample - Math.round(estSec * sampleRate));
    }
    if (endSample - startSample > maxExplicitSamples) {
      startSample = endSample - maxExplicitSamples;
    }
    if (endSample > startSample && hasConsonantOrTransientEvidence(frames, startSample, endSample)) {
      out.push({ startSample, endSample });
    }
  }
  return out;
}

function mergeSortedSpans(spans: ProtectedConsonantSpan[]): ProtectedConsonantSpan[] {
  if (spans.length === 0) return [];
  spans.sort((a, b) => (a.startSample !== b.startSample ? a.startSample - b.startSample : a.endSample - b.endSample));
  const merged: ProtectedConsonantSpan[] = [{ ...spans[0] }];
  for (let i = 1; i < spans.length; i++) {
    const cur = spans[i];
    const last = merged[merged.length - 1];
    if (cur.startSample <= last.endSample) {
      if (cur.endSample > last.endSample) last.endSample = cur.endSample;
    } else {
      merged.push({ ...cur });
    }
  }
  return merged;
}

/**
 * Construit les intervalles triés et non chevauchants des consonnes à préserver à vitesse 1:1.
 * Les ancres explicites font foi sur leur voisinage immédiat pour préserver l'instant exact `pCenterSec`.
 */
export function buildVocalProtectedSpans(params: BuildVocalProtectedSpansParams): ProtectedConsonantSpan[] {
  const { totalSamples, sampleRate, frames, vocalSyllableAnchors, recordedBpm, isPolyphonic } = params;
  if (totalSamples <= 0 || sampleRate <= 0 || isPolyphonic) return [];

  const explicitSpans = mergeSortedSpans(
    extractExplicitAnchorSpans(vocalSyllableAnchors, frames, totalSamples, sampleRate, recordedBpm)
  );
  const guardSamples = Math.round(EXPLICIT_ANCHOR_GUARD_SEC * sampleRate);
  const rawTransients = extractTransientRegions(frames, totalSamples, sampleRate, 1.0);
  const combined: ProtectedConsonantSpan[] = explicitSpans.map((s) => ({ ...s }));

  for (let i = 0; i < rawTransients.length; i++) {
    const reg = rawTransients[i];
    const regStart = Math.max(0, reg.startSample);
    const regEnd = Math.min(totalSamples, reg.endSample);
    if (regEnd <= regStart) continue;

    const nearExplicit = explicitSpans.some(
      (exp) => regStart <= exp.endSample + guardSamples && regEnd >= exp.startSample - guardSamples
    );
    if (!nearExplicit) {
      combined.push({ startSample: regStart, endSample: regEnd });
    }
  }

  return mergeSortedSpans(combined);
}
