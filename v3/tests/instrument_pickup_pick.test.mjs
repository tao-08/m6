/* 楽器工房でピックアップを1か所選んだとき、動くのはその場所だけ（assets/instrument_stage.js の stage の slots）。node v3/tests/instrument_pickup_pick.test.mjs */
import assert from 'node:assert';
import { createRequire } from 'node:module';
const root = new URL('../', import.meta.url).pathname;
const require = createRequire(root+'x.js');
globalThis.window = globalThis;
globalThis.FaceParts = require(root+'assets/face_parts.js');
const stub = () => new Proxy(function(){}, { get: (t, k) => (k === Symbol.toPrimitive ? () => 0 : k === 'data' ? new Uint8ClampedArray(4e6) : k in t && k!=='length' && k!=='name' ? t[k] : (t[k] = stub())), set: (t, k, v) => ((t[k] = v), true), apply: () => stub() });
globalThis.document = { createElement: () => ({ width: 0, height: 0, getContext: stub }) };
globalThis.Image = class { set src(v) {} };
const { buildInstrument } = await import(root+'assets/instrument_build.js');
const { stage } = await import(root+'assets/instrument_stage.js');
const FP = globalThis.FaceParts;

let bad = 0;
for (const [kind, shapes, slots] of [['gt', FP.PICKUP_SHAPES, ['PuF', 'PuC', 'PuR']], ['ba', FP.PICKUP_SHAPES_BA, ['PuF', 'PuR']]]) {
  for (const shape of shapes) {
    const base = { [`${kind}Shape`]: shape };
    for (const [n, v] of Object.entries(FP.SHAPE_DEFAULTS[kind]?.[shape] || {})) base[kind + n] = v;
    for (const [at, slot] of slots.entries()) for (const type of [2, 3, 4, 5, 6]) {
      const obj = buildInstrument(kind, { ...FP.normalize(base), [kind + slot]: type, real: true, screws: true, making: true }, 3);
      const { spots } = obj.children[0].userData;
      if (!spots.pickups.length || spots.pickups[at] === undefined) continue;
      const moved = stage(obj, { show: ['body', 'pickup', 'pscrew'], cavity: [], flying: ['pickup', 'pscrew'], slots: [at] }).filter(({ name }) => name === 'pickup');
      const far = moved.filter(({ center }) => spots.pickups.some((y, i) => i !== at && Math.abs(y - center.y) < Math.abs(spots.pickups[at] - center.y)));
      if (far.length || !moved.length) { bad++; console.log(kind, shape, slot, type, 'moved', moved.map((m) => m.center.y.toFixed(3)).join(' '), 'spots', spots.pickups.map((y) => y.toFixed(3)).join(' ')); }
    }
  }
}
assert.equal(bad, 0);
console.log('OK');
