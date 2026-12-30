/* 楽器の3D: ネックとフレット。組み立ては guitar_build.js */
import * as THREE from './toon/vendor/three.module.js';
import { FaceParts, PI, lerp, V } from './face_shapes.js';
import { smooth, spans, edge } from './guitar_geometry.js';
import { LP_BACKS, COLORS, MAPLE, BURSTS, STAINS } from './guitar_paint.js';
import { LES_PAUL, NECK_BODY, HEAD_BACK, HEAD_JOIN } from './guitar_rules.js';

/** ネックの色。レスポール（リアル）は胴の裏も同じ色で、標準は胴の色に合わせる */
export function neckColor(p, bass) {
  const pre = bass ? 'ba' : 'gt';
  const standard = p.real && !bass && p.gtShape === LES_PAUL ? LP_BACKS[p.gtColor] || COLORS[p.gtColor] : MAPLE;
  return chosenNeckColor(p, pre) || standard;
}
/** 自分で選んだネックの色。「ボディと同じ」は胴の縁の色（サンバーストは縁、表だけの柄は裏の色） */
export function chosenNeckColor(p, pre) {
  const wood = p[`${pre}Wood`];
  if (wood !== NECK_BODY) return FaceParts.NECK_COLORS[wood];
  const color = p[`${pre}Color`];
  return BURSTS[color]?.[0][1] ?? STAINS[color] ?? FaceParts.INSTRUMENT_COLORS[color];
}
/**
 * ネックとヘッドの裏を通る、2本の濃い木の筋（貼り合わせのネック）。ネックは roundNeck の断面に沿わせる
 * from = 下の端の高さ、rear = ヘッドの裏の高さ、at = 中央からの幅、square = 断面の角ばり、outline = ヘッドの輪郭、finish = 質感
 */
export function neckLines(b, { wide, high, deep, rear, top, from, square, outline: head, at, finish }) {
  const half = 0.0026;
  const sides = 12;
  const surface = (x, y) => { // roundNeck の裏の面。同じ分け方の折れ線
    const q = square(y);
    const c = Math.min(1, Math.abs(x) * 2 / wide(y));
    const point = (i) => { const a = (i / sides) * PI; return [Math.cos(a) ** lerp(0.8, 0.02, q), i ? Math.sin(a) ** lerp(0.6, 0.02, q) : 0]; };
    for (let i = 1; i <= sides / 2; i++) {
      const [[c0, d0], [c1, d1]] = [point(i - 1), i === sides / 2 ? [0, 1] : point(i)];
      if (c >= c1) return high - deep(y) * lerp(d1, d0, (c - c1) / (c0 - c1 || 1));
    }
    return high - deep(y);
  };
  const list = [];
  const strip = (grid) => { // 裏向きの面
    for (let k = 1; k < grid.length; k++) for (let i = 1; i < grid[k].length; i++) {
      const [a, c, d, e] = [grid[k - 1][i - 1], grid[k - 1][i], grid[k][i], grid[k][i - 1]];
      list.push(...a, ...d, ...c, ...a, ...e, ...d);
    }
  };
  for (const s of [-1, 1]) {
    const xs = Array.from({ length: 6 }, (_, i) => s * at + lerp(-half, half, i / 5));
    const join = top - HEAD_JOIN;
    const ys = [...Array.from({ length: 25 }, (_, i) => lerp(from, join, i / 24)), ...Array.from({ length: 6 }, (_, i) => lerp(join, top, (i + 1) / 6))]; // ネックの木と同じ高さで区切る
    const out = (y) => 0.0004 + 0.0004 * smooth((y - join + 0.02) / 0.02); // 断面が変わる所は、木に埋もれないように少し浮かせる
    strip(ys.map((y) => xs.map((x) => [x, y, surface(x, y) - out(y)])));
    const ends = xs.map((x) => Math.max(...spans(head, 0, x)));
    strip(Array.from({ length: 13 }, (_, k) => xs.map((x, i) => [x, top + lerp(0, ends[i] - 0.0006, k / 12), rear - (k < 5 ? 0.0008 : 0.0003)])));
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(list, 3));
  g.computeVertexNormals();
  b.add(g, '#b9733a', { finish });
}
/** リアルのネックの裏。指板の下を、丸みのある D 形の断面でつなぐ。wide(y) = 幅、top と low = 両端の高さ、z = 指板の下の面 */
export function roundNeck(wide, low, high, z, deep, sides = 12, steps = 1, square = () => 0, open = false) { // open = 両端と上の面を作らない（前後のネックと指板に隠れる所）。'end' は先の端だけ残す。deep は厚み。高さで変えるときは関数と分割数を渡す。square は断面の角ばり 0〜1
  const ring = (y) => Array.from({ length: sides + 1 }, (_, i) => {
    const a = (i / sides) * PI;
    const c = Math.cos(a);
    const q = square(y);
    const s = i % sides ? Math.sin(a) : 0; // sin(PI) はちょうど 0 にならず、角ばった断面では左の縁が下がって側面が空く
    return [Math.sign(c) * Math.abs(c) ** lerp(0.8, 0.02, q) * wide(y) / 2, y, z - (typeof deep === 'function' ? deep(y) : deep) * s ** lerp(0.6, 0.02, q)];
  });
  const rows = Array.isArray(steps) ? steps : Array.from({ length: steps + 1 }, (_, i) => lerp(low, high, i / steps)); // 輪を置く高さの並びを渡すと、細かさを場所で変えられる
  steps = rows.length - 1;
  const rings = rows.map(ring);
  const list = rings.flat(2); // 裏の面は頂点を共有して、なめらかに光らせる
  const index = [];
  const n = sides + 1;
  for (let k = 0; k < steps; k++) for (let i = 0; i < sides; i++) {
    const [a, c] = [k * n + i, (k + 1) * n + i];
    index.push(a, c + 1, c, a, a + 1, c + 1);
  }
  const flat = (...points) => { for (const p of points) { index.push(list.length / 3); list.push(...p); } }; // 端と表は角を残す
  for (let k = 0; !open && k < steps; k++) {
    const [a, c] = [rings[k], rings[k + 1]];
    flat(a[0], c[0], c[sides]);
    flat(a[0], c[sides], a[sides]);
  }
  for (const r of open === true ? [] : open === 'end' ? [rings[steps]] : [rings[0], rings[steps]]) for (let i = 1; i < sides; i++) flat(r[0], r[i], r[i + 1]);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(list, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}
/*
 * 写真で寸法を測っていない形の、実物の寸法（mm）。[胴の幅, 弦長, フレット数, ナットの幅, ネックの付け根の幅, 駒の所の弦の幅]
 * 胴の幅と絵の幅の比で、ほかの寸法を絵の単位に直す。番号は gtShape・baShape
 */
const REAL_SIZES = {
  gt: {
    3: [355, 648, 21, 42, 56, 56], 5: [406, 628, 22, 43, 57, 52], 6: [330, 628, 22, 43, 57, 52],
    7: [410, 628, 22, 43, 57, 52], 8: [380, 628, 22, 43, 57, 52], 9: [330, 635, 22, 43, 57, 52], 10: [397, 645, 20, 43, 55, 56], 11: [350, 628, 22, 43, 57, 52],
  },
  ba: { 0: [330, 864, 20, 41, 63, 57], 1: [345, 864, 20, 38, 63, 57], 2: [330, 864, 21, 41, 63, 57], 6: [330, 864, 24, 40, 64, 54], 7: [320, 864, 21, 38, 62, 54] },
};
/** リアルのネックの寸法。string = 弦長、neck = [ナット, 付け根]、spread = 駒の弦の幅（どれも絵の単位） */
export function realNeck(pre, shapeIndex, body) {
  if (body.curves?.real) return body.curves.real;
  const size = body.curves?.size || REAL_SIZES[pre][shapeIndex];
  if (!size || !body.curves) return null;
  const [wide, scale, frets, nut, end, spread] = size;
  const xs = edge(body).map(([x]) => x);
  const k = (Math.max(...xs) - Math.min(...xs)) / wide / (body.curves.scale / 1000); // 1mm が絵でいくつか
  return { string: scale * k, frets, neck: [nut * k, end * k], spread: spread * k, past: body.curves.past };
}
/*
 * ----- 弦の高さと太さ（寄って見るとき = 楽器シミュレーターとギャラリーの大きい表示） -----
 * 高さは胴の面（front）から測る。弦はナットから駒までまっすぐ張り、ナットと最後のフレットの所の高さから駒の高さを決める
 */
export const FRET_TOP = 0.0167; // フレットの頭。指板の面（0.015）から約1.6mm
/** フレット。断面は丸い山で、両端は上ほど内側へ斜めに削ってある。原点は指板の面 */
export function fretWire(wide, detail) {
  const STEPS = detail > 2 ? 6 : 2;
  const [half, high, slant] = [0.0015, FRET_TOP - 0.015, 0.6]; // 幅の半分・高さ・端の削り（高さに対する割合）
  const rows = Array.from({ length: STEPS + 1 }, (_, i) => {
    const a = PI * i / STEPS;
    const z = high * Math.sin(a) ** 0.8;
    return { x: wide / 2 - z * slant, y: -half * Math.cos(a), z, n: V(0, -Math.cos(a), Math.sin(a) * 0.7).normalize().toArray() };
  });
  const [position, normal] = [[], []];
  const put = (list, normals) => { position.push(...list.flat()); normal.push(...normals.flat()); };
  rows.slice(1).forEach((q, i) => {
    const o = rows[i];
    put([[-o.x, o.y, o.z], [o.x, o.y, o.z], [q.x, q.y, q.z], [-o.x, o.y, o.z], [q.x, q.y, q.z], [-q.x, q.y, q.z]], [o.n, o.n, q.n, o.n, q.n, q.n]);
    if (!i) return;
    const first = rows[0];
    const l = Math.hypot(1, slant);
    for (const s of [-1, 1]) {
      const corner = [first, o, q].map((v) => [v.x * s, v.y, v.z]);
      put(s > 0 ? [corner[0], corner[2], corner[1]] : corner, Array(3).fill([s / l, 0, slant / l]));
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  return g;
}
/*
 * 弦高（mm）。12フレットの頭から弦の下の面まで。[一番太い弦, 一番細い弦, ナットの所の太い弦, 細い弦]
 * 楽器店や調整の案内が弾きやすいとすすめる範囲の中ほど: エレキ 1.5〜2.0・1.2〜1.6、ベース 2.0〜2.5・1.5〜2.0、アコギ 2.3〜2.5・1.6〜2.0。ナットの所は推測
 */
export const ACTIONS = { electric: [1.8, 1.4, 0.6, 0.4], bass: [2.3, 1.8, 0.6, 0.5], acoustic: [2.4, 1.9, 0.6, 0.4] };
/** 寄って見るとき、ネック・ヘッド・弦を胴へ沈める量。フェンダーとミュージックマンは、指板の面が胴から BOARD_RISE になるまで沈める（厚み 25.4mm のネックを、深さ 15.9mm の溝へ入れた高さ） */
export const NECK_SINK = 0.002;
export const BOARD_RISE = 9.5; // mm
export const DEEP_POCKET = { gt: [0, 1, 3, 14, 15], ba: [0, 1, 2, 8, 9, 10] };
export const SADDLE_TOP = 0.023; // ブリッジの駒の上（下の detailedBridge の高さ）
export const SADDLE_MIN = 0.019; // これより下げると駒が胴に埋まる
/** 弦の太さ。一番太い弦を1として、細いほうへ */
export const GAUGES = { 6: [1, 0.8, 0.62, 0.46, 0.37, 0.31], 4: [1, 0.81, 0.62, 0.43], 5: [1, 0.81, 0.65, 0.5, 0.35] };
