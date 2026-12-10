import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { countUsefulLines } from '../.agents/hooks/pre_write_guard.mjs';
import { scoreSheetTranslationsFr } from '../src/i18n/scoreSheetTranslationsFr.ts';
import { scoreSheetTranslationsPt } from '../src/i18n/scoreSheetTranslationsPt.ts';
import { exportScoreToMusicXml } from '../src/music/score/musicXmlExporter.ts';
import { resolvePercussionStrokeSpec } from '../src/music/score/scoreNomenclature.ts';
import { buildScoreDocumentFromStore } from '../src/music/score/sequenciadorScoreAdapter.ts';
import {
  buildA4ScoreLayout,
  resolveAutoMeasuresPerLine,
  resolveSvgRepeatMarksForSystems,
  tickToX,
} from '../src/music/score/svg/svgScoreLayout.ts';
import { renderScoreToA4SvgPages } from '../src/music/score/svg/svgScoreRenderer.ts';
import { collectBulaFamilies } from '../src/music/score/svg/svgBulaRenderer.ts';

function checkXmlDurations(xml, doc) {
  const partBlocks = [...xml.matchAll(/<part id="([^"]+)">([\s\S]*?)<\/part>/g)];
  assert.equal(partBlocks.length, doc.parts.length, 'Part count mismatch in MusicXML');
  for (let pIdx = 0; pIdx < partBlocks.length; pIdx++) {
    const part = doc.parts[pIdx];
    const measureBlocks = [...partBlocks[pIdx][2].matchAll(/<measure [^>]*>([\s\S]*?)<\/measure>/g)];
    assert.equal(measureBlocks.length, part.measures.length, `Measure count mismatch on ${part.partId}`);
    for (let mIdx = 0; mIdx < measureBlocks.length; mIdx++) {
      const m = part.measures[mIdx];
      const irSum = m.events.filter((e) => !e.isGrace).reduce((s, e) => s + e.durationDiv, 0);
      assert.equal(irSum, m.capacityDiv, `IR duration invariant failed on ${part.partId} M${mIdx}: ${irSum} !== ${m.capacityDiv}`);
      const durations = [...measureBlocks[mIdx][1].matchAll(/<note>([\s\S]*?)<\/note>/g)]
        .filter((nm) => !nm[1].includes('<grace'))
        .map((nm) => Number(nm[1].match(/<duration>(\d+)<\/duration>/)?.[1] || 0));
      const xmlSum = durations.reduce((a, b) => a + b, 0);
      assert.equal(xmlSum, m.capacityDiv, `XML duration invariant failed on ${part.partId} M${mIdx}: ${xmlSum} !== ${m.capacityDiv}`);
    }
  }
}

// 1. Invariant durée sur 4/4, 2/4, 6/8, 12/8, triolets, pas scindés & anacrouse M0
{
  const tracks = [
    {
      id: 1,
      instrumentIdx: 10, // puxador
      tuning: 0,
      patterns: [
        {
          id: 101,
          name: 'Toada A',
          steps: 16,
          activeSteps: ['P', 'P', 0, 'P', 'P', 0, 0, 0, 'P', 'P', 'P', 0, 0, 0, 0, 0],
          notes: ['C4', 'D4', '', 'E4', 'E4', '', '', '', 'G4', 'F4', 'E4', '', '', '', '', ''],
          lyrics: ['Ma-', 'ra', '', 'ca-', 'tu ', '', '', '', 'tu-', 'do ', 'bem ', '', '', '', '', ''],
          preRollActiveSteps: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 'P', 'P', 0, 0],
          preRollNotes: ['', '', '', '', '', '', '', '', '', '', '', '', 'G3', 'A3', '', ''],
          preRollLyrics: ['', '', '', '', '', '', '', '', '', '', '', '', 'Ô ', 'lá ', '', ''],
          hasTailBeat: true,
          tailActiveSteps: ['P', 0, 0, 0],
          tailNotes: ['C4', '', '', ''],
          tailLyrics: ['fim ', '', '', ''],
          measureAssignments: [true, false, false, false],
        },
      ],
    },
    {
      id: 2,
      instrumentIdx: 0, // marcante
      patterns: [
        {
          id: 201,
          name: 'Alfaia Triplet',
          steps: 16,
          beatResolutions: [3, 4, 4, 4],
          activeSteps: ['D', 'e', 'I', ['D', 'e'], 0, 'A', 'X', 'C', 'D', 0, 'e', 0, 'B', 'b', '/', '.'],
          volumes: [90, 60, 75, [92, 40], 70, 70, 70, 70, 70, 70, 70, 70, 70, 70, 70, 70],
          measureAssignments: [true, true, true, true],
        },
      ],
    },
  ];

  const doc = buildScoreDocumentFromStore(
    {
      tracks,
      totalMeasures: 4,
      bpm: 92,
      timeSig: '4/4',
      measureTimeSigs: ['4/4', '2/4', '6/8', '12/8'],
      measureBpms: [92, 92, 96, 96],
      metadata: { toada: 'Teste Lot 4', sungKey: 'Do Majeur', troupeKey: 'Do Majeur' },
    },
    { compressionMode: 'unfolded', lang: 'fr' }
  );

  assert.equal(doc.hasPickup, true, 'Expected M0 pickup');
  assert.equal(doc.parts[0].measures[0].isPickup, true);
  const xml = exportScoreToMusicXml(doc);
  assert.ok(xml.includes('<measure number="0" implicit="yes">'), 'Expected implicit M0 in MusicXML');
  checkXmlDurations(xml, doc);

  // Vérification syllabation + tailActiveSteps sur M2
  const m2VoiceNotes = doc.parts[0].measures[2].events.filter((e) => !e.isRest);
  assert.equal(m2VoiceNotes[0]?.lyric?.text, 'fim', 'Expected tailActiveSteps on Beat 1 of M2');
  const m1VoiceLyrics = doc.parts[0].measures[1].events.filter((e) => e.lyric).map((e) => e.lyric);
  assert.equal(m1VoiceLyrics[0]?.syllabic, 'begin');
  assert.equal(m1VoiceLyrics[1]?.syllabic, 'end');
  assert.equal(m1VoiceLyrics[2]?.syllabic, 'begin');
  assert.equal(m1VoiceLyrics[3]?.syllabic, 'end');
  assert.equal(m1VoiceLyrics[4]?.syllabic, 'begin');
  assert.equal(m1VoiceLyrics[5]?.syllabic, 'end');
  assert.equal(m1VoiceLyrics[6]?.syllabic, 'single');
}

// 2. Transposition delta + ignoreMelodyPitch + pré-roll interne + liaisons ─── / _
{
  const docTrans = buildScoreDocumentFromStore(
    {
      tracks: [
        {
          id: 10,
          instrumentIdx: 10,
          tuning: 1 / 12,
          patterns: [
            {
              id: 1,
              name: 'Trans',
              steps: 16,
              packTranspositionSemitones: 2,
              activeSteps: ['P', 'P', 'P', 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
              notes: ['D4', '───', 'E4', '', '', '', '', '', '', '', '', '', '', '', '', ''],
              lyrics: ['Ô ', '───', '_', '', '', '', '', '', '', '', '', '', '', '', '', ''],
              measureAssignments: [true, false],
            },
            {
              id: 2,
              name: 'Next',
              steps: 16,
              activeSteps: ['P', 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
              notes: ['F4', '', '', '', '', '', '', '', '', '', '', '', '', '', '', ''],
              lyrics: ['Vem ', '', '', '', '', '', '', '', '', '', '', '', '', '', '', ''],
              preRollActiveSteps: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 'P', 0, 0, 0],
              preRollNotes: ['', '', '', '', '', '', '', '', '', '', '', '', 'C4', '', '', ''],
              preRollLyrics: ['', '', '', '', '', '', '', '', '', '', '', '', 'E ', '', '', ''],
              measureAssignments: [false, true],
            },
          ],
        },
      ],
      totalMeasures: 2,
      bpm: 88,
      timeSig: '4/4',
      vocalTransposeSteps: 4, // target = 4 + 1 = 5; baked = 2 => delta = +3 semitones!
      metadata: { troupeKey: 'Mib Majeur', sungKey: 'Do Majeur', packTranspositionSemitones: 2 },
    },
    { compressionMode: 'unfolded' }
  );

  const m1Notes = docTrans.parts[0].measures[0].events.filter((e) => !e.isRest);
  // D4 + 3 = F4
  assert.equal(m1Notes[0].pitch?.step, 'F');
  assert.equal(m1Notes[0].pitch?.octave, 4);
  assert.equal(m1Notes[0].slurStart, true, 'Expected slurStart before melisma _');
  assert.equal(m1Notes[1].slurStop, true, 'Expected slurStop on melisma _');
  // Internal preRoll merged at end of M1 (C4 + 3 = Eb4)
  assert.equal(m1Notes[2]?.lyric?.text, 'E');
  assert.equal(m1Notes[2]?.pitch?.step, 'E');
  assert.equal(m1Notes[2]?.pitch?.alter, -1);

  // ignoreMelodyPitch => rhythm-only diamond on 1-line staff, volume 0, zero C4
  const docRhythm = buildScoreDocumentFromStore({
    tracks: [
      {
        id: 11,
        instrumentIdx: 10,
        patterns: [
          {
            id: 1,
            name: 'Rhythm',
            steps: 16,
            ignoreMelodyPitch: true,
            activeSteps: ['P', 0, 0, 0, 'P', 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
            notes: ['C4', '', '', '', 'E4', '', '', '', '', '', '', '', '', '', '', ''],
            lyrics: ['Bate ', '', '', '', 'forte ', '', '', '', '', '', '', '', '', '', '', ''],
            measureAssignments: [true],
          },
        ],
      },
    ],
    totalMeasures: 1,
    bpm: 90,
    timeSig: '4/4',
  });
  assert.equal(docRhythm.parts[0].isRhythmOnlyVocal, true);
  assert.equal(docRhythm.parts[0].staffLines, 1);
  assert.equal(docRhythm.parts[0].midiVolume, 0);
  const rEv = docRhythm.parts[0].measures[0].events.find((e) => !e.isRest);
  assert.equal(rEv?.svgNotehead, 'diamond');
  assert.equal(rEv?.pitch, undefined);
  const rXml = exportScoreToMusicXml(docRhythm);
  assert.ok(rXml.includes('<volume>0</volume>'));
  assert.ok(!rXml.includes('<step>C</step>'));
}

// 3. Table complète des symboles, Gaucher, Timbal □/•, Palmas, Agbê MS-Agbê 3, Mineiro, Apito, Caixa
{
  // Gaucher Alfaia & Caixa
  const alfaiaLeft = resolvePercussionStrokeSpec({ rawStroke: 'D', instId: 'marcante', isLeftHanded: true, volume: 70 });
  assert.equal(alfaiaLeft.visualSymbol, 'E');
  assert.equal(alfaiaLeft.displayStep, 'D');
  assert.equal(alfaiaLeft.accent, false, 'Nominal 70% must NOT have accent >');

  const alfaiaAccent = resolvePercussionStrokeSpec({ rawStroke: 'D', instId: 'marcante', isLeftHanded: false, volume: 90 });
  assert.equal(alfaiaAccent.accent, true, 'Volume > 85 must have accent >');

  const caixaF = resolvePercussionStrokeSpec({ rawStroke: 'f', instId: 'caixa', isLeftHanded: false, volume: 70 });
  assert.equal(caixaF.cue, false, 'Caixa f must not be ghost note');
  assert.equal(caixaF.graceSlash, true);
  assert.equal(caixaF.displayStep, 'D');

  const caixaA = resolvePercussionStrokeSpec({ rawStroke: 'a', instId: 'tarol', isLeftHanded: true, volume: 70 });
  assert.equal(caixaA.visualSymbol, 'A');
  assert.equal(caixaA.xmlNotehead, 'slashed');
  assert.equal(caixaA.cue, false);

  // Agbê MS-Agbê 3
  const agbeE = resolvePercussionStrokeSpec({ rawStroke: 'e', instId: 'agbe', volume: 70 });
  assert.equal(agbeE.svgNotehead, 'arrow-left');
  assert.equal(agbeE.svgFilled, false);
  assert.equal(agbeE.xmlDisplayStep, 'D');
  assert.equal(agbeE.xmlNotehead, 'normal');
  assert.equal(agbeE.cue, true);
  assert.equal(agbeE.maxDurationDiv, 144);

  const agbeD = resolvePercussionStrokeSpec({ rawStroke: 'D', instId: 'agbe', volume: 70 });
  assert.equal(agbeD.svgNotehead, 'arrow-right');
  assert.equal(agbeD.xmlDisplayStep, 'F');
  assert.equal(agbeD.cue, false);

  const agbeS = resolvePercussionStrokeSpec({ rawStroke: 's', instId: 'agbe', volume: 70 });
  assert.equal(agbeS.svgNotehead, 'triangle');
  assert.equal(agbeS.svgFilled, true, 'Agbê Salto always filled');

  // Mineiro
  const minL = resolvePercussionStrokeSpec({ rawStroke: 'l', instId: 'mineiro', volume: 70 });
  assert.equal(minL.svgNotehead, 'arrow-left');
  assert.equal(minL.xmlNotehead, 'diamond');
  assert.equal(minL.maxDurationDiv, 144);

  // Timbal & Gaucher □ <-> •
  const timbRightG = resolvePercussionStrokeSpec({ rawStroke: 'G', instId: 'timbal', isLeftHanded: false });
  assert.equal(timbRightG.displayStep, 'F');
  assert.equal(timbRightG.timbalHand, '□');
  const timbLeftG = resolvePercussionStrokeSpec({ rawStroke: 'G', instId: 'timbal', isLeftHanded: true });
  assert.equal(timbLeftG.timbalHand, '•');
  const timbC = resolvePercussionStrokeSpec({ rawStroke: 'C', instId: 'timbal', isLeftHanded: false });
  assert.equal(timbC.displayStep, 'G');
  assert.equal(timbC.displayOctave, 5);
  assert.equal(timbC.xmlNotehead, 'circle-x');
  assert.equal(timbC.timbalHand, undefined);
  const timbB = resolvePercussionStrokeSpec({ rawStroke: 'B', instId: 'timbal', isLeftHanded: false });
  assert.equal(timbB.tremolo, 3);
  assert.equal(timbB.timbalHand, undefined);
}

// 4. Compression (// prioritaire sur %, conservation <note> XML, repli // -> % au saut de système),
//    Bula dédoublonnée, Routage Audio MuseScore 4 & SVG ligatures parallèles
{
  const barSteps = ['D', 0, 'e', 0, 'D', 0, 'e', 0, 'A', 0, 'I', 0, 'X', 0, 'C', 0];
  const barA = ['D', 0, 0, 0, 'E', 0, 0, 0, 'D', 0, 0, 0, 'E', 0, 0, 0];
  const barB = ['D', 0, 'e', 0, 'D', 0, 'e', 0, 'D', 0, 0, 0, 'C', 0, 0, 0];
  const fullDoc = buildScoreDocumentFromStore(
    {
      tracks: [
        {
          id: 1,
          instrumentIdx: 10, // puxador
          patterns: [
            {
              id: 1,
              name: 'V1',
              steps: 16,
              activeSteps: ['P', 'P', 'P', 'P', 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
              notes: ['C4', 'G4', 'E4', 'A4', '', '', '', '', '', '', '', '', '', '', '', ''],
              lyrics: ['Sol ', 'de ', 'ba-', 'que ', '', '', '', '', '', '', '', '', '', '', '', ''],
              measureAssignments: [true, true, false, false],
            },
            {
              id: 11,
              name: 'V2',
              steps: 16,
              activeSteps: ['P', 'P', 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
              notes: ['A4', 'G4', '', '', '', '', '', '', '', '', '', '', '', '', '', ''],
              lyrics: ['Can-', 'ta ', '', '', '', '', '', '', '', '', '', '', '', '', '', ''],
              measureAssignments: [false, false, true, true],
            },
          ],
        },
        {
          id: 2,
          instrumentIdx: 0, // marcante
          patterns: [
            { id: 2, name: 'A', steps: 16, activeSteps: barA, measureAssignments: [true, false, true, false] },
            { id: 3, name: 'B', steps: 16, activeSteps: barB, measureAssignments: [false, true, false, true] },
          ],
        },
        {
          id: 3,
          instrumentIdx: 2, // repique
          patterns: [{ id: 4, name: 'R', steps: 16, activeSteps: barSteps, measureAssignments: [true, true, true, true] }],
        },
        {
          id: 4,
          instrumentIdx: 3, // caixa
          patterns: [{ id: 5, name: 'C', steps: 16, activeSteps: ['D', 'e', 'R', 'f', 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], measureAssignments: [true, true, true, true] }],
        },
        {
          id: 5,
          instrumentIdx: 4, // tarol
          patterns: [{ id: 6, name: 'T', steps: 16, activeSteps: ['D', 'e', 'A', 'X', 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], measureAssignments: [true, true, true, true] }],
        },
        {
          id: 6,
          instrumentIdx: 8, // timbal -> Palmas auto-bascule
          patterns: [{ id: 7, name: 'Pal', steps: 16, activeSteps: ['C', 0, 0, 0, 'C', 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], measureAssignments: [true, true, true, true] }],
        },
        {
          id: 7,
          instrumentIdx: 9, // apito
          patterns: [{ id: 8, name: 'Ap', steps: 16, activeSteps: ['L', 'l', '/', '.', 'C', 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], measureAssignments: [true, true, true, true] }],
        },
      ],
      totalMeasures: 4,
      bpm: 90,
      timeSig: '4/4',
      metadata: { toada: 'Baquê Completo' },
    },
    { compressionMode: 'condensed', lang: 'fr' }
  );

  // // sur M3-M4 pour Marcante (A, B, A, B -> M3 start, M4 stop)
  const marcantePart = fullDoc.parts.find((p) => p.instId === 'marcante');
  assert.equal(marcantePart?.measures[2]?.repeatMark?.slashes, 2);
  assert.equal(marcantePart?.measures[2]?.repeatMark?.kind, 'start');
  assert.equal(marcantePart?.measures[3]?.repeatMark?.kind, 'stop');

  // Palmas fallback
  const palmasPart = fullDoc.parts.find((p) => p.isPalmasFallback);
  assert.ok(palmasPart, 'Expected Timbal C-only auto-switch to Palmas');
  assert.equal(palmasPart.staffLines, 1);

  // Repli // -> % si saut de système SVG
  const splitRepeatMap = resolveSvgRepeatMarksForSystems(fullDoc, [
    { measureIndices: [0, 1, 2] },
    { measureIndices: [3] },
  ]);
  assert.equal(splitRepeatMap.get(`${marcantePart.partId}:2`)?.slashes, 1);
  assert.equal(splitRepeatMap.get(`${marcantePart.partId}:3`)?.slashes, 1);

  // Bula dédoublonnée
  const bula = collectBulaFamilies(fullDoc, 'fr');
  const titles = bula.map((b) => scoreSheetTranslationsFr[b.titleKey]);
  assert.ok(titles.includes('Alfaias'), 'Expected merged Alfaias block in Bula');
  assert.ok(titles.includes('Caixa / Tarol'), 'Expected merged Caixa / Tarol block in Bula');
  assert.equal(titles.filter((t) => t === 'Alfaias').length, 1);
  assert.equal(titles.filter((t) => t === 'Caixa / Tarol').length, 1);

  // SVG pages + zero parentheses
  const svgPages = renderScoreToA4SvgPages(fullDoc, { lang: 'fr', showBula: true });
  assert.ok(svgPages.length >= 1);
  assert.ok(svgPages.every((svg) => svg.includes('viewBox="0 0 794 1123"')));
  assert.ok(svgPages[0].includes('<polygon '), 'Expected beam polygon in SVG');

  // MusicXML MuseScore 4 audio routing
  const xml = exportScoreToMusicXml(fullDoc);
  checkXmlDurations(xml, fullDoc);
  assert.ok(xml.includes('<instrument-sound>keyboard.piano</instrument-sound>'));
  assert.ok(xml.includes('<volume>85</volume>'));
  assert.ok(xml.includes('<midi-channel>10</midi-channel>'));
  assert.ok(xml.includes('<sound dynamics="0"/>'));
  assert.ok(!xml.includes('parentheses='), 'Ghost notes must NEVER use parentheses');
  assert.ok(xml.includes('<measure-repeat type="start" slashes="2"/>'));
  assert.ok(xml.includes('<measure-repeat type="stop" slashes="2"/>'));

  const unpitchedMatches = [...xml.matchAll(/<midi-unpitched>(\d+)<\/midi-unpitched>/g)].map((m) => Number(m[1]));
  assert.ok(unpitchedMatches.length > 0);
  for (const val of unpitchedMatches) {
    assert.ok(val >= 2 && val <= 24, `midi-unpitched ${val} out of silent range [2..24]`);
  }
}

// 4b. Sélecteur measuresPerLine (Auto | 1 | 2 | 3 | 4), aération horizontale & <print new-system="yes"/>
{
  const sixteenthSteps = ['D', 'e', 'D', 'e', 'D', 'e', 'D', 'e', 'D', 'e', 'D', 'e', 'D', 'e', 'D', 'e'];
  const quarterSteps = ['D', 0, 0, 0, 'E', 0, 0, 0, 'D', 0, 0, 0, 'E', 0, 0, 0];

  const denseDoc = buildScoreDocumentFromStore(
    {
      tracks: [
        {
          id: 1,
          instrumentIdx: 3, // caixa — 16 doubles-croches
          patterns: [
            { id: 1, name: 'DenseA', steps: 16, activeSteps: sixteenthSteps, measureAssignments: [true, false, true, false, true, false] },
            { id: 2, name: 'DenseB', steps: 16, activeSteps: ['D', 'e', 'A', 'e', 'D', 'e', 'A', 'e', 'D', 'e', 'A', 'e', 'D', 'e', 'A', 'e'], measureAssignments: [false, true, false, true, false, true] },
          ],
        },
      ],
      totalMeasures: 6,
      bpm: 100,
      timeSig: '4/4',
      metadata: { toada: 'Caixa 16x' },
    },
    { compressionMode: 'unfolded', lang: 'fr' }
  );

  // Mode Auto -> 2 mesures/ligne sur une grille de 16 doubles-croches
  assert.equal(resolveAutoMeasuresPerLine(denseDoc), 2, 'Auto mode must switch to 2 measures/line on 16th-note grid');
  const autoLayout = buildA4ScoreLayout(denseDoc, 0, 'auto');
  assert.deepEqual(
    autoLayout.rawSystems.map((s) => s.measureIndices.length),
    [2, 2, 2],
    'Auto layout should split 6 dense measures into [2, 2, 2]'
  );

  // Choix explicites 1, 2, 3, 4
  const layout1 = buildA4ScoreLayout(denseDoc, 0, 1);
  assert.deepEqual(layout1.rawSystems.map((s) => s.measureIndices.length), [1, 1, 1, 1, 1, 1]);
  const layout2 = buildA4ScoreLayout(denseDoc, 0, 2);
  assert.deepEqual(layout2.rawSystems.map((s) => s.measureIndices.length), [2, 2, 2]);
  const layout3 = buildA4ScoreLayout(denseDoc, 0, 3);
  assert.deepEqual(layout3.rawSystems.map((s) => s.measureIndices.length), [3, 3]);
  const layout4 = buildA4ScoreLayout(denseDoc, 0, 4);
  assert.deepEqual(layout4.rawSystems.map((s) => s.measureIndices.length), [4, 2]);

  // Repli // -> % sans erreur lorsque measuresPerLine = 1 (paire // sur M3-M4)
  const twoBarRepeatDoc = buildScoreDocumentFromStore(
    {
      tracks: [
        {
          id: 1,
          instrumentIdx: 10, // voix différente sur chaque paire pour empêcher la compression globale
          patterns: [
            { id: 10, name: 'V1', steps: 16, activeSteps: ['P', 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], notes: ['C4', '', '', '', '', '', '', '', '', '', '', '', '', '', '', ''], lyrics: ['Um ', '', '', '', '', '', '', '', '', '', '', '', '', '', '', ''], measureAssignments: [true, true, false, false] },
            { id: 11, name: 'V2', steps: 16, activeSteps: ['P', 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], notes: ['G4', '', '', '', '', '', '', '', '', '', '', '', '', '', '', ''], lyrics: ['Dois ', '', '', '', '', '', '', '', '', '', '', '', '', '', '', ''], measureAssignments: [false, false, true, true] },
          ],
        },
        {
          id: 2,
          instrumentIdx: 3, // caixa en A, B, A, B => // sur M3-M4
          patterns: [
            { id: 1, name: 'DenseA', steps: 16, activeSteps: sixteenthSteps, measureAssignments: [true, false, true, false] },
            { id: 2, name: 'DenseB', steps: 16, activeSteps: ['D', 'e', 'A', 'e', 'D', 'e', 'A', 'e', 'D', 'e', 'A', 'e', 'D', 'e', 'A', 'e'], measureAssignments: [false, true, false, true] },
          ],
        },
      ],
      totalMeasures: 4,
      bpm: 100,
      timeSig: '4/4',
    },
    { compressionMode: 'condensed', lang: 'fr' }
  );
  const caixaPart = twoBarRepeatDoc.parts.find((p) => p.instId === 'caixa');
  assert.equal(caixaPart?.measures[2]?.repeatMark?.slashes, 2);
  const repeatLayout1 = buildA4ScoreLayout(twoBarRepeatDoc, 0, 1);
  const repeatMap1 = resolveSvgRepeatMarksForSystems(twoBarRepeatDoc, repeatLayout1.rawSystems);
  assert.equal(repeatMap1.get(`${caixaPart.partId}:2`)?.slashes, 1, 'Expected // -> % on M3 when 1 bar/line');
  assert.equal(repeatMap1.get(`${caixaPart.partId}:3`)?.slashes, 1, 'Expected // -> % on M4 when 1 bar/line');
  const svg1 = renderScoreToA4SvgPages(twoBarRepeatDoc, { lang: 'fr', showBula: false, measuresPerLine: 1 });
  assert.ok(svg1.length >= 1, 'SVG render with measuresPerLine=1 must succeed');

  // Distance minimale >= 14 px entre barre gauche et tick 0 sur chaque mesure
  for (const layout of [autoLayout, layout1, layout2, layout3, layout4]) {
    for (const page of layout.pages) {
      for (const sys of page.systems) {
        for (const col of sys.measureCols) {
          const xTick0 = tickToX(0, col.capacityDiv, col.contentX, col.contentW);
          assert.ok(
            xTick0 - col.x >= 14,
            `Left breathing margin too small: ${xTick0 - col.x}px < 14px`
          );
          const rightBarX = col.x + col.width;
          const xEnd = tickToX(col.capacityDiv, col.capacityDiv, col.contentX, col.contentW);
          assert.ok(
            rightBarX - xEnd >= 14,
            `Right breathing margin too small: ${rightBarX - xEnd}px < 14px`
          );
        }
      }
    }
  }

  // Pondération proportionnelle : mesure condensée (%) plus étroite qu'une mesure de 16 doubles-croches
  const mixedDoc = buildScoreDocumentFromStore(
    {
      tracks: [
        {
          id: 1,
          instrumentIdx: 3,
          patterns: [{ id: 1, name: 'Dense', steps: 16, activeSteps: sixteenthSteps, measureAssignments: [true, true] }],
        },
      ],
      totalMeasures: 2,
      bpm: 96,
      timeSig: '4/4',
    },
    { compressionMode: 'condensed', lang: 'fr' }
  );
  const mixedLayout = buildA4ScoreLayout(mixedDoc, 0, 2);
  const [colDense, colRepeat] = mixedLayout.pages[0].systems[0].measureCols;
  assert.ok(colDense.width > colRepeat.width * 1.4, 'Dense 16th-note bar should be significantly wider than % bar');

  // Grille aérée (noires) -> Auto garde 4 mesures/ligne
  const airyDoc = buildScoreDocumentFromStore(
    {
      tracks: [
        {
          id: 1,
          instrumentIdx: 0,
          patterns: [{ id: 1, name: 'Airy', steps: 16, activeSteps: quarterSteps, measureAssignments: [true, true, true, true] }],
        },
      ],
      totalMeasures: 4,
      bpm: 90,
      timeSig: '4/4',
    },
    { compressionMode: 'condensed', lang: 'fr' }
  );
  assert.equal(resolveAutoMeasuresPerLine(airyDoc), 4, 'Airy quarter-note grid should stay at 4 measures/line in auto');

  // MusicXML : <print new-system="yes"/> uniquement si measuresPerLine explicite
  const xmlAuto = exportScoreToMusicXml(denseDoc, { measuresPerLine: 'auto' });
  assert.ok(!xmlAuto.includes('<print new-system="yes"/>'), 'Auto MusicXML must not force system breaks');
  const xmlTwo = exportScoreToMusicXml(denseDoc, { measuresPerLine: 2 });
  const breakCount = (xmlTwo.match(/<print new-system="yes"\/>/g) || []).length;
  assert.equal(breakCount, 2, 'Expected 2 explicit system breaks for 6 measures at 2/line');
}

// 5. Parité 1:1 FR / PT-BR & zéro hex dans score-sheet/*.tsx & tableau lignes utiles
{
  const frKeys = Object.keys(scoreSheetTranslationsFr).sort();
  const ptKeys = Object.keys(scoreSheetTranslationsPt).sort();
  assert.deepEqual(frKeys, ptKeys, 'FR / PT-BR i18n keys must match 1:1');

  const filesToAudit = [
    'src/i18n/scoreSheetTranslations.ts',
    'src/i18n/scoreSheetTranslationsFr.ts',
    'src/i18n/scoreSheetTranslationsPt.ts',
    'src/music/score/scoreTypes.ts',
    'src/music/score/scorePitchHelper.ts',
    'src/music/score/scoreNomenclature.ts',
    'src/music/score/scoreRhythmQuantizer.ts',
    'src/music/score/scorePercussionIntervals.ts',
    'src/music/score/scorePercussionResolver.ts',
    'src/music/score/scoreVocalStepsHelper.ts',
    'src/music/score/scoreVocalResolver.ts',
    'src/music/score/scoreCompression.ts',
    'src/music/score/sequenciadorScoreAdapter.ts',
    'src/music/score/musicXmlInstrumentMap.ts',
    'src/music/score/musicXmlHeaderHelper.ts',
    'src/music/score/musicXmlExporter.ts',
    'src/music/score/svg/svgScoreLayout.ts',
    'src/music/score/svg/svgNotePrimitives.ts',
    'src/music/score/svg/svgBeamRenderer.ts',
    'src/music/score/svg/svgBulaRenderer.ts',
    'src/music/score/svg/svgScoreRenderer.ts',
    'src/components/tablature/score-sheet/printScoreSheetA4.ts',
    'src/components/tablature/score-sheet/useScoreSheetState.ts',
    'src/components/tablature/score-sheet/ScoreSheetLayoutOptions.tsx',
    'src/components/tablature/score-sheet/ScoreSheetToolbar.tsx',
    'src/components/tablature/score-sheet/ScoreSheetPreview.tsx',
    'src/components/tablature/score-sheet/ScoreSheetContainer.tsx',
    'src/components/settings/SettingsPrensaTab.tsx',
    'src/components/ExportMenuModal.tsx',
  ];

  console.log('\n--- TABLEAU LIGNES UTILES (countUsefulLines) ---');
  for (const rel of filesToAudit) {
    const content = fs.readFileSync(path.resolve(rel), 'utf8');
    const useful = countUsefulLines(content);
    const isI18n = rel.startsWith('src/i18n/');
    const isAlgo = rel.startsWith('src/music/');
    const limit = isI18n ? Infinity : isAlgo ? 280 : 160;
    assert.ok(useful <= limit, `${rel} exceeds limit: ${useful} > ${limit}`);
    if (rel.startsWith('src/components/tablature/score-sheet/') && rel.endsWith('.tsx')) {
      assert.ok(!/#[0-9a-fA-F]{3,8}\b/.test(content), `Hardcoded hex color found in ${rel}`);
      assert.ok(!/\bisFr\b/.test(content), `Hardcoded isFr check found in ${rel}`);
    }
    console.log(`${rel.padEnd(58)} | ${String(useful).padStart(3)} L utiles | plafond: ${isI18n ? 'exempt' : limit}`);
  }
}

console.log('\n✅ ALL LOT 4 TESTS PASSED');
