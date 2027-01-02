/* 楽器の3D: つまみ。組み立ては guitar_build.js */
import * as THREE from './toon/vendor/three.module.js';
import { darker, PI, box, V, real, forColor } from './face_shapes.js';
import { circle } from './guitar_geometry.js';
import { METAL } from './guitar_paint.js';
import { MM, LENS, CUT, LENS_BOX, SHELLS, NOTCH } from './guitar_rules.js';
import { strokes, lettering } from './guitar_knob_print.js';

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
  stackLow: { r: 12.5, tall: 10.8, band: [0.04, 0.93], dome: 0, cells: [72, 6], sides: 32, hex: true }, // 2段のつまみ。売られている部品の寸法
  stackTop: { r: 9.6, tall: 13.1, band: [0.08, 0.68], dome: 2.6, cells: [56, 6], sides: 28 },
};
/** ひし形の刻みの帯。軸は y、半径 r、下の端 low から上の端 high まで。deep = 谷の深さ */
export function diamondBand(r, deep, low, high, around, rows) {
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
  return g;
}
export function knurledKnob(b, { kind, x, y, z, color, detail }) {
  const fine = detail > 2;
  const { r: wide, tall: height, band, dome, cells: [around, rows], sides = around > 60 ? 48 : 24, shell, hex } = KNURLS[kind];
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
  const g = diamondBand(r, deep, low, high, around, rows);
  add(g, darker(color, 0.06));
  const screw = (geo, out, hex) => add(geo.translate(0, (kind === 'round' ? low + 0.6 * MM : tall * 0.36), r + out * MM).rotateY(0.6), hex);
  if (dome > 1 || hex) { // 六角の穴の黒いネジ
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
export const PRINTED = {
  // ストラト: つばの広い、つや消しに近い樹脂
  strat: {
    parts: [[[12.6, 0], [12.6, 0.8]], [[12.6, 0.8], [8.8, 5.46]], [[7.9, 13.4], [8.5, 13.45], [8.3, 14.7], [7.5, 15.4], [0, 15.6]]],
    ribs: [[9.4, 4.6], [8.4, 13.4], 38, 0.45],
    print: { line: [[12.4, 1], [9.7, 4.35]], tall: 2.3, from: 1, color: '#33312f' },
    top: [15.62, 7.4], label: { tall: 2.1, color: '#33312f' }, finish: 'plastic', sides: 26, // ストラトは面の数の残りが少ない
  },
  // ウィッチハット（ジャズマスター、テレキャスター・カスタム）: 広いつばと細い筒、みがいた金属のふた
  witch: {
    parts: [[[14.4, 0], [14.4, 0.7]], [[14.4, 0.7], [9.4, 3.3], [6.7, 6.13]], [[5.7, 15], [6.3, 15.05], [6.1, 15.8], [5.7, 15.9]]],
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
  // 上半分の縁を縦にえぐったスピードノブ。notch = [本数, 下の端, 幅の半分, 深さ]、print の edge = 数字の下の目盛りの長さ
  notch: {
    parts: [], wall: [[12.9, 0], [11.75, 11.9], [11.4, 12.3]], notch: NOTCH,
    print: { line: [[12.87, 0.3], [12.27, 6.5]], tall: 2.6, from: 0, edge: 1.5 },
    top: [12.3, 7.4], bowl: [5.9, 5, 2.8], finish: 'knob',
  },
  // ベルノブ（レスポールなど）: 薄いつばから、なめらかに細くなる胴。上はくぼんで、中に軸の受けが立つ
  bell: {
    parts: [[[12.9, 0], [12.9, 0.7]], [[12.9, 0.7], [10, 4.1]], [[10, 4.1], [9.1, 5.3], [8.4, 7], [8, 9], [7.9, 10.6], [8.1, 11.9], [7.8, 12.3]]],
    print: { line: [[12.8, 0.82], [10, 4.1]], tall: 2.3, from: 0, edge: 1.1 },
    top: [12.3, 7.8], bowl: [5.8, 6, 3], finish: 'knob',
  },
};
/** 上の円板。旋盤の跡で、光が扇形に走る */
function spunDisc(put, r, z, hex, finish = 'metal') {
  const g = new THREE.RingGeometry(0.003 * r * MM, r * MM, 40, 1).translate(0, 0, z * MM);
  const angles = Array.from({ length: g.attributes.position.count }, (_, i) => Math.atan2(g.attributes.position.getY(i), g.attributes.position.getX(i))); // 置く前の角度
  put(g, hex, finish, { vertex: (i) => {
    const a = angles[i];
    return new THREE.Color(real(hex)).multiplyScalar(0.8 + 0.5 * Math.abs(Math.cos(a - 0.9)) ** 5 + 0.22 * Math.abs(Math.cos(a - 2.3)) ** 12);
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
export const lathed = (line, sides) => new THREE.LatheGeometry(line.map(([r, z]) => new THREE.Vector2(r * MM, z * MM)), sides).rotateX(PI / 2);
/** 数字のあるつまみの turn。0 だと 5 が、これを足すと 10 が、低い弦の側（弾く人から見て手前）を向く。10 のときの向きは、レスポール・SG・ES-335・V などの写真7本から */
export const FULL = -5 * PI / 6;
/** 線のあるつまみの turn。0 だと、10 のとき線が弦の側を指す。これはフェンダーのジャガーとジャズベースの写真16本の真ん中あたり（弦の側の斜め下。1本ごとに60度ほどばらつく）。ほかの向きの機種は knobKind の aim に書く */
export const LINED = PI / 3;
/**
 * turn = つまみの向き。0 で、横に構えたときに上の文字がまっすぐ読める。
 * lefty = 左利き。楽器ごと裏返して描かれるので、印字（ink）は先に裏返しておく
 */
export function placer(b, { x, y, z, turn = 0, lefty }) {
  const put = (g, hex, finish, more) => b.add(g.rotateZ(PI / 2 + turn).translate(x, y, z), hex, { finish, ...more });
  put.ink = (g, hex, finish = 'plastic') => put(g.scale(lefty ? -1 : 1, 1, 1), hex, finish);
  return put;
}
/** 縁をえぐった側面と、その上の面 */
function notched(put, wall, [count, low, half, deep], inner, sides, hex, finish) {
  const [[r0], [r1, edge], [r2, top]] = wall;
  const rows = [0, low, low + half * 0.35, low + half * 0.7, low + half, edge, top];
  const across = [-1, -0.92, -0.7, -0.38, 0, 0.38, 0.7, 0.92, 1];
  const wide = half / r1, step = PI * 2 / count; // wide = えぐりの幅の半分の角度
  const angles = Array.from({ length: count }, (_, n) => [...across.map((t) => [n * step + t * wide, t]), ...[0.33, 0.67].map((t) => [n * step + wide + t * (step - wide * 2), 1])]).flat();
  const ring = (z) => angles.map(([a, t]) => {
    const r = z > edge ? r2 : r0 + (r1 - r0) * z / edge;
    const d = r - deep * Math.sqrt(Math.max(0, 1 - t * t - Math.max(0, (low + half - z) / half) ** 2));
    return [Math.cos(a) * d, Math.sin(a) * d, z];
  });
  const join = (rings) => { // 組の中はなめらか
    const n = angles.length, g = new THREE.BufferGeometry(), index = [];
    for (let j = 0; j < rings.length - 1; j++) for (let i = 0; i < n; i++) { const [p, q] = [j * n + i, j * n + (i + 1) % n]; index.push(p, q, q + n, p, q + n, p + n); }
    g.setAttribute('position', new THREE.Float32BufferAttribute(rings.flat(2).map((v) => v * MM), 3));
    g.setIndex(index);
    g.computeVertexNormals();
    put(g, hex, finish);
  };
  join(rows.slice(0, -1).map(ring));
  join([ring(edge), ring(top)]);
  const flat = new THREE.Shape(ring(top).map(([x, y]) => new THREE.Vector2(x * MM, y * MM)));
  flat.holes.push(new THREE.Path(Array.from({ length: sides }, (_, i) => { const a = i / sides * PI * 2; return new THREE.Vector2(Math.sin(a) * inner * MM, -Math.cos(a) * inner * MM); }))); // 中の面（lathed）と頂点をそろえ、すき間を作らない
  put(new THREE.ShapeGeometry(flat).translate(0, 0, top * MM), hex, finish);
}
/** kind = PRINTED の名前、text = 上の文字、disc = 上の金属の円板の色、ink = 数字の色、finish = 樹脂の質感 */
export function printedKnob(b, kind, { hex, text, disc, ink = '#eeeade', textInk, finish = PRINTED[kind].finish, ...at }) {
  if (kind === 'hat' && disc && finish !== 'ivory') { clearHat(b, { ...at, hex, ink, disc, text, textInk }); return; }
  const { parts, ribs: rib, print, top: [top, wide], label, wall, notch, bowl, sides = 32 } = PRINTED[kind];
  const put = placer(b, at);
  for (const line of parts) put(lathed(line, sides), hex, finish);
  if (rib) ribs(put, rib, hex, finish);
  if (wall) notched(put, wall, notch, wide, sides, hex, finish);
  if (bowl && hex === '#141212') put(lathed([[wide, top], [0, top]], sides), hex, finish); // 黒は透けないので、くぼみが見えない
  else if (bowl) {
    const [r, deep, post] = bowl, floor = top - deep;
    for (const line of [[[wide, top], [r + 0.5, top], [r, top - 0.5]], [[r, top - 0.5], [r - 0.4, floor]], [[r - 0.4, floor], [post, floor]], [[post, floor], [post, top - 1.6]], [[post, top - 1.6], [post * 0.92, top - 1.2], [post * 0.6, top - 0.95], [0, top - 0.85]]]) put(lathed(line, sides), hex, finish);
  }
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
    const shift = print.edge ? print.edge + 0.6 : kind === 'speed' ? 0.7 : Math.max(0.2, low);
    put.ink(strokes(lettering(String(n), print.tall), print.tall * 0.14, (u, v) => slope(u, v + shift)), color);
    if (print.edge) for (const a of n < 10 ? [angle(n), angle(n + 0.5)] : [angle(n)]) put.ink(strokes([[[0, 0.25], [0, print.edge]]], 0.34, onSlope(a)), color);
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
  const mark = forColor(hex, (h) => {
    const pale = new THREE.Color(h).convertLinearToSRGB();
    return pale.r + pale.g + pale.b > 1.6 ? '#1c1b1f' : '#f4f2ee';
  });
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
/** 広いつばの上に、細い縦の刻みの入った円すい台を載せた金属のつまみ。つばの直径 25mm（推測）に、写真の比率を合わせた */
export function saucerKnob(b, { hex, ...at }) {
  const put = placer(b, at);
  const metal = (line) => put(lathed(line, 48), hex, 'metal');
  metal([[12.5, 0], [12.5, 1.7]]);
  metal([[12.5, 1.7], [12.3, 2.1], [11.2, 3.2], [9.9, 4.9], [9, 5.4]]);
  ribs(put, [[9.7, 4.9], [8.9, 14.4], 72, 0.45], hex, 'metal');
  metal([[8.4, 14.3], [8.9, 14.4], [8.8, 14.8], [8.4, 15.1]]);
  metal([[8.4, 15.1], [0, 15.3]]);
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
/**
 * 透明の樹脂のノブ。形は外側だけで、中の塗装面・数字・屈折は材質 'lens:…'（instrument_knob.js）が描く。
 * 色にはノブの中での位置（0〜1）、法線には数字の向き（z は左利きの印）を入れて渡す
 */
export function clearKnob(b, { shape = 'speed', paint, ...at }) {
  const { base, top, tall, soft } = LENS, lens = { ...at, finish: `lens:${paint}` };
  if (SHELLS[shape]) { addLens(b, lathed(SHELLS[shape], 64), lens); return; }
  const line = [[base, 0], [top, tall - soft], [top - soft * 0.3, tall - soft * 0.3], [top - soft, tall], [0, tall]];
  if (shape !== 'notch') { addLens(b, lathed(line, 64), lens); return; }
  notched((g) => addLens(b, g.rotateZ(PI / 2 + (at.turn || 0)), lens), [line[0], line[1], line[3]], NOTCH, 10, 48);
  addLens(b, lathed([[10, tall], [0, tall]], 48).rotateZ(PI / 2 + (at.turn || 0)), lens);
}
/** 金の粉の入った塗料（金・銀・ブラックニッケル・飴色金・琥珀）。ノブの色 → 裏に塗る色。金は透明スピードの金と同じ */
const FLAKES = { '#dba94a': '#ad8042', '#c3c8d2': '#a9adb5', '#3a3b42': '#3a3b42', '#eaa800': '#cc8012', '#b8641c': '#ba7420' };
/** 透明のノブに塗る色の、材質の名前。琥珀だけは樹脂にも色が付いている（写真5枚） */
export const lensPaint = (shape, hex, ink) => `${shape}-${FLAKES[hex] ? 1 : 0}${FLAKES[hex] || hex}${hex === '#b8641c' ? '#f2cc66#d9975c' : ink}`;
/** 透明な外側の中を塗り、上のくぼみに金属の板をはめたトップハット。disc = 板の色、text = 板の文字 */
function clearHat(b, { hex, ink, disc, text, textInk, ...at }) {
  clearKnob(b, { ...at, shape: 'hat', paint: lensPaint('hat', hex, ink) });
  const put = placer(b, at), [r, z] = SHELLS.hat.at(-1), { tall, color } = PRINTED.hat.label;
  spunDisc(put, r, z, disc);
  if (text) put.ink(strokes(lettering(text, tall, text.length > 4 ? 0.55 : 0.62), tall * 0.15, (u, v) => [u * MM, (v - tall / 2) * MM, (z + 0.07) * MM]), textInk || color);
}
function addLens(b, g, { x, y, z, turn = 0, lefty, finish }) {
  const from = b.size();
  const { position, normal } = g.attributes;
  const spots = Array.from({ length: position.count }, (_, i) => new THREE.Color().setRGB(...[0, 1, 2].map((k) => position.getComponent(i, k) / MM / LENS_BOX + (k < 2 ? 0.5 : 0))));
  for (let i = 0; i < normal.count; i++) normal.setXYZ(i, Math.cos(PI / 2 + turn), Math.sin(PI / 2 + turn), lefty ? 0.5 : 0);
  b.add(g.translate(x, y, z), '#050506', { finish, vertex: (i) => spots[i] });
  (b.lenses ||= []).push([from, b.size()]);
}
/** 角ばった透明のノブ（12面）。under = ノブの下の色 #rrggbb。透き通っているので、胴やピックガードの色が見える。描き方は instrument_cut.js */
export function cutKnob(b, { x, y, z, turn = 0, lefty, under = '#8c8a86' }) {
  const { base, waist, top, bend, tall, soft } = CUT;
  const line = [[base, 0], [waist, bend], [top, tall - soft], [top - soft, tall], [0, tall]].map(([r, h]) => new THREE.Vector2(r * MM, h * MM));
  const g = new THREE.LatheGeometry(line, 12).rotateX(PI / 2).rotateZ(turn + PI / 12); // 数字の向きに面の中央を合わせる
  addLens(b, g, { x, y, z, turn, lefty, finish: `lens:cut${under}` });
}
