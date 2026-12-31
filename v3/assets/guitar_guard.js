/* 楽器の3D: ピックガード。組み立ては guitar_build.js */
import * as THREE from './toon/vendor/three.module.js';
import { PI, darker, lerp, V, FaceParts, mixColor, sameColor } from './face_shapes.js';
import { rayHit, smoothNormals, toEdge, edge, inside, underLine, roundPlate, circle, band, blend } from './guitar_geometry.js';
import { PEARL, AURORA, TORTOISE } from './guitar_paint.js';
import { domeScrew } from './guitar_screws.js';
import { curveShape } from './guitar_shapes.js';

/** 浮かせたピックガードを支える L 字の金具。高い弦の側で胴の縁に一番近い所から、側面へ下ろしてネジで留める */
export function guardBracket(b, { area, poly, wall, under, rim, metal, line }) {
  const ys = area.map(([, y]) => y);
  const middle = (Math.min(...ys) + Math.max(...ys)) / 2;
  let spot = null;
  area.forEach(([x, y], i) => {
    const [nx, ny] = area[(i + 1) % area.length];
    for (let t = 0; t < 1; t += 0.1) {
      const [px, py] = [lerp(x, nx, t), lerp(y, ny, t)];
      if (px < 0.04 || py > middle) continue;
      const d = toEdge(poly, px, py);
      if (!spot || d < spot.d) spot = { x: px, y: py, d };
    }
  });
  if (line) spot = rayHit(area, ...line) || spot; // 金具の向きが決まっている形は、その直線とピックガードの縁の交点
  if (!spot) return;
  // 胴の輪郭の上で一番近い点
  let edge = null;
  poly.forEach(([x, y], i) => {
    const [nx, ny] = poly[(i + 1) % poly.length];
    const t = Math.max(0, Math.min(1, ((spot.x - x) * (nx - x) + (spot.y - y) * (ny - y)) / ((nx - x) ** 2 + (ny - y) ** 2 || 1)));
    const q = [lerp(x, nx, t), lerp(y, ny, t)];
    const d = Math.hypot(q[0] - spot.x, q[1] - spot.y);
    if (!edge || d < edge.d) edge = { q, d };
  });
  if (line) {
    const hit = rayHit(poly, ...line);
    if (hit) edge = { q: [hit.x, hit.y], d: Math.hypot(hit.x - spot.x, hit.y - spot.y) };
  }
  const [dx, dy] = [(edge.q[0] - spot.x) / edge.d, (edge.q[1] - spot.y) / edge.d];
  const angle = Math.atan2(dy, dx);
  const [wide, thick] = [0.011, 0.0018];
  const inset = 0.012; // ピックガードの下へ入る長さ
  const out = edge.d + wall + thick / 2; // 側面の外側まで
  const top = under(spot.y) - thick / 2;
  const end = line ? rim - 0.02 : rim - 0.022 - wide / 2; // 丸い先
  // 1枚の帯を、縁の角で丸く曲げて側面へ下ろす。[線の上の距離, 高さ, 面の向き]
  // 向きの決まった形（グレッチ）は、胴の縁のすぐ上の角から、ピックガードの下へ斜めに上がる（ユーザーの実物の写真）
  const corner = line ? rim + 0.002 : top;
  const lean = Math.atan2(top - corner, out); // 斜めの部分の傾き
  const up = PI / 2 - lean;
  const path = [[-inset, top, PI / 2]];
  const turn = ([s, z], from, to, r, n) => { // 角 [s, z] を半径 r で丸める。from・to = 前後の面の向き
    const reach = r * Math.tan((from - to) / 2);
    const [cs, cz] = [s - Math.sin(from) * reach - Math.cos(from) * r, z + Math.cos(from) * reach - Math.sin(from) * r];
    for (let i = 0; i <= n; i++) { const a = lerp(from, to, i / n); path.push([cs + r * Math.cos(a), cz + r * Math.sin(a), a]); }
  };
  if (lean > 0.01) for (const [s, a] of [[-0.0015, PI / 2], [0, PI / 2 - lean / 2], [0.0015, up]]) path.push([s, top - Math.max(0, s) * Math.tan(lean), a]); // ピックガードの縁で折れる
  turn([out, corner], up, 0, 0.0042, 8);
  for (let i = 0; i <= 8; i++) path.push([out, end + wide / 2 * (1 - Math.sin(i / 8 * PI / 2)), 0]);
  const soft = 0.0004;
  const rings = path.map(([s, z, face]) => {
    const half = Math.max(0.0006, z < end + wide / 2 && !face ? Math.sqrt(Math.max(0, (wide / 2) ** 2 - (end + wide / 2 - z) ** 2)) : wide / 2);
    return [[half - soft, 1], [half, 1 - soft * 2 / thick], [half, -1], [-half, -1], [-half, 1 - soft * 2 / thick], [-half + soft, 1]].map(([side, up]) => {
      const [far, high] = [s + Math.cos(face) * up * thick / 2, z + Math.sin(face) * up * thick / 2];
      return [spot.x + dx * far - dy * side, spot.y + dy * far + dx * side, high];
    });
  });
  const list = [];
  for (let k = 0; k + 1 < rings.length; k++) for (let i = 0; i < 6; i++) {
    const [p, q, r, t] = [rings[k][i], rings[k][(i + 1) % 6], rings[k + 1][(i + 1) % 6], rings[k + 1][i]];
    list.push(...p, ...r, ...q, ...p, ...t, ...r);
  }
  const strip = new THREE.BufferGeometry();
  strip.setAttribute('position', new THREE.Float32BufferAttribute(list, 3));
  strip.computeVertexNormals();
  b.add(smoothNormals(strip), mixColor(metal, '#ffffff', 0.2), { finish: 'metal' });
  // 側面のプラスネジ。グレッチは2本（実物の写真で測った位置）
  const side = { ...b, add: (g, ...rest) => b.add(g.rotateY(PI / 2).rotateZ(angle).translate(spot.x + dx * (out + thick / 2), spot.y + dy * (out + thick / 2), 0), ...rest) };
  for (const z of line ? [rim - 0.0088, rim - 0.0158] : [end + wide / 2]) domeScrew(side, -z, 0, 0, 0.0025, darker(metal, 0.1), z * 90, 3, false);
}
/**
 * ピックガードの絵。list = [{ line 線の点, w 太さ, color } か { fill 輪郭の点, color, pearl }]（絵の単位）。
 * どれも厚みのない面にして、重なる順に少しずつ高くする
 */
export function guardArt(b, list, u, z, detail, skins) {
  list.forEach(({ line, fill, w = 1, color, pearl }, i) => {
    const at = z + i * 1.5e-6;
    if (fill) {
      const shape = new THREE.Shape(fill.map(([x, y]) => new THREE.Vector2(x * u, -y * u)));
      b.add(new THREE.ShapeGeometry(shape).translate(0, 0, at), color, { finish: pearl && skins ? `guard:${PEARL}` : 'plastic' });
      return;
    }
    if (detail < 2 && w < 0.8) return; // 遠くから見えない細い線
    const pts = line.map(([x, y]) => [x * u, -y * u]);
    const half = w * u / 2;
    const position = pts.flatMap(([x, y], n) => {
      const [[ax, ay], [bx, by]] = [pts[Math.max(0, n - 1)], pts[Math.min(pts.length - 1, n + 1)]];
      const l = Math.hypot(bx - ax, by - ay) || 1;
      const [nx, ny] = [-(by - ay) / l * half, (bx - ax) / l * half];
      return [x + nx, y + ny, at, x - nx, y - ny, at];
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(pts.flatMap(() => [0, 0, 1, 0, 0, 1]), 3));
    g.setIndex(pts.slice(1).flatMap((_, n) => [n * 2, n * 2 + 1, n * 2 + 3, n * 2, n * 2 + 3, n * 2 + 2]));
    b.add(g, color, { finish: 'plastic' });
  });
}
/** 積層のピックガードの縁に見える、白・黒・白の線。line = 縁の点の並び（板の内側は進む向きの右か左。side で選ぶ）、z = 板の上 */
export function guardPlies(b, line, z, side) {
  for (const [i, [from, to, color]] of [[0, 0.0011, '#f4f2ee'], [0.0011, 0.002, '#1b1a1e'], [0.002, 0.0029, '#f4f2ee']].entries()) {
    const position = line.flatMap(([x, y], n) => {
      const unit = (a, c) => { const l = Math.hypot(c[0] - a[0], c[1] - a[1]) || 1; return [(c[0] - a[0]) / l, (c[1] - a[1]) / l]; };
      const [p, q] = [line[Math.max(0, n - 1)], line[Math.min(line.length - 1, n + 1)]];
      const [d, e] = [n ? unit(p, [x, y]) : unit([x, y], q), n < line.length - 1 ? unit([x, y], q) : unit(p, [x, y])];
      const [mx, my] = [-(d[1] + e[1]) / 2 * side, (d[0] + e[0]) / 2 * side];
      const k = 1 / Math.max(0.3, mx * mx + my * my); // 角でも線の幅を保つ
      return [x + mx * k * from, y + my * k * from, z + i * 0.0001, x + mx * k * to, y + my * k * to, z + i * 0.0001];
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(line.flatMap(() => [0, 0, 1, 0, 0, 1]), 3));
    g.setIndex(line.slice(1).flatMap((_, n) => (side > 0 ? [n * 2, n * 2 + 2, n * 2 + 1, n * 2 + 1, n * 2 + 2, n * 2 + 3] : [n * 2, n * 2 + 1, n * 2 + 2, n * 2 + 1, n * 2 + 3, n * 2 + 2])));
    b.add(g, color, { finish: 'plastic' });
  }
}
/** 小さいピックガードの形（専用の形が無いもの） */
const SMALL = [[0.035, 0.07], [0.095, 0.035], [0.11, -0.04], [0.07, -0.09], [0.035, -0.05]];
/** ピックガードの点。胴からはみ出す点は、板の中心へ向かって胴の内側まで縮める */
export function guardPoints(body, type) {
  const poly = edge(body).map(([x, y]) => [x * 0.95, y * 0.95]);
  const points = type === 2 ? body.plate || body.guard1 || SMALL : body.guard1 || SMALL;
  let cx = points.reduce((s, p) => s + p[0], 0) / points.length;
  let cy = points.reduce((s, p) => s + p[1], 0) / points.length;
  if (!inside(poly, cx, cy)) [cx, cy] = [0, body.bridge + 0.05];
  return points.map(([x, y]) => {
    let px = x;
    let py = y;
    for (let i = 0; i < 16 && !inside(poly, px, py); i++) { px = cx + (px - cx) * 0.9; py = cy + (py - cy) * 0.9; }
    return [px, py];
  });
}
/**
 * 裏に色を塗った透明アクリルのピックガード（グレッチ）。下の薄い板が塗装、上が透明な厚み。実物の部品の写真に合わせ、縁は角を落として明るく光らせる。
 * from = 裏の面、top = 表の面
 */
export function plexiGuard(b, shape, { from, top, paint, segments }) {
  const [coat, soft] = [0.0005, 0.0007]; // 塗装の厚み、縁の角の落とし
  b.add(new THREE.ExtrudeGeometry(shape, { depth: coat, bevelEnabled: false, curveSegments: segments }).translate(0, 0, from), paint, { finish: 'guard:paint' });
  const slab = new THREE.ExtrudeGeometry(shape, { depth: top - from - coat - soft, bevelEnabled: true, bevelSize: soft, bevelOffset: -soft, bevelThickness: soft, bevelSegments: 1, curveSegments: segments }).translate(0, 0, from + coat);
  const { position } = slab.attributes;
  const parts = [[], []]; // 表の面と、縁。裏の面は塗装に付いていて見えない
  for (let i = 0; i < position.count; i += 3) {
    const zs = [0, 1, 2].map((k) => position.getZ(i + k));
    if (Math.max(...zs) < from + coat + 1e-5) continue;
    const list = parts[Math.min(...zs) > top - 1e-5 ? 0 : 1];
    for (let k = 0; k < 3; k++) list.push(position.getX(i + k), position.getY(i + k), zs[k]);
  }
  for (const [n, list] of parts.entries()) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(list, 3));
    g.computeVertexNormals();
    b.add(g, n ? mixColor(mixColor(paint, '#ffffff', 0.35), '#000000', 0.68) : '#000000', { finish: 'guard:plexi' }); // 光を足す材質なので、黒は映り込みだけになる
  }
}
/*
 * ----- べっ甲の縁 -----
 * フェンダーの板は、上からべっ甲・白・黒・白の4枚重ね。縁を斜めに削るので、上から見ると白・黒・白の帯が出る。
 * 幅の比は 1966年のジャズマスターの写真から（外の白 2.2：黒 1：内の白 2.7）。ギブソン ES-355 は、1枚の板に多層の帯を貼るので平ら。
 * [外側からの幅(m), 色]。色が null の帯は、一番上の層（板の色）
 */
const PLY_WHITE = '#f4f2ee';
const PLY_BLACK = '#17150f';
export const GUARD_PLIES = [[0.0012, PLY_WHITE], [0.0005, PLY_BLACK], [0.0015, PLY_WHITE], [0.0005, null]];
export const GLUED_PLIES = [[0.0016, PLY_WHITE], [0.0004, PLY_BLACK], [0.0005, PLY_WHITE], [0.0004, PLY_BLACK], [0.0004, PLY_WHITE]];
/*
 * 1色の板の縁。各社の写真から。フェンダー系の白・クリーム・黒は3枚重ねで、間の1本だけ色が違う。
 * ギブソンの黒は5枚重ねで、白い線が2本見える。レブスターのクリームは下の黒が外に出る。
 * ここに無い組み合わせ（レスポールのクリーム、エクスプローラーの白、リッケンバッカーなど）は1枚板
 */
const THREE_DARK = [[0.0008, null], [0.0006, PLY_BLACK], [0.001, null]];
const THREE_LIGHT = [[0.0007, null], [0.0008, PLY_WHITE], [0.001, null]];
const FIVE_LIGHT = [[0.0012, PLY_WHITE], [0.0006, PLY_BLACK], [0.0007, PLY_WHITE], [0.0005, null]];
const THREE_PLY = { gt: [0, 1, 3, 14, 15], ba: [0, 1, 2, 7, 8, 9, 10] }; // gtShape・baShape。フェンダー系と、パシフィカ、スティングレイ、ヤマハ BB
const FIVE_PLY = [2, 5, 6, 7]; // gtShape。レスポール、ES-335、SG、フライングV
const [WHITE, BLACK, CREAM] = [0, 1, 2]; // gtGuardColor・baGuardColor
/** 斜めに削った縁の層。null = 層の見えない1枚板。guard = gtGuard・baGuard */
export function pliesOf(pre, shape, guard, color) {
  if (color === TORTOISE) return GUARD_PLIES;
  if (pre === 'ba' && shape === 0 && guard === 4) return null; // '51 は1枚板
  if (THREE_PLY[pre].includes(shape)) {
    if ([PEARL, AURORA].includes(color)) return GUARD_PLIES;
    return { [WHITE]: THREE_DARK, [CREAM]: THREE_DARK, [BLACK]: THREE_LIGHT }[color] || null;
  }
  if (pre === 'ba') return null;
  if (color === BLACK && FIVE_PLY.includes(shape)) return FIVE_LIGHT;
  if (shape === 7 && [WHITE, CREAM].includes(color)) return THREE_DARK;
  return shape === 11 && color === CREAM ? [[0.0006, PLY_BLACK], [0.0012, null]] : null;
}
/** 平らな縁。幅の広い帯から順に、少しずつ高く重ねる */
export function flatPlies(b, poly, z, plies, step) {
  let width = plies.reduce((sum, [w]) => sum + w, 0);
  plies.toReversed().forEach(([w, hex], i) => {
    if (hex) b.add(band(poly, width, z + i * step), hex);
    width -= w;
  });
}
/**
 * 斜めに削った縁。poly の外側の高さ low から、内側の高さ top まで。削り残った上の面の輪郭を返す。
 * base = 外側の壁の下の高さ。板の裏は胴に付いて見えないので描かない。
 * 内へ寄せた点が反対側の縁を追い越す所（とがった角の先）は、手前の点に寄せてつぶす。face = 一番上の層の { hex 色, finish 質感, vertex(x, y) 場所ごとの色 }
 * butt(x, y) = 金属の板と突き合わせる所か。そこはまっすぐ切ってあり、下の層は見えない
 */
export function bevelPlies(b, poly, low, top, plies, face, base = low, butt = null) {
  const pts = poly.filter(([x, y], i) => { const [px, py] = poly.at(i - 1); return Math.hypot(x - px, y - py) > 1e-4; });
  const n = pts.length;
  const turn = Math.sign(THREE.ShapeUtils.area(pts.map(([x, y]) => new THREE.Vector2(x, y)))) || 1;
  const sides = pts.map(([x, y], i) => { const [cx, cy] = pts[(i + 1) % n]; const l = Math.hypot(cx - x, cy - y); return [-(cy - y) / l * turn, (cx - x) / l * turn]; }); // 辺の内向き
  const square = pts.map(([x, y], i) => { const [cx, cy] = pts[(i + 1) % n]; return Boolean(butt) && [0, 0.5, 1].every((t) => butt(x + (cx - x) * t, y + (cy - y) * t)); });
  const total = plies.reduce((sum, [w]) => sum + w, 0);
  const tilt = Math.hypot(total, top - low);
  const ring = (d) => {
    const moved = pts.map(([x, y], i) => {
      const [a, c] = [sides.at(i - 1), sides[i]];
      const [sa, sc] = [square.at(i - 1), square[i]];
      if (sa && sc) return [x, y];
      if (sa || sc) { // まっすぐな辺に沿って、斜めの辺の分だけ寄せる
        const [out, along] = sa ? [c, [a[1], -a[0]]] : [a, [c[1], -c[0]]];
        const across = out[0] * along[0] + out[1] * along[1];
        const k = Math.abs(across) > 0.3 ? d / across : 0;
        return [x + along[0] * k, y + along[1] * k];
      }
      const k = d / Math.max(0.3, 1 + a[0] * c[0] + a[1] * c[1]); // 角でも辺からの距離をそろえる
      return [x + (a[0] + c[0]) * k, y + (a[1] + c[1]) * k];
    });
    const good = moved.map(([x, y], i) => d === 0 || square.at(i - 1) || square[i] || (inside(pts, x, y) && toEdge(pts, x, y) > d * 0.97));
    let last = moved[good.lastIndexOf(true)] || moved[0];
    return moved.map((q, i) => (good[i] ? (last = q) : last));
  };
  let [from, outer] = [0, ring(0)];
  for (const [w, hex] of plies) {
    const inner = ring(from + w);
    const [z0, z1] = [from, from + w].map((d) => low + (top - low) * d / total);
    const [position, normal] = [[], []];
    const quad = (p0, p1, q0, q1, ni, nj) => {
      const corners = turn > 0 ? [[p0, ni], [p1, nj], [q1, nj], [p0, ni], [q1, nj], [q0, ni]] : [[p0, ni], [q1, nj], [p1, nj], [p0, ni], [q0, ni], [q1, nj]];
      for (const [v, m] of corners) { position.push(...v); normal.push(...m); }
    };
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      if (square[i]) continue;
      const [ni, nj] = [blend(sides, i, (i + n - 1) % n), blend(sides, i, j)].map(([x, y]) => [-x * (top - low) / tilt, -y * (top - low) / tilt, total / tilt]);
      quad([...outer[i], z0], [...outer[j], z0], [...inner[i], z1], [...inner[j], z1], ni, nj);
      const side = [-sides[i][0], -sides[i][1], 0];
      if (from === 0 && base < low) quad([...outer[i], base], [...outer[j], base], [...outer[i], z0], [...outer[j], z0], side, side);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
    if (hex) b.add(g, hex, { finish: 'guard' });
    else b.add(g, face.hex, { finish: face.finish, ...(face.vertex && { vertex: (i) => face.vertex(position[i * 3], position[i * 3 + 1]) }) });
    [from, outer] = [from + w, inner];
  }
  const wall = [];
  square.forEach((on, i) => {
    if (!on) return;
    const [p, q] = turn > 0 ? [outer[i], outer[(i + 1) % n]] : [outer[(i + 1) % n], outer[i]];
    wall.push(...p, base, ...q, base, ...q, top, ...p, base, ...q, top, ...p, top);
  });
  if (wall.length) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(wall, 3));
    g.computeVertexNormals();
    b.add(g, face.hex, { finish: face.finish, ...(face.vertex && { vertex: (i) => face.vertex(wall[i * 3], wall[i * 3 + 1]) }) });
  }
  return outer.filter(([x, y], i) => { const [px, py] = outer.at(i - 1); return Math.hypot(x - px, y - py) > 1e-5; });
}
const TIER_GAP = 0.006; // 2枚のピックガードのすき間（約5.5mm）
/** リッケンバッカーの2枚目のピックガード。下の板から柱で浮かせ、丸い頭のネジで留める。from = 下の板の上の面、area = 下の板の輪郭 */
export function raisedGuard(b, { guardTier, scale, screws: spots }, { from, area, colour, finish, shade, metal, screws, detail }) {
  const u = scale / 1000;
  const shape = curveShape(guardTier, scale);
  const [under, thick] = [from + TIER_GAP, 0.0024];
  b.add(new THREE.ExtrudeGeometry(shape, { depth: thick, bevelEnabled: false, curveSegments: detail > 2 ? 10 : 6 }).translate(0, 0, under), colour, { finish });
  const line = shape.getPoints(8).map((v) => [v.x, v.y]);
  if (shade) { // 浮いて見えるように、下の板に落ちる影を縁に沿って描く。外へ行くほど板の色に近づく
    const turn = THREE.ShapeUtils.area(line.map(([x, y]) => new THREE.Vector2(x, y))) > 0 ? 1 : -1;
    const steps = [[-0.006, 0.42], [0, 0.34], [0.0012, 0.26], [0.0024, 0.18], [0.0036, 0.1], [0.0048, 0.04], [0.006, 0]]; // [縁から外への距離, 暗さ]
    const points = line.filter(([x, y], i) => { const [px, py] = line[(i + line.length - 1) % line.length]; return Math.hypot(x - px, y - py) > 1e-4; });
    const out = points.map(([x, y], i) => { // 前後の点を結ぶ線に垂直な外向き
      const [px, py] = points[(i + points.length - 1) % points.length];
      const [nx, ny] = points[(i + 1) % points.length];
      const l = Math.hypot(nx - px, ny - py);
      return [(ny - py) / l * turn, -(nx - px) / l * turn];
    });
    const inside = points.map(([x, y], i) => underLine(area, x + out[i][0] * 0.0065, y + out[i][1] * 0.0065));
    for (let k = 0; k < steps.length - 1; k++) {
      const position = [];
      const at = (i, d) => [points[i][0] + out[i][0] * d, points[i][1] + out[i][1] * d, from + 0.0003];
      points.forEach((_, i) => {
        const j = (i + 1) % points.length;
        if (!inside[i] || !inside[j]) return;
        const [a, c, d, e] = [at(i, steps[k][0]), at(j, steps[k][0]), at(j, steps[k + 1][0]), at(i, steps[k + 1][0])];
        position.push(...(turn > 0 ? [a, e, d, a, d, c] : [a, d, e, a, c, d]).flat());
      });
      if (!position.length) continue;
      const strip = new THREE.BufferGeometry();
      strip.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
      strip.computeVertexNormals();
      b.add(strip, mixColor(colour, '#26262b', (steps[k][1] + steps[k + 1][1]) / 2), { finish });
    }
  }
  const lathe = (points, x, y, z, hex) => b.add(new THREE.LatheGeometry(points.map(([r, h]) => new THREE.Vector2(r, h)), detail > 2 ? 18 : 10).rotateX(PI / 2).translate(x, y, z), hex, { finish: sameColor(hex, metal) ? 'metal' : 'plastic' });
  for (const [sx, sy] of spots?.guardTier || []) {
    const [x, y] = [sx * u, -sy * u];
    lathe([[0.0036, 0], [0.0036, 0.0016], [0.0028, 0.002]], x, y, from, '#1b1a1e'); // 黒い足
    lathe([[0.0021, 0.0018], [0.0021, TIER_GAP]], x, y, from, metal);
    if (!screws) continue;
    const before = b.part('screw');
    b.sticky(true);
    domeScrew(b, x, y, under + thick, 0.0037, metal, 0.5, detail);
    b.sticky(false);
    b.part(before);
  }
}
/** 指を掛ける棒。black = 黒い樹脂で、ネジは2本。無ければ木で、ネジは1本。上が丸く、両端は斜めに落ちる。ネジは沈めて留める。[x, y] は左上（下向きが正）、z = 載る面 */
export function fingerRest(b, x, y, w, h, z, metal, black = false) {
  const [cx, cy, high, rows, cols] = [x + w / 2, -(y + h / 2), 0.0092, 16, 14];
  const top = (u, v) => { // u, v = -1〜1。断面はかまぼこ形、両端は丸く落ちる
    const side = Math.pow(Math.max(0, 1 - Math.pow(Math.abs(u), 3.2)), 0.42);
    const end = Math.pow(Math.max(0, 1 - Math.pow(Math.abs(v), 14)), 0.5);
    return high * (0.34 + 0.66 * side) * (0.4 + 0.6 * end);
  };
  const point = (u, v) => [cx + u * w / 2, cy + v * h / 2, z + top(u, v)];
  const tones = black ? ['#17171a'] : ['#c08a45', '#b98040', '#c69250', '#b27a3b', '#bf8844', '#ab7237'];
  const skin = { finish: black ? 'plastic' : 'wood' };
  // 木目の筋は、棒の長さの向きに色の違う細い帯で作る
  for (let i = 0; i < cols; i++) {
    const [list, index] = [[], []];
    for (let j = 0; j <= rows; j++) for (const k of [i, i + 1]) {
      const v = -1 + 2 * j / rows;
      const wave = k > 0 && k < cols ? Math.sin(v * 2.6 + k * 0.9) * 0.025 : 0;
      list.push(...point(-1 + 2 * k / cols + wave, v));
    }
    for (let j = 0; j < rows; j++) index.push(j * 2, j * 2 + 1, j * 2 + 2, j * 2 + 1, j * 2 + 3, j * 2 + 2);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(list, 3));
    const e = 1e-3; // 帯の境目で折れて見えないよう、法線は曲面から求める
    g.setAttribute('normal', new THREE.Float32BufferAttribute(Array.from({ length: list.length / 3 }, (_, n) => {
      const [u, v] = [(list[n * 3] - cx) * 2 / w, (list[n * 3 + 1] - cy) * 2 / h].map((q) => Math.max(-0.985, Math.min(0.985, q)));
      return new THREE.Vector3(-(top(u + e, v) - top(u - e, v)) / (e * w), -(top(u, v + e) - top(u, v - e)) / (e * h), 1).normalize().toArray();
    }).flat(), 3));
    g.setIndex(index);
    b.add(g, tones[(i * 5 + (i >> 2)) % tones.length], skin);
  }
  const skirt = roundPlate(w, h, 0.0006, high * 0.14, cx, cy, z); // 縁の立つ面
  b.add(skirt, tones[3 % tones.length], skin);
  const before = b.part('screw');
  for (const at of black ? [-0.26, 0.26] : [0]) {
    b.add(circle(0.0031, cx, cy + at * h, z + high + 0.0001, 20), black ? '#050506' : '#4b2f18');
    domeScrew(b, cx, cy + at * h, z + high, 0.0026, metal, 0.5 + at * 3, 3);
  }
  b.part(before);
}
