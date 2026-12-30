/* 楽器の3D: つまみ。組み立ては guitar_build.js */
import * as THREE from './toon/vendor/three.module.js';
import { darker, PI, box, V } from './face_shapes.js';
import { circle } from './guitar_geometry.js';
import { METAL } from './guitar_paint.js';
import { MM } from './guitar_rules.js';

/** リアルのつまみ。断面 [半径の倍率, 高さ] を回して作る。z = 底の高さ */
const KNOBS = {
  skirt: [[1.18, 0], [1.18, 0.0028], [0.9, 0.0046], [0.8, 0.0152], [0.68, 0.0176], [0, 0.018]],
  hat: [[1.12, 0], [1.14, 0.002], [0.88, 0.0052], [0.76, 0.0105], [0.84, 0.0162], [0.7, 0.018], [0, 0.018]],
  dome: [[1, 0], [1, 0.014], [0.985, 0.0152], [0.94, 0.0162], [0.86, 0.0168], [0.6, 0.0174], [0.3, 0.0177], [0, 0.0178]],
  knurled: [[1, 0], [1, 0.0022], [0.98, 0.0036], [0.98, 0.0148], [0.86, 0.0176], [0, 0.018]],
};
/**
 * 細かいひし形の刻みが入った金属のつまみ。r = 半径、tall = 高さ、band = 刻みの帯 [下, 上]（高さに対する割合）、dome = 上の面の盛り上がり、
 * cells = 刻みの細かさ [まわり, 縦]。長さは実物の mm。横に、留めるネジが1つ
 */
const KNURLS = {
  round: { r: 11.5, tall: 14, band: [0.29, 0.76], dome: 0, cells: [80, 9] }, // グレッチ。上と下はつるりとした円柱
  flat: { r: 8.4, tall: 14.5, band: [0.03, 0.84], dome: 0, cells: [64, 11] }, // プレベ。平らな上の面
  dome: { r: 9.5, tall: 17.5, band: [0.03, 0.72], dome: 3, cells: [72, 10] }, // 上の面が丸い
  domeBass: { r: 8.4, tall: 15, band: [0.03, 0.72], dome: 2.6, cells: [56, 6] }, // 面の数の残りが少ない TRBX 用
};
export function knurledKnob(b, { kind, x, y, z, color, detail }) {
  const fine = detail > 2;
  const { r: wide, tall: height, band, dome, cells: [around, rows] } = KNURLS[kind];
  const [r, tall] = [wide * MM, height * MM];
  const [low, high] = [tall * band[0], tall * band[1]];
  const add = (g, hex = color) => b.add(g.rotateX(PI / 2).translate(x, y, z), hex, { finish: 'metal' });
  const lathe = (line) => add(new THREE.LatheGeometry(line.map(([w, h]) => new THREE.Vector2(w, h)), fine ? (around > 60 ? 48 : 24) : 20));
  const deep = 0.3 * MM;
  lathe([[r, 0], [r, low], [r - deep, low + deep]]);
  if (dome) {
    const side = tall - dome * MM; // 丸みの始まり
    lathe([[r - deep, high - deep], [r, high], [r, side], ...[0.35, 0.62, 0.85, 1].map((t) => [r * (1 - 0.32 * t ** 2.2), side + dome * MM * 0.72 * Math.sin(t * PI / 2)]), [r * 0.36, tall - dome * MM * 0.07], [0, tall]]);
  } else {
    lathe([[r - deep, high - deep], [r, high], [r, tall - 0.5 * MM], [r - 0.15 * MM, tall - 0.15 * MM], [r - 0.5 * MM, tall]]);
    lathe([[r - 0.5 * MM, tall], [0, tall]]);
  }
  if (!fine) { lathe([[r - deep, low + deep], [r - deep, high - deep]]); return; } // 小さく見せるときは刻みを省く
  // 山と谷を互い違いに並べると、ひし形の刻みになる
  const at = (i, j) => {
    const a = i / around * PI * 2;
    const out = r + (j === 0 || j === rows ? -deep : (i + j) % 2 ? 0.12 * MM : -deep);
    return [Math.sin(a) * out, low + (high - low) * j / rows, Math.cos(a) * out];
  };
  const list = [];
  for (let j = 0; j < rows; j++) for (let i = 0; i < around; i++) {
    const [p, q, s, t] = [at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)];
    if ((i + j) % 2) list.push(...p, ...q, ...t, ...q, ...s, ...t); // 対角線は谷どうしを結ぶ
    else list.push(...p, ...q, ...s, ...p, ...s, ...t);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(list, 3));
  g.computeVertexNormals();
  add(g, darker(color, 0.06));
  const screw = (geo, out, hex) => add(geo.translate(0, (kind === 'round' ? low + 0.6 * MM : tall * 0.36), r + out * MM).rotateY(0.6), hex);
  screw(new THREE.CircleGeometry(1.9 * MM, 14), 0.16, '#1b1b1f');
  screw(new THREE.CircleGeometry(1.6 * MM, 14), 0.22, color);
  screw(new THREE.PlaneGeometry(0.45 * MM, 3 * MM).rotateZ(0.4), 0.28, '#1b1b1f');
}
export function realKnob(b, { kind, x, y, z, r, size, color, cap, line }) {
  const knurl = kind === 'knurled';
  let g = new THREE.LatheGeometry(KNOBS[kind].map(([w, h]) => new THREE.Vector2(w * r, h)), knurl ? 44 : 32);
  if (knurl) { // 側面の半径を1つおきに引っ込めて、縦の刻みにする
    const at = g.attributes.position;
    for (let i = 0; i < at.count; i++) {
      const row = i % KNOBS.knurled.length;
      if ((row === 2 || row === 3) && Math.floor(i / KNOBS.knurled.length) % 2) { at.setX(i, at.getX(i) * 0.91); at.setZ(i, at.getZ(i) * 0.91); }
    }
    g = g.toNonIndexed();
    g.computeVertexNormals();
  }
  b.add(g.rotateX(PI / 2).translate(x, y, z), color);
  if (kind === 'dome') return;
  const top = z + 0.0182;
  b.add(circle(r * Math.min(size, 0.66), x, y, top, 24), cap);
  if (line) b.add(new THREE.PlaneGeometry(r * 0.1, r * 0.55).translate(0, r * 0.3, 0).rotateZ(0.5).translate(x, y, top + 0.0004), line);
  if (kind === 'skirt') { // 裾の目盛り
    for (let i = 0; i < 11; i++) b.add(new THREE.PlaneGeometry(r * 0.055, r * 0.17).translate(0, r * 1.03, 0.0043).rotateZ((i - 5) * 0.48).translate(x, y, z), '#4a4a50');
  }
}
/** 形の決まったつまみ。fluted = 側面を6か所くぼませた黒いつまみ、stacked = 太い台に細い軸を重ねた2段 */
export function shapedKnob(b, kind, { x, y, z, r, metal, detail, hex, cap, line }) {
  const put = (geo, color, finish) => b.add(geo.rotateX(PI / 2).translate(x, y, z), color, finish && { finish });
  const n = detail > 2 ? 60 : 24;
  const profile = [[1, 0], [1, 0.0028], [0.86, 0.0048], [0.8, 0.0135], [0.74, 0.0152], [0.7, 0.0155], [0, 0.0155]];
  const g = new THREE.LatheGeometry(profile.map(([w, h]) => new THREE.Vector2(w * r, h)), n);
  const at = g.attributes.position;
  for (let i = 0; i < at.count; i++) {
    const row = i % profile.length;
    if (row < 2 || row > 5) continue;
    const k = 1 - 0.13 * Math.max(0, Math.cos(Math.floor(i / profile.length) / n * PI * 12)) ** 2; // 指の掛かるくぼみ
    at.setX(i, at.getX(i) * k);
    at.setZ(i, at.getZ(i) * k);
  }
  g.computeVertexNormals();
  put(g, hex);
  b.add(circle(r * 0.52, x, y, z + 0.0158, 24), cap || hex, cap === METAL ? { finish: 'metal' } : undefined);
  if (line) b.add(box(r * 0.1, r * 0.42, 0.0006, V(0, r * 0.68, 0)).translate(x, y, z + 0.0158), line);
}
/** 透明のノブの数字。false で出さない */
const KNOB_NUMBERS = true;
/** ブロック体の数字を線でなぞる点（幅1・高さ2の枠） */
const DIGITS = [
  [[[.25, 0], [.75, 0], [1, .35], [1, 1.65], [.75, 2], [.25, 2], [0, 1.65], [0, .35], [.25, 0]]],
  [[[.15, 1.55], [.6, 2], [.6, 0]]],
  [[[0, 1.65], [.25, 2], [.75, 2], [1, 1.65], [1, 1.3], [0, 0], [1, 0]]],
  [[[0, 1.7], [.25, 2], [.75, 2], [1, 1.7], [1, 1.3], [.7, 1.05], [.35, 1.05]], [[.7, 1.05], [1, .75], [1, .3], [.75, 0], [.25, 0], [0, .3]]],
  [[[.75, 0], [.75, 2], [0, .6], [1, .6]]],
  [[[.95, 2], [.1, 2], [0, 1.1], [.25, 1.25], [.7, 1.25], [1, .9], [1, .35], [.7, 0], [.25, 0], [0, .3]]],
  [[[.9, 1.75], [.7, 2], [.3, 2], [0, 1.6], [0, .35], [.25, 0], [.75, 0], [1, .35], [1, .85], [.75, 1.15], [.3, 1.15], [0, .85]]],
  [[[0, 2], [1, 2], [.35, 0]]],
  [[[.25, 1.05], [.05, 1.3], [.05, 1.75], [.3, 2], [.7, 2], [.95, 1.75], [.95, 1.3], [.75, 1.05], [.25, 1.05], [0, .75], [0, .3], [.25, 0], [.75, 0], [1, .3], [1, .75], [.75, 1.05]]],
  [[[.1, .25], [.3, 0], [.7, 0], [1, .4], [1, 1.65], [.75, 2], [.25, 2], [0, 1.65], [0, 1.15], [.25, .85], [.7, .85], [1, 1.15]]],
];
/**
 * 上が透明のスピードノブ（円柱形）。真っ黒な円錐台に、映り込みだけを足す透明の殻をかぶせる。
 * 質感 'knobCore' と 'knobGlass' は instrument_real.js。寸法は裾の外の半径 R に対する [半径, 高さ]
 */
export function clearKnob(b, { x, y, z, r }) {
  const R = r * 1.14;
  /** 断面を1区間ずつ回す。周りはなめらかに、断面の角は折れ目を残す */
  const lathe = (profile, color, finish, tint) => {
    for (let i = 1; i < profile.length; i++) {
      const g = new THREE.LatheGeometry([profile[i - 1], profile[i]].map(([w, h]) => new THREE.Vector2(w * R, h * R)), 32);
      b.add(g.rotateX(PI / 2).translate(x, y, z), color, { finish, tint: tint && ((at) => glint(at, tint(Math.hypot(at.x - x, at.y - y) / R, (at.z - z) / R))) });
    }
  };
  /** 殻の色。黒は映り込みだけが出る。角の所だけ少し明るくする */
  const glow = (v) => new THREE.Color().setRGB(v, v, v);
  /** 照明の側（左上）を向くほど強く光る。反対側にも弱い照り返し */
  const glint = (at, v) => {
    const side = Math.cos(Math.atan2(at.y - y, at.x - x) - PI * 0.7);
    const streak = Math.max(0, Math.sin(Math.atan2(at.y - y, at.x - x) * 5 + 1)) ** 8; // 縦の細い照り
    return glow(v * (0.8 + 6 * Math.max(0, side) ** 6 + 3 * Math.max(0, -side) ** 8) + ((at.z - z) / R > 0.3 ? 0.09 * streak : 0));
  };
  const SHELL = [[1, 0, 0.04], [1, 0.04, 0.09], [0.975, 0.07, 0], [0.87, 0.32, 0], [0.85, 0.35, 0.07], [0.82, 0.92, 0.01], [0.8, 0.96, 0.09], [0.76, 1, 0.04], [0.64, 1, 0]];
  lathe([[0.97, 0.015], [0.845, 0.32], [0.74, 0.33]], '#050506', 'knobCore'); // 黒い裾
  lathe([[0.74, 0.33], [0, 0.33]], '#050506', 'knobCore'); // 底。胴ごしにボディーの色が透けないように塞ぐ
  lathe([[0.5, 0.9], [0, 0.9]], '#050506', 'knobCore'); // 透明の下の黒い円板
  if (KNOB_NUMBERS) {
    const position = [];
    const [wide, tall, thick] = [0.075, 0.068, 0.024];
    for (let n = 0; n <= 10; n++) {
      const a = -PI / 2 + (n - 5) * (PI / 6); // 30度おき。5 が手前
      const text = String(n);
      [...text].forEach((ch, i) => {
        const left = (i - (text.length - 1) / 2) * wide * 1.7 - wide / 2;
        for (const path of DIGITS[Number(ch)]) {
          for (let k = 1; k < path.length; k++) {
            const [[u0, v0], [u1, v1]] = [path[k - 1], path[k]].map(([px, py]) => [left + px * wide, py * tall]);
            const half = thick / 2 / Math.hypot(u1 - u0, v1 - v0);
            const [du, dv] = [(u1 - u0) * half, (v1 - v0) * half]; // 線の向きに太さの半分。両端を伸ばして継ぎ目を埋める
            const corners = [[u0 - du + dv, v0 - dv - du], [u1 + du + dv, v1 + dv - du], [u1 + du - dv, v1 + dv + du], [u0 - du - dv, v0 - dv + du]];
            for (const [u, v] of [0, 1, 2, 0, 2, 3].map((n) => corners[n])) {
              const h = 0.085 + v * 0.92; // 黒い裾の斜面に沿わせて、少し浮かせる
              const out = 0.97 - 0.41 * (h - 0.015) + 0.008 + u * u; // 丸い裾に沿わせる
              position.push(x + (Math.cos(a) * out - Math.sin(a) * u) * R, y + (Math.sin(a) * out + Math.cos(a) * u) * R, z + h * R);
            }
          }
        }
      });
    }
    const digits = new THREE.BufferGeometry();
    digits.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
    digits.computeVertexNormals();
    b.add(digits, '#f4f2ee', { finish: 'plastic' });
  }
  // 透明の胴は、うっすら白く濁らせる。ないと向こうの色だけになり、何も無く見える
  lathe([[0.845, 0.35], [0.815, 0.92], [0.76, 0.985], [0.64, 0.99]], '#e4eaee', 'knobFrost');
  lathe([[0.64, 0.995], [0.61, 0.975], [0.56, 0.955]], '#f4f8fa', 'knobFrost'); // 上の輪
  lathe(SHELL.map(([w, h]) => [w, h]), '#000000', 'knobGlass', (w, h) => SHELL.reduce((best, [a, c, v]) => (Math.hypot(a - w, c - h) < best[0] ? [Math.hypot(a - w, c - h), v] : best), [0.06, 0])[1]);
  lathe([[0.64, 1], [0.61, 0.985], [0.5, 0.965], [0.24, 0.95]], '#000000', 'knobGlass', (w) => (w > 0.55 && w < 0.63 ? 0.07 : w > 0.45 && w < 0.55 ? 0.035 : 0)); // 上の丸い輪とくぼみ
}
