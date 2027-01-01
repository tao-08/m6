/* 組み立てモードの動き: ピックガード（と裏蓋）のネジ打ち。ピックアップのネジ（instrument_fx_pscrews.js）も同じ動き。書き方は instrument_effects.js */
import * as THREE from './toon/vendor/three.module.js';
import { MM } from './guitar_rules.js';
import { camera, during, group, smooth, sounds } from './instrument_fx_bench.js';
import { driver, isHead, nearby, screwing, take, woodScrew } from './instrument_fx_drive.js';

/** name の部品のネジを落として締める動き。small = ネジの周りを写す広さの下限（m） */
export const screwEffect = (id, name, [wide, high] = [0.3, 0.4]) => ({
  id,
  holds: [name],
  play(fx) {
    const part = take(fx, name);
    if (!part) return null;
    const heads = nearby(part.list.filter(isHead(14)), 4);
    if (!heads.length) return null;
    const rest = part.list.filter((one) => !isHead(14)(one));
    if (rest.length) part.make(rest); // 座金などは、初めから置いておく
    const noise = sounds(fx);
    // 表のネジを締めてから、裏へ回って裏蓋のネジ
    const sides = [heads.filter((h) => h.center.z >= 0), heads.filter((h) => h.center.z < 0)].filter((list) => list.length);
    const stops = [];
    const runs = [];
    let from = 250;
    for (const list of sides) {
      const run = screwing(fx, part, list, { from, noise, fine: name === 'pscrew' });
      const [xs, ys] = ['x', 'y'].map((k) => list.map((h) => h.center[k]));
      const view = {
        y: (Math.min(...ys) + Math.max(...ys)) / 2 + 0.02, dx: (Math.min(...xs) + Math.max(...xs)) / 2,
        w: Math.max(wide, (Math.max(...xs) - Math.min(...xs)) * 1.35), h: Math.max(high, (Math.max(...ys) - Math.min(...ys)) * 1.45),
        yaw: list[0].center.z < 0 ? Math.PI + 0.55 : 0.55, pitch: 0.4,
      };
      stops.push([from, view], [run.length - 150, view]);
      runs.push(run);
      from = run.length + 450;
    }
    const length = runs.at(-1).length + 250;
    const shot = camera(fx, [...stops, [length, stops.at(-1)[1]]]);
    return {
      length,
      view: shot.view,
      frame(t) {
        shot.move(t);
        // 次の面のネジは、前の面が終わるまで出さない（frame が時刻で決める）
        for (const run of runs) run.frame(t);
      },
      end() { noise.stop(); part.release(); },
    };
  },});

export default screwEffect('screws', 'screw');

/** ストラップピンのネジ。ピンの向き（上・下・裏）に沿って、回しながら締める */
export const pinScrews = {
  id: 'ascrews',
  holds: ['ascrew'],
  play(fx) {
    const part = take(fx, 'ascrew');
    if (!part) return null;
    const noise = sounds(fx);
    const FAR = 34 * MM;
    const EACH = 1100;
    const stops = [];
    const list = nearby(part.list, 9, 9).map((screw, i) => {
      const { center } = screw;
      const low = center.y < fx.spots.body;
      const way = center.z < -0.015 ? new THREE.Vector3(0, 0, -1) : new THREE.Vector3(0, low ? -1 : 1, 0);
      const pivot = group(fx.props);
      pivot.position.copy(center);
      const piece = part.make(screw.parts);
      piece.position.copy(center).negate();
      pivot.add(piece);
      // 頭は薄い皿の形だけなので、裏の面と軸を足す（無いと透けて見える）
      const box = screw.parts.reduce((all, one) => all.union(one.box), new THREE.Box3());
      const size = box.getSize(new THREE.Vector3());
      const head = Math.max(size.x, way.z ? size.y : size.z) / 2 / MM;
      const shank = group(pivot);
      shank.position.copy(way).multiplyScalar(-(way.z ? size.z : size.y) / 2);
      shank.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), way);
      woodScrew(shank, [[1.5, -2], [head, 0], [0, 0]]);
      const from = 250 + EACH * i;
      const view = { y: center.y, dx: center.x, w: 0.13, h: 0.15, yaw: way.z ? Math.PI + 0.7 : 0.6, pitch: way.z ? 0.3 : low ? -0.3 : 0.35 };
      stops.push([from, view], [from + EACH - 200, view]);
      return { pivot, way, center, from };
    });
    const tool = driver(fx.props);
    const length = 250 + EACH * list.length + 200;
    const shot = camera(fx, [...stops, [length, stops.at(-1)[1]]]);
    const heard = new Set();
    const once = (key, act) => { if (!heard.has(key)) { heard.add(key); act(); } };
    return {
      length,
      view: shot.view,
      frame(t) {
        shot.move(t);
        tool.visible = false;
        list.forEach(({ pivot, way, center, from }, i) => {
          const near = smooth(during(t, from, 300));
          const sunk = smooth(during(t, from + 320, 620));
          pivot.visible = t >= from;
          const out = FAR * (1 - sunk) * (0.3 + 0.7 * near) + FAR * (1 - near);
          pivot.position.copy(center).addScaledVector(way, out);
          pivot.quaternion.setFromAxisAngle(way, -sunk * Math.PI * 4);
          if (sunk > 0) once(`d${i}`, () => noise.rub(0.5, 900, 0.11));
          if (t >= from + 180 && t < from + EACH - 60) {
            tool.visible = true;
            tool.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), way).premultiply(pivot.quaternion);
            tool.position.copy(center).addScaledVector(way, out + 4 * MM);
          }
        });
      },
      end() { noise.stop(); part.release(); },
    };
  },
};
