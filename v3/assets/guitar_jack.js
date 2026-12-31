/* 楽器の3D: ジャック。組み立ては guitar_build.js */
import * as THREE from './toon/vendor/three.module.js';
import { PI, lerp, darker, V } from './face_shapes.js';
import { roundPlate, finer } from './guitar_geometry.js';
import { MM } from './guitar_rules.js';
import { fastener } from './guitar_screws.js';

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
 * 胴に沈む舟形の差し込み口（ストラト）。胴の表にあける穴の輪郭 hole、木の彫り込みの輪郭 seat、金具を描く draw を返す。
 * 長い向きの座標 u はジャック側がマイナス。ジャック側は、まっすぐな縁から急な壁が落ち、そこに差し込み口が付く。反対側は先へ向けて浅くなる。
 * jackWell = { edge まっすぐな縁の u, tip 開口の先の u, half 開口の半分の幅, tilt 壁の傾き（胴の面から。度）, deep 一番深い所（mm）, spot 縁から穴の中心までの u }
 */
export function jackWell({ jack: [jx, jy, rx, ry, turn], jackWell: { edge, tip, half, tilt, deep, spot }, scale }) {
  const k = scale / 1000;
  const angle = -turn * PI / 180;
  const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
  const at = (u, v) => [jx * k + (u * cos - v * sin) * k, -jy * k + (u * sin + v * cos) * k];
  // 縁からの割合 t での、開口の半分の幅。縁の角を丸め、先は細める
  const opening = (t) => half * Math.cos(Math.min(1, t) ** 1.5 * PI / 2) ** 0.66 * (0.8 + 0.2 * Math.sqrt(1 - (1 - Math.min(1, t / 0.07)) ** 2));
  const plate = (u) => { // 板。ジャック側は丸く、先はとがる
    const wide = -rx * 0.3;
    return ry * (u < wide ? Math.sqrt(Math.max(0, 1 - ((wide - u) / (rx + wide)) ** 2)) : Math.cos(((u - wide) / (rx - wide)) ** 1.4 * PI / 2) ** 0.7);
  };
  /** 上の辺を先へ、下の辺を戻る輪郭。marks = u の並び、grow = 広げる幅 */
  const around = (marks, width, grow = 0) => [...marks.map((u) => [u, width(u) + grow]), ...marks.map((u) => [u, -width(u) - grow]).reverse()];
  const long = tip - edge;
  const wide = (u) => opening((u - edge) / long);
  const MOUTH = [0, 0.07, 0.25, 0.45, 0.63, 0.78, 0.89, 0.96, 1].map((t) => edge + long * t); // 胴の穴もこの数で割れるので、増やすと面の上限を超える
  const slope = Math.tan(tilt * PI / 180);
  const mm = k / MM;
  /** 縁からの距離 x（mm）での深さ（mm）。急な壁と、先へ浅くなる底をなめらかにつなぐ */
  const floor = (x) => {
    const wall = x * slope;
    const rise = deep * 1.06 * Math.max(0, 1 - (x / (long * mm)) ** 2.4);
    const mix = Math.max(0, 1 - Math.abs(wall - rise) / 5);
    return Math.max(0, Math.min(wall, rise) - mix * mix * 1.25);
  };
  return {
    // hole を囲み、板の下に隠れる長円
    seat: Array.from({ length: 40 }, (_, i) => at((edge + tip) / 2 - 4 + Math.cos(i / 20 * PI) * 40, Math.sin(i / 20 * PI) * (half + 3))),
    hole: [[edge - 2, half * 0.8], ...around(MOUTH.slice(1, -1), wide, 2).slice(0, 7), [tip + 2, 2], [tip + 2, -2], ...around(MOUTH.slice(1, -1), wide, 2).slice(7), [edge - 2, -half * 0.8]].map(([u, v]) => at(u, v)),
    /** シールドを刺す所。壁に立つ差し込み口の口と、その向き。surf(x, y) = 胴の表の高さ */
    plug(surf) {
      const lean = tilt * PI / 180, [x, y] = at(edge + spot, 0);
      const way = V(cos * Math.sin(lean), sin * Math.sin(lean), Math.cos(lean));
      return { at: V(x, y, surf(x, y) + 0.0018 - spot * mm * slope * MM).addScaledVector(way, 4.4 * MM), way };
    },
    draw(b, z, metal) { // z = 胴の表の高さ
      const add = (geo, hex = metal) => b.add(geo, hex, { finish: 'metal' });
      const top = z + 0.0022;
      const path = (list) => list.map(([u, v]) => new THREE.Vector2(...at(u, v)));
      const spread = [-1, -0.985, -0.94, -0.86, -0.74, -0.58, -0.38, -0.15, 0.08, 0.28, 0.46, 0.62, 0.76, 0.87, 0.94, 0.985, 1].map((t) => t * rx);
      const RIM = [0, 0.02, 0.07, 0.18, 0.32, 0.46, 0.6, 0.73, 0.84, 0.92, 0.97, 0.992, 1];
      const shape = new THREE.Shape(path(around(spread, plate).filter(([, v], i, list) => i === 0 || Math.abs(v - list[i - 1][1]) > 0.01)));
      shape.holes.push(new THREE.Path(path(around(RIM.map((t) => edge + long * t), wide))));
      add(new THREE.ExtrudeGeometry(shape, { depth: 0.0016, bevelEnabled: true, bevelSize: 0.0006, bevelThickness: 0.0006, bevelOffset: -0.0006, bevelSegments: 1 }).translate(0, 0, top - 0.0022));
      // くぼみ。壁の所は横に平らで、先へ行くほど丸い断面にする
      const across = [-1, -0.97, -0.88, -0.66, -0.35, 0, 0.35, 0.66, 0.88, 0.97, 1];
      const along = [0, 0.05, 0.12, 0.17, 0.21, 0.26, 0.36, 0.48, 0.6, 0.73, 0.84, 0.93, 0.985, 1.02];
      const position = [];
      const index = [];
      for (const t of along) for (const v of across) {
        const sharp = lerp(9, 2.4, Math.min(1, t * 1.7));
        position.push(...at(edge + long * t, v * (wide(edge + long * t) + 0.9)), top - 0.0004 - floor(long * t * mm) * (1 - Math.abs(v) ** sharp) * MM);
      }
      const n = across.length;
      for (let i = 0; i < along.length - 1; i++) for (let j = 0; j < n - 1; j++) {
        const a = i * n + j;
        index.push(a, a + n, a + n + 1, a, a + n + 1, a + 1);
      }
      const cup = new THREE.BufferGeometry();
      cup.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
      cup.setIndex(index);
      cup.computeVertexNormals();
      add(cup, darker(metal, 0.12));
      // 差し込み口。壁にまっすぐ立てる
      const lean = tilt * PI / 180;
      const up = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3(cos * Math.sin(lean), sin * Math.sin(lean), Math.cos(lean)));
      const [x, y] = at(edge + spot, 0);
      const base = top - 0.0004 - spot * mm * slope * MM;
      socket((geo, hex, finish, more) => b.add(geo.applyQuaternion(up).translate(x, y, base), hex, { finish, ...more }), metal, { from: -0.4, nut: 2, high: 4.4 });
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
    add(new THREE.CylinderGeometry(2.4 * MM, 2.8 * MM, 0.9 * MM, 14).rotateX(PI / 2).translate(x, y, top + 0.45 * MM), fastener(b, darker(metal, 0.18)));
    for (const turn of [0.6, 0.6 + PI / 2]) add(new THREE.PlaneGeometry(3.4 * MM, 0.7 * MM).rotateZ(turn).translate(x, y, top + 0.95 * MM), darker(fastener(b, metal), 0.5));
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
    add(post(2.6, 0.9, 12, x), fastener(b, darker(metal, 0.2)));
    for (const turn of [0.5, 0.5 + PI / 2]) add(new THREE.PlaneGeometry(3.4 * MM, 0.7 * MM).rotateZ(turn).translate(x, 0, top + fall(x) + 0.95 * MM), darker(fastener(b, metal), 0.5));
  }
  for (const spot of spots) {
    const x = spot * MM;
    const tilt = Math.atan(x / (round * MM)); // 曲がった板にまっすぐ立てる
    socket((geo, hex, finish, more) => b.add(geo.rotateY(tilt).translate(x, 0, fall(x)).applyMatrix4(basis), hex, { finish, ...more }), metal, { from: 1.1, nut: 2.2, high: 5 });
  }
}
