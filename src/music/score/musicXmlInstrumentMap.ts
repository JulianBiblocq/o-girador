/**
 * Registre d'instruments MusicXML 4.0 & routage audio MuseScore 4 :
 * - Voix mélodiques : Piano (`keyboard.piano`, canal 1/2, program 1, volume 85)
 * - Voix rythme seul : canal 1, volume 0
 * - Percussions & Apito : 1 `<score-instrument>` distinct par tuple
 *   `(displayStep, displayOctave, notehead, filled, cue)` + `<midi-channel>10</midi-channel>`,
 *   `<volume>0</volume>` et `<midi-unpitched>` unique dans la plage silencieuse `[2..24]`.
 */
import type { ScoreNoteEvent, ScorePart } from './scoreTypes';

export interface XmlInstrumentEntry {
  id: string;
  name: string;
  tupleKey: string;
  midiUnpitched: number;
}

export interface PartXmlRouting {
  partId: string;
  isVoice: boolean;
  isMutedSound: boolean;
  instrumentSound: string;
  midiChannel: number;
  midiProgram: number;
  midiVolume: number;
  instruments: XmlInstrumentEntry[];
  tupleToInstrumentId: Map<string, string>;
}

export function buildNoteTupleKey(ev: ScoreNoteEvent): string {
  const step = ev.xmlDisplayStep ?? ev.displayStep ?? 'E';
  const oct = ev.xmlDisplayOctave ?? ev.displayOctave ?? 4;
  const head = ev.xmlNotehead || 'normal';
  const filled = ev.xmlFilled ? '1' : '0';
  const cue = ev.cue ? '1' : '0';
  return `${step}${oct}:${head}:${filled}:${cue}`;
}

export function buildPartXmlRouting(part: ScorePart): PartXmlRouting {
  if (part.isVoice && !part.isRhythmOnlyVocal) {
    const instId = `${part.partId}-I1`;
    return {
      partId: part.partId,
      isVoice: true,
      isMutedSound: false,
      instrumentSound: 'keyboard.piano',
      midiChannel: part.midiChannel || 1,
      midiProgram: 1,
      midiVolume: 85,
      instruments: [
        {
          id: instId,
          name: `${part.displayName} (Piano)`,
          tupleKey: 'piano',
          midiUnpitched: 60,
        },
      ],
      tupleToInstrumentId: new Map([['piano', instId]]),
    };
  }

  if (part.isVoice && part.isRhythmOnlyVocal) {
    const instId = `${part.partId}-I1`;
    return {
      partId: part.partId,
      isVoice: true,
      isMutedSound: true,
      instrumentSound: 'drum.woodblock',
      midiChannel: 10,
      midiProgram: 1,
      midiVolume: 0,
      instruments: [
        {
          id: instId,
          name: part.displayName,
          tupleKey: 'rhythm',
          midiUnpitched: 2,
        },
      ],
      tupleToInstrumentId: new Map([['rhythm', instId]]),
    };
  }

  const tupleToInstrumentId = new Map<string, string>();
  const instruments: XmlInstrumentEntry[] = [];
  let idx = 0;

  for (const m of part.measures) {
    for (const ev of m.events) {
      if (ev.isRest) continue;
      const key = buildNoteTupleKey(ev);
      if (tupleToInstrumentId.has(key)) continue;
      const instId = `${part.partId}-I${idx + 1}`;
      const midiUnpitched = 2 + (idx % 23); // Plage silencieuse [2..24] stricte
      tupleToInstrumentId.set(key, instId);
      instruments.push({
        id: instId,
        name: `${part.displayName} ${key}`,
        tupleKey: key,
        midiUnpitched,
      });
      idx++;
    }
  }

  if (instruments.length === 0) {
    const instId = `${part.partId}-I1`;
    tupleToInstrumentId.set('default', instId);
    instruments.push({
      id: instId,
      name: part.displayName,
      tupleKey: 'default',
      midiUnpitched: 2,
    });
  }

  return {
    partId: part.partId,
    isVoice: false,
    isMutedSound: true,
    instrumentSound: 'drum.tom-tom',
    midiChannel: 10,
    midiProgram: 1,
    midiVolume: 0,
    instruments,
    tupleToInstrumentId,
  };
}
