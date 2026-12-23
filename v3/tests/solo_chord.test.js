// コード名の判定:  node v3/tests/solo_chord.test.js
const assert = require('node:assert/strict');
const { chordNames } = require('../assets/chord.js');

const C3 = 48, D3 = 50, E3 = 52, F3 = 53, G3 = 55, A3 = 57, B3 = 59, C4 = 60, D4 = 62, E4 = 64, F4 = 65;
assert.deepEqual(chordNames([C3, E3, G3]), ['C']);
assert.deepEqual(chordNames([C3, E3, A3]), ['Am/C']);
assert.deepEqual(chordNames([C3, E3, G3, A3]), ['C6', 'Am7/C']);
assert.deepEqual(chordNames([C3, E3, G3, B3]), ['Cmaj7']);
assert.deepEqual(chordNames([G3, B3, F4]), ['G7']);
assert.deepEqual(chordNames([B3, D4, F4]), ['Bdim']);
assert.deepEqual(chordNames([E3, G3, C4]), ['C/E']);
assert.deepEqual(chordNames([C3, G3]), ['C5']);
assert.deepEqual(chordNames([C3, G3, C4]), ['C5']);
assert.deepEqual(chordNames([C3, D3, E3, F3]), []);
assert.deepEqual(chordNames([D4]), ['D']);
assert.deepEqual(chordNames([E4, C4, C3, G3]), ['C']); // 順番とオクターブ違いの重複
assert.deepEqual(chordNames([]), []);
console.log('ok');
