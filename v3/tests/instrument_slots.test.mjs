// 楽器シミュレーターの全色撮り: 1回の組み立てで作る金具の色が、色ごとに組み立てた物と同じか。node v3/tests/instrument_slots.test.mjs
// 失敗したら、金具の色から別の色や形を決める所を face_shapes.js の forColor・mixColor・darker・sameColor に通す
import assert from 'node:assert/strict';
import test from 'node:test';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
globalThis.window = globalThis;
globalThis.FaceParts = require('../assets/face_parts.js');
// 絵は画面が無いと描けないので、何もしない代わりを置く
const stub = () => new Proxy(function () {}, { get: (t, k) => (k === Symbol.toPrimitive ? () => 0 : k in t ? t[k] : (t[k] = stub())), set: (t, k, v) => ((t[k] = v), true), apply: () => stub() });
globalThis.document = { createElement: () => ({ width: 0, height: 0, getContext: stub }) };

const { createGuitar, createBass } = await import('../assets/face_items.js');
const { slotsBroken } = await import('../assets/face_shapes.js');

const F = globalThis.FaceParts;
/** 形の標準の部品に、金具の色が効きやすい部品を足した組 */
const MORE = { gt: [{}, { gtArm: 1 }, { gtKnobColor: 4, gtTip: 3 }, { gtScrewColor: 2, gtPuRing: 2 }], ba: [{}] };

test('1回で作った金具の色は、色ごとに組み立てた物と同じ', () => {
  let checked = 0;
  for (const pre of ['gt', 'ba']) {
    for (const [shape, standard] of Object.entries(F.SHAPE_DEFAULTS[pre])) {
      for (const more of MORE[pre]) {
        const parts = F.normalize({ [`${pre}Shape`]: Number(shape), ...Object.fromEntries(Object.entries(standard).map(([n, v]) => [pre + n, v])), ...more });
        const make = (extra) => (pre === 'ba' ? createBass : createGuitar)({ ...parts, real: true, screws: true, ...extra }, 3).geometry;
        const all = make({ metalSlots: 4 });
        if (slotsBroken()) continue; // 色で形が変わる部品があるときは、画面でも色ごとに作る
        checked++;
        for (let metal = 0; metal < 4; metal++) {
          const one = make({ [`${pre}Metal`]: metal });
          const label = `${pre}${shape} ${JSON.stringify(more)} 金具 ${metal}`;
          assert.deepEqual(all.userData.finishes, one.userData.finishes, label);
          const [got, want] = [all.userData.colorSlots[metal], one.attributes.color.array];
          assert.equal(got.length, want.length, label);
          assert.ok(got.every((v, i) => Math.abs(v - want[i]) < 2e-6), label);
        }
      }
    }
  }
  assert.ok(checked > 40, `比べた本数 ${checked}`);
});
