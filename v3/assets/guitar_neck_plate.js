/* 楽器の3D: ネックを胴に留める板。標準の板は guitar_back.js */
import * as THREE from './toon/vendor/three.module.js';
import { PI, V, box, darker } from './face_shapes.js';
import { METALS } from './guitar_paint.js';
import { fastener } from './guitar_screws.js';

const DEEP = 0.0021; // 板の厚み（2mm）
const CARVED = 0.0008; // 刻印の深さ
const LOGO = { // サイトのロゴの A（logo-a.svg）。[外側, 中の三角]
  size: [234, 218], // 幅と高さ
  lines: [[[5, 218], [0, 217], [129, 1], [229, 1], [204, 218], [136, 218], [139, 182], [89, 182], [68, 218]], [[140, 97], [123, 126], [145, 125], [148, 84]]],
};
/** 角を丸めた多角形。points = [x, y, 角の丸み]、または曲がる辺の [x, y, 0, 曲げる点の x, y] */
function rounded(points) {
  const shape = new THREE.Shape();
  const n = points.length;
  points.forEach(([x, y, r, cx, cy], i) => {
    if (cx !== undefined) { shape.quadraticCurveTo(cx, cy, x, y); return; }
    const [px, py] = points[(i + n - 1) % n];
    const [qx, qy] = points[(i + 1) % n].length > 3 ? points[(i + 1) % n].slice(3) : points[(i + 1) % n];
    const toward = (ax, ay) => { const l = Math.hypot(ax - x, ay - y) || 1; return [x + (ax - x) / l * r, y + (ay - y) / l * r]; };
    const from = toward(px, py);
    if (i) shape.lineTo(...from); else shape.moveTo(...from);
    if (r) shape.quadraticCurveTo(x, y, ...toward(qx, qy));
  });
  return shape.closePath();
}
/*
 * 板の形（mm。中央が原点、+y がネックの側、+x が高い弦の側）。line = 輪郭、holes = ネジ [x, y]、tilt = 角度を変える小さいネジの穴
 * curve は販売元の図面（50.8 × 63.5）、three は写真の縦横の比から
 */
const square = { high: 63.5, line: [[-25.4, -31.75, 5], [25.4, -31.75, 5], [25.4, 31.75, 5], [-25.4, 31.75, 5]], holes: [[-19, -25.4], [19, -25.4], [-19, 25.4], [19, 25.4]] };
const PLATES = [null, square,
  { high: 63.5, line: [[-25.4, -31.75, 5], [25.4, -31.75, 5], [25.4, 2, 0], [-14, 31.75, 0, 23, 31.75], [-25.4, 31.75, 5]], holes: [[-19, -25.4], [19, -25.4], [-19, 25.4], [10, 16.5]] },
  { high: 76, line: [[-25.4, 38, 5], [-22.5, -6, 0], [0, -38, 0, -16, -38], [22.5, -6, 0, 16, -38], [25.4, 38, 5]], holes: [[-18.5, 31], [18.5, 31], [0, -23]], tilt: [0, -32] },
  { high: 63.5, washers: true, holes: square.holes },
  { ...square, logo: true }];
/**
 * 選んだ板を描く。end = ネックの付け根の高さ、half = ヒールの幅の半分、back = 胴の裏の面、lefty = 後で左右を裏返す
 * 裏から見て正しい向きになるよう、刻印は左右を逆に作る
 */
export function chosenPlate(b, pick, { end, half, back, metal, bass, lefty }) {
  const { high, line, holes, tilt, washers, logo } = PLATES[pick];
  const u = Math.min(bass ? 0.06 : 0.056, half * 1.76) / 50.8; // 1mm
  const y = end - high * u / 2 - 0.005;
  const put = (g, hex) => b.add(g, hex, { finish: 'metal' });
  const layer = (shape, from, to) => new THREE.ExtrudeGeometry(shape, { depth: to - from, bevelEnabled: false, curveSegments: 10 }).translate(0, y, back - to); // from〜to = 胴の面からの高さ
  if (line) {
    const plate = rounded(line.map(([px, py, ...rest]) => [px * u, py * u, ...(rest.length ? [rest[0] * u] : []), ...rest.slice(1).map((v) => v * u)]));
    if (logo) {
      const k = 27 * u / LOGO.size[1]; // 高さ 27mm
      const side = lefty ? 1 : -1;
      const [outer, inner] = LOGO.lines.map((points) => points.map(([lx, ly]) => new THREE.Vector2((lx - LOGO.size[0] / 2) * k * side, (LOGO.size[1] / 2 - ly) * k)));
      put(layer(plate.clone(), 0, DEEP - CARVED), metal);
      const floor = new THREE.ShapeGeometry(new THREE.Shape(outer.map((v) => new THREE.Vector2(-v.x, v.y)))).rotateY(PI).translate(0, y, back - DEEP + CARVED - 0.0001);
      b.add(floor, metal === METALS[2] ? '#a9aab2' : metal === METALS[0] ? '#5a5c65' : darker(metal, 0.62), { finish: 'matte' }); // 彫った底はつやが無い。黒い板では地金が出る
      plate.holes.push(new THREE.Path(outer));
      put(layer(plate, DEEP - CARVED, DEEP), metal);
      put(layer(new THREE.Shape(inner), DEEP - CARVED, DEEP), metal);
    } else put(layer(plate, 0, DEEP), metal);
  }
  const disc = (r0, r1, x, cy, from, to, hex, seg = 20) => put(new THREE.CylinderGeometry(r0, r1, to - from, seg).rotateX(PI / 2).translate(x, cy, back - (from + to) / 2), hex); // r0 = 胴の側、r1 = 外側
  if (tilt) disc(1.6 * u, 1.6 * u, tilt[0], y + tilt[1] * u, DEEP, DEEP + 0.0001, '#17171a', 12);
  for (const [hx, hy] of holes) {
    const [x, cy] = [hx * u, y + hy * u];
    if (washers) { // 1本ずつの丸い座金。中がすり鉢で、ネジの頭が沈む
      put(new THREE.LatheGeometry([[7.4, -0.5], [7.4, 1.6], [6.7, 2.3], [5.6, 2.3], [3.6, 1.2]].map(([r, z]) => new THREE.Vector2(r * u, z * u)), 28).rotateX(-PI / 2).translate(x, cy, back), metal);
    }
    const from = washers ? 0.0012 : DEEP;
    const head = [[4.7, -0.1], [4.4, 0.5], [3, 1.1], [0, 1.4]].map(([r, z]) => new THREE.Vector2(r * u, z * u));
    put(new THREE.LatheGeometry(head, 20).rotateX(-PI / 2).translate(x, cy, back - from), fastener(b, darker(metal, 0.08)));
    for (const [w, h] of [[5, 1], [1, 5]]) b.add(box(w * u, h * u, 0.0004, V(x, cy, back - from - 1.35 * u)), '#1b1b1e');
  }
}
