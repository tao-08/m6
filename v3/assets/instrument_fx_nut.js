/*
 * 組み立てモードの動き: ナットを接着して、弦の溝をやすりで切る。書き方は instrument_effects.js
 * 形には初めから溝があるので、ナットと同じ色のふたをかぶせておき、やすりが通った所から外して溝を見せる。ロックナットは置くだけ
 */
import * as THREE from './toon/vendor/three.module.js';
import { MM } from './guitar_rules.js';
import { camera, during, group, mesh, paint, smooth, sounds, steel } from './instrument_fx_bench.js';
import { take } from './instrument_fx_drive.js';

const FILE = 330; // 溝1本

/** ナットの所を通る弦の横の位置。弦の頂点が無い形は、ナットの幅を等分する */
function stringsAt(fx, box, count) {
  const string = fx.part('string');
  const found = [];
  if (string) {
    const { position } = string.geometry.attributes;
    const near = [...new Set(string.geometry.index.array)].filter((i) => Math.abs(position.getY(i) - (box.min.y + box.max.y) / 2) < 4 * MM).map((i) => position.getX(i)).sort((a, b) => a - b);
    let run = [];
    for (const x of [...near, Infinity]) {
      if (run.length && x - run.at(-1) > 2.5 * MM) { found.push((run[0] + run.at(-1)) / 2); run = []; }
      run.push(x);
    }
  }
  if (found.length === count) return found;
  const [left, wide] = [box.min.x + 3.5 * MM, box.max.x - box.min.x - 7 * MM];
  return Array.from({ length: count }, (_, i) => left + wide * i / (count - 1));
}

export default {
  id: 'nut',
  holds: ['nut'],
  play(fx) {
    const part = take(fx, 'nut');
    if (!part) return null;
    const nut = part.make(part.list);
    const box = new THREE.Box3();
    for (const one of part.list) box.union(one.box);
    const center = box.getCenter(new THREE.Vector3());
    const size = box.getSize(new THREE.Vector3());
    const noise = sounds(fx);
    const glued = part.list.length === 1; // 1つの形のナットだけ、接着して溝を切る。ロックナットはネジ留め
    const count = fx.pre === 'ba' ? 4 : 6;
    const xs = glued ? stringsAt(fx, box, count) : [];

    // 接着剤: ナットの底の位置に、点を並べて伸ばす
    const glue = paint('#f3e9c8', 0.25, 0, { transparent: true, opacity: 0.92 });
    const drops = glued ? Array.from({ length: 11 }, (_, i) => {
      const m = mesh(new THREE.SphereGeometry(1.5 * MM, 10, 8).scale(1.4, 1, 0.5), glue, fx.props);
      m.position.set(box.min.x + size.x * (i + 0.5) / 11, center.y, box.min.z + 0.6 * MM);
      return m;
    }) : [];
    const bottle = group(fx.props);
    mesh(new THREE.CylinderGeometry(1 * MM, 4 * MM, 22 * MM, 12).rotateX(-Math.PI / 2).translate(0, 0, 11 * MM), paint('#e0483b', 0.4), bottle);
    mesh(new THREE.CylinderGeometry(9 * MM, 9 * MM, 36 * MM, 18).rotateX(Math.PI / 2).translate(0, 0, 40 * MM), paint('#f4f1e8', 0.4), bottle);

    // 溝のふた。ナットの上の面の高さに合わせる
    const { position } = part.geometry.attributes;
    const color = part.geometry.attributes.color;
    const own = color ? new THREE.Color().fromBufferAttribute(color, part.geometry.index.array[0]) : new THREE.Color('#efe8d8');
    const cap = paint(own, 0.45);
    const caps = xs.map((x) => {
      let top = box.min.z;
      for (const i of part.geometry.index.array) if (Math.abs(position.getX(i) - x) < 3 * MM) top = Math.max(top, position.getZ(i));
      const m = mesh(new THREE.BoxGeometry(3.2 * MM, size.y * 1.04, 2 * MM), cap, fx.props);
      m.position.set(x, center.y, top - 0.85 * MM);
      return { m, top };
    });
    // やすり: 弦の向き（y）へ往復させる
    const file = group(fx.props);
    mesh(new THREE.BoxGeometry(0.9 * MM, 60 * MM, 4 * MM).translate(0, 0, 2 * MM), steel('#8d929c'), file);
    mesh(new THREE.CylinderGeometry(5 * MM, 5.5 * MM, 40 * MM, 14).translate(0, -49 * MM, 2 * MM), paint('#8a5a32', 0.6), file);
    const dust = Array.from({ length: 14 }, () => mesh(new THREE.BoxGeometry(0.7 * MM, 0.7 * MM, 0.4 * MM), cap, fx.props));

    const set = glued ? 900 : 200;
    const cut = set + 800;
    const length = glued ? cut + FILE * xs.length + 500 : set + 900;
    const near = { y: center.y, dx: center.x, w: 0.09, h: 0.12, yaw: 0.6, pitch: -0.35 };
    const far = { y: fx.spots.peg.y - 0.05, dx: 0.02, w: 0.27, h: 0.28, yaw: 0.25, pitch: 0.12 };
    const shot = camera(fx, [[0, near], [length - 450, near], [length, far]]);
    const heard = new Set();
    const once = (key, act) => { if (!heard.has(key)) { heard.add(key); act(); } };
    return {
      length,
      view: shot.view,
      frame(t) {
        shot.move(t);
        const run = during(t, 120, 620);
        bottle.visible = glued && t < set - 60;
        bottle.position.set(box.min.x + size.x * run, center.y, box.min.z + (1.5 + 40 * (1 - smooth(run * 6))) * MM);
        bottle.rotation.x = -0.5;
        drops.forEach((drop, i) => { drop.visible = run > (i + 0.5) / 11 && t < set + 420; });
        const k = smooth(during(t, set, 500));
        nut.visible = k > 0;
        nut.position.set(0, 0, (1 - k) * 35 * MM);
        if (k >= 1) once('set', () => { noise.tap(2600, 300, 0.2); });
        caps.forEach(({ m }, i) => { m.visible = k >= 1 && t < cut + FILE * (i + 0.75); m.position.y = center.y; });
        const n = Math.floor((t - cut) / FILE);
        file.visible = glued && n >= 0 && n < xs.length;
        dust.forEach((bit) => { bit.visible = file.visible; });
        if (file.visible) {
          const q = (t - cut) / FILE - n;
          const { top } = caps[n];
          const stroke = Math.sin(q * Math.PI * 4);
          file.position.set(xs[n], center.y + stroke * 9 * MM, top + (1.2 - 2.4 * smooth(q * 1.3)) * MM);
          file.rotation.x = 0.22;
          once(`f${n}`, () => noise.rub(FILE / 1000, 3600, 0.12));
          dust.forEach((bit, i) => {
            const a = (q * 2 + i / dust.length) % 1;
            bit.position.set(xs[n] + Math.sin(i * 2.4) * 4 * a * MM, center.y + Math.cos(i * 1.7) * 7 * a * MM, top + 5 * a * (1 - a) * MM);
          });
        }
      },
      end() { noise.stop(); part.release(); },
    };
  },
};
