/* 楽器の3D: ピックガード。組み立ては guitar_build.js */
import * as THREE from './toon/vendor/three.module.js';
import { box, PI, darker, lerp, V, FaceParts } from './face_shapes.js';
import { rayHit, toEdge, edge, inside, underLine } from './guitar_geometry.js';
import { PEARL } from './guitar_paint.js';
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
  const at = (s, z) => V(spot.x + dx * s, spot.y + dy * s, z);
  const add = (geo, hex) => b.add(geo, hex, { finish: 'metal' });
  const top = under - thick / 2;
  const bottom = rim - 0.022;
  add(box(out + inset, wide, thick).rotateZ(angle).translate(...at((out - inset) / 2, top).toArray()), metal);
  add(box(thick, wide, top - bottom).rotateZ(angle).translate(...at(out, (top + bottom) / 2).toArray()), metal);
  add(new THREE.CylinderGeometry(wide / 2, wide / 2, thick, 16).rotateZ(PI / 2).rotateZ(angle).translate(...at(out, bottom).toArray()), metal); // 丸い先
  const head = (s, hex, r) => add(new THREE.CylinderGeometry(r, r, 0.0012, 14).rotateZ(PI / 2).rotateZ(angle).translate(...at(s, bottom + 0.002).toArray()), hex);
  head(out + thick / 2 + 0.0005, darker(metal, 0.25), 0.0036);
  add(new THREE.PlaneGeometry(0.0055, 0.0011).rotateX(PI / 2).rotateZ(angle + PI / 2).translate(...at(out + thick / 2 + 0.0013, bottom + 0.002).toArray()), darker(metal, 0.55));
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
      b.add(strip, FaceParts.mix(colour, '#26262b', (steps[k][1] + steps[k + 1][1]) / 2), { finish });
    }
  }
  const lathe = (points, x, y, z, hex) => b.add(new THREE.LatheGeometry(points.map(([r, h]) => new THREE.Vector2(r, h)), detail > 2 ? 18 : 10).rotateX(PI / 2).translate(x, y, z), hex, { finish: hex === metal ? 'metal' : 'plastic' });
  for (const [sx, sy] of spots?.guardTier || []) {
    const [x, y] = [sx * u, -sy * u];
    lathe([[0.0036, 0], [0.0036, 0.0016], [0.0028, 0.002]], x, y, from, '#1b1a1e'); // 黒い足
    lathe([[0.0021, 0.0018], [0.0021, TIER_GAP]], x, y, from, metal);
    if (!screws) continue;
    domeScrew(b, x, y, under + thick, 0.0037, metal, 0.5, detail);
  }
}
