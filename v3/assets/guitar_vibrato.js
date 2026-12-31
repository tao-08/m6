/* 楽器の3D: アームの付く弦留め（ビグスビー・マエストロ・ムスタング）。組み立ては guitar_build.js */
import * as THREE from './toon/vendor/three.module.js';
import { FaceParts, PI, V, sphere, rod, darker, cylinder, lerp, box } from './face_shapes.js';
import { roundPlate, finer, smoothExtrude } from './guitar_geometry.js';
import { DARK } from './guitar_paint.js';
import { MM } from './guitar_rules.js';
import { bridgeTools, BRASS, slotScrew, domeScrew, fastener } from './guitar_screws.js';
import { curveShape } from './guitar_shapes.js';

/*
 * ----- ムスタング・リッケンバッカー・HLX-500 だけの部品 -----
 * u = 絵の単位の長さ。高さは胴の面（front）から測る
 */
/** ムスタングの揺れる弦留め。大きい板に駒の柱と、弦を巻く丸い棒が載る */
export function mustangVibrato(b, c, { u, front, metal, detail, step, count, hw }) {
  const t = bridgeTools(b, metal);
  const end = -c.tailEnd * u;
  const bright = FaceParts.mix(metal, '#ffffff', 0.25);
  t.add(smoothExtrude(curveShape(c.vibrato, c.scale), { depth: 0.002, bevelEnabled: true, bevelSize: 0.0006, bevelThickness: 0.0006, bevelOffset: -0.0006, bevelSegments: 2, curveSegments: detail > 2 ? 10 : 4 }).translate(0, 0, front));
  // 板の中のくぼみ。角の丸い縁で囲む
  const half = 0.036;
  b.add(roundPlate(half * 2, 0.021, 0.008, 0.0006, 0, end + 0.0185, front + 0.0032), bright, { finish: 'metal' });
  b.add(roundPlate(half * 2 - 0.004, 0.017, 0.0065, 0.0002, 0, end + 0.0185, front + 0.0039), t.dim(0.4), { finish: 'metal' });
  // 弦を巻く棒。両端は細くなって丸く終わる
  const long = step * (count - 1) / 2 + 0.024;
  const r = 0.0062;
  const z = front + 0.0095;
  const profile = [[0, -long], [r * 0.55, -long + 0.0006], [r * 0.8, -long + 0.003], [r, -long + 0.009], [r, long - 0.009], [r * 0.8, long - 0.003], [r * 0.55, long - 0.0006], [0, long]];
  b.hinge = { kind: 'bar', y: end - 0.004, z: front + 0.004 };
  b.moving('rock', () => t.add(new THREE.LatheGeometry(profile.map(([w, h]) => new THREE.Vector2(w, h)), detail > 2 ? 22 : 10).rotateZ(PI / 2).translate(0, end - 0.004, z)));
  for (const side of [-1, 1]) t.stud(0.0042, side * (long - 0.0075), end - 0.004, front + 0.002, front + 0.006, t.dim(0.2)); // 棒を支える軸
  if (hw) for (let i = 0; i < count; i++) b.moving('rock', () => { // 弦の端の玉
    const x = (i - (count - 1) / 2) * step;
    t.barY(0.0024, 0.001, x, end + 0.0026, front + 0.0112, DARK, 10);
    t.barY(0.002, 0.0016, x, end + 0.003, front + 0.0112, BRASS, 10);
  });
}
// アームの角の点 [受けから高い弦の側, ネックの側, 表の面からの高さ]（mm）。写真の形: ほぼ直角に立ち上がり、カクッと折れて伸び、途中でほぼ水平のまま低い弦の側へ15度折れて、先は弦と平行になる
export const ARM_PATH = [[0, 0, 9], [0, 1.5, 27], [23.8, 90.4, 37], [23.8, 145, 40]];
export const ARM_PATH_PLATE = [[0, 0, 4], [0, 1.5, 43], [27.5, 104, 46], [27.5, 167, 48]]; // 後ろの弦留めの板に差すアーム（ジャズマスター）。弦の横を抜けて、高い所で折れる
const ARM_BENDS = [7, 9]; // その間の角の丸み（mm）
/** 角の丸い棒のアーム。真っすぐな所は1区切りで描き、面を増やさない。tip は先にかぶせる、中ほどの太い持ち手の色 */
export function drawBentArm(b, points, metal, tip, detail) {
  const fine = detail > 1;
  const tone = FaceParts.mix(metal, '#000000', 0.18); // 丸い棒は照明の帯を拾って白く見えるので、板の金具より暗い色にする
  const [r, sides] = [0.0029, fine ? 10 : 6];
  const pipe = (curve, steps) => b.add(new THREE.TubeGeometry(curve, steps, r, sides, false), tone, { finish: 'metal' });
  const toward = (a, c, far) => a.clone().add(c.clone().sub(a).normalize().multiplyScalar(far));
  let from = points[0];
  ARM_BENDS.forEach((bend, i) => {
    const corner = points[i + 1];
    const [start, stop] = [toward(corner, from, bend * MM), toward(corner, points[i + 2], bend * MM)];
    pipe(new THREE.LineCurve3(from, start), 1);
    pipe(new THREE.QuadraticBezierCurve3(start, corner, stop), fine ? [7, 4][i] : 2);
    from = stop;
  });
  const end = points[points.length - 1];
  pipe(new THREE.LineCurve3(from, end), 1);
  if (!tip) { b.add(sphere(end, r, r, r, 10, 6), tone, { finish: 'metal' }); return; }
  const grip = [[0, 0], [0.0036, 0], [0.0048, 0.011], [0.0048, 0.018], [0.0038, 0.03], [0.0025, 0.0333], [0, 0.0342]].map((q) => new THREE.Vector2(...q));
  const way = end.clone().sub(points[points.length - 2]).normalize();
  b.add(new THREE.LatheGeometry(grip, fine ? 12 : 6).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), way)).translate(...toward(end, points[points.length - 2], 0.031)), tip);
}
export const BIGSBY_SHAFT_Z = 0.021; // 2本の軸のビグスビーで、弦を留める軸の高さ
/** 2つの円 [x, y, 半径] を包む、丸みのある形 */
function linkShape([x1, y1, r1], [x2, y2, r2]) {
  const turn = Math.atan2(y2 - y1, x2 - x1);
  const open = Math.acos((r1 - r2) / Math.hypot(x2 - x1, y2 - y1));
  return new THREE.Shape().absarc(x1, y1, r1, turn + open, turn - open + PI * 2).absarc(x2, y2, r2, turn - open, turn + open).closePath();
}
/**
 * ビグスビーの軸まわり。写真の形: 角を丸めた筒の軸受けが左右にあり、右（高い弦の側）は前へ伸びてばねを受ける。
 * ばねの上の板は軸の右の端とつながり、その上でアームが回る
 * framed = 軸受けは呼ぶ側が描く（軸の左の端は丸いボタン）。left・right = 軸受けの中心の x、y・z = 軸の位置、r・wide = 軸受けの半径と幅、pivot = アームの軸の [x, y]、armZ = アームの下の面の高さ
 */
export function bigsbyShaft(b, { left, right, y, z, r, wide, bar, pivot: [px, py], front, armZ, pins, framed, bright, metal, detail }) {
  const add = (geo, hex = bright) => b.add(geo, hex, { finish: 'metal' });
  const fine = detail > 2;
  const round = fine ? 24 : 12;
  const block = (shape, deep, at) => add(smoothExtrude(shape, { depth: deep, bevelEnabled: fine, bevelSize: 0.0008, bevelOffset: -0.0008, bevelThickness: 0.0008, bevelSegments: 2, curveSegments: fine ? 12 : 5 }).translate(0, 0, at));
  const disk = (radius, z0, z1, hex) => add(cylinder(radius, radius, z1 - z0, V(), round).rotateX(PI / 2).translate(px, py, (z0 + z1) / 2), hex);
  const soft = Math.min(0.0032, wide * 0.3); // 縁の丸み
  const edge = [0, 0.5, 1].map((t) => [Math.sin(t * PI / 2) * soft, (1 - Math.cos(t * PI / 2)) * soft]);
  const profile = [[0, -wide / 2], ...edge.map(([out, up]) => [r - soft + out, up - wide / 2]), ...edge.map(([out, up]) => [r - soft + out, wide / 2 - up]).reverse(), [0, wide / 2]].map((q) => new THREE.Vector2(...q));
  const outer = right + wide / 2 + 0.0045; // 軸の右の端。ここでばねの上の板とつながる
  if (!framed) for (const x of [left, right]) add(new THREE.LatheGeometry(profile, round).rotateZ(PI / 2).translate(x, y, z));
  b.hinge = { kind: 'bigsby', y, z, pin: [px, py] };
  b.moving('rock', () => add(rod(V(left - wide / 2 - 0.0022, y, z), V(outer, y, z), bar, fine ? 18 : 10), darker(metal, 0.08)));
  if (detail > 1) add(cylinder(r * 0.62, r * 0.62, 0.0008, V(), round).rotateZ(PI / 2).translate(left - wide / 2 - 0.0002, y, z), darker(metal, 0.4)); // 軸を止める輪
  if (framed) add(sphere(V(left - wide / 2 - 0.0006, y, z), 0.0032, 0.0058, 0.0058, round, fine ? 12 : 6), darker(metal, 0.12));
  if (detail > 1) for (const x of pins) b.moving('rock', () => add(rod(V(x, y - bar * 0.5, z + bar * 0.6), V(x, y - bar * 0.9, z + bar + 0.0032), 0.0009, 6), darker(metal, 0.35))); // 弦の玉を掛けるピン
  // ばねの受け
  const cup = z + 0.001;
  block(linkShape([right, y, Math.min(wide / 2, 0.0058)], [px, py, 0.0088]), cup - front - 0.0085, front + 0.0085);
  disk(0.0066, cup, cup + 0.0006, darker(metal, 0.45));
  b.moving('spring', () => {
    if (fine) for (let i = 0; i < 5; i++) add(new THREE.TorusGeometry(0.0062, 0.0011, 6, 18).translate(px, py, lerp(cup + 0.0012, armZ - 0.0062, i / 4)), darker(metal, 0.05));
    else disk(0.0062, cup, armZ - 0.005, darker(metal, 0.2));
    disk(0.003, cup, armZ, darker(metal, 0.3));
  });
  // ばねの上の板と、軸の端へ下りる板
  b.moving('rock', () => {
  block(linkShape([outer, y, 0.0045], [px, py, 0.0092]), 0.0048, armZ - 0.005);
  add(smoothExtrude(linkShape([y, z, bar + 0.0018], [y, armZ - 0.0048, 0.0045]), { depth: 0.0045, bevelEnabled: false, curveSegments: fine ? 10 : 4 }).rotateX(PI / 2).rotateZ(PI / 2).translate(outer - 0.00225, 0, 0)); // [y, z] の形を x の向きに厚くする
  });
}
/** 胴の下の側面にネジで留める板。蝶番から裏へ向かって、丸くとがった先まで細くなる。形は B6 の写真から起こした（mm。[横, 蝶番の軸からの距離]） */
export const SIDE_PLATE = { long: 0.047, thick: 0.0024, pin: 0.46 }; // pin = ストラップピンの位置（長さに対する割合）
/** x = 中央、z = 蝶番の軸の高さ、wallAt(x) = 側面の y */
export function bigsbySidePlate(b, { x, z, wallAt, bright, metal, detail }) {
  const { long, thick } = SIDE_PLATE;
  const m = long / 53; // 実物の長さは約 53mm
  const shape = new THREE.Shape().moveTo(-20.5 * m, 0).bezierCurveTo(-22 * m, -24 * m, -14 * m, -39 * m, -5 * m, -50 * m).bezierCurveTo(-2.4 * m, -53.8 * m, 2.4 * m, -53.8 * m, 5 * m, -50 * m)
    .bezierCurveTo(14 * m, -39 * m, 22 * m, -24 * m, 20.5 * m, 0).closePath();
  const soft = 0.0008;
  // 側面の丸みに沿わせる。法線も、その場所の傾きに合わせて回す
  const plate = finer(smoothExtrude(shape, { depth: thick - soft, bevelEnabled: true, bevelSize: soft, bevelOffset: -soft, bevelThickness: soft, bevelSegments: detail > 2 ? 3 : 1, curveSegments: detail > 2 ? 14 : 6 }), 0.009).rotateX(PI / 2);
  const { position, normal } = plate.attributes;
  for (let i = 0; i < position.count; i++) {
    const at = x + position.getX(i);
    const slope = (wallAt(at + 0.001) - wallAt(at - 0.001)) / 0.002;
    position.setXYZ(i, at, wallAt(at) + position.getY(i), z + position.getZ(i));
    const n = V(normal.getX(i) - slope * normal.getY(i), normal.getY(i), normal.getZ(i)).normalize();
    normal.setXYZ(i, n.x, n.y, n.z);
  }
  b.add(plate, bright, { finish: 'metal' });
  for (const [sx, down] of [[-11.5, 23], [11.5, 23], [0, 43]]) { // 左右と先のネジ
    const at = x + sx * m;
    const slope = Math.atan((wallAt(at + 0.001) - wallAt(at - 0.001)) / 0.002);
    const side = { ...b, add: (g, ...rest) => b.add(g.rotateX(PI / 2).rotateZ(slope).translate(at, wallAt(at) - thick, z - down * m), ...rest) };
    domeScrew(side, 0, 0, 0, 0.0026, darker(metal, 0.12), sx * 0.3, detail);
  }
}
/** アームの付け根の丸い頭 */
export function bigsbyCap(add, [px, py], z, metal) {
  const disk = (r, z0, z1, hex) => add(cylinder(r, r, z1 - z0, V(), 24).rotateX(PI / 2).translate(px, py, (z0 + z1) / 2), hex);
  disk(0.0098, z, z + 0.0052);
  disk(0.0102, z - 0.0004, z + 0.0004, darker(metal, 0.4));
  disk(0.0046, z + 0.0052, z + 0.0068, metal);
}
/**
 * ビグスビー。左右の丸い軸受けで軸を支え、右の軸受けからアームを出す。前には弦を押さえる軸がある。
 * long = false は胴に載る短い形、true は胴の端の蝶番まで板が伸びる形。文字は入れず、黒い地だけ描く。戻り値は弦を留める軸と、弦を押さえる軸の高さ
 */
export function bigsby(b, { long, bridge, low, front, metal, detail, step = 0.0105 }) {
  const bright = FaceParts.mix(metal, '#ffffff', 0.3); // ピックガードと重なる所が見分けられるように、少し明るくする
  const add = (geo, hex = bright) => b.add(geo, hex, { finish: 'metal' });
  const fine = detail > 2;
  const k = Math.min(1, Math.max(0.6, (bridge - low - 0.006) / (long ? 0.11 : 0.095))); // 胴の下の端が近い形は縦に詰める
  const Y = (dy) => bridge - dy * k; // dy = 駒から胴の端へ向かう距離
  const cast = (shape, deep, z, hex) => add(smoothExtrude(shape, { depth: deep, bevelEnabled: detail > 1, bevelSize: 0.0012, bevelOffset: -0.0012, bevelThickness: 0.0015, bevelSegments: 2, curveSegments: fine ? 14 : 5 }).translate(0, 0, z), hex);
  const slab = (pts, deep, z, hex) => cast(new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y))), deep, z, hex);
  const badge = (shape, z) => b.add(new THREE.ShapeGeometry(shape, fine ? 10 : 4).translate(0, 0, z), '#1b1b1f');
  const screw = (x, y, z) => { if (detail > 1) slotScrew(b, x, y, z, 0.0028, fastener(b, darker(metal, 0.15)), x * 40 + y * 90); };
  const [press, shaft] = [Y(0.034), Y(0.059)];
  const pivot = [0.062, Y(0.032)];
  const [W, wide, z] = [0.0505, 0.0095, front + BIGSBY_SHAFT_Z];
  bigsbyShaft(b, { framed: true, left: -W, right: W, y: shaft, z, r: 0.0108, wide, bar: 0.0062, pivot, front, armZ: front + 0.042, pins: Array.from({ length: 6 }, (_, i) => (i - 2.5) * step), bright, metal, detail });
  // 左右の枠: 横から見ると、弦を留める軸の高い山から、弦を押さえる軸の低い山、前のネジ留めの足へと波打つ
  const gap = press - shaft;
  const [mid, foot] = [shaft + gap * 0.54, press + 0.02 * k];
  const wave = new THREE.Shape().moveTo(shaft - 0.013, front + 0.004).bezierCurveTo(shaft - 0.0125, front + 0.015, shaft - 0.0115, z + 0.0108, shaft, z + 0.0108)
    .bezierCurveTo(shaft + gap * 0.36, z + 0.0108, shaft + gap * 0.3, front + 0.0175, mid, front + 0.0175).bezierCurveTo(press - gap * 0.2, front + 0.0175, press - gap * 0.28, front + 0.0268, press, front + 0.0268)
    .bezierCurveTo(press + 0.0075 * k, front + 0.0268, press + 0.006 * k, front + 0.0085, press + 0.0125 * k, front + 0.0085).lineTo(foot, front + 0.0085).lineTo(foot, front + 0.004).closePath();
  for (const s of [-1, 1]) {
    add(smoothExtrude(wave, { depth: wide - 0.003, bevelEnabled: true, bevelSize: 0.0014, bevelOffset: -0.0014, bevelThickness: 0.0015, bevelSegments: fine ? 3 : 1, curveSegments: fine ? 12 : 4 }).rotateX(PI / 2).rotateZ(PI / 2).translate(s * W - wide / 2 + 0.0015, 0, 0));
    add(box(0.0135, foot + 0.0012 - (shaft - 0.012), 0.003, V(s * W, (foot + 0.0012 + shaft - 0.012) / 2, front + 0.0035))); // 枠の下の平たい板
    screw(s * W, press + 0.0162 * k, front + 0.0087);
  }
  add(rod(V(-W, press, front + 0.0208), V(W, press, front + 0.0208), 0.0044, fine ? 18 : 10), darker(metal, 0.05)); // 弦を押さえる細い軸。弦はこの下を通る
  if (fine) for (let i = 0; i < 7; i++) add(cylinder(0.00635, 0.00635, 0.0006, V(), 18).rotateZ(PI / 2).translate((i - 3) * step, shaft, z), darker(metal, 0.4)); // 軸の筋
  if (long) { // 蝶番へ向かって細くなる板。軸の側の縁は U の字にくぼむ
    const hinge = low + 0.019;
    const deep = shaft - hinge;
    const dip = Math.min(0.021, deep * 0.34);
    const at = (t) => hinge + deep * t;
    cast(new THREE.Shape().moveTo(0.019, hinge).bezierCurveTo(0.026, at(0.42), 0.047, at(0.6), 0.0542, shaft - 0.001).lineTo(0.0445, shaft - 0.001)
      .bezierCurveTo(0.043, shaft - dip * 0.8, 0.026, shaft - dip, 0, shaft - dip).bezierCurveTo(-0.026, shaft - dip, -0.043, shaft - dip * 0.8, -0.0445, shaft - 0.001)
      .lineTo(-0.0542, shaft - 0.001).bezierCurveTo(-0.047, at(0.6), -0.026, at(0.42), -0.019, hinge).closePath(), 0.0055, front + 0.0045);
    const [top, bottom] = [shaft - dip - 0.0055, hinge + Math.min(0.009, deep * 0.16)];
    const tall = top - bottom;
    if (tall > 0.008) badge(new THREE.Shape().moveTo(0, bottom).bezierCurveTo(0.011, bottom, 0.0135, bottom + tall * 0.12, 0.016, bottom + tall * 0.42).bezierCurveTo(0.019, bottom + tall * 0.68, 0.032, top - 0.001, 0.0265, top).quadraticCurveTo(0, top - 0.0035, -0.0265, top)
      .bezierCurveTo(-0.032, top - 0.001, -0.019, bottom + tall * 0.68, -0.016, bottom + tall * 0.42).bezierCurveTo(-0.0135, bottom + tall * 0.12, -0.011, bottom, 0, bottom), front + 0.0118);
    // 蝶番: 板とつながる中ほどと、胴に留める側の両端
    const pin = (x0, x1, r, hex) => add(rod(V(x0, hinge - 0.002, front + 0.0075), V(x1, hinge - 0.002, front + 0.0075), r, fine ? 16 : 10), hex);
    pin(-0.0125, 0.0125, 0.0052);
    for (const s of [-1, 1]) pin(s * 0.0132, s * 0.0235, 0.0052);
    pin(-0.0245, 0.0245, 0.0026, darker(metal, 0.35));
    const foot = low + 0.002;
    cast(new THREE.Shape().moveTo(-0.0235, hinge - 0.003).lineTo(0.0235, hinge - 0.003).quadraticCurveTo(0.018, foot, 0.009, foot).lineTo(-0.009, foot).quadraticCurveTo(-0.018, foot, -0.0235, hinge - 0.003), 0.0025, front + 0.0025);
    for (const s of [-1, 1]) screw(s * 0.0125, (hinge + foot) / 2 - 0.001, front + 0.0068);
  } else { // 胴に載る馬蹄形の板
    const end = Y(0.097);
    const deep = shaft - end;
    cast(new THREE.Shape().moveTo(0.0542, shaft).bezierCurveTo(0.0635, shaft - deep * 0.45, 0.049, end, 0.026, end).lineTo(-0.026, end).bezierCurveTo(-0.049, end, -0.0635, shaft - deep * 0.45, -0.0542, shaft)
      .lineTo(-0.0445, shaft).bezierCurveTo(-0.041, shaft - deep * 0.34, -0.03, shaft - deep * 0.4, 0, shaft - deep * 0.4).bezierCurveTo(0.03, shaft - deep * 0.4, 0.041, shaft - deep * 0.34, 0.0445, shaft).closePath(), 0.0055, front + 0.0045);
    const [top, bottom] = [shaft - deep * 0.53, end + deep * 0.13];
    badge(new THREE.Shape().moveTo(-0.03, top).lineTo(0.03, top).bezierCurveTo(0.038, top, 0.035, bottom, 0.024, bottom).lineTo(-0.024, bottom).bezierCurveTo(-0.035, bottom, -0.038, top, -0.03, top), front + 0.0118);
    for (const s of [-1, 1]) screw(s * 0.0465, shaft - deep * 0.52, front + 0.0118);
  }
  // アーム: 丸い頭から、ネックの側へ反って伸びる平たい棒
  const [px, py] = pivot;
  const curve = new THREE.CatmullRomCurve3([[0, -0.004, 0.0088], [0.014, 0.012, 0.0072], [0.028, 0.034, 0.0055], [0.037, 0.062, 0.0048], [0.039, 0.09, 0.0052], [0.034, 0.112, 0.0062], [0.0315, 0.1195, 0.0052], [0.0305, 0.1228, 0.0008]].map((q) => V(...q))); // z は幅の半分
  const line = curve.getPoints(fine ? 28 : 10);
  const side = (s) => line.map(({ x, y, z: half }, i) => {
    const [from, to] = [line[Math.max(0, i - 1)], line[Math.min(line.length - 1, i + 1)]];
    const len = Math.hypot(to.x - from.x, to.y - from.y);
    return [px + x - s * half * (to.y - from.y) / len, py + y + s * half * (to.x - from.x) / len];
  });
  b.moving('arm', () => {
    slab([...side(-1), ...side(1).reverse()], 0.003, front + 0.0428);
    bigsbyCap(add, pivot, front + 0.0425, metal);
  });
  return [shaft, press];
}
/**
 * マエストロ（板バネの揺れる弦留め）。写真の形: ふたの帯から一度下りた板バネが、ネックの側へ反り上がり、上の平たい板の裏にぴったり重なる。
 * 板の後ろの縁はなだらかに一段折れて下がり、そこの溝に弦の玉が掛かる。板の高い弦の側はアームの柱まで伸びる。
 * ふたは箱形で竪琴の彫りが入り、両脇のネジで留まる。文字は入れない。戻り値は弦を掛ける段の高さ
 */
export function maestro(b, { bridge, low, front, metal, detail, step = 0.0105, arm: px = 0.059 }) { // arm = アームの軸の x
  const bright = FaceParts.mix(metal, '#ffffff', 0.3);
  const add = (geo, hex = bright) => b.add(geo, hex, { finish: 'metal' });
  const fine = detail > 2;
  const k = Math.min(1, (bridge - low) / 0.125); // 胴の下の端が近い形は縦に詰める
  const Y = (dy) => bridge - dy * MM * k; // dy = 駒から胴の端へ向かう距離（mm）
  const Z = (h) => front + h * MM;
  /** 横から見た線 [y, z] に厚みを付けた、幅 x0〜x1 の曲げた板 */
  const sheet = (line, thick, x0, x1, hex) => {
    const side = (s) => line.map(([y, z], i) => {
      const [[ay, az], [cy, cz]] = [line[Math.max(0, i - 1)], line[Math.min(line.length - 1, i + 1)]];
      const len = Math.hypot(cy - ay, cz - az);
      return new THREE.Vector2(y - s * thick / 2 * (cz - az) / len, z + s * thick / 2 * (cy - ay) / len);
    });
    add(smoothExtrude(new THREE.Shape([...side(1), ...side(-1).reverse()]), { depth: x1 - x0, bevelEnabled: false }).rotateX(PI / 2).rotateZ(PI / 2).translate(x0, 0, 0), hex);
  };
  const dark = darker(metal, 0.45);
  const [left, right] = [-0.039, 0.041];
  const py = Y(32); // アームの柱
  // 板バネ: ふたの帯の前で一番低く、ネックの側へ反り上がって、板の裏に重なる
  b.hinge = { kind: 'leaf', y: Y(57), z: Z(4), pin: [px, py] };
  b.moving('rock', () => sheet([[59.4, 7], [58.4, 5], [57, 4.1], [55, 3.9], [52.5, 4.4], [49.5, 5.7], [46.5, 7.7], [43.5, 9.8], [40.5, 11.5], [37.5, 12.5], [34, 12.9], [20.2, 12.9]].map(([d, h]) => [Y(d), Z(h)]), 0.0013, left + 0.0003, right - 0.0008));
  // 平たい板。前の角は丸く、高い弦の側は一段細くなって柱を囲む
  const [near, step1, far, out] = [Y(19.5), Y(23.5), Y(41), px + 0.0078];
  const plate = new THREE.Shape().moveTo(left, far).lineTo(left, near - 0.003).quadraticCurveTo(left, near, left + 0.003, near).lineTo(right - 0.0005, near).lineTo(right + 0.0035, step1)
    .lineTo(out - 0.007, step1).quadraticCurveTo(out, step1, out, py).quadraticCurveTo(out, far, out - 0.007, far).closePath();
  b.moving('rock', () => add(smoothExtrude(plate, { depth: 0.0013, bevelEnabled: fine, bevelSize: 0.0005, bevelOffset: -0.0005, bevelThickness: 0.0004, bevelSegments: 1, curveSegments: fine ? 6 : 3 }).translate(0, 0, Z(13.7))));
  // 板の後ろの縁。なだらかに折れて下がる。弦の溝の所で切れる
  const cuts = fine ? Array.from({ length: 6 }, (_, i) => (i - 2.5) * step) : [];
  const pieces = [left + 0.0004, ...cuts.flatMap((x) => [x - 0.0012, x + 0.0012]), right - 0.0004];
  const lip = [[40, 14.6], [41, 14.5], [41.9, 14], [42.8, 13.4], [43.8, 13.1], [46.2, 12.9], [47.3, 12.5], [48, 11.6], [48.2, 10.4]].map(([d, h]) => [Y(d), Z(h)]);
  b.moving('rock', () => { for (let i = 0; i < pieces.length; i += 2) sheet(lip, 0.0015, pieces[i], pieces[i + 1]); });
  for (const x of cuts) b.moving('rock', () => { // 弦の玉。段の後ろに掛かり、弦が巻き付いて見える
    add(cylinder(0.002, 0.002, 0.0034, V(), 12).rotateZ(PI / 2).translate(x, Y(47.4), Z(12)), BRASS);
    for (const d of [-0.0008, 0.0008]) add(new THREE.TorusGeometry(0.0022, 0.0004, 5, 12).rotateY(PI / 2).translate(x + d, Y(47.4), Z(12)), darker(metal, 0.05));
  });
  // ふたの前の帯。ゆるく上る平らな面の後ろに、2段の筋が付く
  const band = [[58.9, 6.3], [59.5, 7.9], [73, 9.9], [73.5, 9], [74.6, 9.2], [75.1, 8.1], [76.4, 8.2], [76.9, 7], [76.9, 1], [75, 1], [74, 6.4], [60, 5.8]].map(([d, h]) => new THREE.Vector2(Y(d), Z(h)));
  add(smoothExtrude(new THREE.Shape(band), { depth: right - left, bevelEnabled: false }).rotateX(PI / 2).rotateZ(PI / 2).translate(left, 0, 0));
  // ふた。胴の端へ細くなる箱で、縁で折れて側面へ回る
  const [lid, wideTop, wideEnd, end] = [Y(79), 0.0385, 0.031, low + 0.0012];
  add(box(wideTop * 2 - 0.004, 0.006, 0.005, V(0, lid + 0.0015, Z(2.8))), '#16161a'); // 帯とふたのすき間
  const cover = new THREE.Shape().moveTo(-wideTop, lid).lineTo(-wideEnd, end + 0.003).quadraticCurveTo(-wideEnd, end, -wideEnd + 0.003, end).lineTo(wideEnd - 0.003, end).quadraticCurveTo(wideEnd, end, wideEnd, end + 0.003).lineTo(wideTop, lid).closePath();
  add(smoothExtrude(cover, { depth: 0.0066, bevelEnabled: fine, bevelSize: 0.0012, bevelOffset: -0.0012, bevelThickness: 0.0012, bevelSegments: 3, curveSegments: 4 }).translate(0, 0, Z(0)));
  add(roundPlate(wideEnd * 2 - 0.001, 0.018, 0.0025, 0.0022, 0, 0, 0).rotateX(PI / 2).translate(0, low + 0.0008, Z(-3)));
  if (detail > 1) for (const s of [-1, 1]) for (const [y, wide] of [[lid - 0.003, wideTop], [end + 0.014, wideEnd + 0.0012]]) { // 両脇で留めるネジ
    add(rod(V(s * (wide - 0.001), y, Z(3)), V(s * (wide + 0.002), y, Z(3)), 0.0013, 8), dark);
    add(sphere(V(s * (wide + 0.002), y, Z(3)), 0.0016, 0.0022, 0.0022, 10, 6), metal);
  }
  if (fine) { // 竪琴と葉の彫り。lx・ly は絵の中の位置（-1〜1）
    const size = Math.min(0.021, (lid - end) * 0.36);
    const mid = lerp(lid, end, 0.45);
    const engrave = (points, thick = 0.0005) => points.slice(1).forEach(([x1, y1], i) => {
      const [x0, y0] = points[i];
      const len = Math.hypot(x1 - x0, y1 - y0) * size;
      b.add(new THREE.PlaneGeometry(thick, len + thick * 0.6).rotateZ(-Math.atan2(x1 - x0, y1 - y0)).translate((x0 + x1) / 2 * size, mid + (y0 + y1) / 2 * size, Z(8.0)), darker(metal, 0.42), { finish: 'metal' });
    });
    const bow = (points, steps = 9) => new THREE.CatmullRomCurve3(points.map(([x, y]) => V(x, y, 0))).getPoints(steps).map(({ x, y }) => [x, y]);
    const lines = (list, thick) => list.forEach((l) => engrave(l, thick));
    engrave(bow([[-0.5, 0.5], [-0.62, 0.52], [-0.68, 0.68], [-0.56, 0.86], [-0.38, 0.82], [-0.3, 0.62], [-0.3, 0.1], [-0.3, -0.35], [-0.12, -0.7], [0.18, -0.78], [0.42, -0.62], [0.44, -0.4], [0.3, -0.34], [0.24, -0.46]], 36)); // 渦から左の枠、底、右の小さな渦へ
    engrave(bow([[-0.5, 0.5], [-0.5, 0.62], [-0.42, 0.62], [-0.38, 0.5]], 8));
    engrave([[-0.38, 0.5], [-0.3, 0.42]]);
    lines([[[-0.3, 0.5], [0.62, 0.3]], [[-0.3, 0.4], [0.36, 0.25]]]); // 斜めの梁
    engrave(bow([[0.62, 0.3], [0.36, 0.05], [0.24, -0.2], [0.24, -0.46]], 10));
    engrave([[0.36, 0.25], [0.2, 0.0], [0.2, 0.28]]);
    for (let i = 0; i < 7; i++) { const x = -0.22 + i * 0.065; lines([[[x, 0.92 - i * 0.015], [x, 0.49 - i * 0.014]], [[x, 0.38 - i * 0.014], [x, -0.55]]]); } // 弦
    engrave([[-0.22, 0.92], [-0.155, 0.905]]); engrave([[-0.09, 0.89], [-0.025, 0.875]]); engrave([[0.04, 0.86], [0.105, 0.845]]);
    lines([[[-0.3, -0.42], [0.24, -0.42]], [[-0.26, -0.52], [0.22, -0.52]]]);
    lines([[[0.36, -0.7], [0.66, -0.92], [0.7, -0.86], [0.42, -0.64]], [[-0.2, -0.66], [-0.42, -0.98], [-0.36, -1.02], [-0.12, -0.7]]]); // 交わる棒の先
    const spray = (x, y, turn, flip) => { // 3枚の葉
      const put = (a, c) => [x + flip * (a * Math.cos(turn) - c * Math.sin(turn)), y + a * Math.sin(turn) + c * Math.cos(turn)];
      for (const [lean, len] of [[-0.75, 0.36], [0, 0.42], [0.75, 0.36]]) engrave(bow([[0, 0], [-0.07, 0.5], [0, 1], [0.07, 0.5], [0, 0]].map(([a, c]) => put(a * Math.cos(lean) - c * len * Math.sin(lean), a * Math.sin(lean) + c * len * Math.cos(lean))), 10));
      engrave([put(0, 0), put(0, -0.2)]);
    };
    spray(0.6, -0.2, -0.5, 1);
    spray(-0.52, -0.42, -0.9, -1);
  }
  // アーム: 柱の上から斜めに出て、弦と平行に伸び、先に反った平たい持ち手が付く
  const post = (r, z0, z1, hex) => add(cylinder(r, r, (z1 - z0) * MM, V(), fine ? 24 : 10).rotateX(PI / 2).translate(px, py, Z((z0 + z1) / 2)), hex);
  b.moving('arm', () => {
  post(0.0064, 15.4, 16.4, darker(metal, 0.12));
  post(0.0057, 16.4, 30);
  b.add(cylinder(0.0056, 0.0056, 0.0024, V(), fine ? 24 : 10).rotateX(PI / 2).translate(px, py, Z(31.2)), '#f4f2ee'); // 白い座金
  add(sphere(V(px, py, Z(32.2)), 0.004, 0.004, 0.003, fine ? 16 : 8, fine ? 8 : 4), metal);
  if (fine) for (const turn of [0.4, 0.4 + PI / 2]) add(box(0.0036, 0.0008, 0.0006).rotateZ(turn).translate(px, py, Z(35.1)), dark);
  const arm = [[0, 0, 26], [9, 31, 30], [9, 92, 39]].map(([x, y, z]) => V(px + x * MM, py + y * MM, Z(z)));
  const knee = (to, far) => arm[1].clone().add(to.clone().sub(arm[1]).normalize().multiplyScalar(far));
  const [a, c] = [knee(arm[0], 0.012), knee(arm[2], 0.012)];
  const pipe = (curve, steps) => add(new THREE.TubeGeometry(curve, steps, 0.0025, fine ? 10 : 6, false), metal);
  pipe(new THREE.LineCurve3(arm[0], a), 1);
  pipe(new THREE.QuadraticBezierCurve3(a, arm[1], c), fine ? 6 : 2);
  pipe(new THREE.LineCurve3(c, arm[2]), 1);
  // 持ち手: [付け根からの距離, 左の縁, 右の縁, 高さ, 厚み]（mm）。先は細く、上へ反る
  const grip = [[-4, -3.5, 3.5, 0, 4.6], [-2, -6.6, 6.6, 0, 6], [3, -7.4, 7.4, 0.8, 6.4], [38, -7.2, 7.2, 6.5, 6], [56, -5.9, 7, 8.6, 5.4], [70, -3.8, 6.4, 8.8, 4.6], [76, -2.2, 5.4, 8.6, 3.8], [78, 0, 3.4, 8.4, 2.4]];
  const around = fine ? 14 : 6;
  const position = grip.flatMap(([d, l, w, h, thick]) => Array.from({ length: around }, (_, i) => {
    const t = i / around * PI * 2;
    const soft = (v) => Math.sign(v) * Math.abs(v) ** 0.6; // 角の丸い平たい断面
    return [arm[2].x + ((l + w) / 2 + soft(Math.cos(t)) * (w - l) / 2) * MM, arm[2].y + d * MM, arm[2].z + (h + soft(Math.sin(t)) * thick / 2) * MM];
  }).flat());
  const index = [];
  for (let s = 0; s < grip.length - 1; s++) for (let i = 0; i < around; i++) {
    const [q, w] = [s * around + i, s * around + (i + 1) % around];
    index.push(q, w, w + around, q, w + around, q + around);
  }
  for (let i = 1; i < around - 1; i++) index.push(0, i + 1, i, (grip.length - 1) * around, (grip.length - 1) * around + i, (grip.length - 1) * around + i + 1);
  const handle = new THREE.BufferGeometry();
  handle.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  handle.setIndex(index.map((v, i) => index[i - i % 3 + [0, 2, 1][i % 3]]));
  handle.computeVertexNormals();
  b.add(handle, '#f3ecd6');
  });
  return Y(43.5);
}
