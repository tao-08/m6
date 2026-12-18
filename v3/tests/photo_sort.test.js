// node v3/tests/photo_sort.test.js — 写真の振り分け（assets/photo_sort.js）
const assert = require('assert');
const { assign, spread, exifTime } = require('../assets/photo_sort.js');

const bands = [1, 2, 3, 4].map((id, i) => ({ id, start: `13:${String(i * 15).padStart(2, '0')}:00`, end: null }));
// 演奏は各15分枠のうち 1〜12分目。3組目から押しがさらに増える（+12分 → +25分）
const shots = [];
[12, 12, 25, 25].forEach((late, i) => {
  for (let m = 1; m <= 12; m++) shots.push({ min: 13 * 60 + i * 15 + late + m, band: null, truth: i + 1 });
});
assert.deepStrictEqual(assign(bands, shots), shots.map((s) => s.truth));

// 撮っていないバンドが後ろに並んでいても、撮った3組はずれない
const long = Array.from({ length: 12 }, (_, i) => ({ id: i + 1, start: `${10 + Math.floor((i + 1) / 2)}:${i % 2 ? '00' : '30'}:00`, end: null }));
const part = (late) => Array.from({ length: 36 }, (_, n) => ({ min: 630 + Math.floor(n / 12) * 30 + late + 3 + (n % 12) * 2, band: null, truth: Math.floor(n / 12) + 1 }));
const truth = (list) => list.map((s) => s.truth);
assert.deepStrictEqual(assign(long, part(8)), truth(part(8)));
// 枠の半分を超える押しは時刻だけでは隣と区別できない。1枚を手で指定すれば残りも合う
const late = part(20);
late[11].band = 1; // 最初のバンドの最後の写真
assert.deepStrictEqual(assign(long, late), truth(late));

// 手で決めた写真は固定し、撮影時刻が無ければ未分類
assert.deepStrictEqual(assign(bands, [{ min: null, band: null }, { min: null, band: 2 }]), [null, 2]);

// まばらな写真はタイムテーブルどおり
assert.deepStrictEqual(assign(long, [640, 650, 672].map((min) => ({ min, band: null }))), [1, 1, 2]);

assert.deepStrictEqual([...spread(20, 4)], [2, 7, 12, 17]);
assert.strictEqual(spread(3, 10).size, 3);
assert.strictEqual(spread(3, -1).size, 0);

// EXIF: SubIFD の DateTimeOriginal を読む
const b = Buffer.alloc(76);
b.writeUInt32BE(0xffd8ffe1, 0); b.writeUInt16BE(72, 4); b.write('Exif\0\0', 6);
const t = 12;
b.write('MM', t); b.writeUInt16BE(42, t + 2); b.writeUInt32BE(8, t + 4);
const entry = (at, tag, val) => { b.writeUInt16BE(1, t + at); b.writeUInt16BE(tag, t + at + 2); b.writeUInt32BE(val, t + at + 10); };
entry(8, 0x8769, 26); entry(26, 0x9003, 44);
b.write('2026:05:03 14:30:00', t + 44);
assert.deepStrictEqual(exifTime(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)), { date: '2026-05-03', min: 870 });
assert.strictEqual(exifTime(new ArrayBuffer(10)), null);
console.log('ok');

// 仕切り: assign の結果から、写真の間の時刻にする（写真が1枚も無いバンドは、仕切りが重なる）
const { toThresholds, bandAt } = require('../assets/photo_sort.js');
{
  const ids = [10, 20, 30, 40];
  const mins = [1, 2, 3, 10, 11, 30];
  const th = toThresholds(ids, mins, [10, 10, 10, 20, 20, 40]); // 3組目は写真なし
  assert.deepStrictEqual(th, [6.5, 20.5, 20.5]);
  assert.deepStrictEqual(mins.map((m) => bandAt(th, m)), [0, 0, 0, 1, 1, 3]);
  assert.deepStrictEqual(toThresholds([1, 2], [], []), [-0.01]);
}
console.log('ok2');
