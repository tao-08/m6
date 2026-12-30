/* 楽器の胴の輪郭が、水平・垂直・左右対称を保っているか。node v3/tests/instrument_outline.test.mjs */
import assert from 'node:assert';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
globalThis.window = globalThis;
globalThis.FaceParts = require('../assets/face_parts.js');
globalThis.document = { createElement: () => ({ getContext: () => null }) };
const { bodyOf, bodyShape } = await import('../assets/guitar_shapes.js');
const { MM } = await import('../assets/guitar_rules.js');

/** 実物が左右対称の範囲と、許す左右差（mm）。whole = 全体、lower = 胴の下から45% */
const SYMMETRIC = {
  gt: { 1: ['lower', 1.2], 2: ['lower', 1.2], 5: ['whole', 2.5], 6: ['lower', 1.4], 10: ['whole', 1.2], 12: ['lower', 1], 21: ['lower', 1.6], 22: ['lower', 1.6], 23: ['lower', 1], 24: ['lower', 1] },
  ba: {},
};
/** 下半分が x=0 でちょうど裏返しになる形。中心線を動かさずに見る */
const CENTRED = { gt: [12, 23, 24], ba: [] };
/** 水平・垂直の線がちょうどに引かれている形。わずかに傾いた所が1つでもあれば失敗 */
const DRAWN = { gt: [0, 1, 3, 5, 6, 7, 8, 9, 10, 11, 12, 17, 21, 22, 23, 24], ba: [1, 2, 7] };

const partsOf = (pre, shape, more = {}) => FaceParts.normalize({ ...Object.fromEntries(Object.entries(FaceParts.SHAPE_DEFAULTS[pre][shape] || {}).map(([k, v]) => [pre + k, v])), [`${pre}Shape`]: shape, ...more });
const bodyFor = (pre, shape, more) => bodyOf({ ...partsOf(pre, shape, more), real: true }, pre === 'ba');

/** 輪郭の点を mm で、約2mm おきに */
function outlineOf(body) {
  const shape = bodyShape(body);
  return (shape.getSpacedPoints ? shape.getSpacedPoints(700).map((p) => [p.x, p.y]) : shape).map(([x, y]) => [x / MM, y / MM]);
}
/** 左右を裏返して重ねたときの差（mm）。中心線は最も合う所を取り、広いほうの5%は数えない（ジャックなどのため） */
function lopsided(points, range, fixed = false) {
  const ys = points.map(([, y]) => y);
  const [low, high] = [Math.min(...ys), Math.max(...ys)];
  const top = low + (high - low) * (range === 'whole' ? 0.88 : 0.45);
  const part = points.filter(([, y]) => y < top);
  let best = Infinity;
  const shift = fixed ? 0 : 4; // 中心線が x=0 と決まっている形は、横のずれも見る
  for (let centre = -shift; centre <= shift; centre += 0.5) {
    const gaps = part.map(([x, y]) => Math.min(...points.map(([a, b]) => Math.hypot(2 * centre - x - a, y - b)))).sort((a, b) => a - b);
    best = Math.min(best, gaps[Math.floor(gaps.length * 0.95)]);
  }
  return best;
}
/** 水平・垂直からわずかに（0.2〜1.8度）傾いた直線と、曲線の節の向き */
function tilted(path, scale) {
  const out = [];
  let [cur, command] = [null, null];
  const words = path.match(/[MCLZ]|-?\d*\.?\d+/g);
  const check = (a, b) => {
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]) * scale / 1000 / MM;
    const angle = Math.abs(Math.atan2(b[1] - a[1], b[0] - a[0]) * 180 / Math.PI) % 90;
    const off = Math.min(angle, 90 - angle);
    if (length > 6 && off > 0.2 && off < 1.8) out.push(`(${a}) → (${b}) ${off.toFixed(1)}度`);
  };
  for (let i = 0; i < words.length;) {
    if (/[MCLZ]/.test(words[i])) { command = words[i++]; continue; }
    const take = (n) => Array.from({ length: n }, () => [Number(words[i++]), Number(words[i++])]);
    if (command === 'C') {
      const [a, b, c] = take(3);
      check(cur, a);
      check(b, c);
      cur = c;
    } else {
      const [p] = take(1);
      if (command === 'L') check(cur, p);
      cur = p;
    }
  }
  return out;
}

for (const pre of ['gt', 'ba']) {
  for (const [shape, [range, limit]] of Object.entries(SYMMETRIC[pre])) {
    const gap = lopsided(outlineOf(bodyFor(pre, Number(shape))), range, CENTRED[pre].includes(Number(shape)));
    assert.ok(gap <= limit, `${pre}${shape}: 左右の差が ${gap.toFixed(1)}mm（${limit}mm まで）`);
  }
  for (const shape of DRAWN[pre]) {
    const { body, scale } = bodyFor(pre, shape).curves;
    assert.deepEqual(tilted(body, scale), [], `${pre}${shape}: 水平・垂直の線が傾いている`);
  }
}
console.log('  ok   輪郭: 左右対称の形は左右がそろい、水平・垂直の線は傾いていない');

const { realNeck } = await import('../assets/guitar_neck.js');
const [jaguar, jazzmaster] = [1, 2].map((gtGuard) => realNeck('gt', 3, bodyFor('gt', 3, { gtGuard })));
assert.deepEqual([jaguar.frets, jazzmaster.frets], [22, 21]);
assert.ok(Math.abs(jaguar.string / jazzmaster.string - 610 / 648) < 0.02, 'ジャガーの弦長がジャズマスターより短くない');
console.log('  ok   輪郭: ジャガーとジャズマスターは弦長とフレット数が違う');

const { scoops } = await import('../assets/guitar_body.js');
for (const [shape, size] of [[6, { width: 0.021, depth: 0.011 }], [13, { width: 0.021, depth: 0.011, root: 0.037 }]]) {
  const body = bodyFor('gt', shape);
  const { scoops: list, scoopSize, scale } = body.curves;
  const poly = bodyShape(body).getSpacedPoints(700).map((p) => [p.x, p.y]);
  const use = scoopSize || size;
  const { drop } = scoops(poly, list, scale / 1000, use);
  const drops = poly.map(([x, y]) => [x, drop(x, y)]);
  assert.ok(Math.max(...drops.map(([, d]) => d)) < use.depth * 1.15, `gt${shape}: 斜めの削りが、縁で決めた深さより深い`);
  assert.ok(drops.some(([, d]) => d > use.depth * 0.8), `gt${shape}: 斜めの削りが無い`);
  const right = Math.max(...poly.filter(([x, y]) => x > 0.08 && y < 0).map(([x, y]) => drop(x, y)));
  if (shape === 13) assert.equal(right, 0, 'gt13: 削らない側の縁が下がっている');
  else {
    assert.ok(right > use.depth * 0.45 && right < use.depth * 0.75, `gt6: 右の外側の削りが、左より浅い形になっていない（${right}）`);
    for (const [x, y] of [...body.curves.knobs || [], body.curves.toggle.at].map(([x, y]) => [x * scale / 1000, -y * scale / 1000])) assert.ok(drop(x, y) < 0.001, 'gt6: つまみの下が斜めに削れている');
  }
}
console.log('  ok   輪郭: 斜めの削りは決めた所だけ、決めた深さで下がる');
