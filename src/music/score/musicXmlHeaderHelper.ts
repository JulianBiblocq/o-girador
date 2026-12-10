/**
 * Helpers d'en-tête MusicXML 4.0 : échappement XML, `<part-list>` et sauts de système explicites.
 */
import type { PartXmlRouting } from './musicXmlInstrumentMap';
import type { ScoreMusicXmlOptions, ScorePart } from './scoreTypes';

export function escXml(val: string): string {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function shouldEmitMusicXmlNewSystem(
  measureIndex: number,
  options?: ScoreMusicXmlOptions
): boolean {
  const mpl = options?.measuresPerLine;
  return typeof mpl === 'number' && mpl >= 1 && measureIndex > 0 && measureIndex % mpl === 0;
}

export function renderPartListXml(
  parts: ScorePart[],
  routings: Map<string, PartXmlRouting>
): string[] {
  const lines: string[] = ['  <part-list>'];
  for (const part of parts) {
    const routing = routings.get(part.partId)!;
    lines.push(`    <score-part id="${escXml(part.partId)}">`);
    lines.push(`      <part-name>${escXml(part.displayName)}</part-name>`);
    for (const inst of routing.instruments) {
      lines.push(`      <score-instrument id="${escXml(inst.id)}">`);
      lines.push(`        <instrument-name>${escXml(inst.name)}</instrument-name>`);
      lines.push(`        <instrument-sound>${escXml(routing.instrumentSound)}</instrument-sound>`);
      lines.push(`      </score-instrument>`);
    }
    for (const inst of routing.instruments) {
      lines.push(`      <midi-instrument id="${escXml(inst.id)}">`);
      lines.push(`        <midi-channel>${routing.midiChannel}</midi-channel>`);
      if (routing.isVoice && !routing.isMutedSound) {
        lines.push(`        <midi-program>${routing.midiProgram}</midi-program>`);
      } else {
        lines.push(`        <midi-unpitched>${inst.midiUnpitched}</midi-unpitched>`);
      }
      lines.push(`        <volume>${routing.midiVolume}</volume>`);
      lines.push(`      </midi-instrument>`);
    }
    lines.push(`    </score-part>`);
  }
  lines.push('  </part-list>');
  return lines;
}
