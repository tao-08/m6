// node v3/tests/drum.test.js — ドラムのレッスン・時刻・判定・記録・補正（assets/drum.js）
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const d = require('../assets/drum.js');

const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} != ${b}`);

// レッスン
const used = [['HH'], ['SD', 'BD'], ['HH', 'SD', 'BD'], ['HH', 'SD', 'BD'], ['HH', 'SD', 'BD'], ['HH', 'HO', 'SD', 'BD'], ['HH', 'SD', 'BD'], ['SD', 'T1', 'T2', 'FT']];
assert.strictEqual(d.LESSONS.length, 8);
assert.strictEqual(new Set(d.LESSONS.map((l) => l.id)).size, 8);
assert.deepStrictEqual(d.LESSONS.map((l) => l.bpm), [90, 90, 90, 95, 115, 90, 75, 80]);
d.LESSONS.forEach((l, i) => {
  assert.deepStrictEqual(Object.keys(l.grid).sort(), [...used[i]].sort(), l.name);
  Object.values(l.grid).forEach((row) => assert.ok(/^[x.]{16}$/.test(row), l.name));
  for (let s = 0; s < 16; s++) {
    assert.ok(Object.entries(l.grid).filter(([p, row]) => p !== 'BD' && row[s] === 'x').length <= 2, `${l.name} の同時打`);
  }
});

// 画面の太鼓はすべて drum.php にある
const php = fs.readFileSync(path.join(__dirname, '../drum.php'), 'utf8');
d.PIECES.forEach(([id]) => assert.ok(php.includes(`data-piece="${id}"`) || php.includes(`drum_piece('${id}'`), id));

// レッスンの速さごとに伴奏がある（drum.php の一覧とファイル）
d.LESSONS.forEach((l) => {
  assert.ok(new RegExp(`foreach \\(\\[[^\\]]*\\b${l.bpm}\\b[^\\]]*\\] as \\$bpm\\)`).test(php), `伴奏の一覧: ${l.bpm}`);
  assert.ok(fs.existsSync(path.join(__dirname, `../assets/drum/backing-${l.bpm}.mp3`)), `伴奏のファイル: ${l.bpm}`);
});

// テンポの段階と予定の時刻
const l = d.LESSONS[0];
assert.deepStrictEqual([0, 1, 2].map((s) => d.timing(l, s).bpm), [54, 72, 90]);
const tm = d.timing(l, 2);
const beat = 60 / 90;
[[tm.beat, beat], [tm.demo, beat * 4], [tm.count2, beat * 12], [tm.turn, beat * 16], [tm.end, beat * 24]].forEach(([a, b]) => near(a, b));
const exp = d.notes(l, tm, tm.turn);
assert.strictEqual(exp.length, 16);
near(exp[0].t, tm.turn);
near(exp[15].t, tm.turn + tm.bar + 14 * tm.step);
const ev = d.events(l, tm);
assert.ok(ev.every((e, i) => i === 0 || ev[i - 1].t <= e.t));
assert.strictEqual(ev.filter((e) => e.piece).length, 16);
assert.ok(ev.filter((e) => e.piece).every((e) => e.t >= tm.demo - 1e-9 && e.t < tm.count2), '手本の音は手本の間だけ');
assert.strictEqual(ev.filter((e) => e.click === 'soft').length, 8);
assert.deepStrictEqual(d.phaseAt(tm, 0), { who: 'demo', count: 1, col: -1 });
assert.deepStrictEqual(d.phaseAt(tm, tm.demo + tm.bar + tm.step * 3), { who: 'demo', count: 0, col: 3 });
assert.deepStrictEqual(d.phaseAt(tm, tm.count2 + tm.beat * 3), { who: 'turn', count: 4, col: -1 });
assert.deepStrictEqual(d.phaseAt(tm, tm.turn), { who: 'turn', count: 0, col: 0 });
assert.ok(d.inTurn(tm, tm.turn - 0.12) && !d.inTurn(tm, tm.turn - 0.121));
assert.strictEqual(d.phaseAt(tm, tm.end).col, -1);
assert.ok(d.inTurn(tm, tm.end - tm.step + 0.12) && !d.inTurn(tm, tm.end));

// 判定の境界・二重使用なし・余分な打
const note = (t, piece = 'SD', step = 0) => ({ t, piece, step });
const at = (...ts) => ts.map((t) => ({ t, piece: 'SD' }));
assert.strictEqual(d.judge([note(1)], at(1.12)).matched, 1);
assert.strictEqual(d.judge([note(1)], at(0.88)).matched, 1);
assert.strictEqual(d.judge([note(1)], at(1.121)).matched, 0);
assert.strictEqual(d.judge([note(1)], [{ t: 1, piece: 'BD' }]).matched, 0);
let r = d.judge([note(1), note(1.15, 'SD', 1)], at(1.07));
assert.deepStrictEqual([r.matched, r.extra], [1, 0]); // 1 打は 1 回だけ
assert.strictEqual(Number(r.cells.SD[0]) + Number(r.cells.SD[1]), 1);
r = d.judge([note(1)], at(0.9, 1.0));
assert.deepStrictEqual([r.matched, r.extra, r.mean], [1, 1, 0]); // 近い方
// 間隔が狭くても順に対応する（近い方から取ると 1 打目が余る並び）
r = d.judge([note(1), note(1.19, 'SD', 1)], at(1.11, 1.3));
assert.deepStrictEqual([r.matched, r.extra], [2, 0]);
// 2 小節のどちらかを外したマスは失敗
r = d.judge([note(1), note(3)], at(1));
assert.strictEqual(r.cells.SD[0], false);

// 合否の境界: 10 個なら 8 個以上、余分は 2 打まで
const ten = Array.from({ length: 10 }, (_, i) => note(i, 'SD', i));
const times = (n) => ten.slice(0, n).map((x) => x.t);
assert.strictEqual(d.judge(ten, at(...times(8))).pass, true);
assert.strictEqual(d.judge(ten, at(...times(7))).pass, false);
assert.strictEqual(d.judge(ten, at(...times(10), 0.5, 1.5)).pass, true);
assert.strictEqual(d.judge(ten, at(...times(10), 0.5, 1.5, 2.5)).pass, false);
assert.strictEqual(d.judge(ten, []).pass, false);

// 平均のずれの向き
assert.strictEqual(d.judge([note(1)], at(1.05)).bias, 'late');
assert.strictEqual(d.judge([note(1)], at(0.95)).bias, 'early');
assert.strictEqual(d.judge([note(1)], at(1.035)).bias, '');
assert.strictEqual(d.judge([note(1)], []).bias, '');

// 次の段階と保存データ
assert.deepStrictEqual(d.nextStep(0, 0), { lesson: 0, stage: 1 });
assert.deepStrictEqual(d.nextStep(0, 2), { lesson: 1, stage: 0 });
assert.strictEqual(d.nextStep(7, 2), null);
for (const bad of [null, '', 'x', '1', 'null', '[]']) assert.deepStrictEqual(d.readProgress(bad), {});
assert.deepStrictEqual(d.readProgress('{"hihat8":2,"beat8":3,"beat16":"1","tom-fill":-1,"zzz":1,"open-hat":0}'), { hihat8: 2, 'open-hat': 0 });

// 補正値と測定
assert.deepStrictEqual([null, '', 'x', NaN, {}, '12', -999, 999].map(d.cleanOffset), [0, 0, 0, 0, 0, 10, -100, 400]);
const taps = (late, n) => Array.from({ length: n }, (_, i) => 10 + i * 0.6 + late);
assert.strictEqual(d.measureOffset(taps(0.2, 8), 10, 0.6, 10), 200);
assert.strictEqual(d.measureOffset(taps(-0.05, 4), 10, 0.6, 10), -50);
assert.strictEqual(d.measureOffset(taps(0.2, 3), 10, 0.6, 10), null);
assert.strictEqual(d.measureOffset([10.2, 10.21, 10.22, 10.23], 10, 0.6, 10), null); // 同じクリックは 1 回

console.log('drum: ok');
