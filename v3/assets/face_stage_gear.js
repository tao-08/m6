/*
 * =====================================================================
 *  assets/face_stage_gear.js — アビーコレクションのドラム・アンプと、スタジオの部屋の作り（three.js）
 * =====================================================================
 *  人物に合わせて、丸みのある平らな塗りのまま部品を描き込む。どのメーカーの形・ロゴもまねない。
 *  スタジオの壁・床・機材の色は STUDIO_LOOKS。部屋ごとに順番に使う。
 * ===================================================================== */
import * as THREE from './toon/vendor/three.module.js';
import { builder, meshOf, box, V, cylinder, PI, sphere, rod, limb, tube, lathe, slab, outline, darker, FaceParts } from './face_shapes.js';

const CHROME = '#c9d0da';
const STEEL = '#8d95a2';
const RUBBER = '#1d1c22';
const HEAD = '#f8f3e8';
const TOLEX = '#2b2930';
const GOLD = '#d9b25c';
const lighter = (hex, t) => FaceParts.mix(hex, '#ffffff', t);

/** スタジオの部屋の色。wall = 壁の布、kit = ドラムの胴 */
export const STUDIO_LOOKS = [
  { wall: '#d4525c', kit: '#34323c' },
  { wall: '#2f9480', kit: '#d13f3c' },
  { wall: '#8a5c94', kit: '#b9c1cc' },
  { wall: '#dcb243', kit: '#d13f3c' },
  { wall: '#3d5c9c', kit: '#f1e8d2' },
];

/** 置き場所。ry → rx → rz の順に回してから (x, y, z) へ移す */
const place = (x, y, z, rx = 0, ry = 0, rz = 0) => new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz)).setPosition(x, y, z);

/* ----- ドラム ----- */
/** 太鼓1つ。軸は y。matrix で置く。o.lugs = 締め具の数、o.hoop = 枠の色、o.front = 表の皮の色 */
function shell(b, r, h, color, matrix, { lugs = 6, hoop = CHROME, front = HEAD, sides = 28 } = {}) {
  const put = (g, c, o = {}) => b.add(g, c, { ...o, matrix });
  // 胴。横からの光の帯を塗りで入れる
  const light = lighter(color, 0.34);
  const dark = darker(color, 0.22);
  const own = matrix.clone().invert(); // tint には置いた後の位置が来るので、太鼓から見た位置に戻す
  const tint = (at) => {
    const p = at.clone().applyMatrix4(own);
    const k = Math.sin(Math.atan2(p.z, p.x) * 2 + 0.7);
    return k > 0.75 ? light : k < -0.7 ? dark : color;
  };
  put(new THREE.CylinderGeometry(r, r, h, sides, 1, true), color, { tint });
  const edge = Math.max(0.012, r * 0.075);
  for (const s of [1, -1]) {
    // 枠は断面の丸い輪。皮は枠より少し低く張る
    put(lathe([[r * 0.95, s * (h / 2 + edge)], [r + edge * 0.55, s * (h / 2 + edge)], [r + edge * 0.8, s * (h / 2 + edge * 0.3)], [r + edge * 0.55, s * (h / 2 - edge * 0.7)], [r, s * (h / 2 - edge * 0.7)]].sort((p, q) => (s > 0 ? q[1] - p[1] || p[0] - q[0] : p[1] - q[1] || p[0] - q[0])), sides), hoop);
    put(new THREE.CircleGeometry(r * 0.96, sides).rotateX(-s * PI / 2).translate(0, s * (h / 2 + edge * 0.45), 0), front);
  }
  for (let i = 0; i < lugs; i++) {
    const a = (i + 0.5) / lugs * PI * 2;
    const [cx, cz] = [Math.cos(a), Math.sin(a)];
    const at = (d, y) => V(cx * d, y, cz * d);
    put(rod(at(r + edge * 0.75, -h / 2), at(r + edge * 0.75, h / 2), edge * 0.24, 5), CHROME);
    put(sphere(at(r + edge * 0.45, 0), edge * 0.62, Math.min(h * 0.2, edge * 2), edge * 0.62, 6, 5), CHROME);
    for (const s of [1, -1]) put(sphere(at(r + edge * 0.75, s * (h / 2 + edge * 0.5)), edge * 0.5, edge * 0.62, edge * 0.5, 6, 4), STEEL);
  }
}
/** シンバル。溝の輪と光の筋を塗り分ける。中心は (x, y, z) */
function cymbal(b, r, x, y, z, rx = 0, rz = 0, flip = 1) {
  const profile = [[0.001, 0.16], [0.09, 0.15], [0.17, 0.095], [0.22, 0.07], [0.42, 0.052], [0.62, 0.034], [0.82, 0.014], [1, -0.012]];
  const matrix = place(x, y, z, rx, 0, rz);
  const top = lathe(profile.map(([d, h]) => [d * r, h * r * flip]), 36);
  const own = matrix.clone().invert();
  const tint = (at) => {
    const p = at.clone().applyMatrix4(own);
    const d = Math.hypot(p.x, p.z) / r;
    const shine = Math.cos(Math.atan2(p.z, p.x) * 2 - 1.1);
    const base = d < 0.2 ? '#f3d47a' : Math.round(d * 5) % 2 ? '#e2b84e' : '#edc661';
    if (shine > 0.86) return '#fdeeb4';
    return shine < -0.9 ? '#cf9f3c' : base;
  };
  b.add(top, '#e8c25a', { matrix, tint });
  b.add(cylinder(r * 0.07 + 0.006, r * 0.08 + 0.006, 0.02, V(0, r * 0.16 * (flip > 0 ? 1 : 0) + 0.012, 0), 8), RUBBER, { matrix });
  b.add(cylinder(0.009, 0.009, 0.045, V(0, r * 0.16 + 0.03, 0), 6), CHROME, { matrix });
}
/** 三脚の付いた棒。足元 (x, z) から高さ top まで */
function tripod(b, x, z, top, spread = 0.17, turn = 0) {
  b.add(rod(V(x, 0.05, z), V(x, top * 0.55, z), 0.014, 8), CHROME);
  b.add(rod(V(x, top * 0.5, z), V(x, top, z), 0.009, 8), CHROME);
  b.add(cylinder(0.022, 0.022, 0.04, V(x, top * 0.55, z), 8), STEEL);
  b.add(sphere(V(x + 0.028, top * 0.55, z), 0.014, 0.009, 0.009, 6, 4), CHROME);
  const hub = Math.min(0.24, top * 0.4);
  b.add(cylinder(0.021, 0.021, 0.035, V(x, hub, z), 8), STEEL);
  for (let i = 0; i < 3; i++) {
    const a = turn + i * PI * 2 / 3;
    const foot = V(x + Math.cos(a) * spread, 0.016, z + Math.sin(a) * spread);
    b.add(rod(V(x, hub, z), foot, 0.009, 6), CHROME);
    b.add(rod(V(x, 0.07, z), V(x + Math.cos(a) * spread * 0.55, hub * 0.48, z + Math.sin(a) * spread * 0.55), 0.006, 5), STEEL);
    b.add(sphere(foot, 0.019, 0.016, 0.019, 6, 4), RUBBER);
  }
}
/** ドラム1組。たたく人は原点に座って +z を向く。右利きの並び（客席から見て右がハイハット） */
export function createDrums(kit = STUDIO_LOOKS[1].kit) {
  const b = builder();
  const hoop = darker(kit, 0.3);
  // バスドラム。表の皮は客席へ向け、枠は胴の色で太くする
  shell(b, 0.25, 0.25, kit, place(0, 0.29, 0.75, PI / 2), { lugs: 8, hoop, sides: 36 });
  for (const s of [-1, 1]) { // 転がり止めの足
    b.add(rod(V(s * 0.2, 0.16, 0.8), V(s * 0.33, 0.02, 0.9), 0.011, 6), CHROME);
    b.add(sphere(V(s * 0.33, 0.018, 0.9), 0.018, 0.018, 0.018, 6, 4), RUBBER);
    b.add(box(0.03, 0.05, 0.05, V(s * 0.215, 0.17, 0.8)), CHROME);
    for (const a of [0.6, 1.25]) b.add(box(0.018, 0.05, 0.03, V(Math.cos(a) * s * 0.276, 0.29 + Math.sin(a) * 0.276, 0.88)), CHROME); // 枠の留め具
  }
  // タム2つ。バスドラムの上の台から腕で支える
  b.add(cylinder(0.034, 0.042, 0.03, V(0, 0.55, 0.73), 10), CHROME);
  b.add(rod(V(0, 0.54, 0.73), V(0, 0.68, 0.73), 0.014, 8), CHROME);
  for (const s of [-1, 1]) {
    const r = s > 0 ? 0.118 : 0.13;
    b.add(rod(V(0, 0.66, 0.73), V(s * 0.07, 0.665, 0.7), 0.011, 6), CHROME);
    shell(b, r, 0.13, kit, place(s * 0.16, 0.665, 0.67, -0.3, 0, s * 0.1), { lugs: 6 });
  }
  // スネア。金属の胴と三脚の台
  shell(b, 0.14, 0.085, '#c3cad4', place(0.29, 0.478, 0.44, 0, 0, 0), { lugs: 8 });
  tripod(b, 0.29, 0.44, 0.38, 0.15, 0.5);
  for (let i = 0; i < 3; i++) { const a = 0.4 + i * PI * 2 / 3; b.add(tube([V(0.29, 0.37, 0.44), V(0.29 + Math.cos(a) * 0.1, 0.39, 0.44 + Math.sin(a) * 0.1), V(0.29 + Math.cos(a) * 0.155, 0.45, 0.44 + Math.sin(a) * 0.155)], 0.008, false, 5), CHROME); }
  // フロアタム。3本の脚
  shell(b, 0.17, 0.26, kit, place(-0.4, 0.35, 0.45), { lugs: 6 });
  for (let i = 0; i < 3; i++) {
    const a = 0.55 + i * PI * 2 / 3;
    const [x, z] = [-0.4 + Math.cos(a) * 0.19, 0.45 + Math.sin(a) * 0.19];
    b.add(rod(V(x, 0.02, z), V(x, 0.42, z), 0.0095, 6), CHROME);
    b.add(box(0.035, 0.045, 0.035, V(x, 0.33, z)), CHROME);
    b.add(sphere(V(x, 0.018, z), 0.018, 0.018, 0.018, 6, 4), RUBBER);
  }
  // ハイハット。2枚を重ね、足元にペダル
  tripod(b, 0.6, 0.36, 0.76, 0.17, 0.2);
  cymbal(b, 0.145, 0.6, 0.645, 0.36, 0, 0, -1);
  cymbal(b, 0.145, 0.6, 0.665, 0.36, 0.03);
  b.add(box(0.07, 0.012, 0.2, V(0, 0, 0)), STEEL, { matrix: place(0.58, 0.05, 0.2, -0.22) });
  // クラッシュとライド。たたく人の方へ少し傾ける
  tripod(b, 0.52, 0.8, 0.94, 0.19, 1.1);
  cymbal(b, 0.2, 0.52, 0.94, 0.8, -0.13, -0.08);
  tripod(b, -0.68, 0.68, 0.86, 0.2, 0.3);
  cymbal(b, 0.24, -0.68, 0.86, 0.68, -0.11, 0.1);
  // ペダルといす
  b.add(box(0.075, 0.012, 0.22), STEEL, { matrix: place(0, 0.055, 0.46, -0.25) });
  b.add(rod(V(0, 0.09, 0.58), V(0, 0.27, 0.6), 0.007, 5), CHROME);
  b.add(sphere(V(0, 0.27, 0.608), 0.024, 0.024, 0.03, 8, 6), '#efe6d6');
  b.add(lathe([[0.001, 0.262], [0.13, 0.26], [0.158, 0.243], [0.16, 0.205], [0.14, 0.192], [0.001, 0.19]], 24).translate(0, 0, -0.02), RUBBER);
  b.add(lathe([[0.161, 0.226], [0.164, 0.22], [0.161, 0.214]], 24).translate(0, 0, -0.02), CHROME);
  tripod(b, 0, -0.02, 0.19, 0.16, PI / 6);
  return meshOf(b);
}

/* ----- マイクスタンド ----- */
/** 床のすぐ上で3本に分かれる脚と、高さ top までの棒。脚はほぼ平ら */
function micLegs(b, x, z, top, spread) {
  b.add(lathe([[0.001, 0.088], [0.016, 0.088], [0.034, 0.046], [0.034, 0.028], [0.001, 0.028]], 12).translate(x, 0, z), RUBBER); // 脚の付け根
  b.add(rod(V(x, 0.08, z), V(x, top * 0.66, z), 0.0125, 8), RUBBER);
  b.add(rod(V(x, top * 0.62, z), V(x, top, z), 0.009, 8), STEEL);
  b.add(cylinder(0.019, 0.019, 0.085, V(x, top * 0.64, z), 10), RUBBER); // 高さを決める握り
  for (let i = 0; i < 3; i++) {
    const a = PI / 2 + i * PI * 2 / 3;
    const at = (d, y) => V(x + Math.cos(a) * d, y, z + Math.sin(a) * d);
    b.add(rod(at(0.02, 0.046), at(spread, 0.019), 0.0095, 6), RUBBER);
    b.add(limb(at(spread - 0.035, 0.0205), at(spread, 0.018), 0.0165, 0.0165, 6), '#3a3842');
  }
}
/** まっすぐなスタンド。3脚で、原点は床。上の端は高さ 0.92 */
export function createMicStand() {
  const b = builder();
  micLegs(b, 0, 0, 0.8, 0.24);
  b.add(rod(V(0, 0.79, 0), V(0, 0.92, -0.05), 0.009, 8), STEEL);
  b.add(sphere(V(0, 0.795, 0), 0.02, 0.02, 0.02, 8, 6), RUBBER); // 角度を変える継ぎ目
  return meshOf(b);
}
/** 足元 base から立ち、上で tip（マイクの位置）へ腕を伸ばすスタンド */
export function createMicBoom(base, tip) {
  const b = builder();
  const joint = V(base.x, tip.y - 0.12, base.z);
  const end = V(tip.x, tip.y - 0.11, tip.z + 0.02);
  micLegs(b, base.x, base.z, joint.y, 0.22);
  b.add(rod(joint.clone().lerp(end, -0.25), end, 0.009, 8), STEEL);
  b.add(sphere(joint, 0.024, 0.024, 0.024, 8, 6), RUBBER);
  return meshOf(b);
}

/* ----- アンプ ----- */
const rounded = (w, h, r) => {
  const s = new THREE.Shape();
  const [x, y] = [w / 2, h / 2];
  s.moveTo(-x + r, -y).lineTo(x - r, -y).quadraticCurveTo(x, -y, x, -y + r).lineTo(x, y - r).quadraticCurveTo(x, y, x - r, y)
    .lineTo(-x + r, y).quadraticCurveTo(-x, y, -x, y - r).lineTo(-x, -y + r).quadraticCurveTo(-x, -y, -x + r, -y);
  return s;
};
/** 革を張った箱。中心は (0, y, 0)。角に金具、縁に細い飾りの線。返り値は前の面の z */
function cabinet(b, w, h, d, y, trim, corners = true) {
  b.add(slab(rounded(w - 0.02, h - 0.02, 0.025), d - 0.02, 0, 0.01).translate(0, y, 0), TOLEX);
  const z = d / 2;
  const frame = rounded(w - 0.05, h - 0.05, 0.015);
  frame.holes.push(rounded(w - 0.064, h - 0.064, 0.012));
  b.add(new THREE.ShapeGeometry(frame, 3).translate(0, y, z + 0.0015), trim);
  if (corners) for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) b.add(sphere(V(sx * (w / 2 - 0.016), y + sy * (h / 2 - 0.016), sz * (z - 0.016)), 0.026, 0.026, 0.026, 6, 5), '#4a4852');
  return z;
}
/** スピーカーの布。細かい升目を2色で塗り分ける。speakers = 布の奥に薄く見える円 [x, y, 半径] */
function cloth(b, w, h, y, z, colors, speakers = []) {
  const step = 0.021;
  const [nx, ny] = [Math.round(w / step), Math.round(h / step)];
  const deep = colors.map((c) => FaceParts.mix(c, '#1c1b22', 0.22));
  b.add(new THREE.PlaneGeometry(w, h, nx, ny).translate(0, y, z), colors[0], {
    paint: (p) => {
      const i = Math.floor((p.x + w / 2) / w * nx);
      const j = Math.floor((p.y - y + h / 2) / h * ny);
      const [cx, cy] = [((i + 0.5) / nx - 0.5) * w, y + ((j + 0.5) / ny - 0.5) * h]; // 升目の中心
      return (speakers.some(([sx, sy, r]) => Math.hypot(cx - sx, cy - sy) < r) ? deep : colors)[(i + j) % 2];
    },
  });
}
/** つまみの並ぶ板 */
function panel(b, w, h, y, z, color, knobs, knob = '#26242b') {
  b.add(slab(rounded(w, h, 0.008), 0.008, z, 0).translate(0, y, 0), color);
  for (let i = 0; i < knobs; i++) {
    const x = -w * 0.32 + i * (w * 0.62) / (knobs - 1);
    b.add(cylinder(h * 0.2, h * 0.24, 0.02, V(), 10).rotateX(PI / 2).translate(x, y, z + 0.014), knob);
    b.add(box(0.004, h * 0.18, 0.003, V(x, y + h * 0.08, z + 0.0255)), '#fff');
  }
  b.add(cylinder(h * 0.14, h * 0.14, 0.01, V(), 8).rotateX(PI / 2).translate(-w * 0.43, y, z + 0.008), STEEL); // 差し込み口
  b.add(sphere(V(w * 0.41, y, z + 0.007), h * 0.13, h * 0.13, 0.008, 8, 5), '#ff5a4a'); // 電源の灯り
}
const handle = (b, y, w = 0.2) => b.add(tube([V(-w / 2, y, 0), V(-w * 0.4, y + 0.022, 0), V(w * 0.4, y + 0.022, 0), V(w / 2, y, 0)], 0.011, false, 10), RUBBER);
const wheels = (b, w, d) => { for (const x of [-1, 1]) for (const z of [-1, 1]) b.add(cylinder(0.024, 0.024, 0.022, V(), 10).rotateZ(PI / 2).translate(x * (w / 2 - 0.05), 0.024, z * (d / 2 - 0.05)), RUBBER); };
/** 名前の代わりの飾り文字のような線（読める文字は書かない） */
const scribble = (b, w, x, y, z) => b.add(tube(Array.from({ length: 33 }, (_, i) => {
  const a = i / 32 * PI * 8;
  const tall = a < PI * 2 ? 0.17 : 0.085;
  return V(x + (i / 32 - 0.5) * w * 0.86 + Math.sin(a) * w * 0.07, y + (1 - Math.cos(a)) * w * tall - w * 0.08, z);
}), 0.004, false, 56), '#f4efe4');

/** 床を通るケーブル。from・to = [x, z]、bend = 途中の膨らみ [x, z]、y = 床の高さ */
export const cable = (s, from, to, bend, y = 0) => s.add(tube([from, [(from[0] * 2 + bend[0]) / 3 + 0.08, (from[1] * 2 + bend[1]) / 3], bend, [(to[0] * 2 + bend[0]) / 3, (to[1] * 2 + bend[1]) / 3 + 0.1], to].map(([x, z]) => V(x, y + 0.018, z)), 0.012, false, 48), '#26242b');
/** kind = stack（ギターの頭と箱）| clean（ギターの一体型。銀の縁と横に並ぶ2つのスピーカー）| bass（ベース用の大きい箱）。前は +z、原点は床の中心 */
export function createAmp(kind) {
  const b = builder();
  const foot = 0.045;
  if (kind === 'stack') {
    const [w, h, d] = [0.62, 0.5, 0.3];
    wheels(b, w, d);
    const y = foot + h / 2;
    const z = cabinet(b, w, h, d, y, '#efe6d2');
    cloth(b, w - 0.07, h - 0.07, y, z + 0.001, ['#393741', '#413f49'], [[-0.135, y + 0.105, 0.1], [0.135, y + 0.105, 0.1], [-0.135, y - 0.105, 0.1], [0.135, y - 0.105, 0.1]]);
    scribble(b, 0.17, 0, y + 0.01, z + 0.006);
    const top = foot + h + 0.105;
    const front = cabinet(b, w, 0.2, d * 0.8, top, '#efe6d2');
    cloth(b, w - 0.07, 0.075, top + 0.04, front + 0.001, ['#393741', '#413f49']);
    scribble(b, 0.13, -0.1, top + 0.045, front + 0.006);
    panel(b, w - 0.07, 0.066, top - 0.04, front + 0.002, GOLD, 7);
    handle(b, top + 0.1);
  } else if (kind === 'clean') {
    const [w, h, d] = [0.68, 0.5, 0.27];
    wheels(b, w, d);
    const y = foot + h / 2;
    const z = cabinet(b, w, h, d, y, '#cfd3da');
    cloth(b, w - 0.07, h - 0.16, y - 0.045, z + 0.001, ['#54555d', '#5e5f68'], [[-0.155, y - 0.045, 0.135], [0.155, y - 0.045, 0.135]]);
    b.add(box(w - 0.07, 0.007, 0.006, V(0, y + 0.127, z + 0.003)), '#dfe3ea'); // 布とつまみの間の銀の線
    panel(b, w - 0.07, 0.075, y + 0.178, z + 0.002, '#1f1e24', 10, '#6b6a74');
    b.add(box(w - 0.09, 0.004, 0.004, V(0, y + 0.208, z + 0.008)), '#aab2c0');
    b.add(box(0.13, 0.03, 0.005, V(0.2, y - 0.185, z + 0.005)), '#dfe3ea');
    handle(b, foot + h);
  } else {
    const [w, h, d] = [0.6, 0.6, 0.34];
    wheels(b, w, d);
    const y = foot + h / 2;
    const z = cabinet(b, w, h, d, y, '#8d95a2');
    cloth(b, w - 0.07, h - 0.07, y, z - 0.004, ['#2f2e36', '#37353f']);
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) { // 網の奥のスピーカー4つ
      const at = (g, lift) => g.translate(sx * 0.13, y + sy * 0.13 - 0.015, z + lift);
      b.add(at(new THREE.RingGeometry(0.096, 0.112, 24), 0.004), '#9aa2ae');
      b.add(at(new THREE.CircleGeometry(0.096, 24), 0.003), '#4d4b57');
      b.add(at(new THREE.RingGeometry(0.052, 0.058, 20), 0.0045), '#5f5d6a');
      b.add(at(new THREE.SphereGeometry(0.036, 12, 5, 0, PI * 2, 0, PI / 2).rotateX(PI / 2).scale(1, 1, 0.5), 0.004), '#6d6b79');
    }
    b.add(box(0.1, 0.03, 0.006, V(0, y + 0.255, z + 0.004)), '#c9d0da');
    const top = foot + h + 0.065;
    const front = cabinet(b, 0.48, 0.12, 0.26, top, '#5a5863', false);
    panel(b, 0.42, 0.075, top, front + 0.002, '#cfd4dc', 6);
    for (const s of [-1, 1]) b.add(tube([V(s * 0.215, top - 0.04, front), V(s * 0.215, top - 0.025, front + 0.03), V(s * 0.215, top + 0.025, front + 0.03), V(s * 0.215, top + 0.04, front)], 0.007, false, 8), CHROME);
  }
  return meshOf(b);
}

/* ----- スタジオの部屋 ----- */
/** つるしたスピーカー。上に向かって細くなる箱。前は +z、原点は箱の中心 */
function createHungSpeaker() {
  const b = builder();
  const shape = outline([[-0.2, -0.31], [0.2, -0.31], [0.23, -0.27], [0.23, 0.26], [0.19, 0.31], [-0.19, 0.31], [-0.23, 0.26], [-0.23, -0.27]]);
  b.add(slab(shape, 0.24, 0, 0.012), '#2b2a31');
  b.add(slab(outline([[-0.15, -0.28], [0.15, -0.28], [0.17, 0.26], [-0.17, 0.26]]), 0.16, -0.18, 0.01), '#232229');
  const z = 0.134;
  b.add(slab(rounded(0.36, 0.34, 0.03), 0.01, z, 0).translate(0, -0.105, 0), '#3b3a43');
  b.add(new THREE.CircleGeometry(0.145, 28).translate(0, -0.105, z + 0.007), '#4a4954');
  b.add(new THREE.RingGeometry(0.145, 0.157, 28).translate(0, -0.105, z + 0.008), '#686774');
  b.add(new THREE.CircleGeometry(0.05, 18).translate(0, -0.105, z + 0.009), '#5c5a67');
  // 高い音の角笛の口
  b.add(slab(rounded(0.34, 0.17, 0.03), 0.01, z, 0).translate(0, 0.19, 0), '#3b3a43');
  b.add(new THREE.ShapeGeometry(rounded(0.29, 0.12, 0.02), 3).translate(0, 0.19, z + 0.007), '#17161b');
  b.add(new THREE.ShapeGeometry(rounded(0.09, 0.075, 0.012), 3).translate(0, 0.19, z + 0.009), '#34323c');
  b.add(box(0.035, 0.035, 0.004, V(-0.18, -0.27, z + 0.004)), '#e8e8ec');
  b.add(rod(V(0, 0.3, -0.08), V(0, 0.42, -0.2), 0.02, 8), '#4a4852');
  b.add(rod(V(0, 0.42, -0.2), V(0, 0.42, -0.42), 0.02, 8), '#4a4852');
  return meshOf(b);
}
/** 卓をのせた棚。前は +z */
function createMixerRack() {
  const b = builder();
  const frame = '#33313a';
  for (const x of [-0.25, 0.25]) for (const z of [-0.17, 0.17]) {
    b.add(box(0.028, 0.72, 0.028, V(x, 0.41, z)), frame);
    b.add(sphere(V(x, 0.025, z), 0.025, 0.025, 0.025, 8, 5), RUBBER);
  }
  [['#2a2930', '#6fd08c'], ['#4a4953', '#ff8a5c'], ['#2a2930', '#7fc4ff']].forEach(([c, lamp], i) => {
    const y = 0.17 + i * 0.17;
    b.add(box(0.47, 0.11, 0.32, V(0, y, 0)), c);
    b.add(box(0.14, 0.035, 0.004, V(-0.1, y + 0.01, 0.162)), lamp);
    for (const x of [0.06, 0.12, 0.18]) b.add(cylinder(0.017, 0.017, 0.012, V(), 8).rotateX(PI / 2).translate(x, y, 0.166), STEEL);
  });
  const matrix = place(0, 0.81, 0.01, 0.3);
  b.add(slab(rounded(0.58, 0.4, 0.02), 0.06, 0, 0.006).rotateX(-PI / 2), '#2d2c34', { matrix });
  const dots = ['#e8e8ec', '#5b9bff', '#5b9bff', '#6fd08c', '#6fd08c', '#ffb54d'];
  for (let i = 0; i < 10; i++) {
    const x = -0.235 + i * 0.052;
    dots.forEach((c, j) => b.add(cylinder(0.011, 0.013, 0.016, V(x, 0.043, -0.16 + j * 0.036), 6), c, { matrix }));
    b.add(box(0.005, 0.003, 0.09, V(x, 0.037, 0.115)), '#111015', { matrix });
    b.add(box(0.02, 0.014, 0.024, V(x, 0.043, 0.09 + ((i * 7) % 5) * 0.012)), '#e8e8ec', { matrix });
  }
  return meshOf(b);
}
/** 重ねた丸いす */
function createStools() {
  const b = builder();
  for (let i = 0; i < 4; i++) b.add(lathe([[0.001, 0.028], [0.12, 0.028], [0.132, 0.018], [0.132, 0.004], [0.12, 0]], 20).translate(0, 0.36 + i * 0.045, 0), i % 2 ? '#efe6d2' : '#fbf6ea');
  for (let i = 0; i < 4; i++) { const a = PI / 4 + i * PI / 2; b.add(rod(V(Math.cos(a) * 0.15, 0.01, Math.sin(a) * 0.15), V(Math.cos(a) * 0.1, 0.36, Math.sin(a) * 0.1), 0.012, 6), CHROME); }
  return meshOf(b);
}

/**
 * スタジオの壁・床・備品。s = face_world.js の scenery()、look = STUDIO_LOOKS の1つ、wall = 奥の壁の z、
 * at = 備品の x {door, board, clock, rack, stools, speakers: [左, 右]}（無い物は置かない）、drum = ドラムの [x, z]
 */
export function buildStudio(s, look, wall, at, drum) {
  const wood = '#d59a58';
  const face = wall + 0.1;
  // 板張りの床。1枚ごとに少し色を変える
  s.add(new THREE.PlaneGeometry(140, 140).rotateX(-PI / 2), '#e3b679');
  const planks = ['#e7bc80', '#dfb073', '#e3b679', '#eac287'];
  for (let row = 0; row < 44; row++) {
    const z = face + (row + 0.5) * 0.24;
    s.add(new THREE.PlaneGeometry(24, 0.012).rotateX(-PI / 2).translate(0, 0.003, z + 0.12), '#c99a5e');
    for (let i = 0; i < 8; i++) {
      const x = -12 + i * 3 + ((row * 7) % 5) * 0.55;
      s.add(new THREE.PlaneGeometry(2.99, 0.228).rotateX(-PI / 2).translate(x + 1.5, 0.002, z), planks[(row * 3 + i * 5 + (row >> 2)) % 4]);
    }
  }
  // 壁。布を張った横長の板のすき間に、下地の木が見える
  s.box(100, 18, 0.2, 0, 9, wall, wood);
  s.box(100, 0.12, 0.05, 0, 0.06, face + 0.02, darker(wood, 0.25));
  const [band, gap] = [0.5, 0.075];
  for (let i = 0; i < 7; i++) {
    const y = 0.16 + i * (band + gap) + band / 2;
    s.box(100, band, 0.07, 0, y, face + 0.035, look.wall);
    s.box(100, 0.05, 0.05, 0, y + band / 2 - 0.028, face + 0.05, lighter(look.wall, 0.16)); // 布の丸み
    s.box(100, 0.05, 0.05, 0, y - band / 2 + 0.028, face + 0.05, darker(look.wall, 0.16));
    for (let k = -5; k <= 5; k++) s.box(0.012, band, 0.05, k * 2.4 + (i % 2 ? 1.2 : 0), y, face + 0.0505, darker(look.wall, 0.22));
  }
  const top = 0.16 + 7 * (band + gap);
  s.box(100, 0.14, 0.12, 0, top + 0.05, face + 0.05, wood);
  s.box(100, 12, 0.06, 0, top + 6.12, face + 0.03, '#f6eedd');
  const f = face + 0.085; // 布の表
  if (at.door !== undefined) {
    const x = at.door;
    const green = '#2b8f78';
    s.box(1.12, 2.36, 0.08, x, 1.18, f - 0.02, darker(green, 0.3));
    s.box(0.96, 2.26, 0.08, x, 1.13, f + 0.02, green);
    s.box(0.24, 1.5, 0.03, x - 0.14, 1.36, f + 0.055, '#26242b');
    s.box(0.17, 1.42, 0.03, x - 0.14, 1.36, f + 0.062, '#6f8f93');
    s.add(new THREE.PlaneGeometry(0.05, 1.3).rotateZ(-0.05).translate(x - 0.16, 1.36, f + 0.079), '#a9c4c4');
    s.box(0.05, 0.2, 0.03, x + 0.37, 1.05, f + 0.06, STEEL);
    s.rod(V(x + 0.37, 1.09, f + 0.1), V(x + 0.24, 1.09, f + 0.1), 0.016, CHROME);
  }
  if (at.board !== undefined) { // 貼り紙の板
    const x = at.board;
    s.box(1.0, 0.7, 0.04, x, 1.85, f + 0.02, darker(wood, 0.12));
    s.box(0.92, 0.62, 0.02, x, 1.85, f + 0.035, '#e6c48e');
    [[-0.3, 0.13, 0.2, 0.26, '#fffdf6', '#e0605a'], [0, 0.12, 0.26, 0.24, '#ffe9a8', '#e0605a'], [0.3, 0.12, 0.2, 0.26, '#fffdf6', '#5b9bd8'], [-0.27, -0.17, 0.24, 0.2, '#cfe8c6', '#4f9a50'], [0.04, -0.17, 0.22, 0.22, '#fffdf6', '#8d95a2'], [0.31, -0.17, 0.18, 0.22, '#f9cdd2', '#c9568a']].forEach(([dx, dy, w, h, paper, ink]) => {
      s.box(w, h, 0.006, x + dx, 1.85 + dy, f + 0.05, paper);
      s.box(w * 0.7, h * 0.2, 0.006, x + dx, 1.85 + dy + h * 0.24, f + 0.053, ink);
      for (const k of [0, 1]) s.box(w * 0.7, 0.01, 0.006, x + dx, 1.85 + dy - h * (0.08 + k * 0.17), f + 0.053, '#b9b4aa');
    });
  }
  if (at.clock !== undefined) {
    const [x, y] = [at.clock, 2.1];
    const disc = (r, z, c) => s.add(new THREE.CylinderGeometry(r, r, 0.05, 28).rotateX(PI / 2).translate(x, y, z), c);
    disc(0.2, f + 0.02, '#2b2a31');
    disc(0.172, f + 0.026, '#fffdf6');
    for (let i = 0; i < 12; i++) { const a = i * PI / 6; s.box(0.016, 0.016, 0.004, x + Math.sin(a) * 0.145, y + Math.cos(a) * 0.145, f + 0.053, '#2b2a31'); }
    s.rod(V(x, y, f + 0.056), V(x + 0.07, y + 0.045, f + 0.056), 0.009, '#2b2a31');
    s.rod(V(x, y, f + 0.058), V(x - 0.02, y + 0.125, f + 0.058), 0.006, '#2b2a31');
  }
  for (const x of at.speakers || []) {
    const m = createHungSpeaker();
    m.geometry.applyMatrix4(place(0, 0, 0, 0.42));
    s.take(m, x, at.high || 2.2, f + 0.42, -Math.sign(x) * 0.5);
  }
  if (at.rack !== undefined) s.take(createMixerRack(), at.rack, 0, f + 0.32, at.rack < 0 ? 0.25 : -0.25);
  if (at.stools !== undefined) s.take(createStools(), at.stools, 0, f + 0.25);
  // ドラムの下の黒い敷物
  const [dx, dz] = drum;
  s.add(new THREE.ExtrudeGeometry(outline([[-0.95, 0.35], [0.95, 0.35], [0.95, -0.75], [0.5, -1.12], [-0.5, -1.12], [-0.95, -0.75]]), { depth: 0.012, bevelEnabled: false }).rotateX(-PI / 2).translate(dx, 0.004, dz), '#3a3842');
}
