// シールドの3Dの線が、止まること（止まらないと描き続けて重くなる）・伸びないこと・床と箱を抜けないこと。実行: node v3/tests/instrument_cable.test.mjs
import * as THREE from '../assets/toon/vendor/three.module.js';
globalThis.matchMedia = () => ({ matches: false });
let queue = [], now = 0;
globalThis.requestAnimationFrame = (f) => queue.push(f);
globalThis.cancelAnimationFrame = () => { queue = []; };
const { createCable } = await import('../assets/instrument_cable.js');
const V = (...p) => new THREE.Vector3(...p), ok = (good, text) => { console.log(`  ${good ? 'ok ' : '失敗'}  シールド: ${text}`); if (!good) process.exitCode = 1; };
const long = (list) => list.reduce((sum, p, i) => sum + (i ? p.distanceTo(list[i - 1]) : 0), 0);
const run = () => { let n = 0; while (queue.length && n < 2000) { const list = queue; queue = []; now = performance.now() + n * 16.7; for (const f of list) f(now); n += 1; } return n; };

const slope = (p) => -0.9 + (0.3 - p.z) * 0.25;
const across = { ends: [{ at: V(0.1, 0, 0), way: V(1, 0, 0) }, { at: V(-0.5, 0.6, -2), way: V(0, 0, 1) }], pins: 3, floor: slope,
  path: [V(0.145, 0, 0), V(0.175, 0, 0), V(0.25, -0.05, 0), V(0.25, -0.8, -0.1), V(0.4, -0.7, -0.6), V(-0.3, -0.5, -1.2), V(-0.4, -0.35, -1.8), V(-0.5, 0.6, -1.95)] };
const box = new THREE.Box3(V(-0.33, 0, 0), V(0.33, 0.5, 0.25));
const amp = { ends: [{ at: V(0, 0.45, 0.25), way: V(0, 0, 1) }, null], floor: () => 0, box,
  path: [V(0, 0.45, 0.295), V(0, 0.45, 0.325), V(0, 0.45, 0.38), V(0, 0.005, 0.4), V(0.1, 0.005, 0.7), V(-0.1, 0.005, 1.2), V(0.3, 0.005, 1.8)] };
for (const [name, set] of [['床を通す', across], ['アンプから垂らす', amp]]) {
  let drawn = 0;
  const cable = createCable({ moved: () => { drawn += 1; } }), begin = performance.now();
  cable.lay(set);
  const cost = performance.now() - begin, frames = run(), points = cable.points(), was = long(set.path);
  ok(frames < 300, `${name}と5秒以内に止まる（${frames}コマ、張るのに ${cost.toFixed(0)}ms）`);
  ok(Math.abs(long(points) / was - 1) < 0.04, `${name}と伸びも縮みもしない（${(long(points) / was * 100).toFixed(1)}%）`);
  ok(points.every((p) => p.y >= set.floor(p) - 0.001), `${name}とき、床を抜けない`);
  if (set.box) ok(points.slice(2).every((p) => !set.box.clone().expandByScalar(-0.004).containsPoint(p)), `${name}とき、箱を抜けない`);
  ok(cable.lay(set) === false && !queue.length, `${name}とき、同じ張り方なら動かない`);
  const moved = { ...set, path: set.path.map((p, i) => (i < (set.pins ?? 2) ? p.clone().add(V(0.05, 0.02, 0)) : p)) };
  cable.lay(moved);
  ok(run() < 300, `${name}とき、プラグを動かしてもまた止まる`);
}
