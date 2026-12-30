// 楽器の3D: 電装のつなぎ方。実行: node v3/tests/instrument_wiring.test.mjs
import assert from 'node:assert/strict';
import test from 'node:test';
import { wiresOf, wiringOf } from '../assets/guitar_wiring.js';

const KINDS = { // 形ごとの、つまみのほかの部品
  gt: { 0: ['blade'], 1: ['blade'], 9: ['toggle', 'mini', 'mini'], 11: ['blade'], 13: ['blade'], 14: ['slide', 'slide'], 15: ['blade'], 20: ['blade'], 23: ['toggle', 'toggle'], 24: ['toggle', 'toggle', 'toggle'] },
  ba: { 0: [], 1: [], 2: [], 6: ['mini'], 7: [] },
};
const COUNT = { gt: { 0: 3 }, ba: { 0: 1, 2: 1 } };
const shapes = ['gt', 'ba'].flatMap((pre) => Array.from({ length: 30 }, (_, i) => [pre, i]).filter(([, i]) => wiringOf(pre, i)));
const wiresFor = (pre, i) => {
  const count = COUNT[pre][i] ?? 2;
  const controls = [...wiringOf(pre, i).pots.split(' ').map(() => 'pot'), ...(KINDS[pre][i] ?? ['toggle'])].map((kind) => ({ kind }));
  return { count, controls, wires: wiresOf(pre, i, controls, count, true) };
};

test('線の両端は、ある部品につながる', () => {
  for (const [pre, i] of shapes) {
    const { controls, count, wires } = wiresFor(pre, i);
    for (const { from, to } of wires) for (const [part] of [from, to]) {
      assert.ok(controls[part] || ['jack', 'bridge', 'board'].includes(part) || (/^pickup\d$/.test(part) && Number(part.slice(6)) < count), `${pre}${i} ${part}`);
    }
  }
});

test('どのピックアップの信号もジャックへ届き、アースはジャックの外側へ戻る', () => {
  for (const [pre, i] of shapes) {
    const { count, wires } = wiresFor(pre, i);
    const hot = wires.filter((w) => w.kind === 'hot');
    for (let n = 0; n < count; n++) {
      const seen = new Set([`pickup${n}`]);
      for (let k = 0; k < hot.length; k++) for (const { from, to } of hot) if (seen.has(from[0])) seen.add(to[0]); // 部品の中はつながっているとみなす
      assert.ok(seen.has('jack'), `${pre}${i} pickup${n}`);
      assert.ok(wires.some((w) => w.kind === 'earth' && w.from[0] === `pickup${n}`), `${pre}${i} pickup${n} のアース`);
    }
    if (!(wiringOf(pre, i).plate && (wiringOf(pre, i).mix || wiringOf(pre, i).type))) assert.ok(wires.some((w) => w.kind === 'earth' && w.from[0] === 'jack'), `${pre}${i} ジャックのアース`);
  }
});

test('ストラトはトーン2つでコンデンサ1つ、レスポールは音量ごとに1つ', () => {
  const caps = (i) => wiresFor('gt', i).wires.filter((w) => w.kind === 'cap').length;
  assert.equal(caps(0), 1);
  assert.equal(caps(2), 2);
});

test('つまみが3つのスティングレイも、基板を通る', () => {
  const wires = wiresOf('ba', 2, Array.from({ length: 3 }, () => ({ kind: 'pot' })), 1, true);
  assert.ok(wires.some((w) => w.from[0] === 'pickup0' && w.to[0] === 'board') && wires.some((w) => w.from.join() === 'board,toB'));
});

test('レブスターは、切り替えからトーンのつまみを通って音量へ。アースは音量の背中に集まる', () => {
  const { wires } = wiresFor('gt', 11), has = (from, to) => wires.some((w) => w.from.join() === from && w.to.join() === to); // 0 音量、1 トーン、2 切り替え
  assert.ok(has('2,out', '1,in') && has('1,in', '0,in') && has('0,out', 'jack,tip') && !has('2,out', '0,in'));
  for (const part of ['pickup0,earth', 'pickup1,earth', 'jack,sleeve', 'bridge,earth']) assert.ok(has(part, '0,can'), part);
});

test('TRBX は、ピックアップもつまみも基板へつながり、小さいスイッチを通ってジャックへ', () => {
  const { wires } = wiresFor('ba', 6), hot = wires.filter((w) => w.kind === 'hot'); // 0 音量、1 低音、2 バランサー、3 中音、4 高音、5 スイッチ
  for (const part of ['pickup0', 'pickup1', 0, 1, 2, 3, 4, 5]) assert.ok(hot.some((w) => [w.from[0], w.to[0]].includes(part) && [w.from[0], w.to[0]].includes('board')), String(part));
  assert.ok(hot.some((w) => w.from.join() === '5,out' && w.to.join() === 'jack,tip'));
});
