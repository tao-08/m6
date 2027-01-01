// 出だしから流す所（assets/instrument_tape.js）の確認: node v3/tests/instrument_tape.test.mjs
import assert from 'node:assert/strict';
import { FADE, createReel } from '../assets/instrument_tape.js';

const RATE = 44100, OUT = 48000, BLOCK = 128;
const full = Float32Array.from({ length: RATE * 5 }, (_, i) => Math.sin(i * 0.031) * Math.exp(-i / 60000));
const headOf = (seconds) => full.slice(0, seconds * RATE).map((v, i, { length }) => v * Math.min(1, (length - i) / Math.floor(FADE * RATE)));
/** events = [時刻, (reel, 時刻) => する事] を挟みながら流す */
function run(seconds, events) {
  const reel = createReel(RATE, OUT), out = new Float32Array(Math.ceil(seconds * OUT / BLOCK) * BLOCK), rest = [...events];
  for (let i = 0; i < out.length; i += BLOCK) {
    while (rest.length && rest[0][0] <= i / OUT) rest.shift()[1](reel, i / OUT);
    reel.fill(out.subarray(i, i + BLOCK), i / OUT);
  }
  return out;
}
const apart = (a, b) => a.reduce((most, v, i) => Math.max(most, Math.abs(v - b[i])), 0);
const jump = (a) => a.reduce((most, v, i) => (i ? Math.max(most, Math.abs(v - a[i - 1])) : 0), 0);

const whole = run(5.2, [[0, (r) => r.play(1, 0, full, 0.01)]]);
assert.equal(apart(run(5.2, [[0, (r) => r.play(1, 0, headOf(0.4), 0.01, 0.5)], [0.2, (r) => r.more(1, full)]]), whole.map((v) => v / 2)), 0, '小さく弾いた弦は、続きに差し替えても小さいまま');
assert.equal(apart(run(5.2, [[0, (r) => r.play(1, 0, headOf(0.4), 0.01)], [0.2, (r) => r.more(1, full)]]), whole), 0, '続きに差し替えても、最初から全体を流した音と同じ');

const swing = [[0.1, (r, t) => r.bend([0.8], 0, t)], [0.25, (r, t) => r.bend([Float32Array.from({ length: 50 }, (_, i) => 1 + 0.1 * Math.sin(i))], 0.6, t)]];
assert.equal(apart(run(3, [[0, (r) => r.play(1, 0, headOf(0.6))], swing[0], swing[1], [0.4, (r) => r.more(1, full)]]), run(3, [[0, (r) => r.play(1, 0, full)], ...swing])), 0, 'アームで高さを変えている間でもずれない');

const late = run(3, [[0, (r) => r.play(1, 0, headOf(0.4))], [0.7, (r) => r.more(1, full)]]);
assert.ok(jump(late) < 0.05, '続きが遅れても、プツッと鳴らない');
assert.ok(apart(late.subarray(OUT), run(3, [[0, (r) => r.play(1, 0, full)]]).subarray(OUT)) < 1e-6, '遅れて戻った後は、元の音に重なる');

const cut = run(2, [[0, (r) => r.play(1, 0, full)], [0.5, (r) => { r.stop(1, 0.5); r.play(2, 1, full, 0.5); }]]), other = run(2, [[0.5, (r) => r.play(2, 1, full, 0.5)]]);
assert.ok(apart(cut.subarray(0.7 * OUT), other.subarray(0.7 * OUT)) === 0, '止めた弦は消え、ほかの弦は続く');
assert.ok(jump(cut) < 0.05, '止めてもプツッと鳴らない');
const same = run(1, [[0, (r) => r.play(1, 0, full)]]);
for (const broken of [[[NaN], 0], [[Float32Array.of(1, NaN)], 0.5], [[Float32Array.of(1, 1)], -0.2]]) {
  assert.equal(apart(run(1, [[0, (r) => r.play(1, 0, full)], [0.3, (r, t) => r.bend(...broken, t)]]), same), 0, 'おかしい倍率が来ても、音は壊れない');
}
// 弾いた反動の揺れは、鳴っている弦すべてに、弦ごとの効き方で掛かる
const tilt = Float32Array.from({ length: 101 }, (_, i) => 0.01 * Math.sin(i * Math.PI / 50) * (1 - i / 100)), nudged = run(2, [[0, (r) => { r.play(1, 0, full); r.nudge([-3, 0], tilt, 0.5, 0.2); }]]), plain = run(2, [[0, (r) => r.play(1, 0, full)]]);
assert.equal(apart(nudged.subarray(0, 0.19 * OUT), plain.subarray(0, 0.19 * OUT)), 0, '揺れ始める前は同じ');
assert.ok(apart(nudged.subarray(0.2 * OUT, 0.7 * OUT), plain.subarray(0.2 * OUT, 0.7 * OUT)) > 0.05, '台が傾くと、鳴っている弦の高さが動く');
assert.ok(jump(nudged) < 0.05, '台が揺れてもプツッと鳴らない');
assert.equal(apart(run(2, [[0, (r) => { r.play(1, 1, full); r.nudge([-3, 0], tilt, 0.5, 0.2); r.nudge([NaN, 0], tilt, 0.5); }]]), plain), 0, '効かない弦と、おかしい値では変わらない');
console.log('instrument_tape: OK');
