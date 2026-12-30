/* 楽器の3D: つまみ。組み立ては guitar_build.js */
import * as THREE from './toon/vendor/three.module.js';
import { darker, PI, box, V } from './face_shapes.js';
import { circle } from './guitar_geometry.js';
import { METAL } from './guitar_paint.js';
import { MM } from './guitar_rules.js';
import { DIGITS, strokes, lettering } from './guitar_knob_print.js';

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
  flat: { r: 8.4, tall: 14.5, band: [0.03, 0.84], dome: 0, cells: [58, 10] }, // プレベ。平らな上の面
  dome: { r: 9.5, tall: 17.5, band: [0.03, 0.72], dome: 3, cells: [72, 10] }, // 上の面が丸い
  barrel: { r: 9.5, tall: 17, band: [0.03, 0.86], dome: 0, cells: [64, 11] }, // テレキャスター
  drum: { r: 10, tall: 16, band: [0.05, 0.86], dome: 0, cells: [88, 10] }, // レブスター。細かい刻みと、みがいた平らな上の面
  ray: { r: 9, tall: 17, band: [0.2, 0.8], dome: 0.8, cells: [40, 6] }, // スティングレイ。上下に刻みの無い帯
  abalone: { r: 9.5, tall: 16, band: [0.03, 0.8], dome: 0.6, cells: [72, 10], shell: 7.9 }, // 上に貝をはめたもの。shell = 貝の半径
  domeBass: { r: 8.4, tall: 15, band: [0.03, 0.72], dome: 2.6, cells: [48, 6] }, // 面の数の残りが少ない TRBX 用
  domeLight: { r: 9, tall: 16, band: [0.03, 0.72], dome: 2.8, cells: [36, 5], sides: 18 }, // 同じく、パシフィカ用
};
export function knurledKnob(b, { kind, x, y, z, color, detail }) {
  const fine = detail > 2;
  const { r: wide, tall: height, band, dome, cells: [around, rows], sides = around > 60 ? 48 : 24, shell } = KNURLS[kind];
  const [r, tall] = [wide * MM, height * MM];
  const [low, high] = [tall * band[0], tall * band[1]];
  const add = (g, hex = color) => b.add(g.rotateX(PI / 2).translate(x, y, z), hex, { finish: 'metal' });
  const lathe = (line) => add(new THREE.LatheGeometry(line.map(([w, h]) => new THREE.Vector2(w, h)), fine ? sides : 20));
  const deep = 0.3 * MM;
  lathe([[r, 0], [r, low], [r - deep, low + deep]]);
  if (dome) {
    const side = tall - dome * MM; // 丸みの始まり
    lathe([[r - deep, high - deep], [r, high], [r, side], ...[0.35, 0.62, 0.85, 1].map((t) => [r * (1 - 0.32 * t ** 2.2), side + dome * MM * 0.72 * Math.sin(t * PI / 2)]), [r * 0.36, tall - dome * MM * 0.07], [0, tall]]);
  } else {
    lathe([[r - deep, high - deep], [r, high], [r, tall - 0.5 * MM], [r - 0.15 * MM, tall - 0.15 * MM], [r - 0.5 * MM, tall]]);
    lathe([[r - 0.5 * MM, tall], [0, tall]]);
  }
  if (shell) { // 縁より少し盛り上がった貝
    const R = shell * MM;
    b.add(new THREE.LatheGeometry([[R, tall - 0.7 * MM], [R * 0.96, tall + 0.1 * MM], [R * 0.7, tall + 0.65 * MM], [R * 0.35, tall + 0.9 * MM], [0, tall + 0.98 * MM]].map(([w, h]) => new THREE.Vector2(w, h)), fine ? 32 : 14).rotateX(PI / 2).translate(x, y, z), '#8f9a86', { finish: 'guard:abalone' });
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
  if (dome > 1) { // 六角の穴の黒いネジ
    screw(new THREE.CircleGeometry(2 * MM, 14), 0.16, '#2a2a2e');
    screw(new THREE.CircleGeometry(1 * MM, 6), 0.24, '#050506');
  } else {
    screw(new THREE.CircleGeometry(1.9 * MM, 14), 0.16, '#1b1b1f');
    screw(new THREE.CircleGeometry(1.6 * MM, 14), 0.22, color);
    screw(new THREE.PlaneGeometry(0.45 * MM, 3 * MM).rotateZ(0.4), 0.28, '#1b1b1f');
  }
}
/*
 * ----- 印字のある樹脂のつまみ -----
 * 長さは実物の mm。skirt などの面は [[半径, 高さ]…] の組で、組の中はなめらか、組の境は折れ目にする
 * ribs = 縦の細い溝 [下, 上, 本数, 深さ]、print = 数字を置く斜面 { line: [外, 内], tall, digits, color }、top = 上の面の高さと半径
 */
const PRINTED = {
  // ストラト: つばの広い、つや消しに近い樹脂
  strat: {
    parts: [[[12.6, 0], [12.6, 0.8]], [[12.6, 0.8], [9.5, 4.6]], [[7.9, 13.4], [8.5, 13.45], [8.3, 14.7], [7.5, 15.4], [0, 15.6]]],
    ribs: [[9.4, 4.6], [8.4, 13.4], 38, 0.45],
    print: { line: [[12.4, 1], [9.7, 4.35]], tall: 2.3, from: 1, color: '#33312f' },
    top: [15.62, 7.4], label: { tall: 2.1, color: '#33312f' }, finish: 'plastic', sides: 26, // ストラトは面の数の残りが少ない
  },
  // ウィッチハット（ジャズマスター、テレキャスター・カスタム）: 広いつばと細い筒、みがいた金属のふた
  witch: {
    parts: [[[14.4, 0], [14.4, 0.7]], [[14.4, 0.7], [9.4, 3.3], [7.4, 5.4]], [[5.7, 15], [6.3, 15.05], [6.1, 15.8], [5.7, 15.9]]],
    ribs: [[7.3, 5.4], [6.3, 15], 30, 0.5],
    print: { line: [[14, 0.95], [9.6, 3.3]], tall: 2.9, from: 0 },
    top: [15.8, 5.8], disc: true, label: { tall: 1.55, color: '#1c1b1f' }, finish: 'knob',
  },
  // ギブソンのトップハット: 広いつば、細かい溝の首、上へ開く頭。裏から塗った色が透明な層ごしに見える
  hat: {
    parts: [[[14, 0], [14, 0.8]], [[14, 0.8], [11.6, 2.5], [9.6, 4.6], [8.8, 6.6], [8.2, 6.6]], [[8, 9.6], [8.5, 9.65], [8.9, 11.6], [9.3, 13.6], [9.2, 15.2], [8.4, 16]], [[8.4, 16], [0, 16]]],
    ribs: [[8.7, 6.6], [8.4, 9.6], 40, 0.35],
    print: { line: [[13.7, 1.1], [10.6, 3.6]], tall: 2.4, from: 0, ticks: true },
    top: [16.02, 8.1], label: { tall: 2, color: '#6b4a16' }, finish: 'knob',
  },
  // スピードノブ: 低い円すい台。数字は側面、目盛りは上の縁
  speed: {
    parts: [[[12.9, 0], [12.7, 1.4], [11.7, 11]], [[11.7, 11], [11.3, 12], [10.6, 12.3]], [[10.6, 12.3], [0, 12.3]]],
    print: { line: [[12.75, 1.3], [11.75, 10.8]], tall: 2.6, from: 0, rim: 10.4 },
    top: [12.32, 10], finish: 'knob',
  },
};
/** 上の円板。旋盤の跡で、光が扇形に走る */
function spunDisc(put, r, z, hex, finish = 'metal') {
  const g = new THREE.RingGeometry(0.003 * r * MM, r * MM, 40, 1).translate(0, 0, z * MM);
  const angles = Array.from({ length: g.attributes.position.count }, (_, i) => Math.atan2(g.attributes.position.getY(i), g.attributes.position.getX(i))); // 置く前の角度
  const base = new THREE.Color(hex);
  put(g, hex, finish, { vertex: (i) => {
    const a = angles[i];
    return base.clone().multiplyScalar(0.8 + 0.5 * Math.abs(Math.cos(a - 0.9)) ** 5 + 0.22 * Math.abs(Math.cos(a - 2.3)) ** 12);
  } });
}
/** 縦の溝。山と谷を交互に並べる */
function ribs(put, [[r0, z0], [r1, z1], count, deep], hex, finish) {
  const list = [];
  const at = (i, r, z) => { const a = i / count * PI; const d = (r - (i % 2 ? deep : 0)) * MM; return [Math.cos(a) * d, Math.sin(a) * d, z * MM]; };
  for (let i = 0; i < count * 2; i++) {
    const [p, q, s, t] = [at(i, r0, z0), at(i + 1, r0, z0), at(i + 1, r1, z1), at(i, r1, z1)];
    list.push(...p, ...q, ...s, ...p, ...s, ...t);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(list, 3));
  g.computeVertexNormals();
  put(g, hex, finish);
}
const lathed = (line, sides) => new THREE.LatheGeometry(line.map(([r, z]) => new THREE.Vector2(r * MM, z * MM)), sides).rotateX(PI / 2);
/**
 * turn = つまみの向き。0 で、横に構えたときに上の文字がまっすぐ読める。
 * lefty = 左利き。楽器ごと裏返して描かれるので、印字（ink）は先に裏返しておく
 */
function placer(b, { x, y, z, turn = 0, lefty }) {
  const put = (g, hex, finish, more) => b.add(g.rotateZ(PI / 2 + turn).translate(x, y, z), hex, { finish, ...more });
  put.ink = (g, hex, finish = 'plastic') => put(g.scale(lefty ? -1 : 1, 1, 1), hex, finish);
  return put;
}
/** kind = PRINTED の名前、text = 上の文字、disc = 上の金属の円板の色、ink = 数字の色、finish = 樹脂の質感 */
export function printedKnob(b, kind, { hex, text, disc, ink = '#eeeade', textInk, finish = PRINTED[kind].finish, ...at }) {
  const { parts, ribs: rib, print, top: [top, wide], label, sides = 32 } = PRINTED[kind];
  const put = placer(b, at);
  for (const line of parts) put(lathed(line, sides), hex, finish);
  if (rib) ribs(put, rib, hex, finish);
  if (disc) spunDisc(put, wide, top + 0.03, disc);
  if (label && text) put.ink(strokes(lettering(text, label.tall, text.length > 4 ? 0.55 : 0.62), label.tall * 0.15, (u, v) => [u * MM, (v - label.tall / 2) * MM, (top + 0.09) * MM]), textInk || label.color);
  // 数字は外から読む向き。0 と 10 の間を手前に空ける
  const [[r0, z0], [r1, z1]] = print.line;
  const length = Math.hypot(r1 - r0, z1 - z0);
  const [lean, rise] = [(r1 - r0) / length, (z1 - z0) / length];
  const onSlope = (angle) => (u, v) => {
    const r = r0 + lean * v + rise * 0.07;
    const a = angle + u / r;
    return [Math.cos(a) * r * MM, Math.sin(a) * r * MM, (z0 + rise * v - lean * 0.07) * MM];
  };
  const step = PI / 6;
  const angle = (n) => -PI / 2 + (n + 1) * step - (print.from ? step * 0.5 * (1 - n / 10) : 0);
  const color = print.color || ink;
  const low = (length - print.tall) / 2;
  for (let n = print.from; n <= 10; n++) {
    const slope = onSlope(angle(n));
    const shift = kind === 'speed' ? 0.7 : Math.max(0.2, low);
    put.ink(strokes(lettering(String(n), print.tall), print.tall * 0.14, (u, v) => slope(u, v + shift)), color);
    if (print.ticks && n < 10) put.ink(strokes([[[0, 0.5], [0, length - 0.5]]], 0.28, onSlope(angle(n + 0.5))), color);
    if (print.rim) put.ink(strokes([[[0, 0], [0, -1.7]]], 0.35, (u, v) => { const a = angle(n) + u / print.rim; return [Math.cos(a) * (print.rim + v) * MM, Math.sin(a) * (print.rim + v) * MM, (top + 0.05) * MM]; }), color);
  }
}
/** 花の形にくぼんだ、つやのある黒いつまみ。k = 大きさ、disc = 上の金属の円板（text はその上下の2語）。円板が無ければ白い線 */
export function flutedKnob(b, { k = 1, disc, text, hex = '#0c0c0e', skirt = 12.6, ...at }) {
  const put = placer(b, at);
  const s = (line) => line.map(([r, z]) => [r * k, z * (k + 1) / 2]);
  put(lathed(s([[skirt, 0], [skirt, 0.7]]), 28), hex, 'knob');
  put(lathed(s([[skirt, 0.7], [8.3, 2.2]]), 28), hex, 'knob');
  const profile = s([[10.3, 2], [9.8, 13.6], [9.3, 14.9], [8.2, 15.4], [0, 15.4]]);
  const n = 48;
  const g = lathed(profile, n);
  const v = g.attributes.position;
  for (let i = 0; i < v.count; i++) { // 8つの角の間を、丸くくぼませる
    const row = i % profile.length;
    if (row > 3) continue;
    const c = 1 - [0.12, 0.16, 0.16, 0.1][row] * Math.abs(Math.cos(Math.floor(i / profile.length) / n * PI * 8)) ** 0.8;
    v.setX(i, v.getX(i) * c);
    v.setY(i, v.getY(i) * c);
  }
  g.computeVertexNormals();
  put(g, hex, 'knob');
  const top = 15.4 * (k + 1) / 2;
  const flat = (up) => (u, w) => [u * MM, w * MM, (top + up) * MM];
  const dot = (r, a, high) => put(new THREE.CircleGeometry(0.75 * MM * k, 10).translate(Math.cos(a) * r * k * MM, Math.sin(a) * r * k * MM, high * MM), '#f4f2ee', 'plastic');
  if (disc) {
    spunDisc(put, 7.4 * k, top + 0.05, disc);
    dot(8.4, PI / 2, top + 0.06);
    // 上下に弧で並ぶ文字
    text?.forEach((word, i) => put.ink(strokes(lettering(word, 1.7, 0.6), 0.27, (u, w) => {
      const r = i ? 6.3 - w : 4.6 + w;
      const a = i ? -PI / 2 + u / 5.4 : PI / 2 - u / 5.4;
      return flat(0.1)(Math.cos(a) * r, Math.sin(a) * r);
    }), '#1c1b1f', 'plastic'));
  } else {
    put.ink(strokes([[[0, 1.4 * k], [0, 7.6 * k]]], 0.9 * k, flat(0.05)), '#f4f2ee', 'plastic');
    if (skirt > 12) dot(11.7, PI / 2, 1.5 * (k + 1) / 2);
  }
  // 横のネジの穴
  put(new THREE.CircleGeometry(1.5 * k * MM, 12).rotateX(PI / 2).translate(0, -8.75 * k * MM, top * 0.5 * MM), '#3a3a3e', 'metal');
}
/** 指す向きへ伸びたひれのある、アンプの形のつまみ（チキンヘッド）。長さは写真の比率（台の直径 19.5mm、ひれ 31mm） */
export function chickenKnob(b, { hex, ...at }) {
  const put = placer(b, at);
  const finish = 'knob';
  put(lathed([[9.8, 0], [9.8, 1.4], [9.5, 4], [8.6, 7.6], [7.2, 9.8], [6.6, 10.4]], 30), hex, finish);
  put(lathed([[6.6, 10.4], [0, 10.6]], 30), hex, finish);
  // ひれ。[先への長さ, 高さ] の輪郭を、上から見て先細りの板にする。+y が指す向き
  const ridge = new THREE.CatmullRomCurve3([[-11, 15.4], [-7, 16.4], [0, 15.2], [7, 12.4], [13, 8.2], [17.4, 3]].map(([v, h]) => V(v, h, 0)), false, 'centripetal').getPoints(18).map(({ x, y }) => [x, y]);
  const line = [[-11.8, 0], [-11.8, 14.2], ...ridge, [18.6, 0]];
  const half = (v) => (v < 0 ? 3.2 : 3.2 - 2.4 * (v / 18.6) ** 0.9); // 厚みの半分
  const list = [];
  const tri = (...points) => { for (const [u, v, w] of points) list.push(u * MM, v * MM, w * MM); };
  const top = (v) => half(v) * 0.72; // 上へ少し細くなる
  for (let i = 0; i < line.length - 1; i++) {
    const [[v0, h0], [v1, h1]] = [line[i], line[i + 1]];
    for (const s of [1, -1]) {
      const [p, q, t, u] = [[s * half(v0), v0, 0], [s * half(v1), v1, 0], [s * (h1 ? top(v1) : half(v1)), v1, h1], [s * (h0 ? top(v0) : half(v0)), v0, h0]];
      if (s > 0) tri(p, q, t, p, t, u); else tri(p, t, q, p, u, t);
    }
    const [l0, l1] = [h0 ? top(v0) : half(v0), h1 ? top(v1) : half(v1)];
    tri([-l0, v0, h0], [l0, v0, h0], [l1, v1, h1], [-l0, v0, h0], [l1, v1, h1], [-l1, v1, h1]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(list, 3));
  g.computeVertexNormals();
  put(g, hex, finish);
  const pale = new THREE.Color(hex).convertLinearToSRGB();
  const mark = pale.r + pale.g + pale.b > 1.6 ? '#1c1b1f' : '#f4f2ee';
  const slope = ridge.filter(([v]) => v > 7.5).map(([v, h]) => [v + 0.05, h + 0.12]);
  for (let i = 0; i < slope.length - 1; i++) { // 先の白い線
    const [[v0, h0], [v1, h1]] = [slope[i], slope[i + 1]];
    const m = new THREE.BufferGeometry();
    m.setAttribute('position', new THREE.Float32BufferAttribute([[-0.45, v0, h0], [0.45, v0, h0], [0.45, v1, h1], [-0.45, v0, h0], [0.45, v1, h1], [-0.45, v1, h1]].flat().map((v) => v * MM), 3));
    m.computeVertexNormals();
    put(m, mark, 'plastic');
  }
}
/** 上の丸い木のつまみ。縁の近くに白い点 */
export function woodKnob(b, { hex, ...at }) {
  const put = placer(b, at);
  put(lathed([[9.3, 0], [9.5, 0.4], [9.5, 11.6], [9.2, 13.4], [8.3, 14.9], [6.8, 15.7], [4, 16.1], [0, 16.2]], 40), hex, 'panel');
  put(new THREE.CircleGeometry(0.8 * MM, 12).translate(0, 6.2 * MM, 15.98 * MM), '#f4f2ee', 'plastic');
  put(new THREE.CircleGeometry(1.6 * MM, 14).rotateX(PI / 2).translate(0, -9.53 * MM, 6 * MM), '#0b0706', 'plastic'); // 留めるネジの穴
}
/** 黒い金属の筒に、光る細い縁（ヤマハ BB） */
export function rimmedKnob(b, { metal, hex = '#63666d', ...at }) {
  const put = placer(b, at);
  put(lathed([[9.9, 0], [9.9, 15]], 40), hex, 'metal');
  put(lathed([[9.9, 15], [9.2, 15.9]], 40), metal, 'metal');
  spunDisc(put, 9.2, 15.9, hex);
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
/**
 * 上が透明のスピードノブ（円柱形）。真っ黒な円錐台に、映り込みだけを足す透明の殻をかぶせる。
 * 質感 'knobCore' と 'knobGlass' は instrument_real.js。寸法は裾の外の半径 R に対する [半径, 高さ]
 */
export function clearKnob(b, { x, y, z, r, lefty }) {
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
    if (lefty) digits.translate(-x, 0, 0).scale(-1, 1, 1).translate(x, 0, 0); // 楽器ごと裏返して描かれるので、先に裏返しておく
    digits.computeVertexNormals();
    b.add(digits, '#f4f2ee', { finish: 'plastic' });
  }
  // 透明の胴は、うっすら白く濁らせる。ないと向こうの色だけになり、何も無く見える
  lathe([[0.845, 0.35], [0.815, 0.92], [0.76, 0.985], [0.64, 0.99]], '#e4eaee', 'knobFrost');
  lathe([[0.64, 0.995], [0.61, 0.975], [0.56, 0.955]], '#f4f8fa', 'knobFrost'); // 上の輪
  lathe(SHELL.map(([w, h]) => [w, h]), '#000000', 'knobGlass', (w, h) => SHELL.reduce((best, [a, c, v]) => (Math.hypot(a - w, c - h) < best[0] ? [Math.hypot(a - w, c - h), v] : best), [0.06, 0])[1]);
  lathe([[0.64, 1], [0.61, 0.985], [0.5, 0.965], [0.24, 0.95]], '#000000', 'knobGlass', (w) => (w > 0.55 && w < 0.63 ? 0.07 : w > 0.45 && w < 0.55 ? 0.035 : 0)); // 上の丸い輪とくぼみ
}
