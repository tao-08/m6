/* 楽器の3D: 胴の裏の部品。組み立ては guitar_build.js */
import * as THREE from './toon/vendor/three.module.js';
import { PI, lerp, darker, box, V, rod, outline, sphere } from './face_shapes.js';
import { springBay, heelOf, neckPlate } from './guitar_body.js';
import { smooth, topFace, circle, spans, roundPlate } from './guitar_geometry.js';
import { DARK } from './guitar_paint.js';
import { HEEL_SIDES, HEAD_BACK, SPRINGS, BOLT_ON, BACK_LAYER } from './guitar_rules.js';
import { curveShape } from './guitar_shapes.js';
import { strapButton } from './guitar_strap.js';

/**
 * 箱物の深いヒール。胴の上の縁から先の丸い舌の形で立ち、ネックの裏へ反り上がってつながる。裏には同じ形のふたを貼る
 * cap = ふたの [半分の幅, 長さ]、joint = 胴の上の縁の高さ、high = ネックの木の上の面
 */
export function cappedHeel(b, { wide, joint, high, rim, cap: [least, long], color, finish, capColor, detail }) {
  const fine = detail > 2;
  const [around, rise] = fine ? [HEEL_SIDES, 16] : [12, 6];
  const half = Math.max(least, wide(joint) / 2 - 0.0005);
  const reach = 0.034; // ふたの先から、ネックの裏につながるまでの長さ
  const sunk = joint - 0.002; // 胴の側面へ少し差し込む
  const end = joint + long + reach;
  const tongue = (grow, i, n) => { // ふたの輪郭の点
    const a = (i / n) * PI;
    const c = Math.cos(a);
    return [Math.sign(c) * Math.abs(c) ** 0.88 * (half + grow), sunk + (i % n ? Math.sin(a) ** 0.88 : 0) * (long + 0.002 + grow)];
  };
  // ふたの輪郭の1点ずつを、ネックの裏の同じ角度の点（roundNeck の断面）までなめらかに伸ばす。ネックとは end の輪でぴったり重なる
  const column = (i) => {
    const a = (i / around) * PI;
    const c = Math.cos(a);
    const [x0, y0] = tongue(0, i, around);
    const x1 = Math.sign(c) * Math.abs(c) ** 0.8 / 2;
    const z1 = high - HEAD_BACK * (i % around ? Math.sin(a) : 0) ** 0.6;
    return Array.from({ length: rise + 1 }, (_, k) => {
      const t = (k / rise) * PI / 2;
      const y = lerp(y0, end, 1 - Math.cos(t));
      return [lerp(x0, x1 * (wide(y) + 0.0002), Math.sin(t)), y, lerp(-rim, z1, Math.sin(t))];
    });
  };
  const columns = Array.from({ length: around + 1 }, (_, i) => column(i));
  const wall = (col) => col.map(([x, , z]) => [x, sunk, z]); // 脇は胴の側面までまっすぐ閉じる
  const sheet = [wall(columns[0]), ...columns, wall(columns[around])];
  const position = Array.from({ length: rise + 1 }, (_, k) => sheet.flatMap((col) => col[k])).flat();
  const index = [];
  const n = sheet.length;
  for (let k = 0; k < rise; k++) for (let i = 0; i + 1 < n; i++) {
    const [a, c] = [k * n + i, (k + 1) * n + i];
    index.push(a, a + 1, c + 1, a, c + 1, c);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  b.add(g, color, { finish });
  const lid = new THREE.Shape(Array.from({ length: around + 1 }, (_, i) => new THREE.Vector2(...tongue(0.0003, i, around))));
  b.add(new THREE.ExtrudeGeometry(lid, { depth: 0.0012, bevelEnabled: true, bevelSize: 0.0005, bevelOffset: -0.0005, bevelThickness: 0.0005, bevelSegments: fine ? 3 : 1 }).translate(0, 0, -rim - 0.0004), capColor, { finish: 'body' });
}
export function backDetails(b, { skin, pre, shapeIndex, poly, body, rim, front, neckHalf, color, metal, detail, contour, belly, tint, backEdge }) {
  const bay = SPRINGS[pre].includes(shapeIndex) ? springBay(body) : null;
  const z0 = -rim;
  const sunk = (x, y) => { // 穴の中は 1（胴の面まで削る）。まわりは 4mm でなだらかに
    if (!bay) return 0;
    const dx = Math.max(bay.x0 - x, 0, x - bay.x1);
    const dy = Math.max(bay.y0 - y, 0, y - bay.y1);
    return 1 - smooth(Math.hypot(dx, dy) / 0.004);
  };
  const bolted = BOLT_ON[pre].includes(shapeIndex);
  const heel = bolted ? heelOf(poly, pre, neckHalf, body.curves) : null;
  /** ヒールのまわりは削らない */
  const flatHeel = heel ? heel.flat : () => 1;
  if (contour || bay) { // 丸めた縁（shell）の内側を、削りと穴の形に沿って張る
    const carve = (x, y) => Math.max(contour ? belly(x, y) * flatHeel(x, y) : 0, sunk(x, y));
    const height = (x, y) => z0 - BACK_LAYER * (1 - carve(x, y));
    const paint = new THREE.Color(color);
    topFace(b, backEdge, detail > 1 ? (body.gentleEdge ? 0.0056 : 0.004) : 0.012, height, (x, y) => (tint ? tint(x, y) : paint.clone()).multiplyScalar(1 - 0.15 * (contour ? belly(x, y) * flatHeel(x, y) : 0)), skin, [detail > 1 ? 0.0125 : 0.014, (x, y) => (contour && belly(x, y) > 0 && belly(x, y) < 0.16) || (bay && Math.hypot(Math.max(bay.x0 - x, 0, x - bay.x1), Math.max(bay.y0 - y, 0, y - bay.y1)) < 0.008 && sunk(x, y) < 1)]); // 削った面は少し暗く見える。削りの折れ目と穴の縁は細かくして、ぎざぎざを出さない
  }
  const flatBack = z0 - (contour || bay ? BACK_LAYER : 0);
  if (bolted && body.curves?.heelCaps) { // 板の無い4本ネジ。黒い座金を胴に沈める
    for (const spot of body.curves.heelCaps) {
      const [cx, cy] = [spot[0] * body.curves.scale / 1000, -spot[1] * body.curves.scale / 1000];
      b.add(new THREE.CylinderGeometry(0.0068, 0.0072, 0.001, 20).rotateX(PI / 2).translate(cx, cy, flatBack - 0.0004), metal, { finish: 'metal' });
      b.add(new THREE.CylinderGeometry(0.0038, 0.0042, 0.001, 16).rotateX(PI / 2).translate(cx, cy, flatBack - 0.0012), darker(metal, 0.1), { finish: 'metal' });
      for (const [w, h] of [[0.0048, 0.001], [0.001, 0.0048]]) b.add(box(w, h, 0.0004, V(cx, cy, flatBack - 0.0018)), '#0c0c0e');
    }
  } else if (bolted) { // 4本ネジのプレート
    const [wide, ph] = neckPlate(pre);
    const pw = Math.min(wide, heel.half * 1.76); // 実物と同じく、ネックより少し細い
    const y = heel.end - ph / 2 - 0.005;
    const cr = 0.006; // 角の丸み（約5mm）
    const [hw, hh] = [pw / 2 - cr, ph / 2 - cr];
    const plate = new THREE.Shape().absarc(hw, hh, cr, 0, PI / 2).absarc(-hw, hh, cr, PI / 2, PI).absarc(-hw, -hh, cr, PI, PI * 1.5).absarc(hw, -hh, cr, PI * 1.5, PI * 2);
    b.add(new THREE.ExtrudeGeometry(plate, { depth: 0.002, bevelEnabled: false, curveSegments: 6 }).translate(0, y, flatBack - 0.002), metal);
    for (const sx of [-1, 1]) for (const sy of body.curves?.boltRows === 3 ? [-1, 0, 1] : [-1, 1]) {
      const sxp = sx * pw * 0.37;
      const syp = y + sy * ph * 0.4;
      b.add(new THREE.CylinderGeometry(0.0046, 0.0052, 0.0018, 12).rotateX(PI / 2).translate(sxp, syp, flatBack - 0.0028), metal);
      for (const [w, h] of [[0.0055, 0.0011], [0.0011, 0.0055]]) b.add(box(w, h, 0.0005, V(sxp, syp, flatBack - 0.0039)), darker(metal, 0.5));
    }
  }
  if (bay && detail > 1) { // ふたを外したトレモロの裏: 胴の端の側にブロック、ネックの側に爪。スプリングは爪へ向かってすぼまる
    const cx = (bay.x0 + bay.x1) / 2;
    const half = (bay.x1 - bay.x0) / 2;
    const floor = z0 - 0.0004;
    // 穴の縁。高さの網目のぎざぎざを、まっすぐな枠で隠す
    const rimZ = z0 - BACK_LAYER + 0.0004;
    const long = bay.y1 - bay.y0;
    for (const s of [-1, 1]) b.add(box(0.0055, long + 0.011, 0.0014, V(cx + s * (half + 0.0027), (bay.y0 + bay.y1) / 2, rimZ)), color, { finish: skin });
    for (const y of [bay.y0 - 0.0027, bay.y1 + 0.0027]) b.add(box(half * 2, 0.0055, 0.0014, V(cx, y, rimZ)), color, { finish: skin });
    b.add(box(half * 2 - 0.002, long - 0.002, 0.0008, V(cx, (bay.y0 + bay.y1) / 2, floor)), '#a8703f'); // 塗っていない木
    const z = z0 - 0.0032;
    const steel = '#c3c7c6';
    const block = bay.y0 + 0.012;
    const claw = bay.y1 - 0.024;
    b.add(box(0.062, 0.015, 0.005, V(cx, block, z)), steel); // ブロック
    for (let i = -2; i <= 2; i++) b.add(circle(0.0026, cx + i * 0.012, block, z - 0.0027, 10), '#1a100c');
    b.add(box(0.044, 0.008, 0.004, V(cx, claw, z)), steel); // 爪
    for (const sx of [-1, 1]) { // 爪をネックの側の壁に留める長いネジ
      b.add(rod(V(cx + sx * 0.015, claw, z), V(cx + sx * 0.015, bay.y1, z), 0.0022, 8), steel, { finish: 'metal' });
      b.add(new THREE.CylinderGeometry(0.0034, 0.0034, 0.0016, 10).rotateX(PI / 2).translate(cx + sx * 0.015, claw, z - 0.0028), darker(metal, 0.22));
    }
    const y0 = claw - 0.008;
    const y1 = block + 0.011;
    for (const sx of [-1, 0, 1]) { // 巻きごとの、少し斜めの針金。横から見たコイルの縞になる
      const [xa, xb] = [cx + sx * 0.011, cx + sx * 0.022];
      const turns = 26;
      for (let i = 0; i < turns; i++) {
        const t = (i + 0.5) / turns;
        const x = lerp(xa, xb, t);
        const y = lerp(y0, y1, t);
        const pitch = (y0 - y1) / turns;
        b.add(rod(V(x - 0.0036, y - pitch * 0.32, z), V(x + 0.0036, y + pitch * 0.32, z), 0.0012, 5), '#d4d8dd', { finish: 'metal' });
      }
      for (const [x, from, to] of [[xa, claw, y0], [xb, y1, block]]) b.add(rod(V(x, from, z), V(x, to, z), 0.0011, 5), steel, { finish: 'metal' }); // 両端の掛け金
    }
  }
}
/** レスポールの裏: 丸いふた（切り替え）、大きいふた（つまみ）、上の縁のストラップの留め具 */
export function lesPaulBack(b, { poly, body, rim, neckHalf, metal, pin }) {
  const u = body.curves.scale / 1000;
  const cover = '#2a1712';
  const z = -rim;
  const screw = (x, y) => b.add(new THREE.CylinderGeometry(0.0032, 0.0032, 0.0012, 10).rotateX(PI / 2).translate(x, y, z - 0.0021), metal);
  const { at: [tx, ty], plate: tr } = body.curves.toggle;
  b.add(new THREE.CylinderGeometry(tr * u * 1.25, tr * u * 1.25, 0.0016, 28).rotateX(PI / 2).translate(tx * u, -ty * u, z - 0.0008), cover, { finish: 'plastic' });
  for (const a of [PI / 2, PI * 7 / 6, PI * 11 / 6]) screw(tx * u + Math.cos(a) * tr * u, -ty * u + Math.sin(a) * tr * u);
  const lid = [[92, 62], [118, 40], [178, 50], [188, 70], [186, 182], [168, 200], [120, 190], [96, 150]].map(([x, y]) => [x * u, -y * u]);
  b.add(new THREE.ExtrudeGeometry(outline(lid, true), { depth: 0.0016, bevelEnabled: false, curveSegments: 6 }).translate(0, 0, z - 0.0016), cover, { finish: 'plastic' });
  for (const [x, y] of [[125, 52], [102, 105], [178, 118], [160, 188]]) screw(x * u, -y * u);
  const px = -(neckHalf + 0.05);
  const py = spans(poly, 0, px).at(-1);
  if (pin && py !== undefined) b.add(sphere(V(px, py + 0.006, 0), 0.01, 0.01, 0.01, 8, 6), metal);
}
/**
 * PRS の裏の黒いふた2枚（バネと、つまみの配線）。ビグスビーを付けるときは、バネのふたは無い
 * holes = 弦を通す6つの穴の位置。表のサドルの真裏に来る
 */
const PRS_LIDS = {
  trem: 'M 44.4 -74.7 C 43.8 -80.1 39.3 -84.1 33.9 -84.1 L -33.9 -84.1 C -39.7 -84.1 -44.6 -79.5 -44.9 -73.6 L -55.7 99.2 C -55.9 102.1 -54.8 105.0 -52.8 107.1 C -50.8 109.3 -48.0 110.5 -45.1 110.5 L 54.2 110.5 C 57.3 110.5 60.3 109.1 62.4 106.7 C 64.5 104.4 65.5 101.2 65.2 98.1 Z',
  control: 'M 125.5 -2.6 C 120.5 -15.7 106.4 -22.7 92.8 -18.9 C 79.1 -15.2 70.2 -1.8 72.1 12.1 L 82.2 87.2 C 82.4 89.0 82.0 90.9 81.0 92.4 L 41.5 151.1 C 33.9 162.4 34.8 177.3 43.7 187.3 C 52.6 197.3 67.3 199.8 79.4 193.4 L 171.0 144.8 C 176.1 142.1 178.4 136.0 176.4 130.7 Z',
};
export function prsBack(b, { body, rim, metal, trem, holes, detail }) {
  const u = body.curves.scale / 1000;
  const z = -rim;
  const deep = 0.0022;
  const lid = (d, screws, slot) => {
    const shape = curveShape(d, body.curves.scale);
    if (slot) shape.holes.push(slot);
    b.add(new THREE.ExtrudeGeometry(shape, { depth: deep - 0.001, bevelEnabled: true, bevelSize: 0.001, bevelOffset: -0.001, bevelThickness: 0.001, bevelSegments: detail > 1 ? 2 : 1, curveSegments: detail > 1 ? 6 : 2 }).translate(0, 0, z - deep + 0.001), '#141416', { finish: 'plastic' });
    for (const [x, y] of screws) {
      b.add(new THREE.CylinderGeometry(0.003, 0.003, 0.0012, 10).rotateX(PI / 2).translate(x * u, -y * u, z - deep - 0.0004), metal);
      if (detail > 1) for (const turn of [0.5, 0.5 + PI / 2]) b.add(new THREE.PlaneGeometry(0.0036, 0.0008).rotateX(PI).rotateZ(turn).translate(x * u, -y * u, z - deep - 0.0012), DARK);
    }
  };
  if (trem) {
    const [y, r, half] = [holes.y, 0.0077, 0.031]; // 窓の高さの半分と、横の半分
    const slot = new THREE.Path().absarc(half - r, y, r, -PI / 2, PI / 2).absarc(r - half, y, r, PI / 2, PI * 1.5);
    lid(PRS_LIDS.trem, [[35, -75], [-35, -75], [57, 100], [-46, 100]], slot);
    // 窓の奥: 弦を留める金属のブロックと、その上のすき間。穴は弦の数だけ並ぶ
    b.add(box(half * 2 + 0.002, r * 2 + 0.002, 0.0004, V(0, y, z - 0.0001)), '#0d0d0f');
    b.add(box(half * 2 + 0.002, r * 1.45, 0.0006, V(0, y - r * 0.4, z - 0.0004)), '#5f6367', { finish: 'matte' });
    for (const x of holes.xs) b.add(new THREE.CircleGeometry(0.0026, detail > 1 ? 16 : 8).rotateX(PI).translate(x, y, z - 0.0009), '#060607');
  }
  lid(PRS_LIDS.control, [[99, -12], [170, 134], [51, 179]]);
  const pin = (r0, r1, from, to) => b.add(new THREE.CylinderGeometry(r1, r0, to - from, detail > 1 ? 14 : 8).translate(0, (from + to) / 2, 0).rotateZ(-0.25).translate(-122 * u, 306 * u, 0), metal, { finish: 'metal' }); // 長い角の先のストラップピン
  if (detail < 2) {
    pin(0.0042, 0.0042, 0.002, 0.0105);
    pin(0.0062, 0.0078, 0.0105, 0.0135);
  }
}
/** レブスターの裏: 低い弦の反対側の下にある大きいふたと、上の角のストラップピン */
/** TRBX の裏: つまみの配線の大きいふた、電池のふた、ネックを留める4本のボルト。位置は裏の写真から起こした（正面から見た座標） */
export function trbxBack(b, { body, rim, metal }) {
  const u = body.curves.scale / 1000;
  const lid = (d, deep) => b.add(new THREE.ExtrudeGeometry(curveShape(d, body.curves.scale), { depth: deep, bevelEnabled: false, curveSegments: 8 }).translate(0, 0, -rim - deep), '#1c1b1e', { finish: 'plastic' });
  const screw = (x, y, r, deep) => b.add(new THREE.CylinderGeometry(r, r, 0.0012, 12).rotateX(PI / 2).translate(x * u, -y * u, -rim - deep), metal);
  lid('M 150 90 L 82 90 C 76 90 73 93 73 99 L 73 280 C 73 287 77 290 84 290 L 100 290 C 126 284 146 268 160 248 C 178 224 188 194 186 164 C 184 134 178 116 167 98 C 163 92 158 90 150 90 Z', 0.0014);
  for (const [x, y] of [[81, 98], [152, 98], [178, 160], [150, 250], [84, 281], [80, 190]]) screw(x, y, 0.0026, 0.0018);
  lid('M 86 -19 L 129 -19 C 132 -19 133 -18 133 -15 L 133 73 C 133 76 132 78 129 78 L 86 78 C 83 78 82 76 82 73 L 82 -15 C 82 -18 83 -19 86 -19 Z', 0.0014);
  b.add(box(18 * u, 5 * u, 0.0012, V(107.5 * u, 10 * u, -rim - 0.0018)), '#3a3a3f', { finish: 'plastic' }); // 電池のふたのつめ
  for (const [x, y] of [[23, -120], [-29, -125], [32, -50], [-30, -48]]) { // 輪の中へ沈んだ、十字のボルト
    const at = (g, z) => g.rotateX(PI / 2).translate(x * u, -y * u, -rim - z);
    b.add(at(new THREE.CylinderGeometry(0.0084, 0.0078, 0.0016, 24), 0.0008), metal);
    b.add(at(new THREE.CylinderGeometry(0.0056, 0.0056, 0.0006, 20), 0.0017), darker(metal, 0.45));
    b.add(at(new THREE.CylinderGeometry(0.0046, 0.005, 0.0012, 18), 0.0022), metal);
    for (const [w, h] of [[0.0055, 0.0011], [0.0011, 0.0055]]) b.add(box(w, h, 0.0004, V(x * u, -y * u, -rim - 0.0029)), darker(metal, 0.6));
  }
}
export function revstarBack(b, { body, rim, metal, detail }) {
  const u = body.curves.scale / 1000;
  const lid = [[54, 130], [82, 80], [130, 48], [184, 38], [210, 78], [208, 150], [180, 212], [136, 236], [88, 222], [58, 180]].map(([x, y]) => [x * u, -y * u]);
  b.add(new THREE.ExtrudeGeometry(outline(lid, true), { depth: 0.0016, bevelEnabled: false, curveSegments: 8 }).translate(0, 0, -rim - 0.0016), '#1c1b1e', { finish: 'plastic' });
  for (const [x, y] of [[132, 60], [196, 68], [196, 160], [138, 220], [72, 150]]) b.add(new THREE.CylinderGeometry(0.0032, 0.0032, 0.0012, 10).rotateX(PI / 2).translate(x * u, -y * u, -rim - 0.0021), metal);
  strapButton(b, -138 * u, 236 * u, -rim, metal, detail > 1 && 'dish', detail);
}
/** エクスプローラーの裏: つまみの並びに沿った、両端の丸い細長いふた */
export function explorerBack(b, { body, rim, metal }) {
  const u = body.curves.scale / 1000;
  const [from, to, r] = [[92 * u, -28 * u], [58 * u, -154 * u], 19 * u];
  const turn = Math.atan2(to[1] - from[1], to[0] - from[0]);
  const lid = new THREE.Shape().absarc(to[0], to[1], r, turn - PI / 2, turn + PI / 2).absarc(from[0], from[1], r, turn + PI / 2, turn + PI * 1.5);
  b.add(new THREE.ExtrudeGeometry(lid, { depth: 0.0016, bevelEnabled: false, curveSegments: 10 }).translate(0, 0, -rim - 0.0016), '#1c1b1e', { finish: 'plastic' });
  for (const [x, y] of [from, to]) b.add(new THREE.CylinderGeometry(0.0032, 0.0032, 0.0012, 10).rotateX(PI / 2).translate(x, y, -rim - 0.0021), metal);
}
/** 裏のふた。d = 正面から見た輪郭、holes = 弦を通す長い穴 */
export function backLids(b, c, deep, metal) {
  const u = c.scale / 1000;
  for (const { d, color, screws, holes = [] } of c.lids) {
    b.add(new THREE.ExtrudeGeometry(curveShape(d, c.scale), { depth: 0.0016, bevelEnabled: false, curveSegments: 8 }).translate(0, 0, -deep - 0.0016), color === 'metal' ? metal : color, { finish: color === 'metal' ? 'metal' : 'plastic' });
    for (const [x, y] of screws) {
      b.add(new THREE.CylinderGeometry(0.0026, 0.0029, 0.0009, 12).rotateX(PI / 2).translate(x * u, -y * u, -deep - 0.0019), darker(metal, 0.15));
      for (const turn of [0.5, 0.5 + PI / 2]) b.add(box(0.0036, 0.0007, 0.0004, V()).rotateZ(turn).translate(x * u, -y * u, -deep - 0.0024), darker(metal, 0.6));
    }
    for (const [x, y] of holes) b.add(roundPlate(5.4 * u, 9 * u, 2.6 * u, 0.0003, x * u, -y * u, -deep - 0.0018), DARK, { finish: 'matte' });
  }
}
