/* 楽器の3D: ジャック。組み立ては guitar_build.js */
import * as THREE from './toon/vendor/three.module.js';
import { PI, lerp, darker, V } from './face_shapes.js';
import { roundPlate, finer } from './guitar_geometry.js';
import { MM } from './guitar_rules.js';

const BORE = 3.2; // 穴の半径（mm）
/**
 * 六角ナットと、ねじの切られた筒、その中の穴。put(形, 色, 質感, 追加の指定) へ渡す。形は +z が外向き、長さは実物の mm から直してある
 * from = ナットの底、nut = ナットの高さ、high = 筒の先の高さ、wide = ナットの平らな面までの距離
 */
export function socket(put, metal, { from, nut, high, wide = 6.3, washer = true }) {
  const turn = (line, sides = 16) => new THREE.LatheGeometry(line.map(([r, z]) => new THREE.Vector2(r * MM, z * MM)), sides).rotateX(PI / 2);
  let base = from;
  if (washer) { // 座金
    put(turn([[8, base], [7.8, base + 0.8], [6, base + 0.8]], 20), darker(metal, 0.2), 'metal');
    base += 0.8;
  }
  // ナット。上の角を丸く落とすので、上の面は円になる
  const SIDES = 24;
  const top = base + nut;
  const hex = (i) => wide / Math.cos((i % 4 - 2) * PI / 12);
  const rings = [[hex, base], [hex, (i) => top - 0.15 - (hex(i) - wide) * 0.62], [() => wide * 0.985, top], [() => 4.6, top]];
  const at = ([r, z], i) => { const a = i / SIDES * PI * 2; const [d, h] = [r(i) * MM, (typeof z === 'function' ? z(i) : z) * MM]; return [Math.cos(a) * d, Math.sin(a) * d, h]; };
  const list = [];
  for (let k = 0; k < rings.length - 1; k++) for (let i = 0; i < SIDES; i++) {
    const [a, c, d, e] = [at(rings[k], i), at(rings[k], i + 1), at(rings[k + 1], i + 1), at(rings[k + 1], i)];
    list.push(...a, ...c, ...d, ...a, ...d, ...e);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(list, 3));
  g.computeVertexNormals();
  put(g, metal, 'metal');
  // 筒。外はねじ山、口は内へ斜めに落とす
  const threads = [[4.35, top - 0.1]];
  for (let z = top + 0.3; z < high - 0.5; z += 0.9) threads.push([4.8, z], [4.4, z + 0.45]);
  put(turn([...threads, [4.7, high - 0.35], [4.4, high]]), darker(metal, 0.1), 'metal');
  put(turn([[4.4, high], [BORE + 0.55, high]]), metal, 'metal');
  put(turn([[BORE + 0.55, high], [BORE, high - 0.6]]), darker(metal, 0.25), 'metal');
  // 穴の口。中心から見た位置 (-1〜1) を色に入れておくと、奥の筒と接点を材質 'bore'（instrument_real.js）が描く。胴や板をくり抜かなくても深く見える
  const mouth = new THREE.CircleGeometry(BORE * 1.02 * MM, 16);
  const spots = [...mouth.attributes.position.array].map((v) => v / (BORE * MM) / 2 + 0.5);
  mouth.translate(0, 0, (high - 0.6) * MM);
  put(mouth, '#000000', 'bore', { vertex: (i) => new THREE.Color().setRGB(spots[i * 3], spots[i * 3 + 1], 0) });
}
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
      socket((geo, hex, finish, more) => b.add(geo.applyQuaternion(up).translate(x, y, base), hex, { finish, ...more }), metal, { from: -0.5, nut: 2, high: 4.8 });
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
  const face = new THREE.Quaternion().setFromUnitVectors(V(0, 0, 1), out);
  socket((geo, hex, finish, more) => b.add(geo.applyQuaternion(face).translate(centre.x, centre.y, centre.z), hex, { finish, ...more }), metal, { from: -10, nut: 2, high: -4.8 });
}
/** 胴の横の四角いジャックプレート（レスポール）。角の丸い板に、ネジ4本とナット */
export function plateJack(b, { centre, out }, metal) { // 板もネジもパーツの色
  const basis = new THREE.Matrix4().makeBasis(V(0, 0, 1).cross(out), V(0, 0, 1), out).setPosition(centre);
  const add = (geo, hex, finish = 'metal') => b.add(geo.applyMatrix4(basis), hex, { finish });
  const half = 16 * MM;
  const round = 4 * MM;
  const shape = new THREE.Shape();
  [[1, 1], [-1, 1], [-1, -1], [1, -1]].forEach(([sx, sy], i) => shape.absarc(sx * (half - round), sy * (half - round), round, i * PI / 2, (i + 1) * PI / 2));
  // 板は 2.4mm。胴の丸みですき間が出ないように、1.2mm は埋める
  add(new THREE.ExtrudeGeometry(shape, { depth: 1.6 * MM, bevelEnabled: true, bevelSize: 0.4 * MM, bevelThickness: 0.4 * MM, bevelOffset: -0.4 * MM, bevelSegments: 2, curveSegments: 8 }).translate(0, 0, -0.8 * MM), metal);
  const top = 1.2 * MM;
  for (const [sx, sy] of [[1, 1], [-1, 1], [-1, -1], [1, -1]]) {
    const [x, y] = [sx * 11.5 * MM, sy * 11.5 * MM];
    add(new THREE.CylinderGeometry(2.4 * MM, 2.8 * MM, 0.9 * MM, 14).rotateX(PI / 2).translate(x, y, top + 0.45 * MM), darker(metal, 0.18));
    for (const turn of [0.6, 0.6 + PI / 2]) add(new THREE.PlaneGeometry(3.4 * MM, 0.7 * MM).rotateZ(turn).translate(x, y, top + 0.95 * MM), darker(metal, 0.5));
  }
  socket((geo, hex, finish, more) => b.add(geo.applyMatrix4(basis), hex, { finish, ...more }), metal, { from: 1.2, nut: 2.2, high: 5 });
}
export function faceJack(b, at, metal) { // 表の面のジャック。座金の上の薄い六角ナットで本体を留める
  socket((geo, hex, finish, more) => b.add(geo.translate(...at), hex, { finish, ...more }), metal, { from: 0, nut: 1.8, high: 3.9 });
}
/** 横に長い差し込み口の板。胴の横の丸みに沿って曲がる。look = { long 長さ, wide 幅, at 穴の位置, round 胴の横の曲がりの半径 }（mm） */
export function longJack(b, { centre, out }, metal, { long, wide, at: spots, round }) {
  const basis = new THREE.Matrix4().makeBasis(V(0, 0, 1).cross(out), V(0, 0, 1), out).setPosition(centre);
  const add = (geo, hex, finish = 'metal') => b.add(geo.applyMatrix4(basis), hex, { finish });
  const fall = (x) => -x * x / (2 * round * MM);
  let plate = roundPlate(long * MM, wide * MM, wide * MM * 0.42, 2.6 * MM, 0, 0, -1.4 * MM);
  plate = finer(plate, 0.012);
  // 胴に埋まる裏の面は捨てる
  const [corners, facing] = [plate.attributes.position.array, plate.attributes.normal.array];
  const seen = Array.from({ length: corners.length / 9 }, (_, i) => i).filter((i) => facing[i * 9 + 2] > -0.9);
  plate.setAttribute('position', new THREE.Float32BufferAttribute(seen.flatMap((i) => [...corners.slice(i * 9, i * 9 + 9)]), 3));
  plate.deleteAttribute('normal');
  const v = plate.attributes.position;
  for (let i = 0; i < v.count; i++) v.setZ(i, v.getZ(i) + fall(v.getX(i)));
  plate.computeVertexNormals();
  const n = plate.attributes.normal;
  for (let i = 0; i < n.count; i++) { // 上の面は1枚の曲面に見せる
    if (n.getZ(i) < 0.9) continue;
    const slope = v.getX(i) / (round * MM);
    const l = Math.hypot(slope, 1);
    n.setXYZ(i, slope / l, 0, 1 / l);
  }
  add(plate, metal);
  const top = 1.2 * MM;
  const post = (r, high, sides, x) => new THREE.CylinderGeometry(r * MM, r * MM, high * MM, sides).rotateX(PI / 2).translate(x, 0, top + fall(x) + high * MM / 2);
  for (const d of [-1, 1]) {
    const x = d * (long / 2 - 5) * MM;
    add(post(2.6, 0.9, 12, x), darker(metal, 0.2));
    for (const turn of [0.5, 0.5 + PI / 2]) add(new THREE.PlaneGeometry(3.4 * MM, 0.7 * MM).rotateZ(turn).translate(x, 0, top + fall(x) + 0.95 * MM), darker(metal, 0.5));
  }
  for (const spot of spots) {
    const x = spot * MM;
    const tilt = Math.atan(x / (round * MM)); // 曲がった板にまっすぐ立てる
    socket((geo, hex, finish, more) => b.add(geo.rotateY(tilt).translate(x, 0, fall(x)).applyMatrix4(basis), hex, { finish, ...more }), metal, { from: 1.1, nut: 2.2, high: 5 });
  }
}
