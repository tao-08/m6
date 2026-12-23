// node v3/tests/piano.test.js — ピアノの曲・区切り・テンポ・判定（assets/piano.js）
const assert = require('assert');
const { SONGS, parse, section, unitSec, judge } = require('../assets/piano.js');

// [MIDI, 長さ]。楽譜から別に書き起こした値
const ode2 = [[64, 2], [64, 2], [65, 2], [67, 2], [67, 2], [65, 2], [64, 2], [62, 2], [60, 2], [60, 2], [62, 2], [64, 2], [62, 3], [60, 1], [60, 4]];
const menuet1 = [[74, 2], [67, 1], [69, 1], [71, 1], [72, 1], [74, 2], [67, 2], [67, 2], [76, 2], [72, 1], [74, 1], [76, 1], [78, 1], [79, 2], [67, 2], [67, 2]];
const eliseA = [[76, 1], [75, 1], [76, 1], [71, 1], [74, 1], [72, 1], [69, 2]];
const EXPECTED = {
  ode: [
    [64, 2], [64, 2], [65, 2], [67, 2], [67, 2], [65, 2], [64, 2], [62, 2], [60, 2], [60, 2], [62, 2], [64, 2], [64, 3], [62, 1], [62, 4],
    ...ode2,
    [62, 2], [62, 2], [64, 2], [60, 2], [62, 2], [64, 1], [65, 1], [64, 2], [60, 2], [62, 2], [64, 1], [65, 1], [64, 2], [62, 2], [60, 2], [62, 2], [55, 4],
    ...ode2,
  ],
  menuet: [
    ...menuet1,
    [72, 2], [74, 1], [72, 1], [71, 1], [69, 1], [71, 2], [72, 1], [71, 1], [69, 1], [67, 1], [66, 2], [67, 1], [69, 1], [71, 1], [67, 1], [69, 6],
    ...menuet1,
    [72, 2], [74, 1], [72, 1], [71, 1], [69, 1], [71, 2], [72, 1], [71, 1], [69, 1], [67, 1], [69, 2], [71, 1], [69, 1], [67, 1], [66, 1], [67, 6],
  ],
  elise: [
    [76, 1], [75, 1], ...eliseA,
    [60, 1], [64, 1], [69, 1], [71, 2], [64, 1], [68, 1], [71, 1], [72, 2],
    [64, 1], [76, 1], [75, 1], ...eliseA,
    [60, 1], [64, 1], [69, 1], [71, 2], [64, 1], [72, 1], [71, 1], [69, 4],
  ],
};
const COUNTS = { ode: 62, menuet: 64, elise: 35 };
const BAR = { ode: 8, menuet: 6, elise: 6 };

assert.deepStrictEqual(SONGS.map((s) => s.id), ['ode', 'menuet', 'elise']);
for (const song of SONGS) {
  assert.strictEqual(song.bar, BAR[song.id]);
  for (const bar of song.score.split('|')) {
    const sum = bar.trim().split(/\s+/).reduce((a, t) => a + Number(t.split('/')[1]), 0);
    assert.strictEqual(sum, BAR[song.id], `${song.id}: ${bar}`);
  }
  const notes = parse(song);
  assert.strictEqual(notes.length, COUNTS[song.id]);
  assert.deepStrictEqual(notes.map((n) => [n.midi, n.len]), EXPECTED[song.id]);
  assert.deepStrictEqual([0, 1, 2, 3].flatMap((i) => section(song, i).notes), notes);
  assert.deepStrictEqual(section(song, 'all').notes, notes);
  assert.ok(notes.every((n) => n.midi >= song.range[0] && n.midi <= song.range[1]), '鍵盤の範囲');
}
const [ode, menuet, elise] = SONGS;
assert.deepStrictEqual([ode.range, menuet.range, elise.range], [[55, 67], [65, 79], [60, 76]]);
assert.deepStrictEqual([0, 1, 2, 3].map((i) => section(elise, i).notes.length), [9, 8, 10, 8]);

// テンポ: 1 unit の秒数
assert.strictEqual(unitSec(ode, 3), 60 / 108 / 2);
assert.strictEqual(unitSec(ode, 1), 60 / 54 / 2);
assert.strictEqual(unitSec(menuet, 2), 60 / 78 / 2);
assert.strictEqual(unitSec(elise, 3), 0.25);

// 途中から始まる区切りは、その小節の頭が基準
const second = section(elise, 1);
assert.strictEqual(second.start, 12);
assert.strictEqual((second.notes[0].at - second.start) * unitSec(elise, 3), 0.75); // C4
assert.strictEqual(section(elise, 0).start, 0); // 弱起
assert.strictEqual(section(elise, 0).notes[0].at, 4);
assert.strictEqual(section(ode, 2).start, 64);

const notes = [60, 62, 64, 65, 67].map((midi, i) => ({ midi, t: i * 0.5 }));
const shift = (d) => notes.map((n) => ({ midi: n.midi, t: n.t + d }));
const all = [true, true, true, true, true];
assert.deepStrictEqual(judge(notes, notes), { hit: all, count: 5, passed: true });
assert.deepStrictEqual(judge(notes, shift(0.2)), { hit: all, count: 5, passed: true });
assert.deepStrictEqual(judge(notes, notes.slice(1)), { hit: [false, true, true, true, true], count: 4, passed: true });
assert.strictEqual(judge(notes, notes.slice(2)).passed, false);
assert.strictEqual(judge(notes, notes.map((n, i) => (i === 2 ? { midi: 63, t: n.t } : n))).count, 4);
assert.strictEqual(judge(notes, shift(0.6)).count, 0); // 枠の外
assert.strictEqual(judge(notes, shift(-0.3)).count, 0); // 早すぎる分は補正しない
const mash = [];
for (let t = 0; t <= 2; t += 0.1) for (const midi of [60, 62, 64, 65, 67]) mash.push({ midi, t });
assert.strictEqual(judge(notes, mash).passed, false);
assert.deepStrictEqual(judge(notes, []), { hit: [false, false, false, false, false], count: 0, passed: false });
assert.strictEqual(judge([], []).passed, false);
const twice = [{ midi: 60, t: 0 }, { midi: 60, t: 0.25 }];
assert.strictEqual(judge(twice, [{ midi: 60, t: 0.1 }]).count, 1);

console.log('piano: OK');
