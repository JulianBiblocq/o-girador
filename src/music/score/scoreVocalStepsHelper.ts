/**
 * Conversion d'une tranche de pas vocaux (mesure, pré-roll ou chute) en intervalles
 * quantifiables `QuantizableInterval[]` avec hauteurs transposées, liaisons (`───`, `_`)
 * et syllabation MusicXML (`single | begin | middle | end`).
 */
import { isVoiceHoldNote, isVoiceMelismaStep, isVoiceStepProlongation, cleanVoiceSyllableForDisplay } from '../../utils/musicTheory';
import { isExplicitRestToken, normalizeElisionApostrophes } from '../../utils/vocalGrammarV2';
import { parsePitchString, resolveMeasureAccidentals, transposePitch } from './scorePitchHelper';
import type { QuantizableInterval } from './scoreRhythmQuantizer';
import { TICKS_TO_DIV, type ScoreLyricEvent, type ScorePitch } from './scoreTypes';

export interface VocalSliceInput {
  activeSteps: any[];
  notes: string[];
  lyrics: string[];
  stepTickMap: number[];
  maxTicks: number;
  measureIdx: number;
  transposeDelta: number;
  keyFifths: number;
  isRhythmOnly: boolean;
  inWordStart: boolean;
  incomingTiePitch?: ScorePitch;
}

export function isVocalStepActive(rawState: unknown, rawNote?: string, rawSyl?: string): boolean {
  const nTrim = (rawNote || '').trim();
  const sTrim = (rawSyl || '').trim();
  if (isExplicitRestToken(nTrim) || isExplicitRestToken(sTrim)) return false;
  if (rawState === undefined || rawState === null || rawState === 0 || rawState === '0' || rawState === '') {
    return false;
  }
  return true;
}

export function computeVocalTranspositionDelta(pattern: any, track: any, storeVocalTransposeSteps = 0, metadata?: any): number {
  const trackTuningSt = Math.round((track?.tuning ?? 0) * 12);
  const globalSteps = Number(pattern?.vocalTransposeSteps ?? storeVocalTransposeSteps ?? 0);
  const targetSt = Math.round(globalSteps + trackTuningSt);
  const localTransposed = pattern?.notesTransposedSemitones;
  const bakedSt = localTransposed !== undefined
    ? Number(localTransposed)
    : Number(pattern?.packTranspositionSemitones ?? pattern?.vocalClip?.packTranspositionSemitones ?? metadata?.packTranspositionSemitones ?? 0);
  return targetSt - Math.round(bakedSt);
}

export function trackHasValidVocalPitch(track: any): boolean {
  for (const p of track?.patterns || []) {
    for (const arr of [p?.notes, p?.preRollNotes, p?.tailNotes]) {
      if (!Array.isArray(arr)) continue;
      for (const n of arr) {
        if (typeof n === 'string' && parsePitchString(n)) return true;
      }
    }
  }
  return false;
}

export function buildVocalIntervalsFromSlice(input: VocalSliceInput): {
  intervals: QuantizableInterval[];
  inWordEnd: boolean;
  outgoingTiePitch?: ScorePitch;
} {
  const { activeSteps, notes, lyrics, stepTickMap, maxTicks, measureIdx, transposeDelta, keyFifths, isRhythmOnly } = input;
  const preferFlats = keyFifths < 0;
  const capacityDiv = maxTicks * TICKS_TO_DIV;
  const intervals: QuantizableInterval[] = [];
  let inWord = input.inWordStart;
  let activeIv: QuantizableInterval | null = null;
  let lastPitchRaw = '';
  let lastTransposedPitch: ScorePitch | undefined = input.incomingTiePitch;

  const finalizeOpenWord = () => {
    if (!inWord) return;
    for (let k = intervals.length - 1; k >= 0; k--) {
      const lyr = intervals[k].lyric;
      if (lyr) {
        if (lyr.syllabic === 'begin') lyr.syllabic = 'single';
        else if (lyr.syllabic === 'middle') lyr.syllabic = 'end';
        break;
      }
    }
    inWord = false;
  };

  const flushActive = () => {
    if (!activeIv) return;
    if (activeIv.endDiv > activeIv.startDiv) intervals.push(activeIv);
    activeIv = null;
  };

  for (let s = 0; s < activeSteps.length; s++) {
    const startDiv = stepTickMap[s] * TICKS_TO_DIV;
    const endDiv = (s < activeSteps.length - 1 ? stepTickMap[s + 1] : maxTicks) * TICKS_TO_DIV;
    const rawNote = typeof notes[s] === 'string' ? notes[s].trim() : '';
    const rawLyric = normalizeElisionApostrophes(typeof lyrics[s] === 'string' ? lyrics[s] : '');
    const active = isVocalStepActive(activeSteps[s], rawNote, rawLyric);

    if (!active) {
      flushActive();
      finalizeOpenWord();
      lastPitchRaw = '';
      lastTransposedPitch = undefined;
      continue;
    }

    const prevActive = Boolean(activeIv || (s === 0 && input.incomingTiePitch));
    const isProlong = isVoiceStepProlongation(true, prevActive, rawNote, lastPitchRaw, rawLyric);
    const isMelisma = !isProlong && isVoiceMelismaStep(true, prevActive, rawNote, lastPitchRaw, rawLyric);

    if (isProlong && activeIv) {
      activeIv.endDiv = endDiv;
      if (activeIv.lyric && !activeIv.lyric.extend) activeIv.lyric.extend = true;
      continue;
    }

    if (isProlong && !activeIv && s === 0 && input.incomingTiePitch) {
      activeIv = {
        id: `v-m${measureIdx}-in`,
        startDiv: 0,
        endDiv,
        isRest: false,
        pitch: isRhythmOnly ? undefined : { ...input.incomingTiePitch },
        displayStep: isRhythmOnly ? 'E' : undefined,
        displayOctave: isRhythmOnly ? 4 : undefined,
        svgNotehead: isRhythmOnly ? 'diamond' : 'normal',
        svgFilled: true,
        xmlNotehead: isRhythmOnly ? 'diamond' : 'normal',
        xmlFilled: true,
        cue: false,
        accent: false,
        stemDirection: isRhythmOnly ? 'up' : 'auto',
        tieStop: true,
      };
      continue;
    }

    let transposed: ScorePitch | undefined;
    if (!isRhythmOnly) {
      const parsed = parsePitchString(rawNote);
      if (parsed) {
        transposed = transposePitch(parsed, transposeDelta, preferFlats);
        lastPitchRaw = rawNote;
        lastTransposedPitch = transposed;
      } else if (lastTransposedPitch && (isVoiceHoldNote(rawNote) || !rawNote)) {
        transposed = { ...lastTransposedPitch };
      }
    }

    if (isMelisma && activeIv) {
      activeIv.slurStart = true;
      flushActive();
      activeIv = {
        id: `v-m${measureIdx}-s${s}-mel`,
        startDiv,
        endDiv,
        isRest: false,
        pitch: transposed,
        displayStep: isRhythmOnly ? 'E' : undefined,
        displayOctave: isRhythmOnly ? 4 : undefined,
        svgNotehead: isRhythmOnly ? 'diamond' : 'normal',
        svgFilled: true,
        xmlNotehead: isRhythmOnly ? 'diamond' : 'normal',
        xmlFilled: true,
        cue: false,
        accent: false,
        stemDirection: isRhythmOnly ? 'up' : 'auto',
        slurStop: true,
      };
      continue;
    }

    flushActive();

    const cleanText = cleanVoiceSyllableForDisplay(rawLyric);
    let lyric: ScoreLyricEvent | undefined;
    if (cleanText) {
      const hasTrailingDash = rawLyric.trim().endsWith('-');
      const endsWithSpace = /\s$/.test(rawLyric) && !hasTrailingDash;
      let syllabic: ScoreLyricEvent['syllabic'];
      if (inWord) {
        syllabic = endsWithSpace ? 'end' : 'middle';
        inWord = !endsWithSpace;
      } else {
        syllabic = endsWithSpace ? 'single' : 'begin';
        inWord = !endsWithSpace;
      }
      lyric = { text: cleanText, syllabic };
    }

    activeIv = {
      id: `v-m${measureIdx}-s${s}`,
      startDiv,
      endDiv,
      isRest: false,
      pitch: transposed,
      displayStep: isRhythmOnly ? 'E' : undefined,
      displayOctave: isRhythmOnly ? 4 : undefined,
      svgNotehead: isRhythmOnly ? 'diamond' : 'normal',
      svgFilled: true,
      xmlNotehead: isRhythmOnly ? 'diamond' : 'normal',
      xmlFilled: true,
      cue: false,
      accent: false,
      stemDirection: isRhythmOnly ? 'up' : 'auto',
      lyric,
    };
  }

  let outgoingTiePitch: ScorePitch | undefined;
  if (activeIv && activeIv.endDiv === capacityDiv) {
    outgoingTiePitch = activeIv.pitch;
  }
  flushActive();

  if (!isRhythmOnly) {
    resolveMeasureAccidentals(intervals.map((iv) => iv.pitch), keyFifths);
  }

  return { intervals, inWordEnd: inWord, outgoingTiePitch };
}
