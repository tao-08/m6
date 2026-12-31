/* 指板の先が、ネック側のピックアップに重ならない。node v3/tests/board_end.test.mjs */
import assert from 'node:assert/strict';
import test from 'node:test';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
globalThis.window = globalThis;
globalThis.FaceParts = require('../assets/face_parts.js');
// 絵は画面が無いと描けないので、何もしない代わりを置く
const stub = () => new Proxy(function () {}, { get: (t, k) => (k === Symbol.toPrimitive ? () => 0 : k in t ? t[k] : (t[k] = stub())), set: (t, k, v) => ((t[k] = v), true), apply: () => stub() });
globalThis.document = { createElement: () => ({ width: 0, height: 0, getContext: stub }) };
const { createGuitar } = await import('../assets/face_items.js');
const { soundOf } = await import('../assets/instrument_sound.js');
const F = globalThis.FaceParts;
const partsOf = (shape, more) => F.normalize({ gtShape: shape, ...Object.fromEntries(Object.entries(F.SHAPE_DEFAULTS.gt[shape] || {}).map(([n, v]) => [`gt${n}`, v])), ...more });

/** 指板の先から、ピックアップ（耳を含む）の上の端までのすき間（mm）。負なら重なっている */
function gapOf(shape, more, scale) {
  const { geometry: g, userData } = createGuitar({ ...partsOf(shape, more), real: true, making: true }, 3); // making = 面がどの部品かを覚える
  const { names, owner } = g.userData.parts;
  const { position } = g.attributes;
  let [board, pickup] = [Infinity, -Infinity];
  for (let i = 0; i < position.count; i++) {
    if (Math.abs(position.getX(i)) > 0.025) continue; // 指板の幅の中だけ
    if (names[owner[i]] === 'board') board = Math.min(board, position.getY(i));
    if (names[owner[i]] === 'pickup') pickup = Math.max(pickup, position.getY(i));
  }
  const [{ nut, low }] = userData.strings;
  return (board - pickup) / ((nut[1] - low[1]) / scale);
}
// 実物の写真では、カバーの縁まで ジャガー 約13mm・ジャズマスター 約11mm（耳は指板の先のすぐ下）
for (const [name, shape, more, scale, least] of [
  ['ジャガー', 3, { gtGuard: 1 }, 609.6, 8], ['ジャズマスター', 3, { gtGuard: 2 }, 648, 1], ['ジャズマスター（プリセットなし）', 3, { gtGuard: 4 }, 648, 1],
  ['ジャズマスター（ピックガードなし）', 3, { gtGuard: 0 }, 648, 1], ['ジャガー（ハムに交換）', 3, { gtGuard: 1, gtPuF: 3 }, 609.6, 5], ['ムスタング', 14, {}, 609.6, 5], ['ストラト', 0, {}, 648, 5],
]) test(`指板の先: ${name}`, () => {
  const gap = gapOf(shape, more, scale);
  assert.ok(gap > least, `すき間が ${gap.toFixed(1)}mm`);
});
test('ジャガーの音は、ジャガーのピックアップの位置で拾う', () => {
  const ys = (guard) => soundOf(partsOf(3, { gtGuard: guard }), 'gt').pickups.map((v) => v.y);
  const [jaguar, jazzmaster] = [ys(1), ys(2)];
  assert.ok(Math.abs(jaguar[0] - 135) < 3 && Math.abs(jazzmaster[0] - 145) < 3, `駒から ${jaguar[0].toFixed(1)}・${jazzmaster[0].toFixed(1)}mm`);
});
