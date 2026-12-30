/* 楽器の3D: テールピース。組み立ては guitar_build.js */
import * as THREE from './toon/vendor/three.module.js';
import { cylinder, V, PI, box, lerp } from './face_shapes.js';
import { finer, smooth } from './guitar_geometry.js';
import { DARK } from './guitar_paint.js';
import { BRASS, bridgeTools, slotScrew } from './guitar_screws.js';
import { curveShape } from './guitar_shapes.js';

/** リッケンバッカーの弦留め。返す関数は、弦ごとの留める点 [y, z] */
export function rickTail(b, c, { u, front, rim, metal, step, count, edge }) {
  const add = (geo, hex = metal) => b.add(geo, hex, { finish: 'metal' });
  const bent = (shape, thick, high) => { // 厚みのある板を、胴からの高さ high(y) に沿わせる
    const g = finer(new THREE.ExtrudeGeometry(shape, { depth: thick - 0.0012, bevelEnabled: true, bevelSize: 0.0006, bevelThickness: 0.0006, bevelOffset: -0.0006, bevelSegments: 2, curveSegments: 7 }), 0.02);
    const [v, n] = [g.attributes.position, g.attributes.normal];
    for (let i = 0; i < v.count; i++) {
      const y = v.getY(i);
      const normal = V(n.getX(i), n.getY(i) - n.getZ(i) * (high(y + 1e-4) - high(y - 1e-4)) / 2e-4, n.getZ(i)).normalize(); // 三角形ごとに計算し直すと、面が角ばって見える
      v.setZ(i, v.getZ(i) + front + high(y));
      n.setXYZ(i, normal.x, normal.y, normal.z);
    }
    return g;
  };
  const hang = (wide, from, x = 0) => { // 胴の端で下へ折れて、ストラップピンの所で留まる帯
    add(box(wide, from - edge + 0.004, 0.0022, V(x, (from + edge - 0.004) / 2, front + 0.0034)));
    add(box(wide, 0.0022, rim + front * 0.4, V(x, edge - 0.0042, front + 0.0045 - (rim + front * 0.4) / 2)));
  };
  const xs = Array.from({ length: count }, (_, i) => (i - (count - 1) / 2) * step);
  const ball = (x, y, z) => add(cylinder(0.0021, 0.0021, 0.004, V(x, y, z), 10), BRASS);
  if (c.trapeze) {
    const { d, legs, from } = c.trapeze;
    const [y0, y1] = from.map((v) => -v * u);
    const low = -c.tailEnd * u - 0.055;
    const high = (y) => 0.0045 + 0.0075 * smooth((y - low) / 0.05);
    add(bent(curveShape(d, c.scale), 0.0024, high));
    for (const x of legs) hang(16.5 * u, low + 0.002, x * u);
    return (i) => {
      const y = lerp(y0, y1, i / (count - 1)) - 0.004;
      ball(xs[i], y - 0.003, front + high(y) + 0.0032);
      return [y, high(y) + 0.0034];
    };
  }
  // R の形。上の反った屋根、R の字、下の蝶番。x は中央から、y は屋根の上の左端から下へ（mm）
  const at = (d) => curveShape(d.replace(/(-?[\d.]+) (-?[\d.]+)/g, (_, x, y) => `${x} ${Number(y) - 98 + c.rickTail}`), c.scale);
  const roof = at('M -37 98 C -31 94 -26 91 -20 88 C -13 84 -7 79 0 76 C 7 73.5 14 72 20 72 C 26 71.8 31 72.5 33 74 C 36 75.5 36.8 78 36 81 C 34.5 85 32 89 31 93 C 26 90 20 90.5 14 92 C 2 95 -10 102 -20 110 C -25 113.5 -30 112 -33 108 C -35 105 -36 101 -37 98 Z');
  const letter = at('M -20 109 C -8 102 6 99 14 101 C 22 103.5 24.5 111 21.5 119 C 20 123.5 16.5 127 12.5 129 C 15 133 16.5 140 18 148 L 20 160 L 9 160 L 6.5 147 C 5.5 140 3.5 133.5 0 131.5 L -7 131.5 L -9.5 160 L -20 160 L -17 131 Z');
  letter.holes.push(at('M -13.5 120.5 C -6 113 3 110 8.5 111.5 C 12.5 113 11.5 118.5 8 121.5 C 4 124.5 -4 124.5 -13 124.5 Z'));
  const spine = at('M -33 106 L -24 111 C -22 118 -19.5 128 -18.5 140 L -19 160 L -22.5 160 C -23.5 142 -28 122 -33 106 Z');
  const rib = at('M 31 91 C 29.5 98 27 111 23.5 128 C 21.5 138 20 148 21 160 L 17 160 C 16 148 17 138 18.5 128 C 21 113 23.5 102 25 91 Z');
  const y0 = -c.rickTail * u;
  const low = y0 - 0.0655;
  const high = (y) => 0.005 + 0.0115 * smooth((y - low + 0.004) / 0.055);
  for (const shape of [roof, letter, spine, rib]) add(bent(shape, 0.0034, high));
  add(cylinder(0.0036, 0.0036, 0.042, V(), 14).rotateZ(PI / 2).translate(0, low + 0.001, front + 0.0058)); // 蝶番
  hang(0.034, low + 0.001);
  // 屋根の下へ入って、奥で留まる
  return (i) => {
    const y = y0 + lerp(-0.001, 0.02, i / (count - 1));
    ball(xs[i], y - 0.0025, front + high(y) - 0.0018);
    return [y, high(y) - 0.0016];
  };
}
/** 弦の端を引っ掛ける、丸みのある棒の板（両端を柱で留める） */
export function stopTail(b, x, y, front, step, strings, metal) {
  const t = bridgeTools(b, metal);
  const span = step * (strings - 1);
  const w = span + 0.036;
  t.plate(w, 0.016, 0.0078, x, y - 0.002, front + 0.008, front + 0.015);
  t.barX(0.0065, span + 0.012, x, y - 0.001, front + 0.0145, metal, 14);
  for (const side of [-1, 1]) {
    const sx = x + side * (w / 2 - 0.006);
    t.stud(0.0042, sx, y - 0.002, front, front + 0.012, t.dim(0.2));
    t.stud(0.0068, sx, y - 0.002, front + 0.015, front + 0.0205);
    slotScrew(b, sx, y - 0.002, front + 0.0207, 0.0048, t.dim(0.06), 1.57);
  }
  for (let i = 0; i < strings; i++) { // 弦の端の玉。穴の中に収まる
    const sx = x + (i - (strings - 1) / 2) * step;
    t.barY(0.0027, 0.0006, sx, y - 0.0101, front + 0.0115, DARK, 12);
    t.barY(0.0018, 0.0008, sx, y - 0.0102, front + 0.0115, BRASS, 10);
  }
}
