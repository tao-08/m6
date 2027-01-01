/* 楽器の3D: ネックを胴に留める板。標準の板は guitar_back.js */
import * as THREE from './toon/vendor/three.module.js';
import { PI, V, box, darker, forColor } from './face_shapes.js';
import { flatMesh } from './guitar_geometry.js';
import { METALS } from './guitar_paint.js';
import { fastener, heldScrew } from './guitar_screws.js';

const DEEP = 0.0021; // 板の厚み（2mm）
const GROOVE = [0.65, 0.4]; // 刻印の溝の [幅, 深さ]（mm）
const TWIN = 1.5; // 2重線の間隔（mm）
// サイトのロゴの A（logo-a.svg）。輪郭の線だけを2重に彫る。lines = [外側, 中の三角] の [x, y, 角の丸み]。鋭い角ほど長く丸めないと、溝の内側が交わる
const LOGO = { size: [229, 218], high: 29,
  lines: [[[0, 217, 9], [129, 1, 8], [229, 1, 8], [204, 218, 8], [136, 218, 8], [139, 182, 8], [89, 182, 8], [68, 218, 8]], [[123, 126, 7], [145, 125, 5], [148, 84, 13]]] };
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
/** 閉じた線を、外（正）か内（負）へずらす */
function beside(points, by, sharp = 0.5) { // sharp = 角で伸ばす長さの上限の逆数
  const turn = THREE.ShapeUtils.area(points) > 0 ? 1 : -1;
  return points.map((v, i) => {
    const [p, q] = [points.at(i - 1), points[(i + 1) % points.length]];
    const [a, c] = [v.clone().sub(p).normalize(), q.clone().sub(v).normalize()];
    const way = a.clone().add(c).normalize();
    const far = by * turn / Math.max(sharp, way.dot(a)); // 角でも溝の幅を保つ
    return new THREE.Vector2(v.x + way.y * far, v.y - way.x * far);
  });
}
/** 面の縁 edge から、溝の底 middle へ下りる斜面。胴の裏を向く */
function slope(edge, middle, deep) {
  const list = [];
  middle.forEach((m, i) => {
    const n = (i + 1) % middle.length;
    const quad = [[edge[i].x, edge[i].y, 0], [edge[n].x, edge[n].y, 0], [middle[n].x, middle[n].y, deep], [m.x, m.y, deep]];
    const area = (quad[1][0] - quad[0][0]) * (quad[3][1] - quad[0][1]) - (quad[1][1] - quad[0][1]) * (quad[3][0] - quad[0][0]);
    for (const c of area < 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]) list.push(...quad[c]);
  });
  return flatMesh(list);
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
  let island = null; // 溝の内側に残る面
  if (line) {
    const plate = rounded(line.map(([px, py, ...rest]) => [px * u, py * u, ...(rest.length ? [rest[0] * u] : []), ...rest.slice(1).map((v) => v * u)]));
    if (logo) {
      const k = LOGO.high * u / LOGO.size[1];
      const side = lefty ? 1 : -1;
      const [wide, deep] = GROOVE.map((v) => v * u);
      const base = DEEP - deep - 0.0001;
      put(layer(plate.clone(), 0, base), metal);
      // 外側の線、その内側、三角の外側、三角の線の順に、外から内へ重なる
      const twins = LOGO.lines.map((points, n) => {
        const own = points.map(([lx, ly]) => new THREE.Vector2((lx - LOGO.size[0] / 2) * k * side, (LOGO.size[1] / 2 - ly) * k));
        const pair = [own, beside(own, (n ? 1 : -1) * TWIN * u, 0.12)];
        return (n ? pair.reverse() : pair).map((line) => rounded(line.map((v, i) => [v.x, v.y, points[i][2] * k])).getPoints(5).filter((v, i, all) => v.distanceTo(all.at(i - 1)) > 1e-6));
      });
      twins.flat().forEach((middle, n) => {
        const [out, into] = [1, -1].map((way) => beside(middle, way * wide / 2));
        (n ? island : plate).holes.push(new THREE.Path(out));
        if (n) put(layer(island, base, DEEP), metal);
        island = new THREE.Shape(into);
        for (const [edge, silver, dark] of [[out, '#4b4d55', 0.62], [into, '#7d808a', 0.4]]) b.add(slope(edge, middle, deep).translate(0, y, back - DEEP), forColor(metal, (m) => (m === METALS[2] ? '#a9aab2' : m === METALS[0] ? silver : darker(m, dark))), { finish: 'metal' }); // 溝の両側の斜面。黒い板では地金が出る
      });
      put(layer(plate, base, DEEP), metal);
      put(layer(island, base, DEEP), metal);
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
    heldScrew(b, () => {
      put(new THREE.LatheGeometry(head, 20).rotateX(-PI / 2).translate(x, cy, back - from), fastener(b, darker(metal, 0.08)));
      for (const [w, h] of [[5, 1], [1, 5]]) b.add(box(w * u, h * u, 0.0004, V(x, cy, back - from - 1.35 * u)), '#1b1b1e');
    });
  }
}
