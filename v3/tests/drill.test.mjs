/* 胴の裏に穴をあける処理。node v3/tests/drill.test.mjs */
import assert from 'node:assert';
import { createRequire } from 'node:module';

globalThis.window = globalThis;
globalThis.FaceParts = createRequire(import.meta.url)('../assets/face_parts.js');
const THREE = await import('../assets/toon/vendor/three.module.js');
const { builder } = await import('../assets/face_shapes.js');

const b = builder();
b.add(new THREE.PlaneGeometry(0.02, 0.02).rotateX(Math.PI), '#ffffff'); // 裏向きの板
b.drill([[0, 0, 0.003]], 0);
const g = b.build(), p = g.attributes.position, i = g.index.array;
let area = 0;
for (let k = 0; k < i.length; k += 3) {
  const [u, v, w] = [0, 1, 2].map((n) => new THREE.Vector3().fromBufferAttribute(p, i[k + n]));
  assert.ok(Math.hypot((u.x + v.x + w.x) / 3, (u.y + v.y + w.y) / 3) >= 0.003, '穴の中に面が残っている');
  area += new THREE.Triangle(u, v, w).getArea();
}
assert.ok(Math.abs(area - (0.02 ** 2 - Math.PI * 0.003 ** 2)) < 2e-6, '穴より外の面が欠けた');
console.log('ok');
