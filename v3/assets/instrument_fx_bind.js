/*
 * 組み立てモードの動き: バインディングを胴のまわりに巻いて、テープで固定する。接着剤が乾いたらテープをはがす。書き方は instrument_effects.js
 * バインディングの形を胴の中心からの角度で区切り、下の中央から順に出す
 */
import * as THREE from './toon/vendor/three.module.js';
import { MM } from './guitar_rules.js';
import { camera, clusters, cord, during, group, mesh, paint, picker, smooth, sounds } from './instrument_fx_bench.js';

const PARTS = 72;
const WRAP = 500;
const TAPES = 22; // テープの枚数

export default {
  id: 'bind',
  holds: ['bind'],
  play(fx) {
    if (fx.bench) return null;
    const pieces = fx.pieces('bind');
    if (!pieces.length || !pieces[0].mesh.userData.seen) return null;
    const { geometry, box, center } = fx.part('bind');
    for (const { mesh: piece } of pieces) piece.visible = false;
    const { position } = geometry.attributes;
    const list = geometry.index.array;
    const turn = (x, y) => ((Math.atan2(y - center.y, x - center.x) + Math.PI / 2 + Math.PI * 4) % (Math.PI * 2)) / (Math.PI * 2);
    const faces = Array.from({ length: PARTS }, () => []);
    const edge = Array.from({ length: PARTS }, () => null); // 区切りごとの、いちばん外の点
    for (let i = 0; i < list.length; i += 3) {
      const [a, b, c] = [list[i], list[i + 1], list[i + 2]];
      const x = (position.getX(a) + position.getX(b) + position.getX(c)) / 3;
      const y = (position.getY(a) + position.getY(b) + position.getY(c)) / 3;
      const n = Math.min(PARTS - 1, Math.floor(turn(x, y) * PARTS));
      faces[n].push(i / 3);
      const far = Math.hypot(x - center.x, y - center.y);
      if (!edge[n] || far > edge[n].far) edge[n] = { far, x, y };
    }
    const front = Array.from({ length: PARTS }, () => -Infinity);
    for (const i of list) { const n = Math.min(PARTS - 1, Math.floor(turn(position.getX(i), position.getY(i)) * PARTS)); front[n] = Math.max(front[n], position.getZ(i)); }
    const body = fx.part('body')?.geometry.attributes.position; // 側面だけのフチは表の面より低いので、テープが胴に埋まらないように、近くの胴の縁の高さへ上げる
    for (let i = 0; body && i < body.count; i++) {
      const [x, y] = [body.getX(i), body.getY(i)];
      const n = Math.min(PARTS - 1, Math.floor(turn(x, y) * PARTS));
      if (edge[n] && Math.hypot(x - center.x, y - center.y) > edge[n].far - 6 * MM) front[n] = Math.max(front[n], body.getZ(i));
    }
    const maker = picker(geometry, pieces[0].mesh.material, fx.props);
    const out = edge.map((p) => (p ? new THREE.Vector3(p.x - center.x, p.y - center.y, 0).normalize() : new THREE.Vector3()));
    const arcs = faces.map((set, n) => (set.length ? { m: maker.pick(set), n } : null));
    const noise = sounds(fx);

    // 巻いている帯の残り。貼った先から、外へ垂らす
    const color = geometry.attributes.color;
    const own = color ? new THREE.Color().fromBufferAttribute(color, list[0]) : new THREE.Color('#f0ead8');
    const tail = cord(fx.props, paint(own, 0.35), 14);

    // テープ: 表の面から縁をまたいで側面へ下りる、茶色の帯
    const brown = paint('#c9a56a', 0.8, 0, { transparent: true, opacity: 0.93 });
    const tapes = Array.from({ length: TAPES }, (_, i) => {
      const n = Math.floor((i + 0.5) * PARTS / TAPES);
      const p = edge[n];
      if (!p) return null;
      const holder = group(fx.props);
      holder.position.set(p.x, p.y, front[n]);
      holder.rotation.z = Math.atan2(out[n].y, out[n].x);
      mesh(new THREE.BoxGeometry(22 * MM, 16 * MM, 0.4 * MM).translate(-9 * MM, 0, 0.7 * MM), brown, holder); // 表
      mesh(new THREE.BoxGeometry(0.4 * MM, 16 * MM, 20 * MM).translate(2.2 * MM, 0, -9.3 * MM), brown, holder); // 側面
      holder.visible = false;
      return { holder, n, at: holder.position.clone() };
    }).filter(Boolean);

    const start = 0;
    const taped = start + WRAP + 60;
    const peel = taped + 80;
    const length = peel + 260;
    const middle = { y: center.y, dx: center.x, w: (box.max.x - box.min.x) * 1.4, h: (box.max.y - box.min.y) * 1.3, yaw: -0.45, pitch: 0.3 };
    const shot = camera(fx, [[0, middle], [taped, { ...middle, yaw: 0.45 }], [length, { ...middle, yaw: 0.25, pitch: 0.12 }]]);
    const heard = new Set();
    const once = (key, act) => { if (!heard.has(key)) { heard.add(key); act(); } };
    return {
      length,
      view: shot.view,
      frame(t) {
        fx.over.clearRect(0, 0, fx.w, fx.h); // 選んで流すときに敷かれる、変える前の絵は使わない
        shot.move(t);
        const k = during(t, start, WRAP);
        const head = k * PARTS;
        for (const arc of arcs) {
          if (!arc) continue;
          const pressed = smooth((head - arc.n) / 3);
          arc.m.visible = head > arc.n;
          arc.m.position.copy(out[arc.n]).multiplyScalar((1 - pressed) * 9 * MM);
        }
        const n = Math.min(PARTS - 1, Math.floor(head));
        const p = edge[n];
        if (k > 0 && k < 1 && p) {
          const way = new THREE.Vector3(-out[n].y, out[n].x, 0);
          const points = Array.from({ length: 14 }, (_, i) => new THREE.Vector3(p.x, p.y, front[n])
            .addScaledVector(out[n], (i / 13) ** 2 * 70 * MM + MM).addScaledVector(way, i * 5 * MM));
          points.forEach((v, i) => { v.z -= Math.sin(i / 13 * Math.PI) * 14 * MM; });
          tail.draw(points, 1.1 * MM);
        } else tail.mesh.visible = false;
        if (k > 0 && k < 1) once(`w${Math.floor(k * 8)}`, () => noise.rub(0.3, 800, 0.07));
        tapes.forEach(({ holder, n: at, at: home }, i) => {
          const stuck = during(t, start + WRAP * (at + 3) / PARTS + 20, 70);
          const off = during(t, peel + i * 3, 150);
          holder.visible = stuck > 0 && off < 1;
          holder.position.copy(home).addScaledVector(out[at], (1 - smooth(stuck)) * 25 * MM + off * 45 * MM);
          holder.position.z += off * off * 60 * MM;
          holder.rotation.y = -off * 1.6;
          if (stuck >= 1) once(`t${i}`, () => noise.rub(0.09, 1900, 0.08));
          if (off > 0 && i % 4 === 0) once(`o${i}`, () => noise.rub(0.2, 3000, 0.1));
        });
      },
      end() { noise.stop(); maker.release(); },
    };
  },
};
