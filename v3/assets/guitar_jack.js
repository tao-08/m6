/* 楽器の3D: ジャック。組み立ては guitar_build.js */
import * as THREE from './toon/vendor/three.module.js';
import { PI, lerp, darker, V } from './face_shapes.js';
import { roundPlate, finer } from './guitar_geometry.js';
import { DARK } from './guitar_paint.js';
import { MM } from './guitar_rules.js';

/**
 * 胴に沈む舟形の差し込み口（ストラト）。胴の表にあける穴の輪郭 hole と、金具を描く draw を返す。
 * 長い向きの座標 u はジャック側がマイナス。ジャック側を少し広く、深くする。
 */
export function jackWell({ jack: [jx, jy, rx, ry, turn], jackWell: [crx, cry, deep, shallow], scale }) {
  const k = scale / 1000;
  const SEG = 24; // くぼみの周りの点。胴の穴もこの数で割れるので、増やすと面の上限を超える
  const angle = -turn * PI / 180;
  const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
  const at = (u, v) => [jx * k + (u * cos - v * sin) * k, -jy * k + (u * sin + v * cos) * k];
  const ring = (a, b, shift = 0) => Array.from({ length: SEG }, (_, i) => {
    const t = i / SEG * PI * 2;
    return [shift + a * Math.cos(t), b * Math.sin(t) * (1 - 0.14 * Math.cos(t))];
  });
  // 底。ジャックの付く所は TILT の角度の斜面で、一番深い所の先は浅くなっていく。u0 = ジャックの位置、low = 一番深い所
  const TILT = 45 * PI / 180;
  const u0 = -crx * 0.3;
  const middleDeep = deep * 0.6;
  const low = u0 + (deep - middleDeep) * MM / k / Math.tan(TILT);
  const floor = (u) => (u < low ? Math.max(3.5, deep - (low - u) * k / MM * Math.tan(TILT)) : lerp(deep, shallow, Math.min(1, (u - low) / (crx * 0.68 - low)))) * MM;
  return {
    hole: ring(crx + 2, cry + 2).map(([u, v]) => at(u, v)),
    draw(b, z, metal) { // z = 胴の表の高さ
      const add = (geo, hex = metal) => b.add(geo, hex, { finish: 'metal' });
      const top = z + 0.0022;
      const path = (list) => list.map(([u, v]) => new THREE.Vector2(...at(u, v)));
      const plate = new THREE.Shape(path(ring(rx, ry)));
      plate.holes.push(new THREE.Path(path(ring(crx, cry))));
      add(new THREE.ExtrudeGeometry(plate, { depth: 0.0016, bevelEnabled: true, bevelSize: 0.0006, bevelThickness: 0.0006, bevelOffset: -0.0006, bevelSegments: 1 }).translate(0, 0, top - 0.0022));
      // くぼみ。板の縁の下から底へ、丸みを付けて絞る（縁が開口ちょうどだと、すき間から胴の色が見える） [開口に対する大きさ, 深さの割合]
      const steps = [[1.035, 0.08], [0.95, 0.35], [0.9, 0.7], [0.82, 0.92], [0.68, 1], [0.46, 1], [0.23, 1]];
      const position = [];
      for (const [size, down] of steps) for (const [u, v] of ring(crx * size, cry * size)) position.push(...at(u, v), lerp(top, z - floor(u), down));
      const n = SEG;
      const index = [];
      for (let s = 0; s < steps.length - 1; s++) for (let i = 0; i < n; i++) {
        const [a, c] = [s * n + i, s * n + (i + 1) % n];
        index.push(a, c, c + n, a, c + n, a + n);
      }
      const last = (steps.length - 1) * n;
      const middle = position.length / 3;
      position.push(...at(0, 0), z - floor(0));
      for (let i = 0; i < n; i++) index.push(last + i, last + (i + 1) % n, middle);
      const cup = new THREE.BufferGeometry();
      cup.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
      cup.setIndex(index);
      cup.computeVertexNormals();
      add(cup, darker(metal, 0.18));
      // ジャック。六角のナットと筒を、先の方へ倒して立てる
      const base = z - floor(u0);
      const lean = new THREE.Vector3(cos * Math.sin(TILT), sin * Math.sin(TILT), Math.cos(TILT)); // 斜面にまっすぐ立てる
      const up = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), lean);
      const [x, y] = at(u0, 0);
      const stack = (geo, from, hex) => add(geo.translate(0, 0, from).applyQuaternion(up).translate(x, y, base), hex);
      const post = (r, h, sides) => new THREE.CylinderGeometry(r * MM, r * MM, h * MM, sides).rotateX(PI / 2).translate(0, 0, h * MM / 2);
      stack(post(8.2, 1.2, 16), -0.5 * MM, darker(metal, 0.25)); // 座金
      stack(post(7.3, 2.6, 6), 0.5 * MM, metal);
      stack(post(5, 5, 16), 0.5 * MM, metal);
      stack(new THREE.CircleGeometry(3.5 * MM, 16), 5.6 * MM, DARK);
    },
  };
}
/** 胴の横の差し込み口の場所。輪郭 poly の to に一番近い点と、そこの外向き。wall = 側面が輪郭から出る幅 */
export function sideJack(poly, [tx, ty], wall) {
  const turn = THREE.ShapeUtils.area(poly.map(([x, y]) => new THREE.Vector2(x, y))) > 0 ? 1 : -1;
  let best = null;
  poly.forEach(([x, y], i) => {
    const [nx, ny] = poly[(i + 1) % poly.length];
    const [dx, dy] = [nx - x, ny - y];
    const l = dx * dx + dy * dy;
    if (l < 1e-10) return;
    const t = Math.max(0, Math.min(1, ((tx - x) * dx + (ty - y) * dy) / l));
    const at = [x + dx * t, y + dy * t];
    const far = Math.hypot(tx - at[0], ty - at[1]);
    if (!best || far < best.far) best = { far, at, out: V(dy * turn, -dx * turn, 0).normalize() };
  });
  return { centre: V(best.at[0], best.at[1], 0).addScaledVector(best.out, wall), out: best.out };
}
/** 胴の横の差し込み口。丸いカップの奥に、ナットと筒 */
export function cupJack(b, { centre, out }, metal) {
  const up = new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), out);
  const add = (geo, hex) => b.add(geo.applyQuaternion(up).translate(centre.x, centre.y, centre.z), hex, { finish: 'metal' });
  // [軸からの距離, 胴の面からの高さ]（mm）。外のふちから、カップの底の中心まで
  const profile = [[12.8, -1.5], [12.6, 0.9], [11.6, 1.5], [10.6, 1], [9.8, -4], [9, -10], [0, -10]];
  add(new THREE.LatheGeometry(profile.map(([r, h]) => new THREE.Vector2(r * MM, h * MM)), 32), metal);
  const post = (r, low, high, sides) => new THREE.CylinderGeometry(r * MM, r * MM, (high - low) * MM, sides).translate(0, (low + high) / 2 * MM, 0);
  add(post(6.8, -10, -7.6, 6), metal);
  add(post(5, -10, -5, 24), darker(metal, 0.18));
  add(new THREE.CircleGeometry(3.4 * MM, 20).rotateX(-PI / 2).translate(0, -4.9 * MM, 0), DARK);
}
/** 胴の横の四角いジャックプレート（レスポール）。角の丸い板に、ネジ4本とナット */
export function plateJack(b, { centre, out }, metal, color = null) { // 板もネジもパーツの色。color = 樹脂の板の色
  const basis = new THREE.Matrix4().makeBasis(V(0, 0, 1).cross(out), V(0, 0, 1), out).setPosition(centre);
  const add = (geo, hex, finish = 'metal') => b.add(geo.applyMatrix4(basis), hex, { finish });
  const half = 16 * MM;
  const round = 4 * MM;
  const shape = new THREE.Shape();
  [[1, 1], [-1, 1], [-1, -1], [1, -1]].forEach(([sx, sy], i) => shape.absarc(sx * (half - round), sy * (half - round), round, i * PI / 2, (i + 1) * PI / 2));
  // 板は 2.4mm。胴の丸みですき間が出ないように、1.2mm は埋める
  add(new THREE.ExtrudeGeometry(shape, { depth: 1.6 * MM, bevelEnabled: true, bevelSize: 0.4 * MM, bevelThickness: 0.4 * MM, bevelOffset: -0.4 * MM, bevelSegments: 2, curveSegments: 8 }).translate(0, 0, -0.8 * MM), color || metal, color ? 'plastic' : 'metal');
  const top = 1.2 * MM;
  for (const [sx, sy] of [[1, 1], [-1, 1], [-1, -1], [1, -1]]) {
    const [x, y] = [sx * 11.5 * MM, sy * 11.5 * MM];
    add(new THREE.CylinderGeometry(2.4 * MM, 2.8 * MM, 0.9 * MM, 14).rotateX(PI / 2).translate(x, y, top + 0.45 * MM), darker(metal, 0.18));
    for (const turn of [0.6, 0.6 + PI / 2]) add(new THREE.PlaneGeometry(3.4 * MM, 0.7 * MM).rotateZ(turn).translate(x, y, top + 0.95 * MM), darker(metal, 0.5));
  }
  const post = (r, high, sides) => new THREE.CylinderGeometry(r * MM, r * MM, high * MM, sides).rotateX(PI / 2).translate(0, 0, top + high * MM / 2);
  add(post(8, 0.8, 24), darker(metal, 0.25)); // 座金
  add(post(7, 2.4, 6), metal);
  add(post(5.2, 3.2, 24), metal);
  add(new THREE.CircleGeometry(3.8 * MM, 20).translate(0, 0, top + 3.25 * MM), DARK);
}
export function faceJack(b, at, metal) { // 表の面のジャック。座金の上の薄い六角ナットで本体を留める
  const add = (geo, hex) => b.add(geo.translate(...at), hex, { finish: 'metal' });
  const post = (r, high, sides, z) => new THREE.CylinderGeometry(r * MM, r * MM, high * MM, sides).rotateX(PI / 2).translate(0, 0, (z + high / 2) * MM);
  add(post(8, 0.8, 28, 0), darker(metal, 0.12)); // 座金
  add(post(7.3, 1.8, 6, 0.8), metal); // ナット（平らな面どうしで 12.6mm）
  add(post(4.8, 0.8, 24, 2.6), metal); // ナットから出る差し込み口の筒
  add(new THREE.RingGeometry(3.3 * MM, 4.2 * MM, 24).translate(0, 0, 3.45 * MM), darker(metal, 0.2));
  add(new THREE.CircleGeometry(3.3 * MM, 24).translate(0, 0, 3.45 * MM), DARK);
}
/** 横に長い差し込み口の板。胴の横の丸みに沿って曲がる。look = { long 長さ, wide 幅, at 穴の位置, round 胴の横の曲がりの半径 }（mm） */
export function longJack(b, { centre, out }, metal, { long, wide, at: spots, round }) {
  const basis = new THREE.Matrix4().makeBasis(V(0, 0, 1).cross(out), V(0, 0, 1), out).setPosition(centre);
  const add = (geo, hex, finish = 'metal') => b.add(geo.applyMatrix4(basis), hex, { finish });
  const fall = (x) => -x * x / (2 * round * MM);
  let plate = roundPlate(long * MM, wide * MM, wide * MM * 0.42, 2.6 * MM, 0, 0, -1.4 * MM);
  plate = finer(plate, 0.008);
  const v = plate.attributes.position;
  for (let i = 0; i < v.count; i++) v.setZ(i, v.getZ(i) + fall(v.getX(i)));
  plate.computeVertexNormals();
  add(plate, metal);
  const top = 1.2 * MM;
  const post = (r, high, sides, x) => new THREE.CylinderGeometry(r * MM, r * MM, high * MM, sides).rotateX(PI / 2).translate(x, 0, top + fall(x) + high * MM / 2);
  for (const d of [-1, 1]) add(post(2.6, 0.9, 12, d * (long / 2 - 5) * MM), darker(metal, 0.2));
  for (const spot of spots) {
    const x = spot * MM;
    add(post(8, 0.8, 22, x), darker(metal, 0.25));
    add(post(7, 2.4, 6, x), metal);
    add(post(5.2, 3.2, 20, x), metal);
    add(new THREE.CircleGeometry(3.8 * MM, 18).translate(x, 0, top + fall(x) + 3.25 * MM), DARK);
  }
}
