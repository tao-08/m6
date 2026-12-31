/* ピックガードの縁の層は、金属の板と突き合わせる所には出ない。node v3/tests/guard_butt.test.mjs */
import assert from 'node:assert/strict';
import test from 'node:test';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
globalThis.window = globalThis;
globalThis.FaceParts = require('../assets/face_parts.js');
globalThis.document = { createElement: () => ({ getContext: () => null }) };
const { bevelPlies, GUARD_PLIES } = await import('../assets/guitar_guard.js');

/** 四角い板。下の辺（y = 0）だけが金属の板と突き合わせ */
function edges(butt) {
  const added = [];
  const top = bevelPlies({ add: (g, hex) => added.push([hex, Array.from(g.attributes.position.array)]) }, [[0, 0], [0.1, 0], [0.1, 0.1], [0, 0.1]], 0, 0.002, GUARD_PLIES, { hex: 'face', finish: 'guard' }, -0.001, butt);
  const plyAt = (test) => added.some(([hex, p]) => hex !== 'face' && p.some((_, i) => i % 9 === 0 && [0, 3, 6].every((k) => test(p[i + k], p[i + k + 1]))));
  return { top, added, plyAt };
}
test('突き合わせる辺だけ、層が無く、上の面が縁まで届く', () => {
  const { top, added, plyAt } = edges((x, y) => y < 0.0001);
  assert.ok(!plyAt((x, y) => y < 0.004 && x > 0.01 && x < 0.09) && plyAt((x) => x < 0.004) && plyAt((x, y) => y > 0.096));
  const total = GUARD_PLIES.reduce((sum, [w]) => sum + w, 0), near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} が ${b} でない`);
  near(Math.min(...top.map(([, y]) => y)), 0);
  near(Math.max(...top.map(([, y]) => y)), 0.1 - total);
  near(Math.min(...top.map(([x]) => x)), total);
  assert.ok(added.every(([, p]) => p.every(Number.isFinite)));
});
test('突き合わせが無ければ、全部の辺に層が出る', () => {
  const { top, plyAt } = edges(null);
  assert.ok(plyAt((x, y) => y < 0.004) && Math.min(...top.map(([, y]) => y)) > 0.003);
});
