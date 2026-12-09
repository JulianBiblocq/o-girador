/**
 * vocalPaperTripletImport.test.ts
 * Tests unitaires Sequenciador — Décodage CHANT-TAB-4E & triolets (`tripletSlot: 1 | 2 | 3 | 'unused'`)
 * et garde `isStepActive` contre les pas techniques `'unused'`.
 */
import assert from 'node:assert/strict';
import {
  collectTripletBeatIndices,
  decodeTab4EBlockForSequenciador,
  expandCellsToStepMapWithTriplets,
} from '../paper/vocalPaperTripletHelper';
import { isStepActive } from '../toadaPatternConverter';

// 1. Décodage CHANT-TAB-4E : [1, 1, 1] et [2, 1] -> vrais tripletSlot 1, 2, 3, 'unused'
const decoded = decodeTab4EBlockForSequenciador({
  code: 'P1',
  sheetCode: 'CHANT-TAB-4E',
  beats: [
    { beatNumber: 1, subdivisions: [1, 1, 1], notes: ['C4', 'C4', 'Bb3'], syllables: ['VEM', 'DE', 'LU'] },
    { beatNumber: 2, subdivisions: [2, 1], notes: ['C4', 'Bb3'], syllables: ['VEM', 'LU'] },
  ],
});

assert.deepEqual(decoded.tripletBeats, [0, 1]);
assert.deepEqual(decoded.cells.slice(0, 4).map((c: any) => c.tripletSlot), [1, 2, 3, 'unused']);
assert.equal(decoded.cells[2].pitchKey, 'BB');
assert.equal(decoded.cells[2].octaveShift, 0);
assert.deepEqual(decoded.cells.slice(4, 8).map((c: any) => c.tripletSlot), [1, 2, 3, 'unused']);
assert.equal(decoded.cells[5].isTie, true);
assert.equal(decoded.cells[7].tripletSlot, 'unused');

// 2. CHANT-NOTES coiffé de ┌ 3 ┐ sur temps 1 -> remappage exact sur 3 tiers + 4e slot 'unused'
const notesCells = [
  { stepIndex: 4, durationSteps: 1, syllable: 'VEM', pitchKey: 'C' },
  { stepIndex: 5, durationSteps: 1, syllable: 'DE', pitchKey: 'C' },
  { stepIndex: 7, durationSteps: 1, syllable: 'LU', pitchKey: 'BB' },
];
const tBeats = collectTripletBeatIndices(notesCells, undefined, [1, '2 ┌3┐', 3, 4]);
assert.equal(tBeats.has(1), true);
const expanded = expandCellsToStepMapWithTriplets(notesCells, 16, tBeats);
assert.deepEqual([4, 5, 6, 7].map((i) => expanded.get(i)?.tripletSlot), [1, 2, 3, 'unused']);
assert.deepEqual([4, 5, 6].map((i) => expanded.get(i)?.syllable), ['VEM', 'DE', 'LU']);

// 3. Garde isStepActive contre les pas techniques 'unused'
assert.equal(isStepActive({ active: false, note: 'C4', tripletSlot: 'unused' }), false);
assert.equal(isStepActive({ active: true, note: 'C4', tripletSlot: 'unused' }), false);
assert.equal(isStepActive({ active: true, note: 'C4', syllable: 'vem', tripletSlot: 1 }), true);

console.log('vocalPaperTripletImport.test.ts: ALL ASSERTIONS PASSED');
