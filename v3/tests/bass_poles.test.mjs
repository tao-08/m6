/* ベースの磁石と、ギターのハムバッカー・ジャズマスターの磁石は、弦の真下に並ぶ。node v3/tests/bass_poles.test.mjs */
import assert from 'node:assert/strict';
import test from 'node:test';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
globalThis.window = globalThis;
globalThis.FaceParts = require('../assets/face_parts.js');
// 絵は画面が無いと描けないので、何もしない代わりを置く
const stub = () => new Proxy(function () {}, { get: (t, k) => (k === Symbol.toPrimitive ? () => 0 : k in t ? t[k] : (t[k] = stub())), set: (t, k, v) => ((t[k] = v), true), apply: () => stub() });
globalThis.document = { createElement: () => ({ width: 0, height: 0, getContext: stub }) };
const { createBass, createGuitar } = await import('../assets/face_items.js');
const F = globalThis.FaceParts;

/** 1本を組み立てて、磁石の中心 [{x, y}] と、高さ y での弦の横の位置を返す */
function build(pre, shape, more) {
  const standard = Object.fromEntries(Object.entries(F.SHAPE_DEFAULTS[pre][shape] || {}).map(([n, v]) => [pre + n, v]));
  const { geometry: g } = (pre === 'ba' ? createBass : createGuitar)({ ...F.normalize({ [`${pre}Shape`]: shape, ...standard, ...more }), real: true, making: true }, 3); // making = 面がどの部品かを覚える
  const { names, owner } = g.userData.parts;
  const { position } = g.attributes;
  const at = (i) => [position.getX(i), position.getY(i), position.getZ(i)];
  const poles = new Map(), sides = [];
  for (let f = 0; f < g.index.count / 3; f++) {
    const name = names[owner[g.index.getX(f * 3)]];
    if (name !== 'string' && name !== 'pickup') continue;
    const v = [0, 1, 2].map((k) => at(g.index.getX(f * 3 + k)));
    if (name === 'string') { for (let k = 0; k < 3; k++) sides.push([v[k], v[(k + 1) % 3]]); continue; }
    // ネックに合わせて胴ごと少し傾く形があるので、面の傾きは少し許す。平らな円は、中心から広がる同じ長さの三角。何枚も集まる点が磁石の中心（留めるネジの耳は枚数が少ない）
    const [a, b, c] = v;
    const far = [a, b].map((q) => Math.hypot(...q.map((n, k) => n - c[k])));
    if (Math.abs(a[2] - c[2]) > far[0] * 0.15 || Math.abs(b[2] - c[2]) > far[0] * 0.15 || Math.abs(far[0] - far[1]) > 2e-5 || far[0] < 0.002 || far[0] > 0.0055) continue;
    const key = `${c[0].toFixed(4)},${c[1].toFixed(4)}`;
    poles.set(key, { x: c[0], y: c[1], n: (poles.get(key)?.n || 0) + 1 });
  }
  /** 弦の面を高さ y で切った横の位置を、弦ごとの真ん中にまとめる */
  const stringsAt = (y) => {
    const cut = sides.filter(([p, q]) => (p[1] - y) * (q[1] - y) < 0).map(([p, q]) => p[0] + (q[0] - p[0]) * (y - p[1]) / (q[1] - p[1])).sort((p, q) => p - q);
    const groups = [];
    for (const x of cut) { if (groups.length && x - groups.at(-1).at(-1) < 0.004) groups.at(-1).push(x); else groups.push([x]); }
    return groups.map((list) => (list[0] + list.at(-1)) / 2);
  };
  return { poles: [...poles.values()].filter((q) => q.n >= (pre === 'ba' ? 20 : 16)), stringsAt };
}

/** 1列の磁石を近い弦に分け、弦ごとの磁石の真ん中と弦とのずれの、一番大きい値。磁石の無い弦は数えない */
function worst({ poles, stringsAt }) {
  let most = 0;
  for (const y of new Set(poles.map((q) => q.y))) {
    const strings = stringsAt(y), own = strings.map(() => []);
    for (const { x } of poles.filter((q) => q.y === y)) own[strings.reduce((best, s, i) => (Math.abs(s - x) < Math.abs(strings[best] - x) ? i : best), 0)].push(x);
    own.forEach((list, i) => { if (list.length) most = Math.max(most, Math.abs(list.reduce((a, b) => a + b) / list.length - strings[i])); });
  }
  return most;
}

const shown = F.FIELDS.baShape[1] + 1;
const SHAPES = Array.from({ length: shown }, (_, i) => i).filter((i) => !F.HIDDEN_SHAPES.baShape.includes(i));
const WIDER = [1, 12, 13]; // 磁石の間隔が弦と少し違う。ジャズベースは一番外の弦で 1mm 広い（実物も広い）
for (const shape of SHAPES) {
  test(`磁石は弦の真下: ベース ${shape}`, () => {
    const looks = [{}, ...(shape === 0 ? [{ baGuard: 4 }] : []), ...(F.PICKUP_SHAPES_BA.includes(shape) ? [[2, 3], [3, 4], [4, 2]].map(([baPuF, baPuR]) => ({ baPuF, baPuR })) : [])];
    for (const more of looks) {
      const made = build('ba', shape, more);
      if (shape !== 13) assert.ok(made.poles.length >= 4, `磁石が ${made.poles.length} 個: ${JSON.stringify(more)}`); // 13 は磁石の見えないふた
      const off = worst(made);
      assert.ok(off < (WIDER.includes(shape) ? 0.0011 : 0.0004), `${JSON.stringify(more)}: ${off.toFixed(4)} ずれている`);
    }
    if (shape === 1) assert.ok(Math.abs(worst(build('ba', 1, {})) - 0.001) < 0.0001, 'ジャズベースの外の磁石は弦より 1mm 外');
  });
}

for (const shape of [2, 3, 5, 6, 7, 8, 11, 15]) {
  test(`磁石は弦の真下: ギター ${shape}`, () => {
    for (const more of [{}, ...(shape === 3 ? [{ gtGuard: 1 }] : []), ...(F.PICKUP_SHAPES.includes(shape) ? [3, 7, 8, 9, 10].map((n) => ({ gtPuF: n, gtPuR: n })) : [])]) {
      const made = build('gt', shape, more);
      if (shape === 15) made.poles = made.poles.filter((q) => q.y === Math.min(...made.poles.map((v) => v.y))); // パシフィカのシングルは、弦より少し広い
      assert.ok(made.poles.length >= (shape === 15 && more.gtPuR === 7 ? 3 : 6), `磁石が ${made.poles.length} 個: ${JSON.stringify(more)}`); // ワイドレンジは3つずつ2列
      assert.ok(worst(made) < 0.0004, `${JSON.stringify(more)}: ${worst(made).toFixed(4)} ずれている`);
    }
  });
}
