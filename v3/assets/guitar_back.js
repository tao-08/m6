/* 楽器の3D: 胴の裏の部品。組み立ては guitar_build.js */
import * as THREE from './toon/vendor/three.module.js';
import { PI, lerp, darker, box, V, outline, sphere } from './face_shapes.js';
import { heelOf, neckPlate } from './guitar_body.js';
import { topFace, spans, splitStripes, roundPlate } from './guitar_geometry.js';
import { roundAngle, roundNormal } from './guitar_neck.js';
import { chosenPlate } from './guitar_neck_plate.js';
import { DARK } from './guitar_paint.js';
import { HEEL_SIDES, SPRINGS, BOLT_ON, BACK_LAYER, MM } from './guitar_rules.js';
import { curveShape } from './guitar_shapes.js';
import { springBay, drawSprings } from './guitar_springs.js';
import { strapButton } from './guitar_strap.js';
import { fastener, heldScrew } from './guitar_screws.js';

/**
 * 箱物の深いヒール。胴の上の縁から先の丸い舌の形で立ち、ネックの裏へ反り上がってつながる。裏には同じ形のふたを貼る
 * cap = ふたの [半分の幅, 長さ]、joint = 胴の上の縁の高さ、high = ネックの木の上の面
 */
export function cappedHeel(b, { wide, joint, high, deep, rim, cap: [least, long, point], color, finish, capColor, line, seam, detail }) { // line = ふたと木の間の黒い線
  const fine = detail > 2;
  const [around, rise] = fine ? [HEEL_SIDES, 16] : [12, 6];
  const half = point ? least : Math.max(least, wide(joint) / 2 - 0.0005); // point = ネックより細い、先のとがったふた
  const reach = 0.034; // ふたの先から、ネックの裏につながるまでの長さ
  const sunk = joint - 0.002; // 胴の側面へ少し差し込む
  const end = joint + long + reach;
  const tongue = (grow, i, n) => { // ふたの輪郭の点
    const a = (i / n) * PI;
    const c = Math.cos(a);
    if (point) return [c * (half + grow), sunk + (i % n ? 1 - Math.abs(c) ** 2.2 : 0) * (long + 0.002 + grow)];
    return [Math.sign(c) * Math.abs(c) ** 0.88 * (half + grow), sunk + (i % n ? Math.sin(a) ** 0.88 : 0) * (long + 0.002 + grow)];
  };
  // ふたの輪郭の1点ずつを、ネックの裏の同じ角度の点（roundNeck の断面）までなめらかに伸ばす。ネックとは end の輪でぴったり重なる
  const column = (i) => {
    const a = i * 2 > around ? PI - roundAngle(i, around) : roundAngle(i, around);
    const c = Math.cos(a);
    const [x0, y0] = tongue(0, (a / PI) * around, around);
    const x1 = Math.sign(c) * Math.abs(c) ** 0.8 / 2;
    const z1 = high - deep(end) * (i % around ? Math.sin(a) : 0) ** 0.6;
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
  for (let i = 0; fine && i <= around; i++) { // ネックと重なる輪は、ネックの裏と同じ向きに光らせて、境目を見せない
    const [x, z] = roundNormal(i, around, wide(end) / 2, deep(end));
    g.attributes.normal.setXYZ(rise * n + i + 1, x, 0, z);
  }
  if (seam) splitStripes(g, seam.cuts).forEach((part, i) => b.add(part, i ? color : seam.dark, { finish })); // ネックの中央の濃い木の続き
  else b.add(g, color, { finish });
  const lid = new THREE.Shape(Array.from({ length: around + 1 }, (_, i) => new THREE.Vector2(...tongue(0.0003, i, around))));
  b.add(new THREE.ExtrudeGeometry(lid, { depth: 0.0012, bevelEnabled: true, bevelSize: 0.0005, bevelOffset: -0.0005, bevelThickness: 0.0005, bevelSegments: fine ? 3 : 1 }).translate(0, 0, -rim - 0.0004), capColor, { finish: 'body' });
  if (line) b.add(new THREE.ExtrudeGeometry(new THREE.Shape(Array.from({ length: around + 1 }, (_, i) => new THREE.Vector2(...tongue(0.0002, i, around)))), { depth: 0.0005, bevelEnabled: false }).translate(0, 0, -rim + 0.0012), '#17150f', { finish: 'body' });
}
const TRBX_BOLTS = [[19, -120], [-29, -125], [32, -50], [-30, -48]];
/** ネックを留めるボルトの位置 [[x, y]…]。ボルトで留めない形は空。組み立てモードの穴に使う */
export function boltSpots({ pre, shapeIndex, poly, neckHalf, body }) {
  const u = (body.curves?.scale || 0) / 1000;
  const listed = pre === 'ba' && shapeIndex === 6 ? TRBX_BOLTS : BOLT_ON[pre].includes(shapeIndex) ? body.curves?.heelCaps : [];
  if (listed) return listed.map(([x, y]) => [x * u, -y * u]);
  const heel = heelOf(poly, pre, neckHalf, body.curves);
  const [wide, ph] = neckPlate(pre);
  const [pw, y] = [Math.min(wide, heel.half * 1.76), heel.end - ph / 2 - 0.005];
  return [-1, 1].flatMap((sx) => (body.curves?.boltRows === 3 ? [-1, 0, 1] : [-1, 1]).map((sy) => [sx * pw * 0.37, y + sy * ph * 0.4]));
}
export function backDetails(b, { skin, pre, shapeIndex, poly, body, rim, front, neckHalf, color, metal, detail, contour, belly, tint, backEdge, lid, plate, lefty, open = false, coarse = false }) { // lid = 裏蓋の { color, finish, clear }、open = 透視で見る、coarse = 正面から写す見本。裏は見えないので粗く張る
  const bay = SPRINGS[pre].includes(shapeIndex) && detail > 1 ? springBay(body, detail) : null;
  const z0 = -rim;
  const bolted = BOLT_ON[pre].includes(shapeIndex);
  const heel = bolted ? heelOf(poly, pre, neckHalf, body.curves) : null;
  /** ヒールのまわりは削らない */
  const flatHeel = heel ? heel.flat : () => 1;
  if (contour || bay) { // 丸めた縁（shell）の内側を、削りの形に沿って張る。バネの穴は面をくり抜く
    const carve = (x, y) => (contour ? belly(x, y) * flatHeel(x, y) : 0);
    const height = (x, y) => z0 - BACK_LAYER * (1 - carve(x, y));
    const plain = new THREE.Color(color);
    const paint = (x, y) => (tint ? tint(x, y) : plain.clone()).multiplyScalar(1 - 0.15 * carve(x, y)); // 削った面は少し暗く見える
    const crease = (x, y) => contour && belly(x, y) > 0 && belly(x, y) < 0.16; // 削りの折れ目は細かくして、ぎざぎざを出さない
    const size = detail > 1 ? (body.gentleEdge ? 0.0056 : 0.004) : 0.012;
    // バネの穴のある形は、部品の面が多い。色と高さがまっすぐ変わる辺は粗いままにして、その分を減らす
    const bent = ([ax, ay], [bx, by]) => {
      const n = Math.ceil(Math.hypot(ax - bx, ay - by) / size);
      for (let i = 0; i <= n; i++) if (crease(lerp(ax, bx, i / n), lerp(ay, by, i / n))) return true;
      if (n * size < 0.0125) return false;
      const [mx, my] = [(ax + bx) / 2, (ay + by) / 2];
      const [p, q, m] = [paint(ax, ay), paint(bx, by), paint(mx, my)];
      return Math.max(...['r', 'g', 'b'].map((k) => Math.abs(m[k] - (p[k] + q[k]) / 2))) > 0.003 || Math.abs(height(mx, my) - (height(ax, ay) + height(bx, by)) / 2) > 0.00005;
    };
    const cover = (line, holes) => topFace(b, line, size, height, paint, skin, bay ? [0.03, crease, bent] : [detail > 1 ? 0.0125 : 0.014, crease], holes);
    if (coarse) topFace(b, backEdge, 0.05, height, paint, skin, [0.05]); // 裏の面は作る時間の半分を占める
    else cover(backEdge, bay ? [bay.frame] : []);
    if (bay && !coarse) cover(bay.frame, [bay.outline]);
    if (bay && !coarse) drawSprings(b, bay, { height, paint, skin, detail, lid, metal, front: open ? front : null });
  }
  b.part('bolt');
  const flatBack = z0 - (contour || bay ? BACK_LAYER : 0);
  if (bolted && plate) chosenPlate(b, plate, { end: heel.end, half: heel.half, back: flatBack, metal, bass: pre === 'ba', lefty });
  else if (bolted && body.curves?.heelCaps) { // 板の無いネジ。座金を胴に沈める。3つ目が true の所は、ネックへ斜めに入る深い穴の中
    for (const spot of body.curves.heelCaps) {
      const [cx, cy] = [spot[0] * body.curves.scale / 1000, -spot[1] * body.curves.scale / 1000];
      if (spot[2]) {
        const u = body.curves.scale / 1000;
        const dark = (rx, ry, y, z, tone) => b.add(new THREE.CircleGeometry(1, 28).rotateX(PI).scale(rx * u, ry * u, 1).translate(cx, cy + y * u, flatBack - z), new THREE.Color(color).multiplyScalar(tone), skin);
        dark(10.5, 14.5, -9, 0.0003, 0.5);
        dark(9.6, 12.4, -10.4, 0.0005, 0.72);
        dark(9, 7.4, -1.6, 0.0007, 0.16);
        heldScrew(b, () => {
          b.add(new THREE.CylinderGeometry(0.0038, 0.0042, 0.0004, 16).rotateX(PI / 2).translate(cx, cy, flatBack - 0.0009), fastener(b, darker(metal, 0.35)), { finish: 'metal' });
          for (const [w, h] of [[0.0044, 0.001], [0.001, 0.0044]]) b.add(box(w, h, 0.0002, V(cx, cy, flatBack - 0.0012)), '#0c0c0e');
        });
        continue;
      }
      b.add(new THREE.CylinderGeometry(0.0068, 0.0072, 0.001, 20).rotateX(PI / 2).translate(cx, cy, flatBack - 0.0004), metal, { finish: 'metal' });
      heldScrew(b, () => {
        b.add(new THREE.CylinderGeometry(0.0038, 0.0042, 0.001, 16).rotateX(PI / 2).translate(cx, cy, flatBack - 0.0012), fastener(b, darker(metal, 0.1)), { finish: 'metal' });
        for (const [w, h] of [[0.0048, 0.001], [0.001, 0.0048]]) b.add(box(w, h, 0.0004, V(cx, cy, flatBack - 0.0018)), '#0c0c0e');
      });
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
      heldScrew(b, () => {
        b.add(new THREE.CylinderGeometry(0.0046, 0.0052, 0.0018, 12).rotateX(PI / 2).translate(sxp, syp, flatBack - 0.0028), fastener(b, metal));
        for (const [w, h] of [[0.0055, 0.0011], [0.0011, 0.0055]]) b.add(box(w, h, 0.0005, V(sxp, syp, flatBack - 0.0039)), darker(fastener(b, metal), 0.5));
      });
    }
  }
}
/** ふたの形の輪郭 [[x, y]…]。胴の中を見せるとき、この形に合わせて掘る（guitar_inside.js） */
const ringOf = (shape, n = 10) => shape.getPoints(n).map((v) => [v.x, v.y]);
/** バネの穴のふたの輪郭 */
const springRing = (d, scale) => Object.assign(ringOf(curveShape(d, scale)), { spring: true });
/** レスポールの裏: 丸いふた（切り替え）、大きいふた（つまみ）、上の縁のストラップの留め具 */
export function lesPaulBack(b, { poly, body, rim, neckHalf, metal, pin }) {
  const u = body.curves.scale / 1000;
  const cover = '#2a1712';
  const z = -rim;
  const screw = (x, y) => heldScrew(b, () => b.add(new THREE.CylinderGeometry(0.0032, 0.0032, 0.0012, 10).rotateX(PI / 2).translate(x, y, z - 0.0021), fastener(b, metal)));
  const { at: [tx, ty], plate: tr } = body.curves.toggle;
  b.add(new THREE.CylinderGeometry(tr * u * 1.25, tr * u * 1.25, 0.0016, 28).rotateX(PI / 2).translate(tx * u, -ty * u, z - 0.0008), cover, { finish: 'plastic' });
  for (const a of [PI / 2, PI * 7 / 6, PI * 11 / 6]) screw(tx * u + Math.cos(a) * tr * u, -ty * u + Math.sin(a) * tr * u);
  const lid = [[84, 98], [98, 80], [150, 46], [178, 44], [190, 60], [189, 110], [188, 150], [178, 166], [122, 204], [98, 204], [86, 188], [84, 140]].map( // 4つのポットを全部おおう
    ([x, y]) => [x * u, -y * u]);
  b.add(new THREE.ExtrudeGeometry(outline(lid, true), { depth: 0.0016, bevelEnabled: false, curveSegments: 6 }).translate(0, 0, z - 0.0016), cover, { finish: 'plastic' });
  for (const [x, y] of [[172, 53], [95, 95], [178, 154], [99, 193]]) screw(x * u, -y * u);
  const px = -(neckHalf + 0.05);
  const py = spans(poly, 0, px).at(-1);
  if (pin && py !== undefined) b.add(sphere(V(px, py + 0.006, 0), 0.01, 0.01, 0.01, 8, 6), metal);
  return [ringOf(outline(lid, true), 60), ringOf(new THREE.Shape().absarc(tx * u, -ty * u, tr * u * 1.25, 0, PI * 2), 32)];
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
      heldScrew(b, () => {
        b.add(new THREE.CylinderGeometry(0.003, 0.003, 0.0012, 10).rotateX(PI / 2).translate(x * u, -y * u, z - deep - 0.0004), fastener(b, metal));
        if (detail > 1) for (const turn of [0.5, 0.5 + PI / 2]) b.add(new THREE.PlaneGeometry(0.0036, 0.0008).rotateX(PI).rotateZ(turn).translate(x * u, -y * u, z - deep - 0.0012), DARK);
      });
    }
  };
  if (trem) {
    b.part('bridge'); // バネのふたは、ブリッジと一緒に付く
    const [y, r, half] = [holes.y, 0.0077, 0.031]; // 窓の高さの半分と、横の半分
    const slot = new THREE.Path().absarc(half - r, y, r, -PI / 2, PI / 2).absarc(r - half, y, r, PI / 2, PI * 1.5);
    lid(PRS_LIDS.trem, [[35, -75], [-35, -75], [57, 100], [-46, 100]], slot);
    // 窓の奥: 弦を留める金属のブロックと、その上のすき間。穴は弦の数だけ並ぶ
    b.add(box(half * 2 + 0.002, r * 2 + 0.002, 0.0004, V(0, y, z - 0.0001)), '#0d0d0f');
    b.add(box(half * 2 + 0.002, r * 1.45, 0.0006, V(0, y - r * 0.4, z - 0.0004)), '#5f6367', { finish: 'matte' });
    for (const x of holes.xs) b.add(new THREE.CircleGeometry(0.0026, detail > 1 ? 16 : 8).rotateX(PI).translate(x, y, z - 0.0009), '#060607');
  }
  b.part('lid');
  lid(PRS_LIDS.control, [[99, -12], [170, 134], [51, 179]]);
  const pin = (r0, r1, from, to) => b.add(new THREE.CylinderGeometry(r1, r0, to - from, detail > 1 ? 14 : 8).translate(0, (from + to) / 2, 0).rotateZ(-0.25).translate(-122 * u, 306 * u, 0), metal, { finish: 'metal' }); // 長い角の先のストラップピン
  if (detail < 2) {
    pin(0.0042, 0.0042, 0.002, 0.0105);
    pin(0.0062, 0.0078, 0.0105, 0.0135);
  }
  return [ringOf(curveShape(PRS_LIDS.control, body.curves.scale)), ...(trem ? [springRing(PRS_LIDS.trem, body.curves.scale)] : [])];
}
/** レブスターの裏: 低い弦の反対側の下にある大きいふたと、上の角のストラップピン */
/** TRBX の裏: つまみの配線の大きいふた、電池のふた、ネックを留める4本のボルト。位置は裏の写真から起こした（正面から見た座標） */
export function trbxBack(b, { body, rim, metal }) {
  const u = body.curves.scale / 1000;
  const lid = (d, deep) => b.add(new THREE.ExtrudeGeometry(curveShape(d, body.curves.scale), { depth: deep, bevelEnabled: false, curveSegments: 8 }).translate(0, 0, -rim - deep), '#1c1b1e', { finish: 'plastic' });
  const screw = (x, y, r, deep) => heldScrew(b, () => b.add(new THREE.CylinderGeometry(r, r, 0.0012, 12).rotateX(PI / 2).translate(x * u, -y * u, -rim - deep), fastener(b, metal)));
  const main = 'M 150 80 L 82 80 C 76 80 73 83 73 89 L 73 280 C 73 287 77 290 84 290 L 100 290 C 131 287 155 276 171 255 C 190 228 200 195 198 162 C 196 129 187 106 175 88 C 170 82 160 80 150 80 Z';
  lid(main, 0.0014);
  for (const [x, y] of [[81, 88], [157, 88], [189, 160], [157, 258], [84, 281], [80, 190]]) screw(x, y, 0.0026, 0.0018);
  lid('M 86 -19 L 129 -19 C 132 -19 133 -18 133 -15 L 133 73 C 133 76 132 78 129 78 L 86 78 C 83 78 82 76 82 73 L 82 -15 C 82 -18 83 -19 86 -19 Z', 0.0014);
  b.add(box(18 * u, 5 * u, 0.0012, V(107.5 * u, 10 * u, -rim - 0.0018)), '#3a3a3f', { finish: 'plastic' }); // 電池のふたのつめ
  b.part('bolt');
  for (const [x, y] of TRBX_BOLTS) { // 輪の中へ沈んだ、十字のボルト
    const at = (g, z) => g.rotateX(PI / 2).translate(x * u, -y * u, -rim - z);
    b.add(at(new THREE.CylinderGeometry(0.0084, 0.0078, 0.0016, 24), 0.0008), metal);
    b.add(at(new THREE.CylinderGeometry(0.0056, 0.0056, 0.0006, 20), 0.0017), darker(metal, 0.45));
    heldScrew(b, () => {
      b.add(at(new THREE.CylinderGeometry(0.0046, 0.005, 0.0012, 18), 0.0022), fastener(b, metal));
      for (const [w, h] of [[0.0055, 0.0011], [0.0011, 0.0055]]) b.add(box(w, h, 0.0004, V(x * u, -y * u, -rim - 0.0029)), darker(metal, 0.6));
    });
  }
  return [ringOf(curveShape(main, body.curves.scale))];
}
export function revstarBack(b, { body, rim, metal, detail, pin }) {
  const u = body.curves.scale / 1000;
  const lid = [[158, -6], [132, -4], [105, 7], [83, 31], [70, 58], [67, 76], [76, 90], [101, 121], [119, 156], [133, 194], [140, 222], [147, 238], [157, 243], [171, 237], [190, 218], [207, 192], [218, 160], [221, 125], [215, 84], [199, 47], [179, 12], [169, -2]].map( // 裏の写真4枚の平均
    ([x, y]) => [x * u, -y * u]);
  b.add(new THREE.ExtrudeGeometry(outline(lid, true), { depth: 0.0016, bevelEnabled: false, curveSegments: 8 }).translate(0, 0, -rim - 0.0016), '#1c1b1e', { finish: 'plastic' });
  for (const [x, y] of [[88, 34], [166, 7], [208, 84], [204, 184], [147, 217], [112, 124]]) heldScrew(b, () => b.add(new THREE.CylinderGeometry(0.0032, 0.0032, 0.0012, 10).rotateX(PI / 2).translate(x * u, -y * u, -rim - 0.0021), fastener(b, metal)));
  b.part('pin');
  strapButton(b, -138 * u, 236 * u, -rim, metal, detail > 1 && pin, detail);
  return [ringOf(outline(lid, true), 60)];
}
/** エクスプローラーの裏: つまみの並びに沿った、両端の丸い細長いふた */
export function explorerBack(b, { knobs, rim, metal, lid: { half = 17, aside = 0, from: start } = {}, u }) { // half = ふたの半分の幅、aside = つまみの列から外側へずらす幅（mm）、start = ふたの始まりにする所（絵の座標。無ければ1つ目のつまみ）
  const [first, last] = [start ? [start[0] * u, -start[1] * u] : knobs[0], knobs.at(-1)], long = Math.hypot(last[0] - first[0], last[1] - first[1]);
  const [[ax, ay], [bx, by]] = [first, last].map(([x, y]) => [x - (last[1] - first[1]) / long * aside * MM, y + (last[0] - first[0]) / long * aside * MM]);
  const past = 9 * MM / Math.hypot(bx - ax, by - ay); // 端のつまみから、丸い端の中心まで
  const [from, to, r] = [[ax + (ax - bx) * past, ay + (ay - by) * past], [bx + (bx - ax) * past, by + (by - ay) * past], half * MM];
  const turn = Math.atan2(to[1] - from[1], to[0] - from[0]);
  const lid = new THREE.Shape().absarc(to[0], to[1], r, turn - PI / 2, turn + PI / 2).absarc(from[0], from[1], r, turn + PI / 2, turn + PI * 1.5);
  b.add(new THREE.ExtrudeGeometry(lid, { depth: 0.0016, bevelEnabled: false, curveSegments: 10 }).translate(0, 0, -rim - 0.0016), '#1c1b1e', { finish: 'plastic' });
  for (const [x, y] of [from, to]) heldScrew(b, () => b.add(new THREE.CylinderGeometry(0.0032, 0.0032, 0.0012, 10).rotateX(PI / 2).translate(x, y, -rim - 0.0021), fastener(b, metal)));
  return [ringOf(lid)];
}
/** 裏のふた。d = 正面から見た輪郭、holes = 弦を通す長い穴 */
export function backLids(b, c, deep, metal, trem = true) { // trem = アームのあるブリッジ。無ければ、バネの穴のふた（spring）は付かない
  const list = c.lids.filter(({ spring }) => !spring || trem);
  const u = c.scale / 1000;
  for (const { d, color, screws, holes = [], spring } of list) {
    b.part(spring ? 'bridge' : 'lid');
    b.add(new THREE.ExtrudeGeometry(curveShape(d, c.scale), { depth: 0.0016, bevelEnabled: false, curveSegments: 8 }).translate(0, 0, -deep - 0.0016), color === 'metal' ? metal : color, { finish: color === 'metal' ? 'metal' : 'plastic' });
    for (const [x, y] of screws) {
      heldScrew(b, () => {
        b.add(new THREE.CylinderGeometry(0.0026, 0.0029, 0.0009, 12).rotateX(PI / 2).translate(x * u, -y * u, -deep - 0.0019), fastener(b, darker(metal, 0.15)));
        for (const turn of [0.5, 0.5 + PI / 2]) b.add(box(0.0036, 0.0007, 0.0004, V()).rotateZ(turn).translate(x * u, -y * u, -deep - 0.0024), darker(fastener(b, metal), 0.6));
      });
    }
    for (const [x, y] of holes) b.add(roundPlate(5.4 * u, 9 * u, 2.6 * u, 0.0003, x * u, -y * u, -deep - 0.0018), DARK, { finish: 'matte' });
  }
  return list.map(({ d, spring }) => (spring ? springRing(d, c.scale) : ringOf(curveShape(d, c.scale))));
}
