/**
 * Exporteur MusicXML 4.0 Partwise avec routage MuseScore 4 :
 * - Voix mélodiques sur Piano (`keyboard.piano`, vol. 85)
 * - Percussions & Apito muets (`volume = 0`, `midi-unpitched` dans `[2..24]`, `<sound dynamics="0"/>`)
 * - Conservation intégrale des `<note>` sous `<measure-repeat>`
 * - Zéro `parentheses` sur les ghost notes (`<cue/>` avec `<duration>`).
 */
import {
  buildNoteTupleKey,
  buildPartXmlRouting,
  type PartXmlRouting,
} from './musicXmlInstrumentMap';
import {
  escXml,
  renderPartListXml,
  shouldEmitMusicXmlNewSystem,
} from './musicXmlHeaderHelper';
import type {
  ScoreDocumentIR,
  ScoreMeasure,
  ScoreMusicXmlOptions,
  ScoreNoteEvent,
  ScorePart,
} from './scoreTypes';

function renderNoteXml(ev: ScoreNoteEvent, part: ScorePart, routing: PartXmlRouting): string[] {
  const lines: string[] = ['      <note>'];
  if (ev.isGrace) {
    lines.push(`        <grace slash="${ev.graceSlash ? 'yes' : 'no'}"/>`);
  } else if (ev.cue) {
    lines.push('        <cue/>');
  }

  if (ev.isRest) {
    lines.push('        <rest/>');
  } else if (ev.pitch) {
    lines.push('        <pitch>');
    lines.push(`          <step>${ev.pitch.step}</step>`);
    if (ev.pitch.alter !== 0) lines.push(`          <alter>${ev.pitch.alter}</alter>`);
    lines.push(`          <octave>${ev.pitch.octave}</octave>`);
    lines.push('        </pitch>');
  } else {
    const step = ev.xmlDisplayStep ?? ev.displayStep ?? 'E';
    const oct = ev.xmlDisplayOctave ?? ev.displayOctave ?? 4;
    lines.push('        <unpitched>');
    lines.push(`          <display-step>${step}</display-step>`);
    lines.push(`          <display-octave>${oct}</display-octave>`);
    lines.push('        </unpitched>');
  }

  if (!ev.isGrace) {
    lines.push(`        <duration>${Math.max(1, Math.round(ev.durationDiv))}</duration>`);
  }

  if (!ev.isRest) {
    const key = part.isVoice && !part.isRhythmOnlyVocal
      ? 'piano'
      : part.isRhythmOnlyVocal
        ? 'rhythm'
        : buildNoteTupleKey(ev);
    const instId = routing.tupleToInstrumentId.get(key) || routing.instruments[0]?.id;
    if (instId) lines.push(`        <instrument id="${escXml(instId)}"/>`);
  }

  if (!ev.isRest && ev.tieStop) lines.push('        <tie type="stop"/>');
  if (!ev.isRest && ev.tieStart) lines.push('        <tie type="start"/>');

  lines.push('        <voice>1</voice>');
  lines.push(`        <type>${ev.rhythmicType}</type>`);
  for (let d = 0; d < ev.dots; d++) lines.push('        <dot/>');

  if (ev.pitch?.accidental) {
    lines.push(`        <accidental>${ev.pitch.accidental}</accidental>`);
  }
  if (ev.tuplet) {
    lines.push('        <time-modification>');
    lines.push(`          <actual-notes>${ev.tuplet.actualNotes}</actual-notes>`);
    lines.push(`          <normal-notes>${ev.tuplet.normalNotes}</normal-notes>`);
    lines.push('        </time-modification>');
  }
  if (!ev.isRest && (ev.stemDirection === 'up' || ev.stemDirection === 'down')) {
    lines.push(`        <stem>${ev.stemDirection}</stem>`);
  }
  if (!ev.isRest && ev.xmlNotehead && ev.xmlNotehead !== 'normal') {
    const filledAttr = ev.xmlNotehead === 'triangle' || ev.xmlNotehead === 'inverted triangle' || ev.xmlNotehead === 'diamond'
      ? ` filled="${ev.xmlFilled ? 'yes' : 'no'}"`
      : '';
    lines.push(`        <notehead${filledAttr}>${ev.xmlNotehead}</notehead>`);
  }

  const hasNotations = Boolean(
    (!ev.isRest && (ev.tieStart || ev.tieStop || ev.slurStart || ev.slurStop || ev.tremolo || ev.accent)) ||
    ev.tuplet?.start ||
    ev.tuplet?.stop
  );
  if (hasNotations) {
    lines.push('        <notations>');
    if (!ev.isRest && ev.tieStop) lines.push('          <tied type="stop"/>');
    if (!ev.isRest && ev.tieStart) lines.push('          <tied type="start"/>');
    if (!ev.isRest && ev.slurStart) lines.push('          <slur type="start" number="1"/>');
    if (!ev.isRest && ev.slurStop) lines.push('          <slur type="stop" number="1"/>');
    if (ev.tuplet?.start) lines.push('          <tuplet type="start" bracket="yes"/>');
    if (ev.tuplet?.stop) lines.push('          <tuplet type="stop"/>');
    if (!ev.isRest && ev.tremolo) {
      lines.push(`          <ornaments><tremolo type="single">${ev.tremolo}</tremolo></ornaments>`);
    }
    if (!ev.isRest && ev.accent) {
      lines.push('          <articulations><accent/></articulations>');
    }
    lines.push('        </notations>');
  }

  if (!ev.isRest && ev.lyric) {
    lines.push('        <lyric number="1">');
    lines.push(`          <syllabic>${ev.lyric.syllabic}</syllabic>`);
    lines.push(`          <text>${escXml(ev.lyric.text)}</text>`);
    if (ev.lyric.extend) lines.push('          <extend/>');
    lines.push('        </lyric>');
  } else if (!ev.isRest && ev.timbalHand) {
    lines.push('        <lyric number="1">');
    lines.push('          <syllabic>single</syllabic>');
    lines.push(`          <text>${ev.timbalHand}</text>`);
    lines.push('        </lyric>');
  }

  lines.push('      </note>');
  return lines;
}

function renderMeasureXml(
  m: ScoreMeasure,
  mIdx: number,
  prevMeasure: ScoreMeasure | undefined,
  part: ScorePart,
  routing: PartXmlRouting,
  doc: ScoreDocumentIR,
  options?: ScoreMusicXmlOptions
): string[] {
  const lines: string[] = [];
  const implicitAttr = m.isPickup ? ' implicit="yes"' : '';
  lines.push(`    <measure number="${m.isPickup ? 0 : m.measureNumber}"${implicitAttr}>`);

  if (shouldEmitMusicXmlNewSystem(mIdx, options)) {
    lines.push('      <print new-system="yes"/>');
  }

  if (m.barlines?.repeatStart || m.barlines?.voltaStart) {
    lines.push('      <barline location="left">');
    if (m.barlines.repeatStart) {
      lines.push('        <bar-style>heavy-light</bar-style>');
      lines.push('        <repeat direction="forward"/>');
    }
    if (m.barlines.voltaStart) {
      lines.push(`        <ending number="${escXml(m.barlines.voltaStart)}" type="start"/>`);
    }
    lines.push('      </barline>');
  }

  const prevTimeSig = prevMeasure?.timeSig;
  const needDivisions = mIdx === 0;
  const needTime = mIdx === 0 || m.timeSig !== prevTimeSig;
  const needKey = mIdx === 0 && part.isVoice && !part.isRhythmOnlyVocal;
  const needRepeatStart = m.repeatMark && (m.repeatMark.kind === 'single' || m.repeatMark.kind === 'start');
  const needRepeatStop = m.repeatMark?.kind === 'stop' || (!m.repeatMark && prevMeasure?.repeatMark?.kind === 'single');

  if (needDivisions || needTime || needKey || needRepeatStart || needRepeatStop) {
    lines.push('      <attributes>');
    if (needDivisions) lines.push(`        <divisions>${doc.divisions}</divisions>`);
    if (needKey) {
      lines.push('        <key>');
      lines.push(`          <fifths>${doc.keyFifths}</fifths>`);
      lines.push(`          <mode>${doc.keyMode}</mode>`);
      lines.push('        </key>');
    }
    if (needTime) {
      const [beats, beatType] = m.timeSig.split('/');
      lines.push('        <time>');
      lines.push(`          <beats>${beats}</beats>`);
      lines.push(`          <beat-type>${beatType}</beat-type>`);
      lines.push('        </time>');
    }
    if (mIdx === 0) {
      lines.push('        <clef>');
      lines.push(`          <sign>${part.clef === 'treble' ? 'G' : 'percussion'}</sign>`);
      if (part.clef === 'treble') lines.push('          <line>2</line>');
      lines.push('        </clef>');
      if (part.staffLines === 1) {
        lines.push('        <staff-details><staff-lines>1</staff-lines></staff-details>');
      }
    }
    if (needRepeatStart && m.repeatMark) {
      lines.push(`        <measure-style><measure-repeat type="start" slashes="${m.repeatMark.slashes}"/></measure-style>`);
    } else if (needRepeatStop) {
      const slashes = prevMeasure?.repeatMark?.slashes ?? 1;
      lines.push(`        <measure-style><measure-repeat type="stop" slashes="${slashes}"/></measure-style>`);
    }
    lines.push('      </attributes>');
  }

  if (mIdx === 0 && routing.isMutedSound) {
    lines.push('      <direction placement="above">');
    lines.push('        <direction-type><words></words></direction-type>');
    lines.push('        <sound dynamics="0"/>');
    lines.push('      </direction>');
  }

  if (mIdx === 0 || (m.bpm && m.bpm !== prevMeasure?.bpm)) {
    const tempo = Math.round(m.bpm || doc.bpm);
    lines.push('      <direction placement="above">');
    lines.push('        <direction-type>');
    lines.push('          <metronome><beat-unit>quarter</beat-unit><per-minute>' + tempo + '</per-minute></metronome>');
    lines.push('        </direction-type>');
    lines.push(`        <sound tempo="${tempo}"/>`);
    lines.push('      </direction>');
  }

  const label = m.sectionLabel || m.markerLabel;
  if (label) {
    lines.push('      <direction placement="above">');
    lines.push(`        <direction-type><rehearsal>${escXml(label)}</rehearsal></direction-type>`);
    lines.push('      </direction>');
  }

  for (const ev of m.events) {
    if (ev.wedge) {
      lines.push('      <direction placement="below">');
      lines.push(`        <direction-type><wedge type="${ev.wedge}"/></direction-type>`);
      lines.push('      </direction>');
    }
    lines.push(...renderNoteXml(ev, part, routing));
  }

  if (m.barlines?.repeatEndCount || m.barlines?.voltaStop || m.barlines?.voltaDiscontinue) {
    lines.push('      <barline location="right">');
    if (m.barlines.voltaStop) {
      lines.push(`        <ending number="${escXml(m.barlines.voltaStop)}" type="stop"/>`);
    }
    if (m.barlines.voltaDiscontinue && m.barlines.voltaStart) {
      lines.push(`        <ending number="${escXml(m.barlines.voltaStart)}" type="discontinue"/>`);
    }
    if (m.barlines.repeatEndCount) {
      lines.push('        <bar-style>light-heavy</bar-style>');
      lines.push(`        <repeat direction="backward" times="${m.barlines.repeatEndCount}"/>`);
    }
    lines.push('      </barline>');
  }

  lines.push('    </measure>');
  return lines;
}

export function exportScoreToMusicXml(
  doc: ScoreDocumentIR,
  options?: ScoreMusicXmlOptions
): string {
  const routings = new Map<string, PartXmlRouting>();
  for (const part of doc.parts) {
    routings.set(part.partId, buildPartXmlRouting(part));
  }

  const lines: string[] = [
    '<?xml version="1.0" encoding="UTF-8" standalone="no"?>',
    '<!DOCTYPE score-partwise PUBLIC "-//Recordare//DTD MusicXML 4.0 Partwise//EN" "http://www.musicxml.org/dtds/partwise.dtd">',
    '<score-partwise version="4.0">',
    '  <work>',
    `    <work-title>${escXml(doc.title)}</work-title>`,
    '  </work>',
    '  <identification>',
    ...(doc.compositor ? [`    <creator type="composer">${escXml(doc.compositor)}</creator>`] : []),
    '    <encoding><software>O Girador Sequenciador</software></encoding>',
    '  </identification>',
    ...renderPartListXml(doc.parts, routings),
  ];

  for (const part of doc.parts) {
    const routing = routings.get(part.partId)!;
    lines.push(`  <part id="${escXml(part.partId)}">`);
    for (let i = 0; i < part.measures.length; i++) {
      lines.push(
        ...renderMeasureXml(
          part.measures[i],
          i,
          i > 0 ? part.measures[i - 1] : undefined,
          part,
          routing,
          doc,
          options
        )
      );
    }
    lines.push('  </part>');
  }

  lines.push('</score-partwise>');
  return lines.join('\n');
}
