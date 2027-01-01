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

const { bodyOf } = await import('../assets/guitar_shapes.js');
const { spans } = await import('../assets/guitar_geometry.js');
/** 部品の頂点 [x, y] を名前で集める */
function spotsOf(shape, more, name) {
  const { geometry: g } = createGuitar({ ...partsOf(shape, more), real: true, making: true }, 3);
  const { names, owner } = g.userData.parts;
  const { position } = g.attributes;
  return Array.from({ length: position.count }, (_, i) => i).filter((i) => names[owner[i]] === name).map((i) => [position.getX(i), position.getY(i)]);
}
for (const [name, more] of [['Normal', {}], ['角付きヘッド', { gtFit: 10000 }]]) {
  test(`エクスプローラー（${name}）: 指板の端と前のピックアップの枠の間に木が見えない`, () => {
    const board = Math.min(...spotsOf(8, more, 'board').map(([, y]) => y));
    const ring = Math.max(...spotsOf(8, more, 'pickup').map(([, y]) => y));
    const gap = (board - ring) / (0.707 * 0.8) * 628.65;
    assert.ok(gap >= 0 && gap < 0.6, `すき間が ${gap.toFixed(2)}mm`);
  });
  test(`エクスプローラー（${name}）: 下のピンは下の縁の中央、裏のピンは付け根`, () => {
    const pins = spotsOf(8, more, 'pin');
    const low = pins.filter(([, y]) => y < 0);
    const xs = low.map(([x]) => x);
    const under = spans(bodyOf({ ...partsOf(8, more), real: true }, false).pts, 0, 0)[0];
    assert.ok(Math.abs(Math.min(...xs) + Math.max(...xs)) / 2 < 0.006, '中央から外れている');
    assert.ok(Math.abs(Math.max(...low.map(([, y]) => y)) - under) < 0.012, '下の縁から離れている');
    assert.ok(pins.some(([x, y]) => Math.abs(x) < 0.008 && y > 0.13 && y < 0.16), '裏のピンが無い');
  });
}
test('フライングVの下のピンは、左の羽の先のまま', () => {
  const low = spotsOf(7, {}, 'pin').filter(([, y]) => y < 0);
  assert.ok(low.length && low.every(([x]) => x < -0.05));
});
