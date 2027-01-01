/* 楽器の3D: アームの付く弦留め（ビグスビー・マエストロ・ムスタング）。組み立ては guitar_build.js */
import * as THREE from './toon/vendor/three.module.js';
import { FaceParts, PI, V, sphere, rod, darker, cylinder, lerp, box, mixColor } from './face_shapes.js';
import { roundPlate, finer, smoothExtrude, smoothNormals } from './guitar_geometry.js';
import { DARK } from './guitar_paint.js';
import { MM } from './guitar_rules.js';
import { bridgeTools, ballColor, ballEnd, slotScrew, domeScrew, fastener, heldScrew } from './guitar_screws.js';
import { curveShape } from './guitar_shapes.js';

/*
 * ----- ムスタング・リッケンバッカー・HLX-500 だけの部品 -----
 * u = 絵の単位の長さ。高さは胴の面（front）から測る
 */
/** ムスタングの揺れる弦留め。大きい板に駒の柱と、弦を巻く丸い棒が載る */
export function mustangVibrato(b, c, { u, front, metal, detail, step, count, hw }) {
  const t = bridgeTools(b, metal);
  const end = -c.tailEnd * u;
  const bright = mixColor(metal, '#ffffff', 0.25);
  t.add(smoothExtrude(curveShape(c.vibrato, c.scale), { depth: 0.002, bevelEnabled: true, bevelSize: 0.0006, bevelThickness: 0.0006, bevelOffset: -0.0006, bevelSegments: 2, curveSegments: detail > 2 ? 10 : 4 }).translate(0, 0, front));
  // 弦を通して留める太い棒。板の上に2本のねじの柱で浮き、弦は下をくぐって裏の穴から入り、玉はネック側の面の穴に掛かる（実物の写真）
  const long = step * (count - 1) / 2 + 0.024;
  const { y: mid, z, r } = mustangBar(end, front);
  const profile = [[0, -long], [r * 0.55, -long + 0.0006], [r * 0.8, -long + 0.003], [r, -long + 0.009], [r, long - 0.009], [r * 0.8, long - 0.003], [r * 0.55, long - 0.0006], [0, long]];
  b.hinge = { kind: 'bar', y: end - 0.004, z: front + 0.004 };
  b.moving('rock', () => t.add(new THREE.LatheGeometry(profile.map(([w, h]) => new THREE.Vector2(w, h)), detail > 2 ? 22 : 10).rotateZ(PI / 2).translate(0, mid, z)));
  for (const side of [-1, 1]) {
    const x = side * (long - 0.0075);
    t.stud(0.0026, x, mid, front - 0.001, z - r * 0.8, t.dim(0.2));
    for (let h = front + 0.0028; h < z - r; h += 0.0009) t.add(new THREE.TorusGeometry(0.0028, 0.0003, 4, 12).translate(x, mid, h), t.dim(0.35)); // ねじ山
    b.moving('rock', () => t.dot(0.0012, x, mid, z + r + 0.0001, DARK)); // 上の面の小さな穴
  }
  // アームは棒の端に差す
  b.moving('rock', () => t.stud(0.0042, (c.whammyX || 43) * u, mid, z + r * 0.6, z + r + 0.0012, metal));
  for (let i = 0; i < count; i++) b.moving('rock', () => {
    const x = (i - (count - 1) / 2) * step;
    for (const way of [-1, 1]) b.add(new THREE.CircleGeometry(way > 0 ? 0.0011 : 0.0013, 12).rotateX(-way * PI / 2).translate(x, mid + way * (r + 0.00005), z), DARK);
    if (hw) for (const [g, hex, finish] of ballEnd(0.001, ballColor(i, count))) b.add(g.translate(x, mid + r + 0.00167, z), hex, { finish }); // 弦の端の玉
  });
}
/** ムスタングの棒の中心 [y, z] と半径 */
const mustangBar = (end, front) => ({ y: end - 0.004, z: front + 0.013, r: 0.0062 });
/** 駒から来て棒の下をくぐり、裏の穴へ入る弦の道 [y, front からの高さ, true] */
export function mustangWrap(end) {
  const { y, z, r } = mustangBar(end, 0);
  return [300, 270, 240, 210, 180].map((deg) => [y + (r + 0.0004) * Math.cos(deg * PI / 180), z + (r + 0.0004) * Math.sin(deg * PI / 180), true]);
}
/** ジャズマスター・ジャガーの弦留めの板にあける、弦を掛ける金具の穴 [左, 下, 右, 上]。half = 金具の幅の半分 */
export const tailSlot = (end, half, u) => [-half - 1.6 * u, end - 4 * u, half + 1.6 * u, end + 5 * u];
/**
 * ジャズマスター・ジャガーの弦留めの、板の上の部品（オールパーツ SB-0211 とハロンの同型の写真）。
 * 弦を掛ける金具は、板の穴から立つ壁の上を後ろへ丸く折った1枚の金属。壁の6つの穴に弦を通し、玉を壁の後ろで止める。
 * 金具は板の下で折れて、アームの受けのある所までネックの側へ伸びる1枚の板。折れ目を、板の裏に留めた刃が支える（フェンダーの特許 US2972923）。
 * アームを動かすと、金具・弦の玉・受けが、刃を支点に一緒に傾く。刃の深さは写真からの推測
 * top = 板の上の面、end = 壁のネック側の面、button・collar = 止めるボタンとアームの受けの [x, y]。返す値は、弦を通す穴の板からの高さ
 */
export function offsetTail(b, { top, end, half, u, metal, step, count, button, collar }) {
  const t = bridgeTools(b, metal);
  const [high, bend, thick, hole] = [0.0102, 0.0027, 0.0014, 0.0049];
  const [x0, y0, x1, y1] = tailSlot(end, half, u);
  b.add(new THREE.PlaneGeometry(x1 - x0, y1 - y0).translate((x0 + x1) / 2, (y0 + y1) / 2, top - 0.0028), '#141417', { finish: 'matte' }); // 穴の奥
  // 断面 [壁の面から後ろへ, 板からの高さ]。折り返しの先は中央ほど後ろへ張り出し、両端は丸い
  const lines = Array.from({ length: 25 }, (_, i) => {
    const q = Math.sin((i / 24 - 0.5) * PI); // 端ほど細かく
    const deep = 9 * u + 4.5 * u * (1 - q * q) - 2.2 * u * Math.max(0, (Math.abs(q) - 0.96) / 0.04) ** 2;
    const arc = (r) => Array.from({ length: 6 }, (_, k) => [bend - r * Math.cos(k / 5 * PI / 2), high - bend + r * Math.sin(k / 5 * PI / 2)]);
    return [[0, -0.0026], ...arc(bend), [deep - 0.0005, high - 0.0004], [deep, high - 0.0009], [deep - 0.0004, high - thick - 0.0002], ...arc(bend - thick).reverse(), [thick, -0.0026]].map(([back, z]) => [q * half, end - back, top + z]);
  });
  const list = [];
  const n = lines[0].length;
  for (let i = 0; i < 24; i++) for (let k = 0; k + 1 < n; k++) {
    const [p, q, r, s] = [lines[i][k], lines[i + 1][k], lines[i + 1][k + 1], lines[i][k + 1]];
    list.push(...p, ...q, ...r, ...p, ...r, ...s);
  }
  for (const [line, turn] of [[lines[0], 1], [lines.at(-1), -1]]) for (let k = 0; k + 1 < n / 2; k++) { // 両端の切り口
    const [p, q, r, s] = [line[k], line[k + 1], line[n - 2 - k], line[n - 1 - k]];
    list.push(...(turn > 0 ? [...p, ...q, ...r, ...p, ...r, ...s] : [...p, ...r, ...q, ...p, ...s, ...r]));
  }
  const sheet = new THREE.BufferGeometry();
  sheet.setAttribute('position', new THREE.Float32BufferAttribute(list, 3));
  sheet.computeVertexNormals();
  b.hinge = { kind: 'plate', y: end, z: top - 0.004, anchor: [end, top + hole] };
  b.moving('rock', () => t.add(smoothNormals(sheet)));
  for (let i = 0; i < count; i++) b.moving('rock', () => {
    const x = (i - (count - 1) / 2) * step;
    b.add(new THREE.CircleGeometry(0.0009, 12).rotateX(-PI / 2).translate(x, end + 0.0001, top + hole), DARK);
    for (const [g, hex, finish] of ballEnd(0.001, ballColor(i, count))) b.add(g.translate(x, end - thick - 0.00167, top + hole), hex, { finish }); // 下端が弦の穴（半径 0.9mm）の縁で止まる
  });
  const turned = ([x, y], line, hex = metal) => t.add(new THREE.LatheGeometry(line.map(([r, z]) => new THREE.Vector2(r, z)), 28).rotateX(PI / 2).translate(x, y, top), hex);
  // 揺れを止めるボタンと、横へずらすための細い穴
  t.stud(0.0024, button[0] + 0.0036, button[1] - 0.0046, top, top + 0.0002, DARK, 16);
  turned(button, [[0.0044, 0], [0.0044, 0.0009], [0.0054, 0.0013], [0.0056, 0.0018], [0.0056, 0.0032], [0.0051, 0.0038], [0, 0.0039]]);
  // アームの受け。板の丸い穴から立つ筒。引き上げても、穴との間があかない長さにする
  t.stud(0.0068, ...collar, top, top + 0.0002, DARK, 28);
  b.moving('rock', () => {
    turned(collar, [[0.0043, -0.003], [0.0043, 0], [0.0058, 0], [0.0058, 0.001], [0.0052, 0.0016], [0.0043, 0.0018], [0.0043, 0.0122], [0.0039, 0.0126], [0.0031, 0.0126], [0.0031, 0.011]]);
    t.dot(0.0031, ...collar, top + 0.0112, DARK);
  });
  return hole;
}
// アームの角の点 [受けから高い弦の側, ネックの側, 表の面からの高さ]（mm）。写真の形: ほぼ直角に立ち上がり、カクッと折れて伸び、途中でほぼ水平のまま低い弦の側へ15度折れて、先は弦と平行になる
export const ARM_PATH = [[0, 0, 9], [0, 1.5, 27], [23.8, 90.4, 37], [23.8, 145, 40]];
export const ARM_PATH_PLATE = [[0, 0, 4], [0, 1.5, 43], [27.5, 104, 46], [27.5, 167, 48]]; // 後ろの弦留めの板に差すアーム（ジャズマスター）。弦の横を抜けて、高い所で折れる
const ARM_BENDS = [7, 9]; // その間の角の丸み（mm）
/** 角の丸い棒のアーム。真っすぐな所は1区切りで描き、面を増やさない。tip は先にかぶせる、中ほどの太い持ち手の色 */
export function drawBentArm(b, points, metal, tip, detail) {
  const fine = detail > 1;
  const tone = mixColor(metal, '#000000', 0.18); // 丸い棒は照明の帯を拾って白く見えるので、板の金具より暗い色にする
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
/** アームの回る軸の傾き。上の端が胴の端の側へ倒れているので、アームは向きによって高さが変わる（写真から読んだ推測） */
export const BIGSBY_TILT = 7 * PI / 180;
/** 弦を留める棒の半径。両端の弦の間隔の 0.18 倍ほどの太さ（写真を測った比） */
export const BIGSBY_BAR = 0.0046;
const HEAD_R = 0.0114; // アームの付け根の丸い頭
/** 2つの円 [x, y, 半径] を包む、丸みのある形 */
function linkShape([x1, y1, r1], [x2, y2, r2]) {
  const turn = Math.atan2(y2 - y1, x2 - x1);
  const open = Math.acos((r1 - r2) / Math.hypot(x2 - x1, y2 - y1));
  return new THREE.Shape().absarc(x1, y1, r1, turn + open, turn - open + PI * 2).absarc(x2, y2, r2, turn - open, turn + open).closePath();
}
/** [外へ, 上へ] の線を z の軸のまわりに回した形 */
const turned = (line, x, y, sides) => new THREE.LatheGeometry(line.map((q) => new THREE.Vector2(...q)), sides).rotateX(PI / 2).translate(x, y, 0);
/** 縁を soft だけ丸めた円柱の、横から見た線。open = 下の面を作らない */
const drum = (r, z0, z1, soft, open) => [...(open ? [] : [[0, z0]]), [r, z0], ...[0, 0.33, 0.67, 1].map((t) => [r - soft * (1 - Math.cos(t * PI / 2)), z1 - soft * (1 - Math.sin(t * PI / 2))]), [0, z1]];
/** 押し出して縁を丸めた塊。横の面は滑らかに光らせる */
const cast = (shape, z0, z1, soft, curves) => smoothExtrude(shape, { depth: z1 - z0 - soft * 2, bevelEnabled: true, bevelSize: soft, bevelOffset: -soft, bevelThickness: soft, bevelSegments: soft > 0.0015 ? 3 : 2, curveSegments: curves }).translate(0, 0, z0 + soft);
/** 角ばった線の形の角を丸める。ゆるい角は辺の半分まで使ってなめらかな曲線にし、とがった角は r だけ丸める */
export function softened(shape, r) {
  const pts = shape.getPoints(6).filter((v, i, all) => i === 0 || v.distanceTo(all[i - 1]) > 1e-6);
  if (pts[0].distanceTo(pts.at(-1)) < 1e-6) pts.pop();
  const out = new THREE.Shape();
  pts.forEach((v, i) => {
    const [from, to] = [pts[(i + pts.length - 1) % pts.length], pts[(i + 1) % pts.length]];
    const [a, c] = [from.clone().sub(v), to.clone().sub(v)];
    const gentle = a.angleTo(c) > PI * 0.72;
    const near = (d) => v.clone().add(d.clone().setLength(Math.min(gentle ? Infinity : r, d.length() / 2)));
    const [start, stop] = [near(a), near(c)];
    if (i) out.lineTo(start.x, start.y); else out.moveTo(start.x, start.y);
    out.quadraticCurveTo(v.x, v.y, stop.x, stop.y);
  });
  return out.closePath();
}
/**
 * ビグスビーの動かない所: 左右の軸受けと、ばねの受け。写真の形: 軸受けは縁だけ丸い筒で、両側に暗い輪がのぞく。右の軸受けから前へ、ばねの受けが伸びる
 * framed = 軸受けは呼ぶ側が描く。left・right = 軸受けの中心の x、y・z = 棒の位置、r・wide = 軸受けの半径と幅、pivot = アームの軸の [x, y]、cup = ばねの受けの上の面
 */
export function bigsbyFrame(b, { left, right, y, z, r, wide, pivot: [px, py], front, cup, framed, foot, bright, metal, detail }) {
  const add = (geo, hex = bright) => b.add(geo, hex, { finish: 'metal' });
  const fine = detail > 2;
  const round = fine ? 24 : 12;
  const soft = 0.0021;
  const across = (line, x, dir) => new THREE.LatheGeometry(line.map((q) => new THREE.Vector2(...q)), round).rotateZ(-dir * PI / 2).translate(x, y, z); // 線の「上」を dir の向きの x にする
  const rim = (fine ? [0, 0.25, 0.5, 0.75, 1] : [0, 0.5, 1]).map((t) => [r - soft * (1 - Math.sin(t * PI / 2)), soft * (1 - Math.cos(t * PI / 2)) - wide / 2]);
  if (!framed) for (const x of [left, right]) {
    add(across([[0, -wide / 2], ...rim, ...rim.map(([out, up]) => [out, -up]).reverse(), [0, wide / 2]], x, 1));
    if (foot) { // 軸受けから、後ろの板へ流れる首
      const [w, back, dir2] = [wide * 0.62, y - r * 1.55, Math.sign(x)]; // 板の幅に合わせて少し内側へ
      const neck = new THREE.Shape().moveTo(y, foot).lineTo(y, z).lineTo(y - r * 0.72, z - r * 0.5).quadraticCurveTo(y - r * 0.95, foot + 0.0035, back, foot + 0.001).lineTo(back, foot).closePath();
      add(cast(neck, -w / 2, w / 2, 0.002, fine ? 8 : 3).rotateX(PI / 2).rotateZ(PI / 2).translate(x - dir2 * 0.0018, 0, 0));
    }
  }
  if (detail > 1) for (const [x, dir] of framed ? [] : [[left - wide / 2, -1], [left + wide / 2, 1], [right - wide / 2, -1]]) { // 軸のまわりの暗い輪
    add(across([[r * 0.6, 0.0001], [r * 0.6, 0.0005], [r * 0.44, 0.0005]], x, dir), darker(metal, 0.62));
  }
  if (!framed) add(across([[r * 0.42, 0], [r * 0.42, 0.0012], ...[1, 2, 3, 4, 5, 6].map((i) => { const a = i / 6 * PI / 2; return [r * 0.42 * Math.cos(a), 0.0012 + 0.0034 * Math.sin(a)]; })], left - wide / 2, -1), darker(metal, 0.1)); // 軸の丸い端
  else add(sphere(V(left - wide / 2 - 0.0006, y, z), 0.0032, 0.0058, 0.0058, round, fine ? 12 : 6), darker(metal, 0.12));
  add(cast(linkShape([right, y, Math.min(wide / 2, 0.0058)], [px, py, HEAD_R * 0.8]), front, cup - 0.003, 0.0018, fine ? 10 : 5));
  add(turned(drum(HEAD_R, Math.max(front, cup - 0.0068), cup, 0.0024, true), px, py, round)); // ばねの受け
}
/**
 * アームが回りすぎないように止める出っ張りの、頭のまわりの角度（度）ごとの断面（ユーザーの実物の写真から）。
 * 腕の右の縁から1本につながって頭の右を回り、アームの手前で立ち上がる。上の面は右が広く左へ細くなって消え、外側は斜めに落ちる。
 * [角度, 上の面の内側, 上の面の外側, 上の面の高さ, 外の縁, 外の縁の高さ]。横は頭の半径を 1、高さはアームの下の面からの mm
 */
const BIGSBY_CLAW = [
  [-80, 0.9, 0.95, -1.2, 1, -3.5], [-20, 0.95, 1.02, -1.2, 1.14, -3.5], [20, 1, 1.1, -1.2, 1.28, -3.5], [50, 1.05, 1.22, -1.2, 1.5, -3.5], [68.5, 1.1, 1.4, -1, 1.72, -3.3],
  [74, 1.36, 1.72, 5, 1.9, 1], [81, 1.34, 1.76, 5.2, 1.93, 0], [95, 1.29, 1.52, 5.2, 1.78, -1.5], [108, 1.25, 1.34, 5, 1.65, -2.5], [118, 1.22, 1.25, 4.6, 1.55, -3],
  [128, 1.17, 1.2, 3.2, 1.46, -3.5], [140, 1.1, 1.13, 0.5, 1.34, -4], [155, 1, 1.03, -2, 1.1, -4.5],
];
/** 角度を細かく分けて、値をなめらかにつないだ断面の並び。step が大きいほど粗い */
function clawForm(step) {
  const angles = [];
  for (let a = -80; a < 155;) { angles.push(a); a += (a < 44 ? 12 : a >= 64 && a < 76 ? 1.5 : 5) * step; }
  let rows = [...angles, 155].map((a) => {
    const i = Math.max(1, BIGSBY_CLAW.findIndex(([to]) => to >= a));
    const [p, q] = [BIGSBY_CLAW[i - 1], BIGSBY_CLAW[i]];
    return p.map((v, k) => lerp(v, q[k], (a - p[0]) / (q[0] - p[0])));
  });
  for (let n = 0; n < 2; n++) rows = rows.map((row, i) => (i && i < rows.length - 1 ? row.map((v, k) => (k ? (rows[i - 1][k] + v * 2 + rows[i + 1][k]) / 4 : v)) : row));
  return rows;
}
/** 出っ張りの面。原点 = アームの軸、高さ 0 = アームの下の面 */
function clawBody(rows) {
  const rings = rows.map(([angle, r0, r1, top, r2, low]) => {
    const path = [[0.96, -1.4], [r0, top], [r1, top], [r2, low], [r2 - 0.04, -7.6]].map(([r, up]) => [r * HEAD_R, up / 1000]);
    const line = [path[0]];
    for (let i = 1; i < path.length - 1; i++) { // 角を丸める
      const near = (q) => { const long = Math.hypot(q[0] - path[i][0], q[1] - path[i][1]); const t = Math.min(0.45, 0.0011 / (long || 1)); return [lerp(path[i][0], q[0], t), lerp(path[i][1], q[1], t)]; };
      const [from, to] = [near(path[i - 1]), near(path[i + 1])];
      line.push(from, [0, 1].map((k) => (from[k] + to[k] + path[i][k] * 2) / 4), to);
    }
    const [c, s] = [Math.cos(angle * PI / 180), Math.sin(angle * PI / 180)];
    return [...line, path[path.length - 1]].map(([r, up]) => [r * c, r * s, up]);
  });
  const [n, index] = [rings[0].length, []];
  for (let i = 0; i + 1 < rings.length; i++) for (let k = 0; k + 1 < n; k++) {
    const [a, c] = [i * n + k, (i + 1) * n + k];
    index.push(a, c, a + 1, c, c + 1, a + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(rings.flat(2), 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}
/** アームと同じ高さで切った、出っ張りの輪郭。ここにアームの縁が当たって止まる */
function clawStop(rows) {
  const level = 1.8;
  const cut = rows.filter(([, , , top]) => top > level).map(([angle, r0, r1, top, r2, low]) => [angle * PI / 180, lerp(0.96, r0, (level + 1.4) / (top + 1.4)), lerp(r1, r2, (top - level) / (top - low))]);
  const at = (k) => cut.map((row) => [Math.cos(row[0]) * row[k] * HEAD_R, Math.sin(row[0]) * row[k] * HEAD_R]);
  return [...at(1), ...at(2).reverse()];
}
/**
 * アームが、頭の前の出っ張り（爪）の両側に当たるまで回せる範囲 [後ろへ, 弦の側へ]（rad。描いた形が 0、弦の側が正）。
 * arm・claw = 上から見た輪郭の点、[px, py] = アームの軸。軸から同じ遠さで、それぞれが占める角度を比べる。描いた形で既に触れていれば、弦の側は 0
 */
export function stopsOf(arm, claw, [px, py]) {
  const polar = (list) => list.map(({ x, y }) => [Math.hypot(x - px, y - py), Math.atan2(y - py, x - px)]);
  const turn = (a) => Math.atan2(Math.sin(a), Math.cos(a));
  /** 遠さ r で輪郭が占める角度の [端, 端] */
  const cover = (list, r) => {
    const cuts = list.flatMap((p, i) => { const q = list[(i + 1) % list.length]; return (p[0] - r) * (q[0] - r) < 0 ? [p[1] + turn(q[1] - p[1]) * (r - p[0]) / (q[0] - p[0])] : []; });
    const from = cuts.map((a) => turn(a - cuts[0]));
    return cuts.length ? [cuts[0] + Math.min(...from), cuts[0] + Math.max(...from)] : null;
  };
  const [bar, stop] = [polar(arm), polar(claw)], reach = stop.map(([r]) => r), [near, far] = [Math.min(...reach), Math.max(...reach)];
  let [back, front] = [-2 * PI, PI];
  for (let i = 1; i < 16; i++) {
    const r = lerp(near, far, i / 16), [a, c] = [cover(bar, r), cover(stop, r)];
    if (!a || !c) continue;
    const middle = turn((c[0] + c[1] - a[0] - a[1]) / 2), wide = (a[1] - a[0] + c[1] - c[0]) / 2; // 真ん中どうしの差と、触れるときの差
    front = Math.min(front, middle - wide);
    back = Math.max(back, middle + wide - 2 * PI);
  }
  return [Math.min(0, back), Math.max(0, front)];
}
/**
 * ビグスビーの、アームと一緒に回る所。ばね、弦の玉と棒、棒の端からばねの上へ回る腕、丸い頭、アームの順に続けて描く。
 * アームの軸は胴の面に垂直ではなく、BIGSBY_TILT だけ胴の端の側へ倒れている。傾ける中心は [pivot, armZ]
 * strings = 弦の x（太い弦から）、armZ = アームの下の面の高さ、path = アームの中心の線 [pivot からの x, y, 幅の半分]
 */
export function bigsbyRocker(b, { left, right, y, z, wide, bar = BIGSBY_BAR, pivot: [px, py], cup, armZ, strings, path, grip = 0, bright, metal, detail }) { // grip = 先から黒いゴムをかぶせる割合
  const fine = detail > 2;
  const round = fine ? 24 : 12;
  const add = (geo, hex = bright) => b.add(geo, hex, { finish: 'metal' });
  const lean = (geo) => geo.translate(-px, -py, -armZ).rotateX(BIGSBY_TILT).translate(px, py, armZ);
  const seat = armZ - 0.0082; // ばねの上の皿の下の面
  b.hinge = { kind: 'bigsby', y, z, pin: [px, py, armZ], tilt: BIGSBY_TILT };
  // ばね
  const [turns, coil, wire] = [5, 0.0083, 0.0012];
  const bottom = V(0, 0, cup + wire * 0.6 - armZ).applyAxisAngle(V(1, 0, 0), -BIGSBY_TILT); // 受けは傾かないので、下の端だけ受けにそろえる
  const spring = new THREE.CatmullRomCurve3(Array.from({ length: turns * 8 + 1 }, (_, i) => {
    const t = i / (turns * 8);
    const flat = Math.min(1, Math.max(0, (t * turns - 0.6) / (turns - 1.2))); // 両端の1巻きは寝かせる
    return V(px + coil * Math.cos(t * turns * PI * 2), py + coil * Math.sin(t * turns * PI * 2) + lerp(bottom.y, 0, t) * 0.3, lerp(cup + wire * 0.6, seat - wire * 0.6, flat));
  }));
  b.moving('spring', () => {
  if (detail > 1) add(lean(new THREE.TubeGeometry(spring, turns * (fine ? 16 : 10), wire, fine ? 5 : 4)), darker(metal, 0.03));
  else add(lean(cylinder(coil, coil, seat - cup, V(), 8).rotateX(PI / 2).translate(px, py, (seat + cup) / 2)), darker(metal, 0.2));
  });
  // 弦を留める棒と、弦の端の玉
  const outer = right + wide / 2 + 0.0012; // 腕の内側の面。軸受けとの間はわずかに空く
  const arm = 0.0124; // 腕の幅
  const claw = clawForm(fine ? 1 : 3); // アームが回りすぎないように止める出っ張り
  b.moving('rock', () => {
  add(rod(V(left, y, z), V(outer + 0.002, y, z), bar, fine ? 24 : 10), darker(metal, 0.06));
  if (detail > 1) strings.forEach((x, i) => {
    add(rod(V(x, y + bar * 0.8, z - bar * 0.3), V(x, y + bar + 0.0034, z - bar * 0.1), 0.0008, 6), darker(metal, 0.3)); // 玉を掛けるピン
    b.add(new THREE.TorusGeometry(0.0014, 0.00075, fine ? 5 : 4, fine ? 10 : 6).rotateX(PI / 2 - 0.25).translate(x, y + bar + 0.0016, z - bar * 0.15), ballColor(i, strings.length), { finish: 'metal' });
  });
  // 腕: 棒の端から立ち上がって、ばねの上の皿へつながる
  const link = linkShape([outer + arm / 2, y - 0.0052, arm / 2 - 0.0002], [px, py, HEAD_R * 0.86]);
  const side = new THREE.Shape().moveTo(y - 0.0088, seat + 0.0015).lineTo(y - 0.0082, z - bar + 0.001).quadraticCurveTo(y - 0.0055, z - bar - 0.003, y, z - bar - 0.0026).quadraticCurveTo(y + bar + 0.002, z - bar, y + bar + 0.0022, z).lineTo(y + bar + 0.0036, seat + 0.0015).closePath();
  add(cast(side, 0, arm - 0.0016, 0.0022, fine ? 6 : 3).rotateX(PI / 2).rotateZ(PI / 2).translate(outer + 0.0008, 0, 0));
  add(lean(cast(link, seat + 0.0008, armZ - 0.0008, 0.0024, fine ? 12 : 5)));
  add(lean(turned(drum(HEAD_R + 0.0008, seat, armZ - 0.0003, 0.0018, true), px, py, round)));
  add(lean(clawBody(claw).translate(px, py, armZ)));
  });
  // アーム: 頭の丸から滑らかに細くなり、先へ向かって少し反り上がる
  const line = new THREE.CatmullRomCurve3([V(0, 0, path[0][2]), ...path.map((q) => V(...q))]).getSpacedPoints(fine ? 40 : 14);
  const left2 = [], right2 = [];
  let far = 0;
  const half = (d, w) => { // 頭の円とアームの幅を、付け根でなめらかにつなぐ
    const head = Math.sqrt(Math.max(0, HEAD_R ** 2 - d * d));
    return (head + w + Math.sqrt((head - w) ** 2 + (d < HEAD_R * 2 ? 0.0022 ** 2 : 0))) / 2;
  };
  line.forEach((v, i) => {
    const [from, to] = [line[Math.max(0, i - 1)], line[Math.min(line.length - 1, i + 1)]];
    if (i) far += Math.hypot(v.x - line[i - 1].x, v.y - line[i - 1].y);
    const len = Math.hypot(to.x - from.x, to.y - from.y);
    const w = half(far, v.z);
    left2.push([v.x - w * (to.y - from.y) / len, v.y + w * (to.x - from.x) / len]);
    right2.push([v.x + w * (to.y - from.y) / len, v.y - w * (to.x - from.x) / len]);
  });
  const way = Math.atan2(line[1].y - line[0].y, line[1].x - line[0].x);
  // 右の縁は、くびれずに頭の丸からまっすぐ離れる。左の縁だけがくびれて、出っ張りの角を受ける
  const out = right2.findIndex(([x, y2]) => Math.hypot(x, y2) > HEAD_R * 2.5);
  const [ox, oy] = right2[out];
  const touch = Math.atan2(oy, ox) - Math.acos(HEAD_R / Math.hypot(ox, oy)); // 頭の丸に接する向き
  const [tx, ty] = [HEAD_R * Math.cos(touch), HEAD_R * Math.sin(touch)];
  for (let i = 0; i < out; i++) {
    const [x, y2] = right2[i];
    const t = ((x - tx) * (ox - tx) + (y2 - ty) * (oy - ty)) / ((ox - tx) ** 2 + (oy - ty) ** 2);
    if (t > 0) right2[i] = [lerp(tx, ox, t), lerp(ty, oy, t)];
  }
  const steps = fine ? 14 : 6;
  const back = Array.from({ length: steps - 1 }, (_, i) => way + PI / 2 + PI * (i + 1) / steps).map((a) => [HEAD_R * Math.cos(a), HEAD_R * Math.sin(a)]); // 頭の後ろ半分
  const round2 = ([v, w], grow, n) => { // 先の半円
    const face = Math.atan2(v.y - w.y, v.x - w.x);
    return Array.from({ length: n - 1 }, (_, i) => face - PI / 2 + PI * (i + 1) / n).map((a) => [v.x + (v.z + grow) * Math.cos(a), v.y + (v.z + grow) * Math.sin(a)]);
  };
  const outline = [...right2, ...round2([line.at(-1), line.at(-2)], 0, steps), ...left2.reverse(), ...back].map(([x, y2]) => new THREE.Vector2(px + x, py + y2));
  b.hinge.turn = stopsOf(outline, clawStop(claw).map(([x, y2]) => new THREE.Vector2(px + x, py + y2)), [px, py]);
  const thick = 0.0036;
  const bent = (geo) => { // 反りに沿わせる
    const { position } = geo.attributes;
    for (let i = 0; i < position.count; i++) {
      const d = Math.max(0, Math.hypot(position.getX(i) - px, position.getY(i) - py) - HEAD_R);
      position.setZ(i, position.getZ(i) + Math.tan(6 * PI / 180) * d * d / (d + 0.012));
    }
    return lean(geo);
  };
  b.moving('arm', () => {
  add(bent(cast(new THREE.Shape(outline), armZ, armZ + thick, 0.0016, 1)));
  if (grip) {
    const from = Math.round((line.length - 1) * (1 - grip));
    const tip = line.slice(from);
    const wide2 = (i) => tip[i].z + 0.0012;
    const edge = (s) => tip.map((v, i) => { const [a, c] = [tip[Math.max(0, i - 1)], tip[Math.min(tip.length - 1, i + 1)]]; const len = Math.hypot(c.x - a.x, c.y - a.y); return [v.x + s * wide2(i) * (c.y - a.y) / len, v.y - s * wide2(i) * (c.x - a.x) / len]; });
    b.add(bent(cast(new THREE.Shape([...edge(1), ...round2([line.at(-1), line.at(-2)], 0.0012, steps), ...edge(-1).reverse()].map(([x, y2]) => new THREE.Vector2(px + x, py + y2))), armZ - 0.0012, armZ + thick + 0.0012, 0.0018, 1)), '#17171a', { finish: 'plastic' });
  }
  // 頭の真ん中の丸いボタン
  const face = armZ + thick + 0.0005; // 反った面に隠れない高さ
  add(lean(turned([[0.0072, face], [0.0072, face + 0.0003], [0.0066, face + 0.0004]], px, py, round)), darker(metal, 0.45));
  const button = Array.from({ length: 6 }, (_, i) => { const a = i / 5; return [0.0064 * (1 - a), face + 0.0006 + 0.0017 * (1 - (1 - a) ** 2)]; });
  add(lean(turned([[0.0064, face], ...button], px, py, round)));
  });
}
/** 棒の上を通って後ろへ回り、下から玉へ戻る弦の道 [y, z, true]。y・z = 棒の中心 */
export function bigsbyWrap(y, z, bar = BIGSBY_BAR) {
  return [...[95, 125, 155, 185, 215, 245, 275, 310].map((deg) => [y + (bar + 0.0004) * Math.cos(deg * PI / 180), z + (bar + 0.0004) * Math.sin(deg * PI / 180), true]),
    [y + bar + 0.0009, z - 0.0006 - bar * 0.55, true], [y + bar + 0.0016, z - 0.0006 - bar * 0.15, true]]; // 最後は玉の中心。bigsbyRocker の玉に合わせる
}
/** 弦の端の、より合わせた太い所。棒の後ろの面に、巻いた段が見える。over・under = bigsbyWrap の道の、棒の真上と真下の点 [y, front からの高さ] */
export function bigsbyTwist(b, x, over, under, front, wide, skin, bar = BIGSBY_BAR) {
  const [y, z] = [(over[0] + under[0]) / 2, front + (over[1] + under[1]) / 2 - wide * 0.4];
  const steps = 10;
  const at = (i) => { const a = (118 + 80 * i / steps) * PI / 180; return V(x, y + (bar + wide * 0.5) * Math.cos(a), z + (bar + wide * 0.5) * Math.sin(a)); };
  const spots = Array.from({ length: steps + 1 }, (_, i) => at(i));
  const g = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(spots), steps, 1, 5);
  const { position } = g.attributes;
  for (let v = 0; v < position.count; v++) { // 1つおきに細くする
    const i = Math.floor(v / 6);
    const [a, r] = [(118 + 80 * i / steps) * PI / 180, wide * (i % 2 ? 0.95 : 0.68)];
    const t = (v % 6) / 5 * PI * 2;
    position.setXYZ(v, x + r * Math.cos(t), spots[i].y + r * Math.sin(t) * Math.cos(a), spots[i].z + r * Math.sin(t) * Math.sin(a));
  }
  g.computeVertexNormals();
  b.add(g, skin.hex, { finish: skin.finish });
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
/**
 * ビグスビー。左右の丸い軸受けで軸を支え、右の軸受けからアームを出す。前には弦を押さえる軸がある。
 * long = false は胴に載る短い形、true は胴の端の蝶番まで板が伸びる形。文字は入れず、黒い地だけ描く。戻り値は弦を留める軸と、弦を押さえる軸の高さ
 */
export function bigsby(b, { long, bridge, low, front, metal, detail, step = 0.0105 }) {
  const bright = mixColor(metal, '#ffffff', 0.3); // ピックガードと重なる所が見分けられるように、少し明るくする
  const add = (geo, hex = bright) => b.add(geo, hex, { finish: 'metal' });
  const fine = detail > 2;
  const k = Math.min(1, Math.max(0.6, (bridge - low - 0.006) / (long ? 0.11 : 0.095))); // 胴の下の端が近い形は縦に詰める
  const Y = (dy) => bridge - dy * k; // dy = 駒から胴の端へ向かう距離
  const cast = (shape, deep, z, hex) => add(smoothExtrude(shape, { depth: deep, bevelEnabled: detail > 1, bevelSize: 0.0012, bevelOffset: -0.0012, bevelThickness: 0.0015, bevelSegments: 2, curveSegments: fine ? 14 : 5 }).translate(0, 0, z), hex);
  const slab = (pts, deep, z, hex) => cast(new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y))), deep, z, hex);
  const badge = (shape, z) => b.add(new THREE.ShapeGeometry(shape, fine ? 10 : 4).translate(0, 0, z), '#1b1b1f');
  const screw = (x, y, z) => { if (detail > 1) heldScrew(b, () => slotScrew(b, x, y, z, 0.0028, fastener(b, darker(metal, 0.15)), x * 40 + y * 90)); };
  const [press, shaft] = [Y(0.034), Y(0.059)];
  const pivot = [0.062, Y(0.032)];
  const [W, wide, z] = [0.0505, 0.0095, front + BIGSBY_SHAFT_Z];
  const cup = z - 0.001;
  bigsbyFrame(b, { framed: true, left: -W, right: W, y: shaft, z, r: 0.0108, wide, pivot, front: front + 0.0085, cup, bright, metal, detail });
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
      .bezierCurveTo(-0.032, top - 0.001, -0.019, bottom + tall * 0.68, -0.016, bottom + tall * 0.42).bezierCurveTo(-0.0135, bottom + tall * 0.12, -0.011, bottom, 0, bottom), front + 0.0124);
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
    badge(new THREE.Shape().moveTo(-0.03, top).lineTo(0.03, top).bezierCurveTo(0.038, top, 0.035, bottom, 0.024, bottom).lineTo(-0.024, bottom).bezierCurveTo(-0.035, bottom, -0.038, top, -0.03, top), front + 0.0124);
    for (const s of [-1, 1]) screw(s * 0.0465, shaft - deep * 0.52, front + 0.0124);
  }
  // 回る所は最後に続けて描く
  bigsbyRocker(b, { left: -W, right: W, y: shaft, z, wide, pivot, cup, armZ: front + 0.0425, strings: Array.from({ length: 6 }, (_, i) => (i - 2.5) * step), bright, metal, detail,
    path: [[0.014, 0.012, 0.0072], [0.028, 0.034, 0.0058], [0.037, 0.062, 0.0052], [0.039, 0.09, 0.0056], [0.0345, 0.112, 0.0064], [0.031, 0.1228, 0.006]] });
  return [shaft, press];
}
/**
 * マエストロ（板バネの揺れる弦留め）。写真の形: ふたの帯から一度下りた板バネが、ネックの側へ反り上がり、上の平たい板の裏にぴったり重なる。
 * 板の後ろの縁はなだらかに一段折れて下がり、そこの溝に弦の玉が掛かる。板の高い弦の側はアームの柱まで伸びる。
 * ふたは箱形で竪琴の彫りが入り、両脇のネジで留まる。文字は入れない。戻り値は弦を掛ける段の高さ
 */
export function maestro(b, { bridge, low, front, metal, detail, step = 0.0105, arm: px = 0.059 }) { // arm = アームの軸の x
  const bright = mixColor(metal, '#ffffff', 0.3);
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
  for (const [i, x] of cuts.entries()) b.moving('rock', () => { // 弦の玉。段の後ろに掛かり、弦が巻き付いて見える
    add(cylinder(0.002, 0.002, 0.0034, V(), 12).rotateZ(PI / 2).translate(x, Y(47.4), Z(12)), ballColor(i, cuts.length));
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
