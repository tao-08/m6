/* 楽器の3D: テールピース。組み立ては guitar_build.js */
import * as THREE from './toon/vendor/three.module.js';
import { cylinder, V, PI, box, lerp } from './face_shapes.js';
import { finer, smooth, smoothExtrude } from './guitar_geometry.js';
import { DARK } from './guitar_paint.js';
import { BRASS, bridgeTools, slotScrew } from './guitar_screws.js';
import { GUITARS, curveShape } from './guitar_shapes.js';

/** リッケンバッカーどうしで弦留めを取り替えた形。12 = 660 の板（トラピーズ）、20 = R の形。位置は胴の端に合わせる */
export function rickSwap(c, kind) {
  const r = 126.4; // 660 と同じ胴の 620 で、R の弦留めが始まる所
  if (kind === 20) return { ...c, trapeze: null, rickTail: r, tailEnd: r - 10 };
  if (kind !== 12) return c;
  const { trapeze: { d, legs, from }, tailEnd } = GUITARS[19].curves;
  const down = c.rickTail - r;
  return { ...c, tailEnd: tailEnd + down, trapeze: { d: d.replace(/(-?[\d.]+) (-?[\d.]+)/g, (_, x, y) => `${x} ${Number(y) + down}`), legs, from: from.map((y) => y + down) } };
}

/** リッケンバッカーの弦留め。返す関数は、弦ごとの留める点 [y, z] */
export function rickTail(b, c, { u, front, rim, metal, step, count, edge, detail }) {
  const add = (geo, hex = metal) => b.add(geo, hex, { finish: 'metal' });
  const bent = (shape, thick, high) => { // 厚みのある板を、胴からの高さ high(y) に沿わせる
    const g = finer(smoothExtrude(shape, { depth: thick - 0.0012, bevelEnabled: true, bevelSize: 0.0006, bevelThickness: 0.0006, bevelOffset: -0.0006, bevelSegments: 2, curveSegments: detail > 2 ? 12 : 7 }), 0.02);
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
  // 上の反った屋根、頭をネックの側に向けて横に寝かせた R（背は下の横棒、足は右上へ伸びる）、下の留め金。x は中央から、y は屋根の上の左端を 98 として下へ（mm）
  const at = (d) => curveShape(d.replace(/(-?[\d.]+) (-?[\d.]+)/g, (_, x, y) => `${x} ${Number(y) - 98 + c.rickTail}`), c.scale);
  const roof = at('M -37 98 C -28.3 93.8 -16.7 88.3 -6.7 81.7 C 3.3 75 16.7 70.8 25.8 71.3 C 32.5 71.7 39.2 76.7 39.3 82.5 C 39.2 86.7 36.7 89.7 34.5 91.8 C 30 89.2 23.3 89.2 16.7 91.2 C 5 94.2 -3.3 100.8 -13.3 108.3 C -18.3 112.2 -24.2 115 -28.7 116.3 C -32.5 110.8 -35.3 104.2 -37 98 Z');
  const letter = at('M -27.7 114.5 C -13.3 106.7 3.3 92.8 20.8 88.3 L 34.7 90 C 32 99.2 28.7 112.5 26.3 124.2 C 24.3 134.2 22 143.3 21.3 145.5 L 17.8 157.2 L 14 157.2 L 15.3 147.8 C 15.8 143.3 15 141.5 13 141.2 C 8.3 141.2 1.7 142.8 -5.8 142.8 C -10.8 142.8 -13.3 145 -13.7 149.2 L -12.3 157.2 L -16.3 157.2 C -18 149.2 -20.3 139.2 -22.7 129.2 Z');
  for (const hole of [
    'M -23.2 114.8 C -11.7 106.7 3.3 93.8 20 90.2 L 28.7 90.2 L 27.2 101.2 C 23.7 99.5 18.3 99.8 12.2 102.3 C 17.5 103 21 105.8 20.8 110.5 C 20 115 15 121.7 11.3 125.2 C 9.7 126.7 7.3 126.5 6.3 124.2 C 5.3 117.5 1.7 112.5 -5.8 112.3 C -12.5 112.2 -18.7 115.5 -21.5 121.2 Z', // 屋根と R の間
    'M -15 136.2 L 1.3 135.2 L 0.7 125.8 C 0 120.8 -3.3 118.8 -7 119 C -12.5 119.3 -15.7 123.3 -15.5 129.2 Z', // R の輪の中
    'M 25.3 117.8 C 23.3 124.2 18.7 129.2 15 134.2 L 20.2 138.2 C 21.7 131.7 23.7 125 25.3 117.8 Z', // 足と右の枠の間
  ]) letter.holes.push(at(hole));
  const clasp = at('M -8 148.2 C -1.7 147.2 5 147.2 11.3 148.2 L 15.3 157.8 L -12.3 157.8 Z');
  const y0 = -c.rickTail * u;
  const low = y0 - 0.0645;
  const high = (y) => 0.005 + 0.0115 * smooth((y - low + 0.004) / 0.055);
  add(bent(letter, 0.003, high));
  add(bent(roof, 0.0042, high)); // 一段高い
  add(bent(clasp, 0.0022, (y) => 0.0042 + 0.0042 * smooth((y - low - 0.001) / 0.009)));
  add(cylinder(0.0022, 0.0022, 0.034, V(), 12).rotateZ(PI / 2).translate(0, low + 0.0012, front + 0.0052)); // 蝶番の軸
  hang(0.042, low + 0.001);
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
