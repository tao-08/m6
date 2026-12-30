/* 楽器の3D: リッケンバッカーのベース（4003・4001）の金具。組み立ては guitar_build.js。寸法は実物の写真から測った mm（絵の 1 が 1mm） */
import * as THREE from './toon/vendor/three.module.js';
import { PI, darker, cylinder, box, V } from './face_shapes.js';
import { roundPlate, coverPlate } from './guitar_geometry.js';
import { magnet } from './guitar_pickup.js';
import { domeScrew, bridgeTools } from './guitar_screws.js';
import { curveShape } from './guitar_shapes.js';

const BLACK = '#141416';
// 弦留めの台の輪郭と、後ろの一段高い所
const TRAY = 'M -49 126.5 C -49 125.5 -48.5 125 -47.5 125 L 47.5 125 C 48.5 125 49 125.5 49 126.5 C 49.8 140 50 152 48.5 164 C 47 177 43.5 187 41.6 200 L -41.6 200 C -43.5 187 -47 177 -48.5 164 C -50 152 -49.8 140 -49 126.5 Z';
const SLAB = 'M -41.8 197.4 C -26 199.6 -13 200.4 0 200.4 C 13 200.4 26 199.6 41.8 197.4 L 37 227.2 C 24 229.2 12 229.8 0 229.8 C -12 229.8 -24 229.2 -37 227.2 Z';
const SLAB_OLD = 'M -41.8 199.5 L 41.8 199.5 L 37 227.2 C 24 229.2 12 229.8 0 229.8 C -12 229.8 -24 229.2 -37 227.2 Z';
const WELL = 'M -40 149 L 40 149 C 41.8 149 43 150 43 152 C 43 165 40.5 180 38.4 201 L -38.4 201 C -40.5 180 -43 165 -43 152 C -43 150 -41.8 149 -40 149 Z'; // 4003 の駒が沈むくぼみ
const PILL = 'M -33.5 151 L 33.5 151 C 40 151 44.5 156 44.5 162 C 44.5 168 40 173 33.5 173 L -33.5 173 C -40 173 -44.5 168 -44.5 162 C -44.5 156 -40 151 -33.5 151 Z'; // 4001 の駒の台が入る穴
const PILL_IN = 'M -33.5 152.6 L 33.5 152.6 C 39 152.6 43 157 43 162 C 43 167 39 171.4 33.5 171.4 L -33.5 171.4 C -39 171.4 -43 167 -43 162 C -43 157 -39 152.6 -33.5 152.6 Z';
// リアピックアップの台。4001 は下の両脇がえぐれて、ブリッジの側へ伸びる
const PLATE = 'M -66 21 L 66.5 21 C 71 21 74.5 24.5 74.5 29 L 74.5 83 C 74.5 87.5 71 91 66.5 91 L -66 91 C -70.5 91 -74 87.5 -74 83 L -74 29 C -74 24.5 -70.5 21 -66 21 Z';
const PLATE_OLD = 'M -72 29 L 73.2 28.6 L 73.2 78 C 60 80 57.5 86 54.5 94 C 52.5 99.5 50 104 46.5 107.4 C 45.8 108.2 45 108.6 44 108.6 L -43 108.6 C -44 108.6 -44.8 108.2 -45.5 107.4 C -49 104 -51.5 99.5 -53.5 94 C -56.5 86 -59 80 -72 78 Z';

/** u = 絵の 1 の長さ、f = 胴の面。高さは胴の面から */
function toolsOf(b, c, f, metal, detail) {
  const u = c.scale / 1000;
  const t = bridgeTools(b, metal);
  const seg = detail > 2 ? 12 : 4;
  const slab = (d, z0, z1, { holes = [], bevel = 0.0008, hex } = {}) => { // 輪郭どおりの板。縁の丸みの分は内側へ
    const shape = curveShape(d, c.scale);
    for (const hole of holes) shape.holes.push(new THREE.Path(curveShape(hole, c.scale).getPoints(seg)));
    t.add(new THREE.ExtrudeGeometry(shape, { depth: z1 - z0 - bevel, bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelOffset: -bevel, bevelSegments: 2, curveSegments: seg }).translate(0, 0, f + z0), hex);
  };
  /** 横から見た断面 [[y, z]…] を、x を中心に幅 wide だけ押し出す */
  const profile = (points, x, wide, hex, round = 0.0004) => {
    const shape = new THREE.Shape(points.map(([y, z]) => new THREE.Vector2(-y * u, z)));
    const depth = wide * u - round * 2;
    t.add(new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelSize: round, bevelThickness: round, bevelOffset: -round, bevelSegments: 1 })
      .translate(0, 0, -depth / 2).applyMatrix4(new THREE.Matrix4().makeBasis(V(0, 1, 0), V(0, 0, 1), V(1, 0, 0))).translate(x * u, 0, f), hex);
  };
  /** 角の丸い板。小さいものが多いので、縁の丸みは1段だけにする */
  const plate = (x0, y0, x1, y1, r, z0, z1, hex, bevel = 0.0005, finish = 'metal') => {
    const at = (x, y) => [x * u, -y * u];
    const [q, e] = [r * u, bevel];
    const [[l, top], [w, low]] = [at(x0, y0), at(x1, y1)];
    const shape = new THREE.Shape();
    [[w - q, top - q, 0], [l + q, top - q, 1], [l + q, low + q, 2], [w - q, low + q, 3]].forEach(([x, y, n]) => shape.absarc(x, y, q, n * PI / 2, (n + 1) * PI / 2));
    b.add(new THREE.ExtrudeGeometry(shape, { depth: z1 - z0 - e, bevelEnabled: true, bevelSize: e, bevelThickness: e, bevelOffset: -e, bevelSegments: 1, curveSegments: r > 2 ? 6 : 2 }).translate(0, 0, f + z0), hex || metal, { finish });
  };
  return { u, t, slab, profile, plate };
}

/** 弦留めの両端の、縁に刻みのある丸いつまみ */
function thumbWheel(b, t, x, y, z, u, metal) {
  t.stud(3 * u, x, y, z - 0.002, z + 0.002, darker(metal, 0.3), 12);
  t.stud(5.3 * u, x, y, z + 0.002, z + 0.008, darker(metal, 0.18), 30);
  for (let i = 0; i < 30; i++) {
    const a = i / 30 * PI * 2;
    b.add(box(0.5 * u, 0.7 * u, 0.0046, V()).rotateZ(a).translate(x - Math.sin(a) * 5.4 * u, y + Math.cos(a) * 5.4 * u, z + 0.005), metal, { finish: 'metal' });
  }
  t.stud(4.7 * u, x, y, z + 0.008, z + 0.0086, metal, 24);
}

/**
 * 弦留めと駒の一体になった台と、弦の下（4001 は弦の上も）のリアピックアップの囲い。
 * 弦ごとに、駒の頂点から弦を留める所までの道 [[y, z], …] を返す
 */
export function rickBassBridge(b, c, p, { f, metal, xs, top, detail }) {
  const old = c.rickBass === 'horseshoe';
  const tools = toolsOf(b, c, f, metal, detail);
  const { u, t, slab, profile, plate } = tools;
  const before = b.part('pickup');
  (old ? horseshoe : pickupTray)(b, tools, { f, metal, p, detail });
  b.part(before);
  const row = xs.map((x) => x / u);
  const step = row[1] - row[0];

  const rim = 0.0098; // 台の上の面
  slab(TRAY, 0, 0.0024, { bevel: 0, hex: darker(metal, old ? 0.6 : 0.12) }); // くぼみの底
  slab(TRAY, 0.0022, rim, { holes: [old ? PILL : WELL] });
  // 弦の間に山が立つ、手前の櫛。谷には弦を止める黒いスポンジが入る
  plate(-47, 126, 47, 146.5, 1.5, rim - 0.001, 0.0118);
  plate(-37.5, 128, 37.5, 145, 1, 0.0108, 0.0158, BLACK, 0.0004, 'matte');
  const gaps = [-1, 0, 1].map((n) => n * step);
  for (const x of gaps) {
    if (old && !x) { // 真ん中だけ、前後に分かれる
      plate(x - 5, 125.4, x + 5, 132.6, 1, 0.0108, 0.0204);
      plate(x - 5, 138.6, x + 5, 146.8, 1, 0.0108, 0.0204);
    } else plate(x - 4.6, 125.4, x + 4.6, 146.8, 1, 0.0108, 0.0204);
  }
  for (const s of [-1, 1]) {
    const [near, far] = [s * (step * 2 - 5), s * 48.6];
    plate(Math.min(near, far), 125.4, Math.max(near, far), 146.8, 2.4, 0.0108, 0.0196);
    thumbWheel(b, t, s * 42.6 * u, -136 * u, f + 0.0202, u, metal);
  }

  const y = c.saddles;
  if (old) {
    slab(PILL_IN, 0.0026, 0.0126);
    for (const s of [-1, 1]) { // 台の高さを決めるネジ
      t.stud(2.4 * u, s * 37 * u, -162 * u, f + 0.012, f + 0.0146, darker(metal, 0.3), 12);
      b.add(new THREE.PlaneGeometry(4 * u, 0.8 * u).rotateZ(0.6).translate(s * 37 * u, -162 * u, f + 0.0148), BLACK);
    }
    for (const x of row) profile([[y - 6.6, 0.012], [y - 6.6, 0.0165], [y - 1.6, 0.0213], [y + 1.4, 0.0213], [y + 6.8, 0.0162], [y + 6.8, 0.012]], x, 14.4, darker(metal, 0.14), 0.0008);
    // 弦の通る穴。台の上に縁が見える
    for (const x of row) t.dot(4.2 * u, x * u, -197 * u, f + rim + 0.0003, '#08080a');
    slab(SLAB_OLD, 0.004, 0.0192, { bevel: 0.0012 });
    return row.map(() => [[-y * u, top], [-(y + 1.5) * u, top - 0.0007], [-199.6 * u, 0.0106]]);
  }
  for (const [i, x] of row.entries()) {
    const at = y - 5 - [0, 1, 3, 3][i]; // 駒の手前の端。高い弦ほど手前
    const end = at + 25.5;
    profile([[at + 6, 0.0045], [at + 6, 0.0208], [end, 0.0136], [end, 0.0045]], x, step - 0.7); // 後ろへ下がる平らな面
    for (const s of [-1, 1]) { // 手前の2本の足と、高さのネジ
      plate(x + s * 5.4 - 3, at, x + s * 5.4 + 3, at + 7, 0.8, 0.0045, 0.0212);
      t.dot(1.3 * u, (x + s * 5.4) * u, -(at + 2.6) * u, f + 0.0216, BLACK);
    }
    t.block(5 * u, 6 * u, x * u, -(at + 3) * u, f + 0.004, f + 0.0162, BLACK);
    t.barX(0.0022, 5.4 * u, x * u, -y * u, f + 0.0192, metal, 10);
    t.screw((x - 5.2) * u, -end * u, -197.5 * u, f + 0.0092);
  }
  slab(SLAB, 0.0125, 0.0202, { bevel: 0.0014 });
  slab(SLAB, 0, 0.0126, { bevel: 0, hex: darker(metal, 0.35) });
  return row.map(() => [[-y * u, top], [-(y + 1.5) * u, top - 0.0004], [-199 * u, 0.0115]]);
}

/** 4003 のリア: 金属の台と、中の開いた枠。枠の底に黒いピックアップが見える */
function pickupTray(b, { u, t, slab, plate }, { f, metal, p, detail }) {
  slab(PLATE, 0, 0.0021);
  const ring = 'M -61 30 L 61 30 C 68 30 73 34.5 73 42 L 73 65 C 73 72.5 68 77 61 77 L -61 77 C -68 77 -73 72.5 -73 65 L -73 42 C -73 34.5 -68 30 -61 30 Z';
  const hole = 'M -41 34.5 L 41 34.5 L 41 36.5 L 56 36.5 L 56 70.5 L 41 70.5 L 41 72.5 L -41 72.5 L -41 70.5 L -56 70.5 L -56 36.5 L -41 36.5 Z';
  const inner = 'M -58 34.5 L 58 34.5 C 64.5 34.5 68.5 38 68.5 44 L 68.5 63 C 68.5 69 64.5 72.5 58 72.5 L -58 72.5 C -64.5 72.5 -68.5 69 -68.5 63 L -68.5 44 C -68.5 38 -64.5 34.5 -58 34.5 Z';
  slab(ring, 0.002, 0.012, { holes: [inner], bevel: 0.001 });
  slab(inner, 0.002, 0.0094, { holes: [hole], bevel: 0 }); // 両脇の、ネジの付く段
  plate(-55.8, 34.7, 55.8, 72.3, 0.6, 0.0021, 0.0026, '#0c0c0e', 0.0001, 'matte');
  plate(-40.5, 39.5, 41.5, 67.5, 7, 0.0024, 0.0098, '#1a191c', 0.001, 'plastic');
  for (const x of [-26, -8.8, 8.8, 26]) magnet(b, x * u, -53.5 * u, f + 0.0104, '#8b8780', detail);
  if (!p.screws) return;
  for (const x of [-62.5, 62.5]) domeScrew(b, x * u, -53.5 * u, f + 0.0094, 4.2 * u, darker(metal, 0.12), x, detail);
  for (const [x, y] of [[-40, 25.4], [41.5, 25.4], [-44, 85], [45, 85.6]]) domeScrew(b, x * u, -y * u, f + 0.0021, 2.7 * u, darker(metal, 0.12), x + y, detail);
}

/** 4001 のリア: 弦の上をまたぐ、馬蹄形の磁石のカバー */
function horseshoe(b, { u, t, slab, plate }, { f, metal, p, detail }) {
  slab(PLATE_OLD, 0, 0.0021);
  const house = 'M -65 33 L 65 33 C 70 33 73 36 73 41 L 73 74 C 73 79 70 82 65 82 L -65 82 C -70 82 -73 79 -73 74 L -73 41 C -73 36 -70 33 -65 33 Z';
  slab(house, 0.002, 0.0112, { holes: ['M -52.5 38 L 52.5 38 L 52.5 77 L -52.5 77 Z'], bevel: 0.0016 });
  plate(-52.6, 37.8, 52.6, 77.2, 0.4, 0.0021, 0.0032, '#0c0c0e', 0.0001, 'matte');
  plate(-42, 45, 42, 66, 4, 0.003, 0.0125, '#19181b', 0.001, 'plastic'); // 弦の下のピックアップ
  for (const s of [-1, 1]) { // 弦の上を平らに渡り、外の端で丸く下りる板
    const [near, far] = [1.3 * u, 50.6 * u];
    const [high, thick, r] = [0.0312, 0.0026, 0.0125];
    const shape = new THREE.Shape().moveTo(near, high).lineTo(far - r, high);
    shape.absarc(far - r, high - r, r, PI / 2, 0, true).lineTo(far, 0.006).lineTo(far - thick, 0.006);
    shape.lineTo(far - thick, high - r).absarc(far - r, high - r, r - thick, 0, PI / 2, false).lineTo(near, high - thick).closePath();
    const [y0, y1, round] = [35.4, 70.4, 0.0005];
    const geo = new THREE.ExtrudeGeometry(shape, { depth: (y1 - y0) * u - round * 2, bevelEnabled: true, bevelSize: round, bevelThickness: round, bevelOffset: -round, bevelSegments: 2, curveSegments: detail > 2 ? 14 : 5 });
    geo.rotateX(PI / 2).translate(0, -y0 * u - round, f); // 断面を立てて、弦の向きに伸ばす
    if (s < 0) { geo.scale(-1, 1, 1); const { index } = geo; if (!index) flip(geo); }
    t.add(geo);
  }
  if (!p.screws) return;
  for (const [x, y] of [[-62.5, 57], [62.5, 56]]) slotOrDome(b, x, y, 0.0112, 4.2);
  for (const [x, y] of [[-40, 87.5], [41, 86.5]]) slotOrDome(b, x, y, 0.0021, 2.8);
  function slotOrDome(to, x, y, z, r) { domeScrew(to, x * u, -y * u, f + z, r * u, darker(metal, 0.12), x + y, detail); }
}
/** 左右を反転した形の、面の向きを戻す */
function flip(geo) {
  for (const name of ['position', 'normal', 'uv']) {
    const at = geo.attributes[name];
    if (!at) continue;
    const n = at.itemSize;
    for (let i = 0; i < at.count; i += 3) for (let k = 0; k < n; k++) {
      const [a, z] = [at.array[(i + 1) * n + k], at.array[(i + 2) * n + k]];
      at.array[(i + 1) * n + k] = z;
      at.array[(i + 2) * n + k] = a;
    }
  }
}

/** フロント。bassGain = 金属の枠に黒いふたと磁石4つ（4003）、bassToaster = 金属のふたに黒い溝が2本（4001）。リアは rickBassBridge が描く */
export function rickBassPickup(b, kind, x, y, w, h, { front, metal, detail }) {
  if (kind === 'bassTray') {
    if (detail > 2) return;
    b.add(box(w, h, 0.006, V(x, y, front + 0.004)), metal);
    b.add(box(w * 0.7, h * 0.5, 0.004, V(x, y, front + 0.0092)), BLACK);
    return;
  }
  const add = (geo, hex, finish = 'metal') => b.add(geo, hex, { finish });
  const base = front + 0.0085; // ここから下はピックガードに合わせて下がる
  add(coverPlate(w, h, 0.0058, 0.0062, 0.0024, 0.0003, x, y, base), metal);
  if (kind === 'bassToaster') {
    for (const s of [-1, 1]) add(roundPlate(w * 0.82, h * 0.155, h * 0.076, 0.0003, x, y + s * h * 0.2, base + 0.0089), BLACK, 'matte');
    return;
  }
  add(roundPlate(w * 0.8, h * 0.76, 0.0028, 0.0003, x, y, base + 0.0089), '#19181b', 'plastic');
  for (let i = 0; i < 4; i++) magnet(b, x + (i - 1.5) * w * 0.224, y, base + 0.0094, '#8b8780', detail);
}
