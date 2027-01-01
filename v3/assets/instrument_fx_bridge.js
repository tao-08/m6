/*
 * 組み立てモードの動き: ブリッジを付ける。書き方は instrument_effects.js
 * 支柱（スタッド）のある形はアンカーを打ち込んでから台を載せ、駒（サドル）を1つずつ置き、ネジのある形はネジを締める
 */
import * as THREE from './toon/vendor/three.module.js';
import { MM } from './guitar_rules.js';
import { camera, during, fretHammer, group, mesh, smooth, sounds, steel, turned } from './instrument_fx_bench.js';
import { isHead, nearby, screwing, take } from './instrument_fx_drive.js';

/** 駒。同じ大きさで横に並ぶかたまりを探し、その真上と下の細かい部品もまとめる。[[かたまり…]…] を低音側から */
function saddlesOf(list) {
  const rows = new Map();
  for (const one of list) {
    const { x, y, z } = one.size;
    if (x > 17 * MM || x < 4 * MM || y > 30 * MM || z < 3 * MM) continue;
    const key = `${Math.round(x / MM)},${Math.round(y / MM)},${Math.round(one.center.y / (8 * MM))}`;
    rows.set(key, [...(rows.get(key) || []), one]);
  }
  const row = [...rows.values()].filter((r) => r.length >= 4 && r.length <= 6).sort((a, b) => b[0].size.x * b[0].size.y - a[0].size.x * a[0].size.y)[0];
  if (!row) return [];
  const xs = row.map((one) => one.center.x).sort((a, b) => a - b);
  const half = Math.min(...xs.slice(1).map((x, i) => x - xs[i])) / 2;
  const [y, z] = [row[0].center.y, row[0].box.min.z];
  return xs.map((x) => list.filter((one) => Math.abs(one.center.x - x) < half * 0.95 && one.size.x < 17 * MM && one.size.y < 30 * MM && one.center.y - y < 15 * MM && y - one.center.y < 36 * MM && one.center.z > z - 1.5 * MM));
}
/** 支柱の位置。丸くて背のある物が、左右に2つか4つ */
function studsOf(list) {
  const round = list.filter((one) => Math.abs(one.size.x - one.size.y) < MM && one.size.x > 7 * MM && one.size.x < 16 * MM && one.size.z > 5 * MM && one.center.z > 0);
  const found = nearby(round, 6, 40);
  return found.length >= 2 && found.length <= 4 ? found : [];
}

export default {
  id: 'bridge',
  holds: ['bridge'],
  play(fx) {
    const part = take(fx, 'bridge');
    if (!part) return null;
    const saddles = saddlesOf(part.list);
    const used = new Set(saddles.flat());
    const heads = nearby(part.list.filter((one) => !used.has(one) && one.center.z > 0 && isHead(9)(one) && one.size.x > 4 * MM), 4);
    for (const head of heads) head.parts = part.list.filter((one) => !used.has(one) && isHead(9)(one) && Math.hypot(one.center.x - head.center.x, one.center.y - head.center.y) < 4 * MM && Math.abs(one.center.z - head.center.z) < 3 * MM);
    for (const one of heads.flatMap((h) => h.parts)) used.add(one);
    const studs = studsOf(part.list.filter((one) => !used.has(one)));
    const base = part.list.filter((one) => !used.has(one));
    const noise = sounds(fx);

    // アンカー: 支柱の下に打ち込む、縁の付いた筒。胴に沈むと隠れる
    const anchors = studs.map((stud) => {
      const low = Math.min(...stud.parts.map((one) => one.box.min.z));
      const holder = group(fx.props);
      holder.position.set(stud.center.x, stud.center.y, low);
      mesh(turned([[3, -16], [4.6, -15], [4.6, -2], [6, -1.4], [6, 0], [3, 0]]), steel('#b9bdc6'), holder);
      for (let k = 0; k < 4; k++) mesh(turned([[4.6, -12 + k * 2.6], [5.2, -11.4 + k * 2.6], [4.6, -10.8 + k * 2.6]]), steel('#8f939b'), holder);
      holder.visible = false;
      return { holder, low };
    });
    const hammer = fretHammer(fx.props);
    const HIT = 560; // アンカー1つ
    const set = 250 + HIT * anchors.length;
    const body = base.length ? part.make(base) : null;
    const laid = set + 650;
    const EACH = 190;
    const stands = saddles.map((list) => { const holder = group(fx.props); if (list.length) holder.add(part.make(list)); holder.visible = false; return holder; });
    const placed = laid + EACH * stands.length + 250;
    const run = heads.length ? screwing(fx, part, heads, { from: placed, noise }) : null;
    const length = (run?.length ?? placed) + 300;

    const all = base.length ? base : part.list;
    const front = all.filter((one) => one.center.z > 0);
    const [ys, xs] = ['y', 'x'].map((k) => (front.length ? front : all).map((one) => one.center[k]));
    const y = (Math.min(...ys) + Math.max(...ys)) / 2;
    const near = { y, dx: (Math.min(...xs) + Math.max(...xs)) / 2, w: 0.22, h: 0.27, yaw: -0.6, pitch: 0.5 };
    const shot = camera(fx, [[0, near], [set, near], [length, { ...near, yaw: 0.45, pitch: 0.45 }]]);
    const heard = new Set();
    const once = (key, act) => { if (!heard.has(key)) { heard.add(key); act(); } };
    return {
      length,
      view: shot.view,
      frame(t) {
        shot.move(t);
        hammer.object.visible = false;
        anchors.forEach(({ holder, low }, i) => {
          const from = 250 + HIT * i;
          const k = (t - from) / HIT;
          const beats = [0.45, 0.65, 0.85];
          const hit = beats.filter((b) => k >= b).length;
          holder.visible = k > 0;
          const high = 16 * (1 - hit / beats.length) + 40 * (1 - smooth(k / 0.3));
          holder.position.z = low + high * MM;
          if (hit) once(`a${i}.${hit}`, () => noise.tap(1500, 160, 0.4));
          if (k > 0.3 && k < 1) {
            const close = Math.min(...beats.map((b) => Math.abs(k - b))) * HIT;
            hammer.object.visible = true;
            hammer.pose(new THREE.Vector3(holder.position.x, holder.position.y, holder.position.z + 0.4 * MM), Math.min(0.5, (close / 80) ** 1.5 * 0.5), 0);
          }
        });
        if (body) {
          const k = smooth(during(t, set, 520));
          body.visible = k > 0;
          body.position.set(0, (1 - k) * 110 * MM, (1 - k) * 60 * MM);
          if (k >= 1) once('body', () => noise.tap(2100, 210, 0.25));
        }
        stands.forEach((stand, i) => {
          const k = during(t, laid + EACH * i, 330);
          stand.visible = k > 0;
          stand.position.set(0, (1 - k * k) * 90 * MM, (1 - k * k) * 45 * MM);
          if (k >= 1) once(`s${i}`, () => noise.tap(3000 + 150 * i, 480, 0.15));
        });
        run?.frame(t);
      },
      end() { noise.stop(); part.release(); },
    };
  },
};
