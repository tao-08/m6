/*
 * =====================================================================
 *  assets/face_items.js — アビーコレクションのキーボードと持ち物（three.js）。ギターとベースは guitar_build.js
 * =====================================================================
 *  形はすべてコードで作る。楽器はどのメーカーの形もまねない一般的な形にする。
 *  楽器の色と形は parts の gt* / ba* / kb*（assets/face_parts.js）。
 * ===================================================================== */
import * as THREE from './toon/vendor/three.module.js';
import { builder, meshOf, box, V, cylinder, lerp, PI, sphere, rod, limb, tube, lathe, paint, slab, outline } from './face_shapes.js';
import { circle } from './guitar_geometry.js';
import { COLORS, finishOf, SUNBURST, METAL, DARK } from './guitar_paint.js';
export { createGuitar, createBass, hasScrews, isHeadless, fHoleShapes } from './guitar_build.js';
export { neckColor } from './guitar_neck.js';

/* ----- キーボード。手前（弾く人の側）が -z ----- */
/* 0 = 61鍵（左にレバー、色の線が入った3枚の操作面）、1 = 61鍵（左に2つの丸いホイール、線で囲んだ1枚の操作面）、2 = 肩掛け */
const KEYBOARDS = [
  { w: 1.02, d: 0.3, h: 0.075, keys: 36, from: 0.131, to: 0.972, front: 0.98, back: 0.53, black: 0.81 },
  { w: 1.08, d: 0.35, h: 0.08, keys: 36, from: 0.04, to: 0.955, front: 0.89, back: 0.42, black: 0.72 },
  { w: 0.66, d: 0.17, h: 0.055, keys: 17, from: 0.03 / 0.66, to: 1 - 0.03 / 0.66, front: 0.96, back: 0.44, black: 0.75, keytar: true },
];
/** 白に近い色かどうか */
const light = (hex) => { const c = new THREE.Color(hex); return c.r * 0.3 + c.g * 0.6 + c.b * 0.1 > 0.4; };
/** 横から見た形 [奥行き z, 高さ y] を、左右 x0〜x1 の幅で押し出して角を丸める */
function prism(x0, x1, points, bevel = 0.004) {
  const shape = new THREE.Shape(points.map(([z, y]) => new THREE.Vector2(z, y)));
  const g = new THREE.ExtrudeGeometry(shape, { depth: x1 - x0 - bevel * 2, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: 2 });
  return g.translate(0, 0, bevel).rotateY(-PI / 2).translate(x1, 0, 0);
}
/** 上から見た形 [左右 x, 奥行き z] を、高さ y0〜y1 に押し出して角を丸める */
function plate(points, y0, y1, bevel = 0.005) {
  const shape = new THREE.Shape(points.map(([x, z]) => new THREE.Vector2(x, -z)));
  const g = new THREE.ExtrudeGeometry(shape, { depth: y1 - y0 - bevel * 2, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: 2 });
  return g.rotateX(-PI / 2).translate(0, y0 + bevel, 0);
}
/** 黒鍵。上の面がせまく、手前の端が斜めに落ちる */
function blackKey(w, h, d, x, y, z) {
  const g = box(w, h, d, V(0, 0, 0));
  const at = g.attributes.position;
  for (let i = 0; i < at.count; i++) {
    if (at.getY(i) < 0) continue;
    at.setX(i, at.getX(i) * 0.72);
    if (at.getZ(i) < 0) at.setZ(i, at.getZ(i) + d * 0.09); // 弾く人の側は -z
  }
  g.computeVertexNormals();
  return g.translate(x, y, z);
}
export function createKeyboard(p) {
  const type = KEYBOARDS[p.kbShape];
  const color = COLORS[p.kbColor];
  const panel = COLORS[p.kbPanel];
  const b = builder(null, 0, p.real ? finishOf : null);
  const { w, d, h } = type;
  // u = 弾く人から見て左（負）から右（正）。弾く人は -z の側に立つので x は逆向き
  const put = (bw, bh, bd, u, y, z, c, finish) => b.add(box(bw, bh, bd, V(-u, y, z)), c, { finish });
  // 上から見た位置。x = 左の端 0 から右の端 1、y = 奥 0 から手前 1
  const U = (x) => (x - 0.5) * w;
  const Z = (y) => (0.5 - y) * d;
  const top = h / 2; // 操作面の高さ
  const bed = top - 0.032; // 鍵の下の底板の高さ
  const lip = top - 0.01; // 白鍵の上の面
  /** 面の上に置く四角。大きさは横と奥行き（幅と奥行きに対する割合） */
  const flat = (x, y, bw, bd, c, up = 0.012, th = 0.008) => put(bw * w, th, bd * d, U(x), top + up - 0.007, Z(y), c);
  const knob = (u, z, r = 0.014, c = METAL, height = 0.022) => {
    b.add(cylinder(r * 0.82, r, height, V(-u, top + height / 2, z), 16), c);
    b.add(box(r * 0.18, 0.002, r * 0.8, V(-u, top + height + 0.001, z + r * 0.35)), light(c) ? DARK : '#e8e9ee'); // 向きの印
  };
  /** 縦のスライダー。pos = つまみの位置 0（奥）〜1（手前） */
  const slider = (x, from, to, pos, cap) => {
    flat(x, (from + to) / 2, 0.005, to - from, '#0d0e11', 0.0085, 0.002);
    flat(x, lerp(from, to, pos), 0.012, 0.03, cap, 0.019, 0.022);
    flat(x, lerp(from, to, pos), 0.0125, 0.004, light(cap) ? DARK : '#f4f2ee', 0.0305, 0.002);
  };
  const burst = p.kbColor === SUNBURST;
  const body = burst ? '#2b0b08' : color;
  const zk = Z(type.back); // 鍵の付け根
  const xa = -U(type.to);
  const xb = -U(type.from);
  const pale = light(panel);
  const button = pale ? '#2b2b30' : '#6c6f78';
  const cap = pale ? '#2b2b30' : '#c9ccd3';

  if (!type.keytar) {
    // 操作面の台。奥の角は斜めに落とす
    b.add(prism(-w / 2, w / 2, [[zk, -top], [d / 2 - 0.012, -top], [d / 2, -top + 0.014], [d / 2, top - 0.024], [d / 2 - 0.032, top], [zk, top]]), body, { finish: 'body' });
    // 鍵の左右の枠。手前の上の角を斜めに落とす
    const cheek = [[-d / 2 + 0.012, -top], [zk + 0.01, -top], [zk + 0.01, top], [-d / 2 + 0.05, top], [-d / 2, top - 0.022], [-d / 2, -top + 0.012]];
    for (const [x0, x1] of [[-w / 2, xa - 0.001], [xb + 0.001, w / 2]]) b.add(prism(x0, x1, cheek), body, { finish: 'body' });
    put(xb - xa, bed + top, zk + d / 2 - 0.02, -(xa + xb) / 2, (bed - top) / 2, (zk - d / 2 + 0.02) / 2, body, 'body'); // 底板
    if (burst) for (const [k, c] of [[0.86, '#8c1c10'], [0.55, '#eaa61c']]) put(w * k, 0.001 + (1 - k) * 0.001, (d / 2 - 0.035 - zk) * k, 0, top, (zk + d / 2 - 0.035) / 2, c, 'body');
    put(xb - xa, 0.004, 0.006, -(xa + xb) / 2, top - 0.006, zk - 0.002, p.kbShape === 0 ? '#b3182a' : '#7a1520'); // 鍵の付け根の赤いフェルト
    // 底のゴム足
    for (const x of [-0.42, 0.42]) for (const z of [-0.32, 0.32]) b.add(cylinder(0.017, 0.017, 0.008, V(x * w, -top - 0.004, z * d), 12), '#141418');
    // 背面（客席の側）: 色の線、端子、電源
    const face = d / 2 + 0.001;
    const jack = (u, r = 0.0095) => {
      b.add(new THREE.CylinderGeometry(r, r, 0.006, 14).rotateX(PI / 2).translate(-u, -0.006, face), METAL);
      b.add(new THREE.CylinderGeometry(r * 0.52, r * 0.52, 0.002, 12).rotateX(PI / 2).translate(-u, -0.006, face + 0.0035), '#0d0e11');
    };
    put(w * 0.95, 0.005, 0.002, 0, -top + 0.018, face, p.kbShape === 0 ? '#d13f3c' : '#8b919c');
    put(w * 0.56, h * 0.42, 0.002, w * 0.19, -0.006, face - 0.0004, '#17181c');
    for (const x of [-0.055, -0.02, 0.05, 0.085, 0.14, 0.175, 0.245]) jack(x * w);
    for (const x of [0.29, 0.32]) put(0.016, 0.011, 0.006, x * w, -0.006, face, '#c9ccd3'); // USB
    for (const x of [0.36, 0.4]) jack(x * w, 0.0075);
    put(0.026, 0.018, 0.008, w * 0.445, -0.006, face, '#0d0e11'); // 電源スイッチ
  } else {
    // ショルダーキーボード。右端が尖った胴と、左手で握るネック
    const L = (u, z) => [-u, z]; // u と奥行き
    const x0 = -w / 2;
    const x1 = w / 2;
    const outlineOf = [L(x0, -d / 2), L(x1 + 0.012, -d / 2), L(x1 + 0.11, -d / 2 - 0.035), L(x1 + 0.045, d / 2 + 0.012), L(x0 + 0.1, d / 2 + 0.028), L(x0 - 0.035, d / 2 + 0.085),
      L(x0 - 0.018, 0.045), L(x0 - 0.25, 0.042), L(x0 - 0.345, 0.062), L(x0 - 0.275, -0.022), L(x0 - 0.05, -0.028), L(x0 - 0.02, -d / 2)];
    b.add(plate(outlineOf, -top, bed + 0.004), body, { finish: 'body' });
    // 鍵の奥の段と、左右の端
    b.add(plate([L(xb * -1 - 0.012, zk), L(x1 + 0.03, zk), L(x1 + 0.035, d / 2 + 0.008), L(x0 + 0.1, d / 2 + 0.024), L(x0 + 0.005, d / 2 + 0.045)], bed, top), body, { finish: 'body' });
    b.add(plate([L(-xb - 0.002, -d / 2), L(-xb - 0.002, zk + 0.01), L(x0 - 0.018, 0.05), L(x0 - 0.045, -0.028), L(x0 - 0.02, -d / 2)], bed, top), body, { finish: 'body' });
    b.add(plate([L(-xa + 0.002, -d / 2), L(x1 + 0.012, -d / 2), L(x1 + 0.1, -d / 2 - 0.028), L(x1 + 0.045, zk + 0.01), L(-xa + 0.002, zk + 0.01)], bed, top), body, { finish: 'body' });
    // ネック
    b.add(plate([L(x0 - 0.015, 0.046), L(x0 - 0.25, 0.042), L(x0 - 0.345, 0.062), L(x0 - 0.275, -0.022), L(x0 - 0.04, -0.028)], bed, top), body, { finish: 'body' });
    // 縁の飾り板（パネルの色）
    for (const [from, to] of [[[x1 + 0.11, -d / 2 - 0.035], [x1 + 0.045, d / 2 + 0.012]], [[x1 + 0.045, d / 2 + 0.012], [x0 + 0.1, d / 2 + 0.028]], [[x0 + 0.1, d / 2 + 0.028], [x0 - 0.035, d / 2 + 0.085]]]) {
      const [dx, dz] = [-(to[0] - from[0]), to[1] - from[1]];
      b.add(new THREE.BoxGeometry(Math.hypot(dx, dz) * 0.96, 0.012, 0.012).rotateY(-Math.atan2(dz, dx)).translate(-(from[0] + to[0]) / 2, 0.002, (from[1] + to[1]) / 2), panel);
    }
    // ネックの操作部: 指でなぞる帯、ホイール、ボタン
    put(0.13, 0.004, 0.016, x0 - 0.17, top + 0.002, 0.014, '#0d0e11');
    put(0.13, 0.002, 0.003, x0 - 0.17, top + 0.0045, 0.014, '#e0413c');
    b.add(new THREE.CylinderGeometry(0.016, 0.016, 0.03, 14).rotateZ(PI / 2).translate(-(x0 - 0.075), top - 0.006, -0.006), METAL);
    for (let i = 0; i < 3; i++) put(0.017, 0.007, 0.01, x0 - 0.21 + i * 0.026, top + 0.003, -0.01, '#d9d6ce');
    // 胴の奥の段: 音色ボタン8つ、番号の表示、つまみ
    const back = (zk + d / 2) / 2 + 0.008;
    for (let i = 0; i < 8; i++) put(0.02, 0.007, 0.012, -w * 0.3 + i * 0.027, top + 0.003, back, i === 0 ? '#e0413c' : '#c9ccd3');
    put(0.07, 0.004, 0.032, w * 0.19, top + 0.002, back, '#0d0e11');
    for (let i = 0; i < 3; i++) put(0.012, 0.002, 0.017, w * 0.19 - 0.018 + i * 0.018, top + 0.0045, back, '#ff5548');
    for (const u of [w * 0.32, w * 0.38]) knob(u, back, 0.012, DARK, 0.016);
    // ストラップのピン
    for (const [u, z] of [[x1 + 0.1, -d / 2], [x0 - 0.33, 0.055]]) b.add(sphere(V(-u, 0, z), 0.013, 0.013, 0.013), METAL);
  }

  // 鍵。白鍵は1本ずつ、すき間を空ける
  const key = (type.to - type.from) * w / type.keys;
  const start = U(type.from);
  const from = type.keytar ? Z(type.front) : -d / 2 + 0.004;
  const long = zk - from;
  for (let i = 0; i < type.keys; i++) b.add(prism(-(start + (i + 1) * key) + 0.0009, -(start + i * key) - 0.0009,
    [[from, lip - 0.019], [zk, lip - 0.019], [zk, lip], [from + 0.004, lip], [from, lip - 0.004]], 0.0012), '#fbfaf6');
  const black = (type.front - type.black) * d; // 黒鍵の手前に残る白鍵の長さ
  for (let i = 0; i < type.keys - 1; i++) if (![2, 6].includes(i % 7)) b.add(blackKey(key * 0.6, 0.016, long - black, -(start + (i + 1) * key), lip + 0.007, zk - (long - black) / 2), DARK); // 黒鍵は2つと3つの並び

  if (p.kbShape === 0) {
    // 左の端の、音を曲げるレバー
    flat(0.065, 0.8, 0.062, 0.092, '#4b4d55', 0.003, 0.008);
    flat(0.065, 0.8, 0.052, 0.07, '#17181c', 0.012, 0.012);
    flat(0.065, 0.8, 0.012, 0.07, '#3a3c43', 0.022, 0.012);
    for (const [from, to, stripe] of [[0.131, 0.356, '#d5d8dd'], [0.362, 0.662, '#e0413c'], [0.67, 0.974, '#66c6ee']]) {
      flat((from + to) / 2, 0.282, to - from, 0.385, panel, 0.005, 0.01);
      flat((from + to) / 2, 0.096, to - from, 0.022, stripe, 0.011, 0.002);
    }
    // 左の面: 大きなつまみ、小さなつまみ4つ、スライダー4本、ボタン6つ
    knob(U(0.154), Z(0.37), 0.02, '#f4f2ee', 0.012);
    knob(U(0.154), Z(0.37), 0.014, DARK, 0.026);
    for (let i = 0; i < 4; i++) {
      knob(U(0.188 + i * 0.025), Z(0.165), 0.0105, pale ? '#2b2b30' : '#8b919c', 0.022);
      slider(0.188 + i * 0.017, 0.26, 0.42, [0.3, 0.62, 0.45, 0.7][i], cap);
    }
    for (const x of [0.29, 0.33]) for (const y of [0.2, 0.3, 0.39]) flat(x, y, 0.022, 0.035, button, 0.013);
    // 中の面: 液晶、大きなダイヤル、ボタン
    flat(0.459, 0.255, 0.115, 0.16, '#08090c', 0.012, 0.008);
    flat(0.459, 0.255, 0.101, 0.128, pale ? '#14161d' : '#5a5cf0', 0.0165, 0.003);
    for (const [x, y, bw] of [[0.438, 0.225, 0.04], [0.468, 0.262, 0.064], [0.446, 0.29, 0.048]]) flat(x, y, bw, 0.016, '#e8ecff', 0.0185, 0.002);
    knob(U(0.555), Z(0.25), 0.027, '#17181c', 0.018);
    knob(U(0.555), Z(0.25), 0.017, pale ? '#3a3c43' : '#80848e', 0.024);
    for (let i = 0; i < 10; i++) flat(0.385 + i * 0.0211, 0.415, 0.0145, 0.036, i === 1 ? '#e0413c' : button, 0.013);
    for (let i = 0; i < 9; i++) flat(0.61 + (i % 3) * 0.016, 0.18 + Math.floor(i / 3) * 0.11, 0.012, 0.042, i === 2 ? '#e0413c' : button, 0.013);
    flat(0.384, 0.2, 0.022, 0.035, button, 0.013);
    flat(0.384, 0.31, 0.022, 0.035, button, 0.013);
    // 右の面: パッドとボタン
    const pad = pale ? '#e2c4ff' : '#c4f6ff';
    for (let i = 0; i < 4; i++) {
      flat(0.689 + i * 0.0245, 0.21, 0.019, 0.05, [pale ? '#d9d6ce' : '#f4f2ee', '#2c3f8a', '#2c3f8a', pale ? '#d9d6ce' : '#f4f2ee'][i], 0.013);
      for (const y of [0.3, 0.39]) flat(0.689 + i * 0.0245, y, 0.02, 0.068, pad, 0.014, 0.01);
    }
    for (let i = 0; i < 9; i++) flat(0.797 + (i % 3) * 0.018, 0.2 + Math.floor(i / 3) * 0.1, 0.013, 0.033, button, 0.013);
  } else if (p.kbShape === 1) {
    for (const x of [0.062, 0.1]) { // 音を変える丸いホイール2つ
      flat(x, 0.155, 0.027, 0.22, '#0d0e11', 0.001, 0.006);
      b.add(new THREE.CylinderGeometry(0.032, 0.032, 0.016, 14).rotateZ(PI / 2).translate(-U(x), top - 0.008, Z(0.155)), '#4b4d55');
      put(0.017, 0.004, 0.006, U(x), top + 0.025, Z(0.155), '#c9ccd3');
    }
    flat(0.4985, 0.21, 0.737, 0.3, panel, 0.004, 0.008);
    { // 操作面を囲む、角の丸い細い線
      const x = 0.3685 * w;
      const z = 0.15 * d;
      const r = 0.022;
      const at = V(-U(0.4985), top + 0.009, Z(0.21));
      const line = pale ? '#77797f' : '#c3c6cd';
      for (const s of [-1, 1]) {
        b.add(box((x - r) * 2, 0.002, 0.004, V(at.x, at.y, at.z + s * z)), line);
        b.add(box(0.004, 0.002, (z - r) * 2, V(at.x + s * x, at.y, at.z)), line);
        for (const t of [-1, 1]) b.add(new THREE.RingGeometry(r - 0.002, r + 0.002, 4, 1, 0, PI / 2).rotateZ(Math.atan2(-t, s) - PI / 4).rotateX(-PI / 2).translate(at.x + s * (x - r), at.y + 0.001, at.z + t * (z - r)), line);
      }
    }
    // 左: 長いスライダー1本と、9本のスライダー
    slider(0.16, 0.11, 0.32, 0.35, cap);
    for (let i = 0; i < 9; i++) {
      slider(0.19 + i * 0.016, 0.22, 0.335, [0.2, 0.55, 0.35, 0.8, 0.45, 0.65, 0.3, 0.7, 0.5][i], cap);
      flat(0.19 + i * 0.016, 0.155, 0.011, 0.033, button, 0.011);
    }
    // 中: 短いスライダーと色の付いたボタン、液晶、横長のボタン8つ
    ['#c6ee4a', '#8f7bff', '#52d96b'].forEach((c, i) => {
      slider(0.353 + i * 0.0215, 0.11, 0.23, [0.3, 0.6, 0.45][i], cap);
      flat(0.353 + i * 0.0215, 0.29, 0.015, 0.042, c, 0.012);
    });
    flat(0.4425, 0.145, 0.064, 0.11, '#08090c', 0.01, 0.006);
    flat(0.4425, 0.145, 0.055, 0.084, '#5a5cf0', 0.014, 0.003);
    for (const [x, y, bw] of [[0.433, 0.125, 0.03], [0.445, 0.162, 0.042]]) flat(x, y, bw, 0.013, '#e8ecff', 0.016, 0.002);
    for (let i = 0; i < 8; i++) flat(0.4245 + i * 0.0205, 0.285, 0.0165, 0.038, i === 0 ? '#ffffff' : button, 0.012);
    knob(U(0.562), Z(0.16), 0.015, pale ? '#2b2b30' : '#80848e');
    // 右: つまみ、光るボタン、短いスライダー
    const turn = pale ? '#2b2b30' : '#14151a';
    const mark = (x, y) => { knob(U(x), Z(y), 0.0125, turn, 0.022); put(0.003, 0.002, 0.012, U(x), top + 0.029, Z(y) + 0.005, '#e8e9ee'); };
    for (const x of [0.602, 0.638, 0.674, 0.709, 0.746, 0.781, 0.834]) mark(x, 0.125);
    for (const x of [0.602, 0.638, 0.746, 0.781]) mark(x, 0.23);
    for (let i = 0; i < 5; i++) flat(0.602 + i * 0.036, 0.315, 0.018, 0.038, '#d4f56a', 0.012);
    for (let i = 0; i < 3; i++) slider(0.81 + i * 0.0165, 0.19, 0.33, [0.4, 0.6, 0.3][i], cap);
  }
  const m = meshOf(b);
  m.userData = { keytar: !!type.keytar, top: h / 2 + 0.03, depth: d, width: w };
  return m;
}
/** キーボードのスタンド。高さ height の上にのせる（原点は床） */
export function createStand(type, w, height) {
  const b = builder();
  const c = '#4a4a55';
  const rubber = '#17171b';
  const x = w * 0.36;
  const foot = (px, z) => b.add(sphere(V(px, 0.014, z), 0.026, 0.016, 0.026), rubber);
  /** 鍵盤を受ける横棒。上にゴムを巻く */
  const arm = (px, from, to) => {
    b.add(rod(V(px, height - 0.018, from), V(px, height - 0.018, to), 0.016), c);
    for (const z of [from + 0.02, to - 0.02]) b.add(rod(V(px, height - 0.018, z - 0.022), V(px, height - 0.018, z + 0.022), 0.022), rubber);
  };
  if (type === 0) { // X の形
    for (const z of [-0.075, 0.075]) {
      b.add(rod(V(-x, 0.02, z), V(x, height - 0.02, z), 0.018), c);
      b.add(rod(V(x, 0.02, z), V(-x, height - 0.02, z), 0.018), c);
    }
    b.add(rod(V(0, height / 2, -0.1), V(0, height / 2, 0.1), 0.012), METAL); // 交わる所の軸
    for (const sx of [-x, x]) {
      arm(sx, -0.12, 0.12);
      b.add(rod(V(sx, 0.022, -0.13), V(sx, 0.022, 0.13), 0.018), c);
      for (const z of [-0.13, 0.13]) foot(sx, z);
    }
  } else if (type === 1) { // 4本脚
    for (const sx of [-x, x]) {
      for (const z of [-0.09, 0.09]) {
        b.add(rod(V(sx * 1.1, 0.02, z * 1.6), V(sx, height - 0.018, z), 0.018), c);
        foot(sx * 1.1, z * 1.6);
      }
      arm(sx, -0.11, 0.11);
    }
    for (const z of [-0.09, 0.09]) b.add(rod(V(-x, height - 0.03, z), V(x, height - 0.03, z), 0.012), c);
  } else { // Z の形
    for (const sx of [-x, x]) {
      b.add(rod(V(sx, 0.022, -0.14), V(sx, 0.022, 0.18), 0.018), c);
      b.add(rod(V(sx, 0.022, 0.18), V(sx, height - 0.02, -0.09), 0.022), c);
      arm(sx, -0.12, 0.13);
      for (const z of [-0.14, 0.18]) foot(sx, z);
    }
    b.add(rod(V(-x, 0.022, 0.18), V(x, 0.022, 0.18), 0.014), c);
  }
  return meshOf(b);
}
/* ----- ドラムとマイク ----- */
export function createDrums() {
  const b = builder();
  const drum = (r, h, x, y, z, color, tilt = 0) => {
    b.add(new THREE.CylinderGeometry(r, r, h, 18).rotateX(tilt).translate(x, y, z), color);
    b.add(new THREE.CylinderGeometry(r * 0.94, r * 0.94, 0.008, 18).translate(0, h / 2 + 0.004, 0).rotateX(tilt).translate(x, y, z), '#f4efe6');
  };
  drum(0.24, 0.2, 0, 0.24, 0.62, '#d13f3c', PI / 2);
  drum(0.13, 0.12, -0.36, 0.52, 0.42, '#d13f3c');
  drum(0.11, 0.11, -0.13, 0.62, 0.6, '#d13f3c', -0.25);
  drum(0.11, 0.11, 0.14, 0.62, 0.6, '#d13f3c', -0.25);
  drum(0.15, 0.24, 0.42, 0.34, 0.42, '#d13f3c');
  for (const [x, y] of [[-0.36, 0.46], [0.42, 0.22]]) b.add(rod(V(x, 0, 0.42), V(x, y, 0.42), 0.014), METAL);
  for (const [x, y, z, r] of [[-0.66, 0.82, 0.5, 0.2], [0.68, 0.86, 0.46, 0.22], [-0.62, 0.62, 0.12, 0.13]]) {
    b.add(rod(V(x, 0, z), V(x, y, z), 0.012), METAL);
    b.add(new THREE.CylinderGeometry(r * 0.15, r, 0.022, 20).translate(x, y, z), '#e8c25a');
  }
  b.add(cylinder(0.16, 0.16, 0.05, V(0, 0.22, -0.02)), DARK);
  b.add(rod(V(0, 0, -0.02), V(0, 0.2, -0.02), 0.03), METAL);
  return meshOf(b);
}
export function createSticks() {
  const b = builder();
  b.add(rod(V(0, 0, 0), V(0, 0, 0.3), 0.012), '#e6c592');
  return meshOf(b);
}
export function createMicStand() {
  const b = builder();
  b.add(cylinder(0.14, 0.15, 0.025, V(0, 0.012, 0), 16), DARK);
  b.add(rod(V(0, 0, 0), V(0, 0.92, -0.05), 0.012), METAL);
  return meshOf(b);
}
/** 足元 base から立ち、上で tip（マイクの位置）へ腕を伸ばすスタンド */
export function createMicBoom(base, tip) {
  const b = builder();
  const joint = V(base.x, tip.y - 0.12, base.z);
  b.add(cylinder(0.11, 0.12, 0.025, V(base.x, 0.012, base.z), 16), DARK);
  b.add(rod(base, joint, 0.012), METAL);
  b.add(rod(joint, V(tip.x, tip.y - 0.11, tip.z + 0.02), 0.011), METAL);
  return meshOf(b);
}
export function createMic() {
  const b = builder();
  b.add(limb(V(0, -0.11, 0.02), V(0, -0.02, 0), 0.022, 0.028), DARK);
  b.add(sphere(V(0, 0.012, 0), 0.052), '#8b919c');
  return meshOf(b);
}
/* ----- 好きなもの（手に持つ物） ----- */
export function createCake() {
  const b = builder();
  b.add(new THREE.CylinderGeometry(0.14, 0.11, 0.022, 20), '#cfe0f0');
  const wedge = (r, h, y) => new THREE.CylinderGeometry(r, r, h, 10, 1, false, -0.55, 1.1).translate(0, y, -r / 2);
  b.add(wedge(0.17, 0.05, 0.036), '#ffe3a8');
  b.add(wedge(0.171, 0.016, 0.068), '#f4788a');
  b.add(wedge(0.17, 0.045, 0.098), '#ffe3a8');
  b.add(wedge(0.175, 0.022, 0.13), '#fffaf4');
  b.add(sphere(V(0, 0.17, 0.02), 0.035, 0.042, 0.035), '#e0414a');
  b.add(sphere(V(0, 0.212, 0.02), 0.022, 0.008, 0.022, 6, 4), '#4f9a50');
  return meshOf(b);
}
/** フォーク・はし。原点が持ち手で、+y の先が口へ向く（長さは scale.y で合わせる） */
export function createFork() {
  const b = builder();
  b.add(new THREE.CylinderGeometry(0.01, 0.01, 0.85, 6).translate(0, 0.42, 0), '#aab2c0');
  b.add(box(0.045, 0.16, 0.012, V(0, 0.92, 0)), '#aab2c0');
  b.add(sphere(V(0, 0.99, 0), 0.04, 0.08, 0.035, 8, 6), '#fff3d8');
  return meshOf(b);
}
export function createChopsticks() {
  const b = builder();
  for (const x of [-0.018, 0.018]) b.add(box(0.014, 1, 0.014, V(x, 0.5, 0)), '#a8703f');
  b.add(tube([V(-0.02, 0.97, 0), V(0.02, 0.92, 0.01), V(-0.015, 0.86, 0), V(0.02, 0.8, 0)], 0.016, false, 8), '#ffe08a');
  return meshOf(b);
}
export function createRamen() {
  const b = builder();
  b.add(lathe([[0.001, 0], [0.07, 0], [0.075, 0.02], [0.155, 0.11], [0.165, 0.125], [0.14, 0.12]], 20), '#d8483c');
  b.add(cylinder(0.142, 0.142, 0.008, V(0, 0.108, 0), 20), '#f0b65c');
  b.add(tube([V(-0.09, 0.12, 0.02), V(-0.03, 0.128, -0.05), V(0.03, 0.12, 0.05), V(0.09, 0.124, -0.02)], 0.012, false, 12), '#ffe08a');
  b.add(sphere(V(-0.06, 0.125, -0.05), 0.05, 0.012, 0.045), '#c98566');
  b.add(box(0.07, 0.09, 0.012, V(0.07, 0.15, -0.07)), '#2f4a36');
  b.add(sphere(V(0.05, 0.128, 0.05), 0.04, 0.012, 0.035), '#fffaf0');
  b.add(sphere(V(0.05, 0.138, 0.05), 0.018, 0.008, 0.018, 6, 4), '#f2a62c');
  return meshOf(b);
}
export function createRenge() {
  const b = builder();
  b.add(sphere(V(0, 0, 0), 0.045, 0.018, 0.035), '#fffdf4');
  b.add(limb(V(0.03, 0.005, 0), V(0.13, 0.04, -0.01), 0.011), '#fffdf4');
  return meshOf(b);
}
export function createGyoza() {
  const b = builder();
  b.add(sphere(V(0, 0, 0), 0.055, 0.032, 0.03), '#f2d9a4');
  b.add(sphere(V(0, -0.012, 0), 0.048, 0.02, 0.026), '#c98a3e');
  for (const x of [0, 0.02]) b.add(rod(V(0.03 + x, 0.005, 0.012), V(0.16 + x, 0.06, 0.012), 0.007), '#a8703f');
  return meshOf(b);
}
export function createGyozaPlate() {
  const b = builder();
  b.add(new THREE.CylinderGeometry(0.13, 0.1, 0.02, 18), '#fffdf8');
  for (const x of [-0.05, 0.02]) b.add(sphere(V(x, 0.03, 0), 0.03, 0.022, 0.06), '#f2d9a4');
  return meshOf(b);
}
export function createIce() {
  const b = builder();
  b.add(new THREE.ConeGeometry(0.07, 0.18, 12).rotateX(PI).translate(0, -0.02, 0), '#d99a4e');
  b.add(sphere(V(0, 0.09, 0), 0.085), '#f59ab5');
  b.add(sphere(V(0, 0.2, 0), 0.07), '#fff0c9');
  return meshOf(b);
}
export function createCoffee() {
  const b = builder();
  b.add(new THREE.CylinderGeometry(0.075, 0.062, 0.14, 16), '#f6f1ea');
  b.add(new THREE.CylinderGeometry(0.067, 0.067, 0.004, 16).translate(0, 0.071, 0), '#6e4128');
  b.add(new THREE.CylinderGeometry(0.0765, 0.07, 0.045, 16), '#d9594c');
  b.add(new THREE.TorusGeometry(0.04, 0.012, 6, 12).translate(0.086, 0, 0), '#f6f1ea');
  return meshOf(b);
}
/** 紅茶。ソーサー付きのカップ（手に持つときは saucer = false） */
export function createTea(saucer = true) {
  const b = builder();
  b.add(new THREE.CylinderGeometry(0.06, 0.036, 0.075, 16), '#fbf7f0');
  b.add(new THREE.CylinderGeometry(0.052, 0.052, 0.004, 16).translate(0, 0.037, 0), '#b8591f');
  b.add(new THREE.TorusGeometry(0.026, 0.008, 6, 12).translate(0.066, 0.002, 0), '#fbf7f0');
  if (saucer) b.add(new THREE.CylinderGeometry(0.1, 0.075, 0.012, 20).translate(0, -0.046, 0), '#fbf7f0');
  return meshOf(b);
}
/** ひらいた本。紙の面が +z、原点は中央 */
export function createBook() {
  const b = builder();
  for (const s of [-1, 1]) {
    b.add(new THREE.BoxGeometry(0.19, 0.24, 0.022).translate(s * 0.095, 0, 0).rotateY(-s * 0.32), '#4f79b8');
    b.add(new THREE.BoxGeometry(0.17, 0.215, 0.012).translate(s * 0.09, 0, 0.016).rotateY(-s * 0.32), '#fffaf0');
    for (let i = 0; i < 4; i++) b.add(new THREE.BoxGeometry(0.11, 0.009, 0.002).translate(s * 0.09, 0.06 - i * 0.038, 0.024).rotateY(-s * 0.32), '#8f8a80');
  }
  return meshOf(b);
}
export function createPhone() {
  const b = builder();
  b.add(box(0.1, 0.18, 0.022), '#3a3f4a');
  b.add(box(0.082, 0.15, 0.004, V(0, 0, -0.013)), '#8fd0f0');
  b.add(sphere(V(-0.025, 0.055, 0.012), 0.014, 0.014, 0.006, 6, 4), '#14141a');
  return meshOf(b);
}
let duelCard = null;
/** カードの材質。絵が届くまでは青い無地（地図の無い材質は真っ黒に写る） */
function duelCardLook() {
  if (!duelCard) {
    const edge = new THREE.MeshStandardMaterial({ color: '#16161c', roughness: 0.5 });
    const face = new THREE.MeshStandardMaterial({ color: '#1f2f86', roughness: 0.35, metalness: 0.05 });
    const ready = new Promise((resolve) => {
      new THREE.TextureLoader().load('assets/duel_masters.jpg', (map) => {
        map.colorSpace = THREE.SRGBColorSpace;
        map.anisotropy = 4;
        face.map = map;
        face.color.set('#ffffff');
        face.needsUpdate = true;
        resolve();
      }, undefined, resolve);
    });
    duelCard = { materials: [edge, edge, edge, edge, face, face], ready };
  }
  return duelCard;
}
/** カードの絵が届いたら解決する。届かなくても止めない */
export const duelCardReady = () => duelCardLook().ready;
export function createDuelCard() {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(0.247, 0.345, 0.01), duelCardLook().materials);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}
export function createCamera() {
  const b = builder();
  b.add(box(0.25, 0.15, 0.09), '#3d3a42');
  b.add(box(0.25, 0.045, 0.094, V(0, 0.05, 0)), '#c3c8d2');
  b.add(box(0.075, 0.04, 0.07, V(-0.06, 0.095, 0)), '#3d3a42');
  b.add(new THREE.CylinderGeometry(0.058, 0.062, 0.07, 16).rotateX(PI / 2).translate(0.02, -0.01, 0.075), '#2c2a30');
  b.add(circle(0.038, 0.02, -0.01, 0.112), '#5b8fd0');
  return meshOf(b);
}
export function createConsole() {
  const b = builder();
  b.add(box(0.34, 0.16, 0.04), '#6a5fb8');
  b.add(box(0.17, 0.12, 0.004, V(0, 0, -0.022)), '#bdeed4');
  for (const s of [-1, 1]) b.add(sphere(V(s * 0.13, 0, -0.022), 0.028, 0.028, 0.012, 8, 6), '#f1c232');
  return meshOf(b);
}
export function createBall() {
  const b = builder();
  b.add(sphere(V(0, 0, 0), 0.13, 0.13, 0.13, 16, 12), '#f8f6f2');
  const spots = [[0, 1, 0], [0, 0, 1], [1, 0, 0], [-1, 0, 0], [0, 0, -1], [0, -1, 0]];
  for (const [x, y, z] of spots) b.add(new THREE.CircleGeometry(0.045, 5).translate(0, 0, 0.131).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 0, 1), V(x, y, z))), DARK);
  return meshOf(b);
}
export function createBouquet() {
  const b = builder();
  b.add(new THREE.ConeGeometry(0.11, 0.24, 10, 1, true).rotateX(PI).translate(0, -0.02, 0), '#f3d9a8');
  const colors = ['#e65f7e', '#f1c232', '#ffffff', '#8a62c0', '#e65f7e', '#f08a3c', '#f1c232'];
  colors.forEach((c, i) => {
    const a = i / 6 * PI * 2;
    const r = i === 6 ? 0 : 0.085;
    const at = V(Math.cos(a) * r, 0.14 + (i === 6 ? 0.05 : 0), Math.sin(a) * r);
    b.add(rod(V(0, -0.05, 0), at, 0.007, 4), '#4f9a50');
    b.add(sphere(at, 0.048, 0.04, 0.048, 8, 6), c);
    b.add(sphere(at.clone().add(V(0, 0.034, 0)), 0.017, 0.012, 0.017, 6, 4), i % 2 ? '#fff6c2' : '#d9912a');
  });
  return meshOf(b);
}
/** 風呂敷包み。原点は包みの中央 */
export function createBundle() {
  const b = builder();
  const green = '#3f8f5a';
  b.add(sphere(V(0, 0, 0), 0.24, 0.19, 0.19, 18, 12), green);
  for (const [x, y, z] of [[0, 0.05, 0.19], [-0.12, -0.04, 0.165], [0.12, -0.04, 0.165], [0, -0.13, 0.142], [-0.19, 0.06, 0.11], [0.19, 0.06, 0.11], [0, 0.05, -0.19], [-0.12, -0.04, -0.165], [0.12, -0.04, -0.165]]) {
    b.add(sphere(V(x, y, z), 0.034, 0.034, 0.014, 8, 6), '#f4efe2');
  }
  b.add(sphere(V(0, 0.19, 0), 0.05), green);
  for (const s of [-1, 1]) b.add(limb(V(0, 0.19, 0), V(s * 0.14, 0.27, 0), 0.045, 0.012), green);
  return meshOf(b);
}
/** 猫。正面は +z、足元が原点。userData.tail を振る */
export function createCat() {
  const b = builder();
  const fur = '#f0b36a';
  b.add(sphere(V(0, 0.17, -0.02), 0.13, 0.17, 0.15), fur);
  b.add(sphere(V(0, 0.15, 0.09), 0.08, 0.12, 0.06), '#fff3e0');
  b.add(sphere(V(0, 0.4, 0.04), 0.14, 0.12, 0.12), fur);
  for (const s of [-1, 1]) {
    b.add(new THREE.ConeGeometry(0.055, 0.1, 4).rotateZ(-s * 0.35).translate(s * 0.085, 0.52, 0.03), fur);
    b.add(sphere(V(s * 0.052, 0.415, 0.15), 0.017, 0.022, 0.01, 6, 4), DARK);
    b.add(limb(V(s * 0.06, 0.14, 0.09), V(s * 0.065, 0.03, 0.13), 0.038, 0.036), '#fff3e0');
  }
  b.add(sphere(V(0, 0.375, 0.163), 0.015, 0.01, 0.008, 6, 4), '#d96a6a');
  const tail = builder();
  tail.add(tube([V(0, 0, 0), V(0.16, 0.02, -0.04), V(0.22, 0.16, -0.02), V(0.17, 0.27, 0)], 0.035, false, 12), '#d98f45');
  const t = meshOf(tail);
  t.position.set(0.06, 0.06, -0.13);
  const group = new THREE.Group();
  group.add(meshOf(b), t);
  group.userData.tail = t;
  return group;
}
/** 自転車。進む向きは +z。userData.wheels を回す */
export function createBicycle() {
  const b = builder();
  const red = '#d13f3c';
  const rear = V(0, 0.25, -0.42);
  const front = V(0, 0.25, 0.48);
  const bb = V(0, 0.22, -0.02);
  const seat = V(0, 0.55, -0.16);
  const neck = V(0, 0.62, 0.32);
  for (const [a, c] of [[rear, bb], [bb, seat], [seat, rear], [seat, neck], [bb, neck], [neck, front]]) b.add(rod(a, c, 0.024), red);
  b.add(rod(neck, V(0, 0.76, 0.3), 0.018), METAL);
  b.add(rod(V(-0.34, 0.77, 0.27), V(0.34, 0.77, 0.27), 0.018), METAL);
  b.add(sphere(seat.clone().add(V(0, 0.035, 0)), 0.075, 0.035, 0.12), DARK);
  const frame = meshOf(b);
  const group = new THREE.Group();
  group.add(frame);
  const wheels = [rear, front].map((at) => {
    const w = builder();
    w.add(new THREE.TorusGeometry(0.22, 0.032, 6, 20).rotateY(PI / 2), DARK);
    for (let i = 0; i < 3; i++) w.add(box(0.008, 0.42, 0.008).rotateX(i * PI / 3), METAL);
    const m = meshOf(w);
    m.position.copy(at);
    group.add(m);
    return m;
  });
  group.userData.wheels = wheels;
  return group;
}
/** 犬。正面は +z。脚の骨を前後に振って歩く */
export function createDog() {
  const names = ['body', 'f1', 'f2', 'b1', 'b2', 'tail'];
  const at = { body: V(0, 0.19, 0), f1: V(-0.07, 0.16, 0.12), f2: V(0.07, 0.16, 0.12), b1: V(-0.07, 0.16, -0.12), b2: V(0.07, 0.16, -0.12), tail: V(0, 0.25, -0.2) };
  const b = builder(names);
  const fur = '#e3a55f';
  b.add(limb(V(0, 0.2, -0.13), V(0, 0.22, 0.11), 0.11, 0.115), fur, { bone: 'body' });
  b.add(sphere(V(0, 0.4, 0.2), 0.14, 0.13, 0.13), fur, { bone: 'body' });
  b.add(sphere(V(0, 0.365, 0.31), 0.075, 0.06, 0.07), '#fbe6c6', { bone: 'body' });
  b.add(sphere(V(0, 0.385, 0.375), 0.028), '#4a2c24', { bone: 'body' });
  for (const s of [-1, 1]) {
    b.add(sphere(V(s * 0.052, 0.43, 0.315), 0.018), '#2b201d', { bone: 'body' });
    b.add(sphere(V(s * 0.13, 0.41, 0.18), 0.04, 0.09, 0.06), '#a9663a', { bone: 'body' });
  }
  b.add(new THREE.TorusGeometry(0.095, 0.018, 6, 16).rotateX(PI / 2 - 0.5).translate(0, 0.3, 0.15), '#d2453f', { bone: 'body' });
  for (const n of ['f1', 'f2', 'b1', 'b2']) b.add(limb(at[n], V(at[n].x, 0.035, at[n].z), 0.042, 0.038), fur, { bone: n });
  b.add(limb(at.tail, V(0, 0.38, -0.29), 0.035, 0.022), '#a9663a', { bone: 'tail' });
  const bones = names.map((n) => {
    const bone = new THREE.Bone();
    bone.position.copy(at[n]).sub(n === 'body' ? V() : at.body);
    return bone;
  });
  bones.slice(1).forEach((bone) => bones[0].add(bone));
  const g = new THREE.SkinnedMesh(b.build(), paint);
  g.add(bones[0]);
  g.updateMatrixWorld(true);
  g.bind(new THREE.Skeleton(bones));
  g.frustumCulled = false;
  const group = new THREE.Group();
  group.add(g);
  group.userData.walk = (phase) => {
    bones.slice(1, 5).forEach((bone, i) => { bone.rotation.x = Math.sin(phase + (i === 0 || i === 3 ? 0 : PI)) * 0.55; });
    bones[5].rotation.z = Math.sin(phase * 1.7) * 0.5;
  };
  return group;
}
/** 寝るときの敷き布団・枕・掛けぶとん。体は高さ 0.37 で横になり、頭は枕にのる */
export function createBed() {
  const b = builder();
  const half = (x, len, ry, rz, color) => b.add(new THREE.CylinderGeometry(1, 1, len, 20, 1, false, 0, PI).rotateZ(PI / 2).scale(1, ry, rz).translate(x, 0.13, 0), color);
  b.add(box(2.45, 0.13, 1.24, V(0.2, 0.065, 0)), '#f0b7a4');
  half(0.72, 1.22, 0.62, 0.59, '#8fb5dc');
  half(0.08, 0.1, 0.635, 0.605, '#fffdf8');
  b.add(sphere(V(-0.48, 0.13, -0.02), 0.52, 0.1, 0.5, 18, 10), '#fffdf8');
  return meshOf(b);
}
export function createZ() {
  const b = builder();
  b.add(box(0.14, 0.032, 0.03, V(0, 0.062, 0)), '#5b76c8');
  b.add(box(0.032, 0.165, 0.03).rotateZ(-0.78), '#5b76c8');
  b.add(box(0.14, 0.032, 0.03, V(0, -0.062, 0)), '#5b76c8');
  return meshOf(b);
}
/* ----- ピクニックの食べ物 ----- */
export function createOnigiri() {
  const b = builder();
  b.add(slab(outline([[-0.09, -0.055], [0.09, -0.055], [0.015, 0.1], [-0.015, 0.1]], false), 0.055, 0, 0.022), '#fbfaf4');
  b.add(box(0.075, 0.07, 0.108, V(0, -0.045, 0)), '#26372b');
  return meshOf(b);
}
export function createSandwich() {
  const b = builder();
  const tri = (z, depth, color) => b.add(slab(outline([[-0.1, -0.06], [0.1, -0.06], [-0.1, 0.1]]), depth, z, 0.004), color);
  tri(-0.035, 0.028, '#f3d9a0');
  tri(-0.01, 0.014, '#6fb25a');
  tri(0.006, 0.014, '#e8695a');
  tri(0.032, 0.028, '#f3d9a0');
  return meshOf(b);
}
/* ----- 吹き出し（絵だけ）。note heart star laugh twitter ----- */
const bubbles = new Map();
export function createBubble(icon) {
  let material = bubbles.get(icon);
  if (!material) {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 128;
    const c = canvas.getContext('2d');
    c.fillStyle = '#fff';
    c.strokeStyle = '#6a5a52';
    c.lineWidth = 5;
    c.beginPath();
    c.ellipse(64, 56, 54, 46, 0, 0, PI * 2);
    c.fill();
    c.stroke();
    c.beginPath();
    c.moveTo(42, 96); c.lineTo(30, 122); c.lineTo(64, 101);
    c.fill();
    c.stroke();
    c.fillRect(40, 90, 28, 10);
    c.lineCap = 'round';
    c.lineJoin = 'round';
    if (icon === 'note') {
      c.fillStyle = c.strokeStyle = '#4a72c0';
      c.lineWidth = 8;
      c.beginPath(); c.moveTo(53, 74); c.lineTo(53, 34); c.lineTo(86, 27); c.lineTo(86, 66); c.stroke();
      for (const [x, y] of [[44, 75], [77, 68]]) { c.beginPath(); c.ellipse(x, y, 11, 8, -0.4, 0, PI * 2); c.fill(); }
    } else if (icon === 'heart') {
      c.fillStyle = '#e65f7e';
      c.beginPath(); c.moveTo(64, 84); c.bezierCurveTo(18, 52, 40, 20, 64, 42); c.bezierCurveTo(88, 20, 110, 52, 64, 84); c.fill();
    } else if (icon === 'star') {
      c.fillStyle = '#f1b52c';
      c.beginPath();
      for (let i = 0; i < 10; i++) { const a = i / 10 * PI * 2 - PI / 2; const r = i % 2 ? 15 : 33; c.lineTo(64 + Math.cos(a) * r, 58 + Math.sin(a) * r); }
      c.fill();
    } else if (icon === 'twitter') {
      c.save();
      c.fillStyle = '#1d9bf0';
      c.translate(31, 24);
      c.scale(2.75, 2.75);
      c.fill(new Path2D('M23.953 4.57a10 10 0 01-2.825.775 4.958 4.958 0 002.163-2.723c-.951.555-2.005.959-3.127 1.184a4.92 4.92 0 00-8.384 4.482C7.69 8.095 4.067 6.13 1.64 3.162a4.822 4.822 0 00-.666 2.475c0 1.71.87 3.213 2.188 4.096a4.904 4.904 0 01-2.228-.616v.06a4.923 4.923 0 003.946 4.827 4.996 4.996 0 01-2.212.085 4.936 4.936 0 004.604 3.417 9.867 9.867 0 01-6.102 2.105c-.39 0-.779-.023-1.17-.067a13.995 13.995 0 007.557 2.209c9.053 0 13.998-7.496 13.998-13.985 0-.21 0-.42-.015-.63A9.935 9.935 0 0024 4.59z'));
      c.restore();
    } else { // 笑い声の線
      c.strokeStyle = '#e8873a';
      c.lineWidth = 9;
      for (const [x1, y1, x2, y2] of [[36, 40, 48, 50], [64, 26, 64, 44], [92, 40, 80, 50]]) { c.beginPath(); c.moveTo(x1, y1); c.lineTo(x2, y2); c.stroke(); }
      c.beginPath(); c.arc(64, 58, 24, 0.15 * PI, 0.85 * PI); c.stroke();
    }
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    material = new THREE.SpriteMaterial({ map, depthWrite: false });
    bubbles.set(icon, material);
  }
  const sprite = new THREE.Sprite(material);
  sprite.scale.setScalar(0.55);
  return sprite;
}
/** 物の形を捨てる（共通の材質と吹き出しの絵は残す） */
export function disposeItem(object) {
  object.traverse((o) => { if (o.isMesh) o.geometry.dispose(); if (o.isSkinnedMesh) o.skeleton.dispose(); });
  object.removeFromParent();
}
