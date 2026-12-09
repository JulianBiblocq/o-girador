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
}

const MAX_INFERRED_HEAD_SEC = 0.09;
const MIN_INFERRED_HEAD_SEC = 0.01;
const EXPLICIT_ANCHOR_GUARD_SEC = 0.025;

function clampSample(val: number, maxSamples: number): number {
  return Math.max(0, Math.min(maxSamples, Math.round(val)));
}

function extractExplicitAnchorSpans(
  anchors: readonly VocalSyllableAnchor[] | undefined,
  totalSamples: number,
  sampleRate: number,
  recordedBpm?: number
): ProtectedConsonantSpan[] {
  if (!Array.isArray(anchors) || anchors.length === 0) return [];
  const safeBpm = recordedBpm && recordedBpm > 0 ? recordedBpm : 100;
  const sixteenthSec = 60 / (safeBpm * 4);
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
    if (endSample > startSample) {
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
  const { totalSamples, sampleRate, frames, vocalSyllableAnchors, recordedBpm } = params;
  if (totalSamples <= 0 || sampleRate <= 0) return [];

  const explicitSpans = mergeSortedSpans(
    extractExplicitAnchorSpans(vocalSyllableAnchors, totalSamples, sampleRate, recordedBpm)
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
