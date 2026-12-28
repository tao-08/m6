/*
 * =====================================================================
 *  assets/face_model.js — アビーコレクションの3D人物（three.js）
 * =====================================================================
 *  parts（整数だけのデータ。assets/face_parts.js）→ 3Dの人物。形はすべてコードで作る（外部のモデルは使わない）。
 *  体・頭・髪・服は1つの SkinnedMesh にまとめ、顔の部品（SVG のテクスチャ）と足元の影を足して、1体の描画は3回。
 *  単位は身長がおよそ 2。足の裏が y=0、正面が +z。腕と脚の L / R は画面の左（-x）/ 右（+x）。
 *  姿勢と動きは face_pose.js、持ち物は face_items.js。
 * ===================================================================== */
import * as THREE from './toon/vendor/three.module.js';
import { FaceParts, V, PI, DEG, clamp, lerp, paint, builder, sphere, limb, lathe, tube, box, grid, darker, strand, outline, slab, cylinder, setDetail } from './face_shapes.js';

/* ----- 骨 [名前, 親, 立ち姿の位置] ----- */
const BONES = [
  ['hips', null, V(0, 0.4, 0)], ['chest', 'hips', V(0, 0.55, 0)], ['head', 'chest', V(0, 0.86, 0)],
  ['armL', 'chest', V(-0.18, 0.79, 0)], ['foreL', 'armL', V(-0.235, 0.6, 0)],
  ['armR', 'chest', V(0.18, 0.79, 0)], ['foreR', 'armR', V(0.235, 0.6, 0)],
  ['legL', 'hips', V(-0.095, 0.38, 0)], ['shinL', 'legL', V(-0.095, 0.22, 0)],
  ['legR', 'hips', V(0.095, 0.38, 0)], ['shinR', 'legR', V(0.095, 0.22, 0)],
];
const REST = Object.fromEntries(BONES.map(([name, , at]) => [name, at]));
const WRIST = { L: V(-0.29, 0.385, 0.01), R: V(0.29, 0.385, 0.01) };

const step01 = (from, to, v) => THREE.MathUtils.smoothstep(v, from, to);
const collar = (x, y) => step01(0.76, 0.85, y) * 0.7;          // あごの下の襟元
const hem = (x, y) => step01(0.34, 0.43, y) * 0.8;             // 服の裾の下

/** 見た目の強さ。amb と sun は明るさ、deep は焼き込みの濃さ、cast は地面に伸びる影の濃さ。park は屋外なので少し濃い */
export const SHADES = {
  soft: { amb: 2.4, sun: 1.3, deep: 0.8, cast: 0.14 },
  park: { amb: 2.1, sun: 1.8, deep: 1.05, cast: 0.19 },
};
/** 部屋ごとの影の強さ */
export const ROOM_SHADES = { park: 'park', studio: 'soft', live: 'soft', secret: 'soft', ramen: 'soft', preview: 'soft' };
/** 胴・腕・脚の大きさ（頭は変えない）。骨・服・持ち物・姿勢はすべてこの値に合わせて動く */
export const BODY_SCALE = 1.12;
export const NECK = 0.86; // 首の高さ（大きさ1のとき）

/* ----- 頭 ----- */
const HC = V(0, 1.38, 0); // 頭の中心
const RX = 0.43;
const RY = 0.52;
const RYB = 0.5;          // 下半分
const RZ = 0.41;
// 輪郭ごとの下半分の形（len 長さ、sq 小さいほど四角、cheek ほほのふくらみ、chin あごの細さ）
const HEADS = [
  { len: 1, sq: 0.84, cheek: 0.02, chin: 0.05 }, { len: 0.95, sq: 0.74, cheek: 0.07, chin: 0 },
  { len: 1.14, sq: 0.84, cheek: 0, chin: 0.05 }, { len: 1, sq: 0.45, cheek: 0, chin: 0 },
  { len: 1.07, sq: 1, cheek: -0.02, chin: 0.22 }, { len: 1.02, sq: 0.9, cheek: -0.08, chin: 0.14 },
  { len: 1, sq: 0.55, cheek: 0.08, chin: -0.05 }, { len: 0.98, sq: 0.72, cheek: 0.17, chin: 0 },
];

/** 横の断面。正面側は楕円より四角に寄せて、顔を平らにする。返り値 [x の割合, z の割合] */
const around = (phi) => {
  const x = Math.sin(phi);
  const z = Math.cos(phi);
  if (z <= 0) return [x, z];
  return [Math.sign(x) * Math.abs(x) ** 0.8, z ** 0.8];
};

/** 頭の表面の点。theta = てっぺんからの角度、phi = 正面からの向き、off = 表面から離す量 */
export function headPoint(shape, theta, phi, off = 0) {
  const h = HEADS[shape];
  const sy = Math.cos(theta);
  let r = Math.max(0, Math.sin(theta));
  let y = sy * RY;
  if (sy < 0) {
    const t = -sy;
    r = r ** h.sq * (1 + h.cheek * Math.exp(-(((t - 0.55) / 0.3) ** 2)) - h.chin * t ** 3);
    y = sy * RYB * h.len;
  }
  const [cx, cz] = around(phi);
  return V(HC.x + r * (RX + off) * cx, HC.y + y + sy * off, HC.z + r * (RZ + off) * cz);
}

/* 顔の SVG の座標と3Dの対応: SVG の 1 = 0.0067、SVG (120, 138) = (x 0, y 1.24) */
const UNIT = 0.0067;
const faceUv = (p) => {
  const [bx, by, bw, bh] = FaceParts.FACE_BOX;
  return [(120 + p.x / UNIT - bx) / bw, 1 - (138 - (p.y - 1.24) / UNIT - by) / bh];
};
/** 頭の前面に重ねる、顔の部品を貼る面（正面からそのまま写すので、目や口が丸みで崩れにくい） */
const faceGeometry = (shape) => grid(14, 14, (u, v) => headPoint(shape, lerp(62, 176, v) * DEG, lerp(-78, 78, u) * DEG, 0.004), faceUv);

/* ----- 髪。前髪は [正面からの角度, 毛先の高さ] の折れ線、後ろ髪は長さと落ち方 ----- */
const line = (points) => (deg) => {
  if (deg <= points[0][0]) return points[0][1];
  for (let i = 1; i < points.length; i++) {
    const [b, y] = points[i];
    if (deg <= b) { const [a, x] = points[i - 1]; return lerp(x, y, (deg - a) / (b - a)); }
  }
  return points[points.length - 1][1];
};
const mirror = (points) => points.map(([d, y]) => [-d, y]).reverse();
/** 左右の端をそろえた折れ線。half は 0 度から右の [角度, 高さ] */
const both = (half) => line(mirror(half.filter(([d]) => d > 0)).concat(half));
/** 前髪の毛先をぎざぎざにする。deg の間隔ごとに low と high を行き来する */
const zigzag = (low, high, step, from = -52, to = 52) => {
  const points = [[-95, 1.2], [-76, 1.15]];
  for (let d = from, i = 0; d <= to; d += step, i++) points.push([d, i % 2 ? high : low]);
  return line(points.concat([[76, 1.15], [95, 1.2]]));
};
const SWEPT = [[-95, 1.28], [-80, 1.13], [-58, 1.38], [-40, 1.43], [-24, 1.53], [-14, 1.47], [-2, 1.64], [8, 1.54], [22, 1.69], [30, 1.6], [42, 1.76], [54, 1.52], [80, 1.13], [95, 1.28]];

/** 前髪にすき間を作る（額が少し見える） */
const slits = (base, at, top) => (deg) => {
  const gap = Math.min(...at.map((d) => Math.abs(deg - d)));
  const low = base(deg);
  return gap < 4.5 ? lerp(top, low, gap / 4.5) : low;
};
/*
 * 前髪の番号ごとの形。sweep = 流す向き、vol = 厚みの倍率、side = false なら横の毛を顔の前に残さない処理をしない、
 * spikes = [正面からの角度, てっぺんからの角度]。0（前髪なし）と後ろ髪なしの組み合わせは、髪そのものを作らない
 */
const FRONTS = [
  { end: both([[0, 1.74], [30, 1.76], [55, 1.55], [70, 1.3], [95, 1.2]]), vol: 0.6 },
  { end: both([[0, 1.7], [40, 1.68], [60, 1.45], [75, 1.3], [95, 1.2]]), vol: 0.16 },
  { end: both([[0, 1.62], [12, 1.72], [24, 1.6], [36, 1.72], [50, 1.55], [70, 1.3], [95, 1.2]]), vol: 0.8, spikes: [[-60, 36], [-30, 26], [0, 20], [30, 26], [60, 36], [-15, 42], [15, 42], [-100, 40], [100, 40], [180, 24], [140, 45], [-140, 45]] },
  { end: line([[-95, 1.3], [-80, 1.13], [-62, 1.3], [-50, 1.55], [-40, 1.45], [-30, 1.68], [-14, 1.5], [-4, 1.72], [12, 1.47], [24, 1.69], [40, 1.45], [50, 1.62], [62, 1.28], [80, 1.13], [95, 1.3]]), spikes: [[-55, 34], [-20, 18], [15, 8], [50, 24], [90, 40], [-95, 44], [160, 30]] },
  { end: line(SWEPT), sweep: 0.5 },
  { end: line(mirror(SWEPT)), sweep: -0.5 },
  { end: both([[0, 1.8], [22, 1.6], [40, 1.45], [55, 1.3], [68, 0.98], [95, 1.0]]), sweep: 0.25, side: false },
  { end: line([[-95, 1.2], [-70, 1.2], [-55, 1.5], [-30, 1.82], [-20, 1.7], [0, 1.6], [25, 1.53], [48, 1.42], [65, 1.3], [95, 1.2]]), sweep: 0.6 },
  { end: both([[0, 1.45], [50, 1.45], [60, 1.2], [70, 0.98], [95, 0.95]]), side: false },
  { end: line([[-95, 0.95], [-66, 0.99], [-54, 1.47], [-40, 1.44], [-33, 1.54], [-27, 1.43], [-13, 1.45], [-7, 1.55], [-1, 1.44], [13, 1.45], [19, 1.55], [25, 1.43], [39, 1.44], [46, 1.54], [54, 1.47], [66, 0.99], [95, 0.95]]), side: false },
  { end: line([[-95, 1.0], [-68, 1.0], [-55, 1.44], [-40, 1.43], [-35, 1.7], [-30, 1.43], [-20, 1.45], [-15, 1.68], [-10, 1.44], [0, 1.46], [5, 1.72], [10, 1.44], [22, 1.45], [27, 1.68], [32, 1.43], [55, 1.44], [68, 1.0], [95, 1.0]]), vol: 0.75, side: false },
  { end: zigzag(1.4, 1.6, 8), sweep: 0.15 },
  { end: both([[0, 1.43], [30, 1.43], [50, 1.36], [70, 1.18], [95, 1.12]]), vol: 1.35, side: false },
  { end: zigzag(1.31, 1.46, 9) },
  { end: line([[-95, 1.2], [-72, 1.15], [-55, 1.45], [-35, 1.62], [-18, 1.66], [-4, 1.52], [8, 1.2], [22, 1.08], [40, 1.12], [56, 1.18], [72, 1.1], [95, 1.2]]), sweep: 0.55, side: false },
  { end: both([[0, 1.75], [35, 1.73], [55, 1.55], [70, 1.3], [95, 1.2]]) },
  { end: both([[0, 1.62], [10, 1.68], [28, 1.82], [44, 1.62], [58, 1.45], [72, 1.25], [95, 1.2]]) },
  { end: both([[0, 1.77], [35, 1.74], [55, 1.55], [70, 1.3], [95, 1.2]]), roll: true },
  { end: both([[0, 1.72], [30, 1.72], [55, 1.55], [70, 1.3], [95, 1.2]]), vol: 0.2, mohawk: true },
  { end: zigzag(1.48, 1.58, 9), curls: true },
  { end: both([[0, 1.66], [35, 1.62], [55, 1.45], [70, 1.2], [95, 1.1]]), afro: true, side: false },
  // 21〜24 マッシュ（眉にかかる長さ）: 重め / 束感 / シースルー / 片側へ流す
  { end: both([[0, 1.405], [36, 1.415], [52, 1.38], [66, 1.24], [80, 1.15], [95, 1.14]]), vol: 1.35, side: false },
  { end: line([[-95, 1.14], [-80, 1.15], [-66, 1.22], [-52, 1.42], [-44, 1.37], [-36, 1.47], [-27, 1.39], [-18, 1.5], [-9, 1.39], [0, 1.48], [9, 1.38], [18, 1.5], [27, 1.39], [36, 1.47], [44, 1.37], [52, 1.42], [66, 1.22], [80, 1.15], [95, 1.14]]), vol: 1.15, side: false, tufts: [-44, -27, -9, 9, 27, 44] },
  { end: slits(both([[0, 1.42], [36, 1.42], [52, 1.37], [66, 1.24], [80, 1.16], [95, 1.15]]), [-31, -11, 10, 30], 1.66), vol: 0.95, side: false, fine: true },
  { end: line([[-95, 1.14], [-78, 1.15], [-60, 1.3], [-45, 1.37], [-22, 1.39], [6, 1.46], [30, 1.56], [44, 1.52], [56, 1.36], [68, 1.22], [95, 1.14]]), sweep: 0.75, vol: 1.2, side: false, tufts: [-30, -8, 14] },
  // 25〜28 センター分け: 短め / 長め / 立ち上げ / 七三寄り
  { end: both([[0, 1.74], [7, 1.63], [18, 1.51], [32, 1.43], [50, 1.39], [62, 1.31], [76, 1.21], [95, 1.2]]), part: 0, vol: 1.05, side: false },
  { end: both([[0, 1.75], [9, 1.62], [22, 1.48], [38, 1.34], [52, 1.16], [64, 1.04], [78, 1.06], [95, 1.06]]), part: 0, side: false },
  { end: both([[0, 1.77], [12, 1.73], [26, 1.63], [42, 1.49], [56, 1.34], [70, 1.24], [95, 1.2]]), part: 0, rise: 0.11, side: false },
  { end: line([[-95, 1.2], [-76, 1.2], [-58, 1.34], [-34, 1.43], [-10, 1.52], [8, 1.63], [22, 1.77], [34, 1.6], [48, 1.43], [62, 1.28], [78, 1.2], [95, 1.2]]), part: 22, rise: 0.06, side: false },
  // 29〜32 スパイラル: マッシュ / センター分け / 短め強め / ゆるい波
  { end: both([[0, 1.43], [36, 1.44], [52, 1.39], [66, 1.24], [80, 1.16], [95, 1.15]]), vol: 1.1, side: false, spiral: { r: 1, turns: 1.6 } },
  { end: both([[0, 1.73], [8, 1.62], [20, 1.49], [34, 1.42], [52, 1.35], [66, 1.24], [80, 1.16], [95, 1.15]]), part: 0, side: false, spiral: { r: 0.9, turns: 1.5 } },
  { end: both([[0, 1.58], [40, 1.54], [58, 1.42], [74, 1.24], [95, 1.2]]), vol: 0.9, spiral: { r: 1.25, turns: 2.3 } },
  { end: both([[0, 1.43], [36, 1.45], [52, 1.39], [66, 1.22], [80, 1.14], [95, 1.13]]), vol: 1.15, side: false, spiral: { r: 0.75, turns: 0.9, long: 1.4 } },
];

/*
 * 後ろ髪の番号ごとの形。end = 毛先の高さ、hang = 頭の下へ垂らす、flare / curl / wave = ふくらみ・内巻き（負なら外はね）・波。
 * tails = 結んだ束 [付け根の向き, 付け根の高さ, 長さ, 太さ]、braid = 三つ編み、buns = お団子 [向き, てっぺんからの角度]
 */
const BACKS = [
  { end: 1.13, tips: 0.035 },
  { end: 1.0, tips: 0.06 },
  { end: 0.88, hang: true, flare: 0.13, curl: 0.13 },
  { end: 0.9, hang: true, flare: 0.05, curl: -0.34 },
  { end: 0.76, hang: true, flare: 0.14, curl: 0.06, tips: 0.02 },
  { end: 0.46, hang: true, flare: 0.16, curl: 0.03, tips: 0.02 },
  { end: 0.83, hang: true, flare: 0.25, curl: 0.08, tips: 0.05, wave: 0.065, round: true },
  { end: 0.46, hang: true, flare: 0.22, curl: 0.04, tips: 0.05, wave: 0.075, round: true },
  { end: 1.08, tips: 0.08, nape: true },
  { end: 1.13, tips: 0.035, tails: [[180, 1.62, 0.78, 0.16]] },
  { end: 1.13, tips: 0.035, tails: [[104, 1.55, 0.72, 0.15]] },
  { end: 1.13, tips: 0.035, tails: [[104, 1.62, 0.72, 0.14], [-104, 1.62, 0.72, 0.14]] },
  { end: 1.08, tips: 0.02, tails: [[118, 1.14, 0.5, 0.12], [-118, 1.14, 0.5, 0.12]] },
  { end: 1.08, tips: 0.02, braid: [112, -112] },
  { end: 1.13, tips: 0.035, buns: [[180, 34]] },
  { end: 1.13, tips: 0.035, buns: [[112, 34], [-112, 34]] },
  { end: 0.86, hang: true, flare: 0.2, curl: 0.1, tips: 0.04, round: true, fluffy: true },
  // 17〜19 丸いマッシュ / 刈り上げマッシュ / マッシュウルフ
  { end: 1.16, tips: 0.015, thick: 1.55 },
  { end: 1.34, tips: 0.01, thick: 1.45, crop: 1.08 },
  { end: 1.15, tips: 0.05, thick: 1.3, nape: [[118, 0.3], [140, 0.44], [162, 0.52], [180, 0.55], [-162, 0.52], [-140, 0.44], [-118, 0.3]] },
  // 20〜22 耳にかかる短め / 刈り上げ / 襟足長め
  { end: 1.2, tips: 0.06, thick: 1.1 },
  { end: 1.44, tips: 0.02, crop: 1.08 },
  { end: 1.12, tips: 0.05, nape: [[140, 0.3], [160, 0.42], [180, 0.46], [-160, 0.42], [-140, 0.3]] },
  // 23〜25 スパイラル 短め / 中くらい / 襟足長め
  { end: 1.18, tips: 0.07, thick: 1.1, spiral: true },
  { end: 0.94, hang: true, flare: 0.13, curl: 0.08, tips: 0.07, spiral: true },
  { end: 1.14, tips: 0.07, spiral: true, nape: [[136, 0.34], [160, 0.46], [180, 0.5], [-160, 0.46], [-136, 0.34]] },
];
/** 短い髪の横の毛は、顔の横（正面から62〜80度）より後ろに寄せる。横を向いたときに顔が隠れないようにする */
const SIDE_FLOOR = line([[50, 0], [62, 1.45], [76, 1.4], [88, 1.18], [100, 1.18]]);
/** 髪の表面。hat = true なら、帽子をかぶる上の方は薄くする。point(正面からの角度, 根元0〜毛先1, 外側か, 浮かせる量) */
function hairSurface(front, back) {
  const column = (deg) => {
    const a = Math.abs(deg);
    const zig = (1 - Math.cos(deg * DEG * (back.round ? 13 : 24))) * 0.5;
    const backEnd = back.end + zig * (back.tips || 0);
    let end = a <= 82 ? front.end(deg) : a >= 110 ? backEnd : lerp(front.end(deg), backEnd, (a - 82) / 28);
    if (!back.hang && front.side !== false && a > 50 && a <= 100) end = Math.max(end, SIDE_FLOOR(a));
    let hang = !!back.hang && a > 58;
    if (back.hang && a > 58 && a <= 80) { end = lerp(front.end(deg), backEnd, (a - 58) / 22); hang = end < HC.y; }
    return { phi: deg * DEG, end, hang };
  };
  const surface = (deg, s, outer = true, lift = 0) => {
    const { phi, end, hang } = column(deg);
    const parted = front.part !== undefined && Math.abs(deg) < 100;
    const from = parted ? deg - front.part : 0;
    // 毛束の溝。前髪は流す向きへ少しねじる（分け目があれば左右へ）
    const sweep = parted ? Math.sign(from) * -0.55 : front.sweep || 0;
    const ridge = Math.abs(Math.sin((phi + s * sweep) * 7)) * 0.022;
    const side = clamp((Math.abs(deg) - 55) / 45, 0, 1);
    const vol = lerp(front.vol || 1, back.thick || front.vol || 1, side);
    let thick = (outer ? lerp(0.075, 0.022, clamp((s - 0.72) / 0.28, 0, 1)) + ridge * clamp(s * 3, 0, 1) : 0.008) * (outer ? vol : 1) + lift;
    if (outer && parted) {
      thick *= 1 - 0.7 * Math.exp(-((from / 7) ** 2)) * clamp(s * 5, 0, 1); // 分け目
      if (front.rise) thick += front.rise * Math.sin(PI * Math.min(1, s * 1.1)) * Math.exp(-(((Math.abs(from) - 22) / 22) ** 2));
    }
    const rx = RX + thick;
    const ry = RY + thick;
    const rz = RZ + thick;
    const [cx, cz] = around(phi);
    const arc = RY * PI / 2;
    if (!hang) {
      // 頭の丸みに沿う
      const t = s * Math.acos(clamp((end - HC.y) / RY, -1, 1));
      return V(Math.sin(t) * rx * cx, HC.y + Math.cos(t) * ry, Math.sin(t) * rz * cz);
    }
    const drop = HC.y - end;
    const at = s * (arc + drop);
    if (at <= arc) { const t = (at / arc) * PI / 2; return V(Math.sin(t) * rx * cx, HC.y + Math.cos(t) * ry, Math.sin(t) * rz * cz); }
    const k = (at - arc) / drop;
    const r = 1 + (back.flare || 0) * Math.sin(k * PI * 0.62) - (back.curl || 0) * k ** 3 + (back.wave || 0) * Math.sin(k * PI * 3 + phi * 4);
    const keep = outer ? 1 : 0.94;
    return V(rx * cx * r * keep, HC.y - (at - arc), rz * cz * r * keep);
  };
  surface.endAt = (deg) => column(deg).end;
  return surface;
}

/** 頭をおおう1枚の厚い髪。てっぺんから毛先まで切れ目がないので、頭の地肌や隙間は出ない。内側は毛先の近くだけ張る */
function hairShell(surface, COLS, ROWS) {
  const deg = (u) => u * 360 - 180;
  const outer = grid(COLS, ROWS, (u, v) => surface(deg(u), v));
  const inner = grid(COLS, 4, (u, v) => surface(deg(1 - u), lerp(0.62, 1, v), false));
  const edge = grid(COLS, 1, (u, v) => surface(deg(u), 1, !v));
  // うしろの継ぎ目の陰をそろえる
  const n = outer.attributes.normal;
  for (let a = 0; a + 1 < outer.attributes.position.count; a += outer.userData.across) {
    const b = a + outer.userData.across - 1;
    const m = V(n.getX(a) + n.getX(b), n.getY(a) + n.getY(b), n.getZ(a) + n.getZ(b)).normalize();
    n.setXYZ(a, m.x, m.y, m.z);
    n.setXYZ(b, m.x, m.y, m.z);
  }
  return [outer, inner, edge];
}

/** 表面に重ねる毛束。中心の角度と幅（度）、根元から毛先まで（0〜1）。毛先は細くとがる */
const lock = (surface, [deg, width, from, to]) => grid(3, 7, (u, v) => {
  const taper = Math.sqrt(Math.max(0, 1 - v ** 3));
  const d = deg + (u - 0.5) * width * taper + v * v * 6 * Math.sign(deg || 1);
  const lift = 0.004 + Math.sin(u * PI) * 0.035 * Math.min(1, v * 3) * (0.35 + 0.65 * taper);
  return surface(((d + 540) % 360) - 180, lerp(from, to, v), true, lift);
});
/** 横とうしろの毛束（左右そろえる） */
const LOCKS = [[152, 34, 0.38, 1.05], [126, 34, 0.22, 0.86], [100, 30, 0.42, 1.06], [167, 30, 0.55, 1.08]]
  .flatMap(([d, w, a, b]) => [[d, w, a, b], [-d, w, a, b]]).concat([[180, 38, 0.2, 0.8]]);

/** 髪の束の先（根元が太く、先がとがって曲がる） */
function spike(phi, theta, size = 1) {
  const base = V(Math.sin(theta) * Math.sin(phi) * (RX + 0.04), HC.y + Math.cos(theta) * (RY + 0.04), Math.sin(theta) * Math.cos(phi) * (RZ + 0.04));
  const out = base.clone().sub(HC).normalize();
  const tip = base.clone().addScaledVector(out, 0.17 * size).add(V(0.085, -0.02, 0));
  const g = new THREE.ConeGeometry(0.125 * size, base.distanceTo(tip), 7);
  g.translate(0, base.distanceTo(tip) / 2, 0);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), tip.clone().sub(base).normalize()));
  return g.translate(base.x, base.y - 0.02, base.z);
}

/** 頭のまわりの点（phi = 正面からの度、theta = てっぺんからの度） */
const around3 = (phi, theta, off) => V(Math.sin(theta * DEG) * Math.sin(phi * DEG) * (RX + off), HC.y + Math.cos(theta * DEG) * (RY + off), Math.sin(theta * DEG) * Math.cos(phi * DEG) * (RZ + off));
/** 丸い毛のかたまりを散らす（くるくる・アフロ・ふわふわ）。顔の前には置かない */
function puffs(add, color, count, off, r, keep) {
  for (let i = 0; i < count; i++) {
    const theta = Math.acos(1 - 2 * ((i + 0.5) / count)) / DEG;
    const phi = ((i * 137.508) % 360) - 180;
    const at = around3(phi, theta, off);
    if (keep(Math.abs(phi), at)) add(sphere(at, r, r, r, 7, 5), i % 3 ? color : FaceParts.mix(color, '#ffffff', 0.07), { bone: 'head' });
  }
}

/** ねじれた細い毛束を、頭の表面に向きを変えながら重ねる */
function spirals(add, surface, colors, opt, keep) {
  const rnd = (i) => { const v = Math.sin(i * 12.9898) * 43758.5453; return v - Math.floor(v); };
  const long = opt.long || 1;
  let i = 0;
  for (const [s0, step, shift] of [[0.12, 40, 0], [0.34, 27, 9], [0.56, 24, 2], [0.76, 23, 13]]) {
    for (let d = -180 + shift; d < 180; d += step) {
      i++;
      const d0 = d + (rnd(i) - 0.5) * 12;
      const from = s0 + (rnd(i + 7) - 0.5) * 0.14;
      const len = Math.min(1.04 - from, (0.24 + rnd(i + 3) * 0.14) * long);
      const drift = (rnd(i + 11) - 0.5) * 34;
      const phase = rnd(i + 5) * PI * 2;
      const points = Array.from({ length: 9 }, (_, n) => {
        const t = n / 8;
        const w = phase + t * opt.turns * PI * 2;
        const at = d0 + drift * t + Math.sin(w) * 6.5 * opt.r;
        return surface(((at + 540) % 360) - 180, clamp(from + len * t, 0, 1.02), true, 0.03 + Math.cos(w) * 0.032 * opt.r);
      });
      if (!keep(points[4])) continue;
      add(strand(points, (v) => 0.034 * (1 - v * v * 0.75), 4, 8), colors[i % colors.length]);
    }
  }
}

/*
 * 染め分け。根元と毛先は、場所ごとの2色目の割合（0〜1）を頂点ごとに混ぜて、なだらかに変える。
 * インナーは境目をはっきりさせ、境目で面を切り分ける（面の形のぎざぎざを出さない）
 */
const smooth01 = (v) => { const t = clamp(v, 0, 1); return t * t * (3 - 2 * t); };
function dyeShape(dye, surface, front, back) {
  const degOf = (at) => Math.atan2(at.x / RX, at.z / RZ) / DEG;
  /* 毛先の高さ。ぎざぎざをならす */
  const endAt = (deg) => [-16, -8, 0, 8, 16].reduce((sum, d) => sum + surface.endAt(((deg + d + 540) % 360) - 180), 0) / 5;
  const top = HC.y + RY + 0.05;
  if (dye === 1) { // インナー: 外側の層は元の色のまま。顔の横と、耳の後ろの裾だけのぞく（内側の面は別に塗る）。正なら2色目
    return { inner: (at) => {
      const deg = degOf(at);
      const a = Math.abs(deg);
      const wave = Math.sin(a * 0.14) * 0.025;
      if (back.hang) return Math.min((a - 57) / 90, (92 - a) / 90, 1.39 + wave - at.y);
      return Math.min((a - 62) / 90, endAt(deg) + 0.11 + wave - at.y);
    } };
  }
  if (dye === 2) { // 毛先: 長さの3分の1ほど。境目は髪の長さの2割の幅でぼかす
    return { amount: (at) => {
      const deg = degOf(at);
      const end = endAt(deg);
      const length = top - end;
      const limit = end + length * (0.3 + 0.025 * Math.sin(deg * 0.2));
      return 1 - smooth01((at.y - limit) / (length * 0.2) + 0.5);
    } };
  }
  // 根元: つむじから下へぼかす。分け目のある髪は、分け目に沿った細い帯も
  const width = clamp((top - endAt(180)) * 0.2, 0.14, 0.22);
  return { amount: (at) => {
    const deg = degOf(at);
    const crown = smooth01((at.y - (HC.y + 0.34 + 0.008 * Math.sin(deg * DEG * 14))) / width + 0.5);
    if (front.part === undefined || Math.abs(deg) > 90) return crown;
    const line = (1 - smooth01((Math.abs(deg - front.part) - 3) / 13)) * smooth01((at.y - 1.56) / 0.16);
    return Math.max(crown, line);
  } };
}

/** f が 0 になる所で三角形を切り分ける（2色の境目を面の形にしない） */
function splitBy(geo, f) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  if (!g.attributes.normal) g.computeVertexNormals();
  const p = g.attributes.position;
  const n = g.attributes.normal;
  const position = [];
  const normal = [];
  const vertex = (i) => ({ at: V().fromBufferAttribute(p, i), n: V().fromBufferAttribute(n, i) });
  const push = (...corners) => { for (const c of corners) { position.push(c.at.x, c.at.y, c.at.z); normal.push(c.n.x, c.n.y, c.n.z); } };
  for (let i = 0; i + 2 < p.count; i += 3) {
    const c = [vertex(i), vertex(i + 1), vertex(i + 2)];
    const v = c.map((k) => f(k.at));
    const lone = [0, 1, 2].find((k) => (v[k] > 0) !== (v[(k + 1) % 3] > 0) && (v[k] > 0) !== (v[(k + 2) % 3] > 0));
    if (lone === undefined) { push(...c); continue; }
    const [a, b, d] = [c[lone], c[(lone + 1) % 3], c[(lone + 2) % 3]];
    const cross = (to, value) => {
      const t = v[lone] / (v[lone] - value);
      return { at: a.at.clone().lerp(to.at, t), n: a.n.clone().lerp(to.n, t).normalize() };
    };
    const ab = cross(b, v[(lone + 1) % 3]);
    const ad = cross(d, v[(lone + 2) % 3]);
    push(a, ab, ad);
    push(ab, b, d);
    push(ab, d, ad);
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  if (g !== geo) g.dispose();
  geo.dispose();
  return out;
}

/** 髪を1人分足す。hat = 帽子が上をおおう。dye = null か {kind, color} */
function hair(put, p, color, hat, dye, skin) {
  const front = FRONTS[p.hairFront];
  const back = BACKS[p.hairBack];
  if (p.hairFront === 0 && p.hairBack === 0) return null;
  const head = { bone: 'head' };
  const light = FaceParts.mix(color, '#ffffff', 0.05);
  // 帽子の下は髪を薄くして、突き抜けないようにする
  const shape = hat ? { ...front, vol: Math.min(front.vol || 1, 0.5), rise: 0 } : front;
  const surface = hairSurface(shape, hat ? { ...back, thick: Math.min(back.thick || 1, 0.5) } : back);
  const dyed = dye && dyeShape(dye.kind, surface, front, back);
  /** 色 hex の髪の置き方。染め分けるときは2色目を重ねる。amount = その部品だけの割合（結んだ束の毛先） */
  const look = (hex, amount = dyed?.amount) => {
    if (!dye) return head;
    const other = hex === color ? dye.color : FaceParts.mix(dye.color, hex === light ? '#ffffff' : '#2a140e', hex === light ? 0.06 : 0.14);
    if (dyed.inner) return { ...head, cut: dyed.inner, paint: (at) => (dyed.inner(at) > 0 ? other : hex) };
    return { ...head, tint: (at) => { const t = amount(at); return t <= 0 ? hex : t >= 1 ? other : FaceParts.mix(hex, other, t); } };
  };
  const add = (geo, hex, o) => put(o.cut ? splitBy(geo, o.cut) : geo, hex, o);
  const cols = front.fine ? 80 : front.part !== undefined ? 64 : 52;
  const [outer, inner, edge] = hairShell(surface, cols, dye ? 24 : front.part !== undefined ? 16 : 12);
  add(outer, color, look(color));
  const lining = (at) => 1.6 - at.y;
  add(inner, color, dye?.kind === 1 ? { ...head, cut: lining, paint: (at) => (lining(at) > 0 ? dye.color : color) } : look(color));
  add(edge, color, look(color));
  if ((p.hairFront !== 1 || back.hang) && !front.spiral && !back.spiral && !hat) {
    for (const [d, w, a, z] of LOCKS) add(lock(surface, [d, w, a, back.hang ? Math.min(z, 0.99) : z]), light, look(light));
  }
  for (const d of hat ? [] : front.tufts || []) add(lock(surface, [d, 12, 0.34, 1.04]), light, look(light));
  if (front.part !== undefined && !hat) {
    add(strand(Array.from({ length: 7 }, (_, i) => surface(front.part, 0.06 + i * 0.155, true, 0.004)), () => 0.009, 4, 10), darker(color, 0.35), look(darker(color, 0.35)));
  }
  if (front.spiral || back.spiral) {
    const opt = front.spiral || { r: 1, turns: 1.6 };
    spirals((g, c) => add(g, c, look(c)), surface, [light, color, darker(color, 0.12)], opt, (at) => {
      const a = Math.abs(Math.atan2(at.x / RX, at.z / RZ)) / DEG;
      // 前髪がパーマでなければ前は避け、後ろ髪がパーマでなければ後ろは避ける
      return (a < 80 ? !!front.spiral : !!back.spiral || !!front.spiral && at.y > 1.55) && (!hat || at.y < 1.62);
    });
  }
  if (back.crop) { // 刈り上げた所
    const band = grid(30, 4, (u, v) => {
      const deg = 66 + u * 228;
      const top = back.end + 0.05;
      // 耳の前へ向かって細くする（もみあげ）。下の端は襟足がいちばん低い
      const front = clamp((Math.abs(deg - 180) - 70) / 44, 0, 1);
      const y = lerp(top, lerp(back.crop + Math.abs(Math.cos(deg * DEG / 2)) * 0.09, 1.24, front), v);
      const t = Math.acos(clamp((y - HC.y) / RY, -1, 1));
      const [cx, cz] = around(deg * DEG);
      return V(Math.sin(t) * (RX + 0.014) * cx, y, Math.sin(t) * (RZ + 0.014) * cz);
    });
    add(band, FaceParts.mix(color, skin, 0.2), head);
  }
  if (!hat) {
    for (const [deg, theta] of front.spikes || []) add(spike(deg * DEG, theta * DEG), color, look(color));
    if (front.roll) add(strand([around3(-62, 42, 0.06), around3(-28, 34, 0.16), around3(8, 32, 0.2), around3(40, 36, 0.14), around3(62, 46, 0.05)], (v) => 0.02 + Math.sin(v * PI) * 0.11), color, look(color));
    if (front.mohawk) {
      for (let i = 0; i < 7; i++) {
        const t = -46 + i * 24;
        add(spike(t < 0 ? 0 : PI, Math.abs(t) * DEG, 0.9 - Math.abs(i - 2) * 0.05), color, look(color));
      }
    }
  }
  if (front.curls) puffs((g, c) => add(g, c, look(c)), color, 90, 0.08, 0.085, (a, at) => at.y > (a < 70 ? 1.6 : 1.3) && (!hat || at.y < 1.62));
  if (front.afro) puffs((g, c) => add(g, c, look(c)), color, 120, 0.16, 0.14, (a, at) => at.y > (a < 66 ? 1.68 : a < 100 ? 1.36 : 1.08) && (!hat || at.y < 1.66 || a > 120));
  if (back.fluffy) puffs((g, c) => add(g, c, look(c)), color, 90, 0.13, 0.11, (a, at) => a > 76 && at.y < 1.5 && at.y > 0.9);
  if (back.nape) {
    for (const [d, len] of back.nape === true ? [[120, 0.34], [150, 0.44], [180, 0.48], [-150, 0.44], [-120, 0.34]] : back.nape) {
      const top = around3(d, 112, 0.04);
      add(strand([top, top.clone().add(V(0, -len * 0.55, -0.02)), top.clone().add(V(Math.sin(d * DEG) * 0.13, -len, Math.cos(d * DEG) * 0.1))], (v) => 0.085 * (1 - v) + 0.004, 6, 8), color, look(color));
    }
  }
  for (const [d, y, len, r] of back.tails || []) {
    const side = V(Math.sin(d * DEG), 0, Math.cos(d * DEG));
    const root = around3(d, Math.acos(clamp((y - HC.y) / RY, -1, 1)) / DEG, 0.05);
    add(sphere(root, 0.075), darker(color, 0.25), head);
    // 束の毛先は、束の長さで決める
    const tip = dye?.kind === 2 ? (at) => 1 - smooth01((at.y - (root.y - len * 0.65)) / (len * 0.25) + 0.5) : dyed?.amount;
    add(strand([root, root.clone().addScaledVector(side, 0.19).add(V(0, -0.04, 0)), root.clone().addScaledVector(side, 0.25).add(V(0, -len * 0.55, 0)), root.clone().addScaledVector(side, 0.17).add(V(0, -len, 0))], (v) => Math.sin(Math.min(1, v * 0.85 + 0.12) * PI) * r + 0.008, 6, 14), color, look(color, tip));
  }
  for (const d of back.braid || []) {
    const root = around3(d, 108, 0.04);
    const tip = dye?.kind === 2 ? (at) => 1 - smooth01((at.y - (root.y - 0.42)) / 0.18 + 0.5) : dyed?.amount;
    for (let i = 0; i < 6; i++) {
      const r = 0.098 - i * 0.008;
      add(sphere(root.clone().add(V(Math.sin(d * DEG) * 0.045 * i * 0.5 + (i % 2 ? 0.016 : -0.016), -0.11 * i, 0.012 * i)), r, r * 0.85, r, 8, 6), i % 2 ? light : color, look(i % 2 ? light : color, tip));
    }
    add(sphere(root.clone().add(V(Math.sin(d * DEG) * 0.135, -0.68, 0.07)), 0.045, 0.075, 0.045), color, look(color, tip));
  }
  for (const [d, theta] of back.buns || []) {
    const at = around3(d, theta, 0.17);
    add(sphere(at, 0.165, 0.15, 0.165, 12, 9), color, head);
    add(tube(Array.from({ length: 10 }, (_, i) => at.clone().add(V(Math.cos(i / 10 * PI * 2) * 0.165, -0.02, Math.sin(i / 10 * PI * 2) * 0.165))), 0.018, true, 14), darker(color, 0.22), head);
  }
  return surface;
}

/* ----- 帽子と髪かざり ----- */
/** 頭の上半分をおおうドーム。low = 下の端の高さ、pad = 頭からの余裕 */
const dome = (low, pad) => {
  const ry = RY + pad;
  const rows = 14;
  const profile = Array.from({ length: rows + 1 }, (_, i) => {
    const y = lerp(low - HC.y, ry, i / rows);
    return [Math.max(0.001, Math.sqrt(Math.max(0, 1 - (y / ry) ** 2)) * (RX + pad)), HC.y + y];
  });
  return lathe(profile, 32, (RZ + pad) / (RX + pad));
};
function hat(add, type, size, color, surface) {
  // 帯や耳あてなどの色は、主な色に合わせる
  const [black, white, , , , red, pink, orange] = FaceParts.COLORS.hatColor;
  const warm = [red, pink, orange].includes(color);
  const band = warm ? '#3f5286' : red;
  const pad = warm ? black : '#e0633f';
  const pom = color === white ? '#9a9aa4' : '#f6f1ea';
  const head = { bone: 'head' };
  const put = (g, c) => {
    if (size !== 1) g.translate(-HC.x, -HC.y, -HC.z).scale(size, size, size).translate(HC.x, HC.y, HC.z);
    add(g, c, head);
  };
  const ringAt = (y, r, depth, thick) => tube(Array.from({ length: 20 }, (_, i) => V(Math.sin(i / 20 * PI * 2) * r, y, Math.cos(i / 20 * PI * 2) * r * depth)), thick, true, 28);
  if (type === 1) { // 麦わら帽子
    put(dome(1.7, 0.1), color);
    put(lathe([[0.4, 1.74], [0.56, 1.72], [0.7, 1.69], [0.71, 1.71], [0.56, 1.75], [0.4, 1.77]], 28, 0.95), color);
    put(ringAt(1.76, 0.475, 0.95, 0.032), band);
  } else if (type === 2) { // キャップ（つばをドームの下端に沿って隙間なくつなぐ）
    put(dome(1.66, 0.095), color);
    const ryC = RY + 0.095;
    const edgeK = Math.sqrt(Math.max(0, 1 - ((1.66 - HC.y) / ryC) ** 2));
    const rxE = (RX + 0.095) * edgeK;
    const rzE = (RZ + 0.095) * edgeK;
    const segs = 20, halfA = 1.08, thick = 0.028;
    const pos = [], idx = [];
    const ring = (row, topY) => {
      for (let i = 0; i <= segs; i++) {
        const u = i / segs * 2 - 1;
        const a = u * halfA;
        const sinA = Math.sin(a), cosA = Math.cos(a);
        const ext = row ? 0.34 * Math.pow(Math.max(0, Math.cos(u * PI * 0.5)), 0.72) : -0.05;
        const yBase = 1.66 + (row ? -0.045 - 0.055 * u * u : 0.015);
        pos.push(sinA * (rxE + ext * 0.28), yBase + (topY ? thick * 0.5 : -thick * 0.5), cosA * (rzE + ext));
      }
    };
    ring(0, true); ring(1, true); ring(0, false); ring(1, false);
    const rowN = segs + 1;
    const quadFace = (a, b, c, d) => { idx.push(a, b, c, a, c, d); };
    for (let i = 0; i < segs; i++) {
      quadFace(i, rowN + i, rowN + i + 1, i + 1); // 上面
      quadFace(2 * rowN + i, 2 * rowN + i + 1, 3 * rowN + i + 1, 3 * rowN + i); // 下面
      quadFace(rowN + i, 3 * rowN + i, 3 * rowN + i + 1, rowN + i + 1); // 外縁
      quadFace(i, i + 1, 2 * rowN + i + 1, 2 * rowN + i); // 内縁
    }
    quadFace(0, 2 * rowN, 3 * rowN, rowN); // 左端
    quadFace(segs, rowN + segs, 3 * rowN + segs, 2 * rowN + segs); // 右端
    const visor = new THREE.BufferGeometry();
    visor.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    visor.setIndex(idx);
    visor.computeVertexNormals();
    put(visor, darker(color, 0.15));
    put(sphere(V(0, HC.y + RY + 0.1, 0), 0.04, 0.025), darker(color, 0.2));
  } else if (type === 3) { // ヘッドホン。バンドは髪の表面に沿わせ、耳あては耳に付ける
    const over = [];
    for (let i = 0; i <= 6; i++) over.push(surface(-90, (1 - i / 6) * 0.5));
    for (let i = 1; i <= 6; i++) over.push(surface(90, (i / 6) * 0.5));
    // 耳あての位置。耳を覆う長さの髪があれば、その表面に乗せる
    const cup = (side) => {
      let x = 0.468;
      for (let t = 0.3; t <= 1; t += 0.05) {
        const q = surface(side * 90, t);
        if (Math.abs(q.y - 1.215) < 0.09) x = Math.max(x, Math.abs(q.x) + 0.01);
      }
      return side * x;
    };
    put(tube([V(cup(-1) * 1.05, 1.29, -0.005), ...over, V(cup(1) * 1.05, 1.29, -0.005)], 0.03, false, 40), color);
    for (const side of [-1, 1]) {
      put(sphere(V(cup(side), 1.215, -0.008), 0.06, 0.13, 0.11, 14, 10), color);
      put(sphere(V(cup(side) + side * 0.047, 1.215, -0.008), 0.03, 0.08, 0.07), pad);
    }
  } else if (type === 4) { // ニット帽。後ろを下げてかぶり、折り返しは頭に沿わせる
    const tilt = (g) => g.translate(-HC.x, -HC.y, -HC.z).rotateX(-0.2).translate(HC.x, HC.y, HC.z);
    put(tilt(dome(1.6, 0.085)), color);
    const ry = RY + 0.085;
    const cuff = Array.from({ length: 7 }, (_, i) => {
      const y = lerp(1.59, 1.73, i / 6);
      const r = Math.sqrt(1 - ((y - HC.y) / ry) ** 2) * (RX + 0.085) + 0.018 * Math.sin((0.1 + i / 7.5) * PI);
      return [r, y];
    });
    put(tilt(lathe(cuff, 32, (RZ + 0.085) / (RX + 0.085))), darker(color, 0.18));
    put(tilt(sphere(V(0, HC.y + RY + 0.16, 0), 0.11, 0.11, 0.11, 12, 10)), pom);
  } else if (type === 5) { // リボン
    const at = around3(34, 34, 0.14);
    for (const s of [-1, 1]) put(new THREE.ConeGeometry(0.11, 0.2, 10).rotateZ(s * PI / 2).scale(1, 1, 0.55).translate(at.x + s * 0.1, at.y, at.z), color);
    put(sphere(at, 0.052), darker(color, 0.2));
  } else if (type === 6) { // 星の髪留め
    const at = around3(46, 48, 0.12);
    const points = Array.from({ length: 10 }, (_, i) => { const a = i / 10 * PI * 2; const r = i % 2 ? 0.05 : 0.11; return [Math.sin(a) * r, Math.cos(a) * r]; });
    put(slab(outline(points), 0.028).rotateX(-0.45).rotateY(0.6).translate(at.x, at.y, at.z), color);
  } else if (type === 7) { // カチューシャ（髪の上を耳の後ろからぐるっと通す）
    const band = [];
    for (let i = 0; i <= 8; i++) band.push(surface(-90, (1 - i / 8) * 0.62));
    for (let i = 1; i <= 8; i++) band.push(surface(90, (i / 8) * 0.62));
    const g = tube(band.map((q) => V(q.x, q.y + 0.012, q.z + 0.05)), 0.028, false, 44);
    g.translate(-HC.x, -HC.y, -HC.z).scale(1.0, 1.0, 1.05).translate(HC.x, HC.y, HC.z);
    put(g, color);
  }
}

/* ----- めがね（フレームだけ） ----- */
/* 眼鏡の片方の輪郭。c・d は円周の cos と sin、s は左右。返り値は [横, 上下] */
const curve = (v, e) => Math.sign(v) * Math.abs(v) ** e;
const LENS_SHAPES = [
  null,
  (c, d) => [c * 0.113, d * 0.113],                                           // 丸
  (c, d) => [curve(c, 0.4) * 0.122, curve(d, 0.4) * 0.082],                   // スクエア
  (c, d) => [c * 0.128, d * 0.078],                                           // オーバル
  (c, d) => [c * 0.122 * (d < 0 ? 1 + d * 0.14 : 1), d > 0 ? curve(d, 0.55) * 0.082 : curve(d, 0.95) * 0.116], // ボストン
  (c, d) => [curve(c, 0.55) * 0.118 * (1 + d * 0.15), curve(d, 0.55) * 0.096], // ウェリントン
  (c, d) => [curve(c, 0.45) * 0.122, curve(d, 0.45) * 0.09],                  // 太いスクエア
  (c, d) => [curve(c, 0.5) * 0.12, curve(d, 0.6) * 0.074],                    // リムレス
];
const RIM_WIDTH = [0, 0.016, 0.017, 0.013, 0.017, 0.022, 0.03, 0.007];
/* 透ける部分の材質。全員で使い回す */
const glassMaterial = (color, opacity) => new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide });
const GLASS = { plain: glassMaterial('#cfe8ff', 0.28), tint: glassMaterial('#6d5560', 0.42), clear: glassMaterial('#e6f4fa', 0.36) };

/** p = 顔の項目。clear = クリアの縁を透かす（1人を大きく映すとき）。返り値は透ける形の [geometry, 材質] */
function glasses(add, p, hex, clear) {
  const type = p.glasses;
  const y = 1.236;
  const theta = Math.acos((y - HC.y) / RYB);
  const z = headPoint(p.shape, theta, 24 * DEG).z + 0.055;
  const rimless = type === FaceParts.RIMLESS;
  const see = clear && p.glassesColor === FaceParts.CLEAR;
  const w = RIM_WIDTH[type];
  const through = [];
  const head = { bone: 'head' };
  const frame = (g) => (see ? through.push([g, GLASS.clear]) : add(g, hex, head));
  const metal = rimless ? 0.008 : w * 0.85;
  for (const s of [-1, 1]) {
    const at = (a, back = 0) => {
      const [px, py] = LENS_SHAPES[type](Math.cos(a), Math.sin(a));
      return V(s * 0.17 + px, y + py, z - s * px * 0.22 - back);
    };
    const ring = Array.from({ length: 32 }, (_, i) => at((i / 32) * PI * 2));
    if (!rimless) frame(tube(ring, w, true, 32));
    if (see) add(tube(ring, w * 0.14, true, 32), '#ffffff', head); // 透明な縁の輪郭の光
    if (p.lens === 2) {
      add(sheet(ring.map((v) => v.clone().setZ(v.z - 0.006))), '#1d1b22', head);
    } else if (p.lens === 1 || rimless) {
      through.push([sheet(ring), p.lens === 1 ? GLASS.tint : GLASS.plain]);
    }
    if (rimless) add(tube(ring, 0.004, true, 32), hex, head);
    // つる。耳の位置まで
    add(tube([at(s > 0 ? 0.35 : PI - 0.35), V(s * 0.385, y + 0.045, z - 0.09), V(s * 0.455, y + 0.035, z - 0.22), V(s * 0.472, y + 0.012, 0.03), V(s * 0.45, y - 0.05, -0.05)], metal, false, 16), hex, head);
  }
  add(tube([V(-0.062, y + 0.025, z + 0.015), V(0, y + 0.055, z + 0.03), V(0.062, y + 0.025, z + 0.015)], rimless ? 0.008 : w), hex, head);
  return through;
}
/** 輪郭の点を張った薄い板 */
function sheet(ring) {
  const mid = ring.reduce((sum, v) => sum.add(v), V()).divideScalar(ring.length);
  const g = new THREE.BufferGeometry().setFromPoints([mid, ...ring]);
  g.setIndex(ring.flatMap((_, i) => [0, 1 + i, 1 + ((i + 1) % ring.length)]));
  g.computeVertexNormals();
  return g;
}

/* ----- 体と服 ----- */
const WHITE = '#f6f4ef';
const LONG = [false, true, true, true, true, true, false, true, false, true, false, false, true, true, true, true, true, false, true, false, true, true, true, true, true, false, false, false]; // top ごとの袖の長さ
const SKIRTS = [3, 4, 5, 6, 7, 8, 10, 11]; // bottom のうちスカート
const SHORT_SKIRTS = [6, 7, 8];
const TORSO = [[0.001, 0.37], [0.19, 0.385], [0.202, 0.45], [0.19, 0.6], [0.168, 0.73], [0.135, 0.805], [0.07, 0.855], [0.001, 0.862]];

/** TORSO を横に k 倍した輪郭 */
const grow = (k) => TORSO.map(([r, y]) => [r * k, y]);
/** 横のすじを ys で割った胴の輪郭。k 倍に広げ、from〜to の高さだけを使う */
const bodyRadius = line(TORSO.slice(1).map(([r, y]) => [y, r]));
const bodyRows = (k, from, to, rows) => Array.from({ length: rows + 1 }, (_, i) => { const y = lerp(from, to, i / rows); return [bodyRadius(y) * k, y]; });
/** 前の面の点。x と高さから、広さ k の胴の表面に置く */
const front = (x, y, k = 1, out = 0.004) => { const r = bodyRadius(y) * k; return V(x, y, Math.sqrt(Math.max(0, r * r - x * x)) * 0.78 + out); };
/** 前が V に開いた上着。deep = V の下の高さ */
function vest(add, top, k, deep, bone) {
  add(lathe(TORSO, 18, 0.76), WHITE, { bone });
  const open = (y) => Math.max(0, (y - deep) * 0.34);
  add(lathe(bodyRows(k, 0.385, 0.85, 14), 48, 0.78), top, { bone, paint: (at) => (at.z > 0 && Math.abs(at.x) < open(at.y) ? WHITE : top) });
  return open;
}
/** ワンピースのすそ。low = すその高さ、wide = すその半径 */
function dressSkirt(add, color, low, wide, pleats = 0) {
  const rows = 7;
  const g = lathe(Array.from({ length: rows + 1 }, (_, i) => [lerp(wide, 0.176, (i / rows) ** 0.8), lerp(low, 0.53, i / rows)]), 40, 0.82);
  add(g, color, { bone: 'hips', ...(pleats ? { paint: pleat(color) } : {}) });
}
/** ひだの明暗 */
const pleat = (color) => (at) => (Math.floor(((Math.atan2(at.x, at.z / 0.82) + PI * 2) / (PI * 2)) * 40) % 2 ? darker(color, 0.16) : color);

/** 胴の表面の点。a = 正面からの角度、k = 広げる倍率、out = 浮かせる量。腰から下は flare ずつ広がる */
function surf(a, y, k, out = 0, flare = 0.06) {
  const r = bodyRadius(Math.max(y, 0.45)) * k + Math.max(0, 0.45 - y) * flare + out;
  return V(Math.sin(a) * r, y, Math.cos(a) * r * 0.8);
}
/** 胴に沿う布。角度 a0〜a1 の範囲で、高さ low(a) から high まで張る */
const shell = (a0, a1, low, high, k, out = 0, nu = 36, nv = 10) => grid(nu, nv, (u, v) => { const a = lerp(a0, a1, u); return surf(a, lerp(low(a), high, v), k, out); });
/** 胴の表面に沿う線。points は [角度（度）, 高さ] の並び */
const seam = (points, k, out, r, segments = 16) => tube(points.map(([d, y]) => surf(d * DEG, y, k, out)), r, false, segments);
/** 白に近い色かどうか（ふちや柄の色を選ぶ） */
const pale = (hex) => { const c = new THREE.Color(hex); return c.r * 0.3 + c.g * 0.6 + c.b * 0.1 > 0.5; };

/** 20〜27 の上 */
function newTop(add, p, top) {
  const bone = 'chest';
  const hips = { bone: 'hips' };
  const all = PI * 2;
  if (p.top === 20) { // 肩の落ちた大きなシャツ。前を留める
    const c = top;
    const k = 1.14;
    const low = (a) => 0.285 - 0.028 * Math.cos(a * 2);
    add(shell(0, all, () => 0.44, 0.853, k), c, { bone });
    add(shell(0, all, low, 0.456, k - 0.008), c, hips);
    add(tube(Array.from({ length: 24 }, (_, i) => surf(i / 24 * all, low(i / 24 * all), k)), 0.008, true, 48), darker(c, 0.3), hips);
    const line = FaceParts.mix(c, '#ffffff', 0.2);
    add(seam([[0, 0.83], [0, 0.72], [0, 0.6], [0, 0.45]], k, 0.003, 0.007), line, { bone });
    add(seam([[0, 0.452], [0, 0.38], [0, 0.262]], k, 0.003, 0.007), line, hips);
    for (const y of [0.76, 0.68, 0.6, 0.52]) add(sphere(surf(0, y, k, 0.011), 0.012, 0.012, 0.007, 8, 5), '#b9bcc4', { bone });
    add(sphere(surf(0, 0.38, k, 0.011), 0.012, 0.012, 0.007, 8, 5), '#b9bcc4', hips);
    for (const s of [-1, 1]) add(slab(outline([[0, 0], [s * 0.115, -0.012], [s * 0.085, -0.095]]), 0.014).rotateX(-0.5).translate(s * 0.008, 0.85, 0.128), darker(c, 0.18), { bone });
    add(lathe([[0.096, 0.828], [0.088, 0.872]], 20, 0.88), darker(c, 0.18), { bone });
    add(seam([[26, 0.62], [40, 0.615], [54, 0.62]], k, 0.004, 0.006, 6), line, { bone }); // 胸のポケット
  } else if (p.top === 21) { // 左右で丈の違う上着
    const k = 1.11;
    const low = (a) => 0.37 + 0.105 * Math.sin(a) - 0.02 * (1 - Math.cos(a));
    add(lathe(TORSO, 18, 0.76), darker(top, 0.5), { bone });
    add(shell(-PI, PI, () => 0.5, 0.852, k), top, { bone });
    add(shell(-PI, PI, low, 0.516, k - 0.008), top, hips);
    add(tube(Array.from({ length: 32 }, (_, i) => { const a = i / 32 * all; return surf(a, low(a), k); }), 0.01, true, 64), darker(top, 0.22), hips);
    const zip = pale(top) ? '#55565e' : '#d5d8de';
    add(seam([[26, 0.83], [12, 0.76], [-4, 0.66], [-22, 0.56], [-32, 0.5]], k, 0.004, 0.008), zip, { bone });
    add(seam([[-32, 0.502], [-40, 0.43], [-46, 0.36], [-52, low(-52 * DEG)]], k, 0.004, 0.008), zip, hips);
    // 片側だけの大きなえり
    const tip = line([[-46, 0.755], [-16, 0.69], [26, 0.842]].map(([d, y]) => [d * DEG, y]));
    add(shell(-46 * DEG, 26 * DEG, tip, 0.845, k, 0.009, 24, 8), darker(top, 0.26), { bone });
    add(lathe([[0.098, 0.825], [0.094, 0.885]], 20, 0.88, 30 * DEG, 300 * DEG), darker(top, 0.18), { bone });
  } else if (p.top === 22) { // 高いえりで前がファスナーの、短い上着
    const k = 1.1;
    const rib = darker(top, 0.24);
    add(lathe(TORSO, 18, 0.76), WHITE, { bone });
    add(shell(-PI, PI, () => 0.515, 0.852, k), top, { bone });
    add(tube(Array.from({ length: 24 }, (_, i) => surf(i / 24 * all, 0.515, k, -0.002)), 0.022, true, 48), rib, { bone });
    add(lathe([[0.096, 0.818], [0.104, 0.87], [0.11, 0.92]], 24, 0.9), top, { bone });
    add(tube(Array.from({ length: 20 }, (_, i) => V(Math.sin(i / 20 * all) * 0.11, 0.92, Math.cos(i / 20 * all) * 0.099)), 0.008, true, 40), rib, { bone });
    const zip = pale(top) ? '#6a6c75' : '#d5d8de';
    add(tube([surf(0, 0.53, k, 0.004), surf(0, 0.62, k, 0.004), surf(0, 0.73, k, 0.004), surf(0, 0.8, k, 0.006), V(0, 0.83, 0.103), V(0, 0.915, 0.102)], 0.008, false, 24), zip, { bone });
    add(box(0.016, 0.045, 0.008, V(0, 0.865, 0.11)), zip, { bone });
    for (const s of [-1, 1]) add(seam([[s * 30, 0.66], [s * 52, 0.57]], k, 0.003, 0.007, 6), rib, { bone });
  } else if (p.top === 23) { // えりのないツイード風の上着。ボタンを留めずに羽織る
    const k = 1.1;
    const gap = 23 * DEG;
    const trim = pale(top) ? '#3a3a44' : '#f1ede2';
    const low = () => 0.4;
    add(lathe(TORSO, 18, 0.76), WHITE, { bone });
    add(shell(gap, all - gap, low, 0.85, k), top, { bone });
    const deg = gap / DEG;
    for (const s of [-1, 1]) {
      add(seam([0.84, 0.74, 0.62, 0.5, 0.403].map((y) => [s * deg, y]), k, 0.003, 0.012), trim, { bone });
      add(seam([0.84, 0.74, 0.62, 0.5, 0.403].map((y) => [s * (deg + 9), y]), k, 0.004, 0.0045), trim, { bone });
      for (const y of [0.655, 0.48]) add(seam([[s * 38, y], [s * 52, y], [s * 66, y]], k, 0.004, 0.008, 8), trim, { bone });
    }
    for (const y of [0.405, 0.842]) add(tube(Array.from({ length: 33 }, (_, i) => surf(lerp(gap, all - gap, i / 32), y, k, 0.002)), 0.012, false, 64), trim, { bone });
    for (const y of [0.72, 0.62, 0.52]) add(sphere(surf(gap + 16 * DEG, y, k, 0.008), 0.015, 0.015, 0.011, 8, 5), '#d2ab4c', { bone });
  } else if (p.top === 24) { // 首にリボンのあるブラウス
    add(lathe(grow(1.025), 18, 0.77), top, { bone, shade: collar });
    add(lathe([[0.086, 0.832], [0.08, 0.872]], 20, 0.88), top, { bone });
    const ribbon = pale(top) ? '#8c2d45' : '#f4efe6';
    const knot = front(0, 0.815, 1.025, 0.02);
    for (const s of [-1, 1]) {
      add(sphere(V(), 0.042, 0.022, 0.013).rotateZ(s * 0.38).rotateY(s * 0.3).translate(s * 0.043, 0.826, knot.z - 0.008), ribbon, { bone });
      add(tube([knot.clone().add(V(s * 0.008, -0.008, 0)), front(s * 0.03, 0.75, 1.025, 0.014), front(s * 0.045, 0.675, 1.025, 0.012)], 0.012, false, 10), ribbon, { bone });
    }
    add(sphere(knot, 0.018, 0.019, 0.015), darker(ribbon, 0.12), { bone });
    for (const y of [0.63, 0.56, 0.49]) add(sphere(front(0, y, 1.025, 0.002), 0.01, 0.01, 0.006, 8, 5), darker(top, 0.35), { bone });
    add(tube(Array.from({ length: 16 }, (_, i) => surf(i / 16 * all, 0.412, 0.995, 0, 0)), 0.012, true, 32), darker(top, 0.14), { bone });
  } else if (p.top === 25) { // 細いリブの半袖ニット
    const n = 40;
    const rib = darker(top, 0.13);
    add(lathe(grow(1.03), n, 0.77), top, { bone, paint: (at) => (Math.floor((Math.atan2(at.x, at.z / 0.77) + all) % all / all * n) % 2 ? rib : top) });
    add(lathe([[0.086, 0.828], [0.081, 0.874]], 24, 0.88), darker(top, 0.08), { bone });
    add(tube(Array.from({ length: 20 }, (_, i) => surf(i / 20 * all, 0.41, 1.0, 0, 0)), 0.018, true, 40), darker(top, 0.16), { bone });
  } else if (p.top === 26) { // 肩と袖の色が違うTシャツ
    const body = pale(top) ? '#8b939f' : WHITE;
    add(lathe(grow(1.025), 18, 0.77), body, { bone, shade: collar });
    for (const s of [-1, 1]) {
      // 首もとから脇へ、斜めに切り替える
      const low = (a) => lerp(0.85, 0.69, step01(20 * DEG, 85 * DEG, PI / 2 - Math.abs(Math.abs(a) - PI / 2)));
      add(shell(s * 20 * DEG, s * 160 * DEG, low, 0.853, 1.045, 0.001, 32, 6), top, { bone });
    }
    add(tube(Array.from({ length: 16 }, (_, i) => V(Math.sin(i / 16 * all) * 0.078, 0.85, Math.cos(i / 16 * all) * 0.066)), 0.017, true, 32), top, { bone });
  } else { // 胸に丸い絵のあるTシャツ
    add(lathe(grow(1.025), 18, 0.77), top, { bone, shade: collar });
    const disc = (r, out) => grid(24, 3, (u, v) => front(Math.cos(u * all) * r * v, 0.655 + Math.sin(u * all) * r * v, 1.025, out));
    add(disc(0.074, 0.005), pale(top) ? '#2f5fae' : '#f6f4ef', { bone });
    add(disc(0.048, 0.008), '#e0671f', { bone });
    add(disc(0.022, 0.011), '#f1c232', { bone });
    add(tube(Array.from({ length: 16 }, (_, i) => V(Math.sin(i / 16 * all) * 0.078, 0.848, Math.cos(i / 16 * all) * 0.066)), 0.016, true, 32), darker(top, 0.2), { bone });
    add(tube(Array.from({ length: 20 }, (_, i) => surf(i / 20 * all, 0.41, 0.995, 0, 0)), 0.012, true, 40), darker(top, 0.14), { bone });
  }
}

function torso(add, p, skin, top, bottom) {
  const bone = 'chest';
  add(limb(V(0, 0.8, 0), V(0, 0.93, 0), 0.075), darker(skin, 0.08), { bone });
  if (p.top >= 20) newTop(add, p, top);
  else if (p.top === 3) { // ジャケット
    add(lathe(TORSO, 18, 0.76), WHITE, { bone });
    add(lathe(grow(1.07).slice(1, 7), 20, 0.8, 24 * DEG, 312 * DEG), top, { bone });
    for (const s of [-1, 1]) add(tube([V(s * 0.055, 0.855, 0.075), V(s * 0.085, 0.72, 0.148), V(s * 0.08, 0.56, 0.158), V(s * 0.084, 0.4, 0.162)], 0.016), darker(top, 0.25), { bone });
  } else if (p.top === 14) { // カーディガン
    const k = 1.06;
    const deep = 0.66;
    const open = vest(add, top, k, deep, bone);
    const trim = darker(top, 0.16);
    for (const s of [-1, 1]) add(tube([0.845, 0.78, 0.72, deep + 0.01].map((y) => front(s * open(y), y, k, 0.006)), 0.013, false, 12), trim, { bone });
    add(tube([deep + 0.01, 0.55, 0.47, 0.395].map((y) => front(0, y, k, 0.002)), 0.013, false, 10), trim, { bone });
    for (const y of [0.63, 0.56, 0.49, 0.42]) add(sphere(front(0, y, k, 0.014), 0.014, 0.014, 0.007, 8, 5), darker(top, 0.5), { bone });
  } else if (p.top === 16) { // テーラードジャケット。ボタンを留めずに羽織る
    const k = 1.1;
    const trim = darker(top, 0.24);
    const gap = 25 * DEG;
    /** 前の合わせの線。a = 正面からの角度 */
    const edge = (y, a, out = 0) => { const r = bodyRadius(y) * k + out; return V(Math.sin(a) * r, y, Math.cos(a) * r * 0.8); };
    add(lathe(TORSO, 18, 0.76), WHITE, { bone });
    add(lathe(bodyRows(k, 0.365, 0.85, 8), 28, 0.8, gap, 310 * DEG), top, { bone });
    for (const s of [-1, 1]) {
      add(tube([0.845, 0.74, 0.62, 0.5, 0.37].map((y) => edge(y, s * gap)), 0.011, false, 14), trim, { bone });
      // えり。合わせの線から外へ折り返し、途中に切れ込みを入れる
      const lapel = [[0.84, 20], [0.765, 27], [0.752, 15], [0.735, 34], [0.67, 26], [0.545, 0]];
      // 胴の丸みに沿うように、横にも縦にも細かく割る
      const across = 6;
      const rowsOf = lapel.slice(1).flatMap(([y1, d1], i) => [0, 0.34, 0.67].map((t) => [lerp(lapel[i][0], y1, t), lerp(lapel[i][1], d1, t)])).concat([lapel[lapel.length - 1]]);
      const g = new THREE.BufferGeometry().setFromPoints(rowsOf.flatMap(([y, d]) => Array.from({ length: across + 1 }, (_, j) => edge(y, s * (gap + d * DEG * j / across), 0.013))));
      const w = across + 1;
      g.setIndex(rowsOf.slice(1).flatMap((_, i) => Array.from({ length: across }, (__, j) => {
        const q = i * w + j;
        return s > 0 ? [q, q + w, q + 1, q + 1, q + w, q + w + 1] : [q, q + 1, q + w, q + 1, q + w + 1, q + w];
      }).flat()));
      add(g, trim, { bone });
      add(box(0.062, 0.016, 0.012).rotateY(s * 0.85).translate(...edge(0.5, s * 52 * DEG, 0.004).toArray()), trim, { bone }); // ポケット
    }
    for (const y of [0.54, 0.47]) add(sphere(edge(y, gap + 7 * DEG, 0.006), 0.014, 0.014, 0.009, 8, 5), darker(top, 0.55), { bone });
  } else if (p.top === 15) { // 前を開けた長いカーディガン
    add(lathe(TORSO, 18, 0.76), WHITE, { bone });
    add(lathe(grow(1.08).slice(2, 7), 24, 0.8, 26 * DEG, 308 * DEG), top, { bone });
    add(lathe([[0.262, 0.2], [0.25, 0.3], [0.228, 0.4], [0.212, 0.48]], 24, 0.82, 26 * DEG, 308 * DEG), top, { bone: 'hips' });
    for (const s of [-1, 1]) {
      add(tube([V(s * 0.055, 0.855, 0.075), V(s * 0.085, 0.72, 0.15), V(s * 0.09, 0.58, 0.165), V(s * 0.094, 0.46, 0.168)], 0.018), darker(top, 0.16), { bone });
      add(tube([V(s * 0.094, 0.48, 0.17), V(s * 0.106, 0.34, 0.18), V(s * 0.115, 0.205, 0.193)], 0.018), darker(top, 0.16), { bone: 'hips' });
      add(box(0.08, 0.075, 0.012).rotateX(-0.12).rotateY(s * 0.72).translate(s * 0.243 * Math.sin(0.72), 0.33, 0.243 * Math.cos(0.72) * 0.84), darker(top, 0.12), { bone: 'hips' });
    }
  } else if (p.top === 10 || p.top === 12 || p.top === 13) { // ゆったりした上着
    add(lathe(grow(p.top === 13 ? 1.03 : 1.07), 20, 0.77), top, { bone, shade: collar });
  } else if (p.top === 11) { // 胸に帯のある、ふちの色が違うTシャツ
    add(lathe(TORSO, 18, 0.76), top, { bone, shade: collar });
    add(lathe(bodyRows(1.012, 0.6, 0.66, 2), 24, 0.76), WHITE, { bone });
  } else if (p.top === 19) { // ジャンパースカート（中は白いTシャツ）
    add(lathe(TORSO, 18, 0.76), WHITE, { bone, shade: collar });
    add(lathe(bodyRows(1.05, 0.42, 0.655, 5), 24, 0.78), top, { bone });
    for (const s of [-1, 1]) {
      add(tube([front(s * 0.088, 0.64, 1.05), front(s * 0.092, 0.74, 1.05), V(s * 0.1, 0.835, 0.06), V(s * 0.1, 0.835, -0.05), V(s * 0.092, 0.74, -0.115), V(s * 0.088, 0.64, -0.14)], 0.021, false, 16), top, { bone });
      add(sphere(front(s * 0.088, 0.645, 1.05, 0.02), 0.015, 0.015, 0.009, 8, 5), '#d2ab4c', { bone });
    }
  } else if (p.top === 2 || p.top === 7) {
    add(lathe(TORSO, 18, 0.76), p.top === 7 ? WHITE : top, { bone });
    if (p.top === 7) add(lathe(grow(1.05).slice(1, 5), 18, 0.79), top, { bone });
  } else {
    if (p.top === 4) {
      // しまの境目で形を割る
      const radius = line(TORSO.slice(1).map(([r, y]) => [y, r]));
      const ys = [...TORSO.slice(1, -1).map(([, y]) => y), 0.45, 0.515, 0.58, 0.645, 0.71, 0.775].sort((a, b) => a - b);
      const profile = [TORSO[0], ...ys.map((y) => [radius(y), y]), TORSO[TORSO.length - 1]];
      add(lathe(profile, 18, 0.76), top, { bone, paint: (at) => (Math.floor((at.y - 0.385) / 0.065) % 2 ? WHITE : top) });
    } else add(lathe(TORSO, 18, 0.76), top, { bone, shade: collar });
  }
  const ring = (r, y, depth, tubeR) => tube(Array.from({ length: 16 }, (_, i) => V(Math.sin(i / 16 * PI * 2) * r, y, Math.cos(i / 16 * PI * 2) * r * depth)), tubeR, true);
  if (p.top === 5) { // パーカー
    add(tube([V(-0.1, 0.84, 0.06), V(-0.14, 0.86, -0.07), V(0, 0.82, -0.19), V(0.14, 0.86, -0.07), V(0.1, 0.84, 0.06)], 0.05), darker(top, 0.12), { bone });
    for (const s of [-1, 1]) add(limb(V(s * 0.045, 0.8, 0.135), V(s * 0.05, 0.63, 0.158), 0.009), WHITE, { bone });
    add(box(0.19, 0.085, 0.03, V(0, 0.485, 0.143)), darker(top, 0.12), { bone });
    add(ring(0.194, 0.405, 0.76, 0.018), darker(top, 0.12), { bone });
  } else if (p.top === 1) { // スウェット（太い襟と裾）
    add(ring(0.082, 0.846, 0.85, 0.028), darker(top, 0.14), { bone });
    add(ring(0.195, 0.41, 0.76, 0.028), darker(top, 0.14), { bone });
  } else if (p.top === 12) { // 縄編み
    add(ring(0.084, 0.848, 0.85, 0.03), darker(top, 0.1), { bone });
    add(ring(0.208, 0.41, 0.77, 0.026), darker(top, 0.1), { bone });
    for (const x of [-0.085, 0, 0.085]) {
      for (const s of [-1, 1]) add(tube(Array.from({ length: 15 }, (_, i) => { const y = 0.45 + i * 0.024; return front(x + s * Math.sin(i * 0.9) * 0.015, y, 1.07, 0.002 + s * Math.cos(i * 0.9) * 0.004); }), 0.0095, false, 28), FaceParts.mix(top, '#ffffff', 0.14), { bone });
    }
  } else if (p.top === 13) { // 高いえり
    add(lathe([[0.1, 0.825], [0.097, 0.86], [0.094, 0.9], [0.1, 0.915]], 18, 0.9), darker(top, 0.08), { bone });
    add(ring(0.097, 0.87, 0.9, 0.018), darker(top, 0.08), { bone });
    add(ring(0.201, 0.41, 0.77, 0.022), darker(top, 0.12), { bone });
  } else if (p.top === 15 || p.top === 16 || p.top === 14) {
    add(ring(0.078, 0.848, 0.85, 0.016), '#d9d5cd', { bone });
    if (p.top === 14) add(ring(0.208, 0.405, 0.78, 0.02), darker(top, 0.16), { bone });
  } else if (p.top === 11 || p.top === 19) {
    add(ring(0.078, 0.848, 0.85, 0.018), p.top === 11 ? WHITE : '#d9d5cd', { bone });
    if (p.top === 11) add(ring(0.197, 0.41, 0.76, 0.014), WHITE, { bone });
  } else if (p.top < 20) {
    add(ring(0.078, 0.848, 0.85, 0.016), p.top === 3 ? '#d9d5cd' : darker(top, 0.2), { bone });
    if (p.top !== 3 && !FaceParts.DRESSES.includes(p.top)) add(ring(p.top === 10 ? 0.21 : 0.197, 0.41, 0.76, 0.012), darker(top, 0.14), { bone });
  }
  if (p.top === 10) add(box(0.075, 0.075, 0.012).rotateY(0.5).translate(0.085, 0.655, front(0.085, 0.655, 1.07, 0.001).z), darker(top, 0.12), { bone }); // 胸のポケット
  if (p.top === 2 || p.top === 6 || p.top === 18) { // えりとボタン
    for (const s of [-1, 1]) add(slab(outline([[0, 0], [s * 0.1, -0.01], [s * 0.07, -0.085]]), 0.014).rotateX(-0.5).translate(s * 0.008, 0.845, 0.118), WHITE, { bone });
    for (let i = 0; i < (p.top === 6 ? 2 : 4); i++) add(sphere(V(0, 0.73 - i * 0.075, 0.15 + i * 0.004), 0.015, 0.015, 0.008, 6, 4), darker(top, 0.4), { bone });
  }
  if (p.top === 8) { // 前の稲妻（架空の柄）
    add(slab(outline([[0.02, 0.1], [-0.07, -0.015], [-0.012, -0.01], [-0.035, -0.11], [0.07, 0.022], [0.012, 0.018], [0.052, 0.1]]), 0.012, 0, 0).translate(0, 0.62, 0.156), top === '#f1c232' || top === '#f6f4ef' ? '#2b2b30' : '#ffd84d', { bone });
  }
  if (p.top === 9) { // セーラーのえりとスカーフ
    const trim = darker(top, 0.45);
    for (const s of [-1, 1]) add(tube([V(s * 0.075, 0.85, 0.07), V(s * 0.12, 0.8, 0.12), V(s * 0.02, 0.68, 0.165)], 0.026, false, 8), trim, { bone });
    add(box(0.25, 0.12, 0.02, V(0, 0.77, -0.135)), trim, { bone });
    add(slab(outline([[0, 0], [-0.05, -0.1], [0, -0.075], [0.05, -0.1]]), 0.02).translate(0, 0.685, 0.175), '#d13f3c', { bone });
  }
  // 腰
  const hips = { bone: 'hips' };
  if (FaceParts.DRESSES.includes(p.top)) {
    if (p.top === 17) dressSkirt(add, top, 0.2, 0.31);
    else dressSkirt(add, top, p.top === 18 ? 0.17 : 0.215, p.top === 18 ? 0.262 : 0.295, p.top === 19 ? 1 : 0);
    add(ring(0.183, 0.52, 0.79, p.top === 18 ? 0.022 : 0.013), p.top === 18 ? '#7a5236' : darker(top, 0.18), { bone });
    if (p.top === 18) {
      add(box(0.042, 0.042, 0.014, V(0, 0.52, 0.166)), '#d2ab4c', { bone });
      for (const y of [0.42, 0.33, 0.24]) add(sphere(V(0, y, lerp(0.262, 0.176, ((y - 0.17) / 0.36) ** 0.8) * 0.82 + 0.004), 0.015, 0.015, 0.008, 6, 4), darker(top, 0.4), hips);
    }
    add(lathe([[0.001, 0.31], [0.14, 0.33], [0.165, 0.385], [0.165, 0.43], [0.001, 0.44]], 18, 0.72), darker(top, 0.1), hips);
  } else if (SHORT_SKIRTS.includes(p.bottom)) { // 短いスカート。中に同じ色の短いパンツをはく
    const straight = p.bottom === 8;
    const low = 0.3;
    const wide = straight ? 0.215 : 0.275;
    const rows = 5;
    const face = (y) => lerp(wide, 0.178, (y - low) / 0.125) * 0.78; // 前の面の奥行き
    add(lathe(Array.from({ length: rows + 1 }, (_, i) => [lerp(wide, 0.178, i / rows), lerp(low, 0.425, i / rows)]), 40, 0.78), bottom, { ...hips, ...(p.bottom === 7 ? { paint: pleat(bottom) } : {}) });
    add(lathe([[0.001, 0.31], [0.14, 0.33], [0.165, 0.385], [0.165, 0.43], [0.001, 0.44]], 18, 0.72), darker(bottom, 0.1), hips);
    if (straight) { // 前の合わせ目とボタン、ポケット
      add(limb(V(0, 0.312, face(0.312)), V(0, 0.39, face(0.39)), 0.006), darker(bottom, 0.35), hips);
      for (const y of [0.372, 0.335]) add(sphere(V(0.022, y, face(y) + 0.004), 0.011, 0.011, 0.007, 6, 4), '#d2ab4c', hips);
      for (const s of [-1, 1]) add(tube([V(s * 0.08, 0.395, 0.13), V(s * 0.105, 0.365, 0.132), V(s * 0.15, 0.355, 0.108)], 0.005, false, 6), darker(bottom, 0.35), hips);
    }
  } else if (p.bottom === 3 || p.bottom === 4 || p.bottom === 5) {
    const long = p.bottom === 5;
    const low = long ? 0.13 : 0.25;
    const rows = 6;
    const sides = 32;
    // 格子は、面のますごとに色を決める
    const paint = p.bottom === 4 ? (at) => {
      const a = Math.floor(((Math.atan2(at.x, at.z / 0.82) + PI * 2) % (PI * 2)) / (PI * 2 / sides)) % 2;
      const b = Math.floor((at.y - low) / ((0.46 - low) / rows)) % 2;
      return a && b ? darker(bottom, 0.5) : a || b ? darker(bottom, 0.22) : FaceParts.mix(bottom, '#ffffff', 0.18);
    } : null;
    const profile = Array.from({ length: rows + 1 }, (_, i) => [lerp(long ? 0.25 : 0.29, 0.185, i / rows), lerp(low, 0.46, i / rows)]);
    add(lathe(profile, sides, 0.82), bottom, { ...hips, paint, shade: hem });
  } else if (p.bottom === 10) { // 細身ですそが広がるスカート
    add(lathe([[0.262, 0.105], [0.222, 0.14], [0.188, 0.19], [0.174, 0.245], [0.178, 0.32], [0.184, 0.39], [0.17, 0.46]], 36, 0.8), bottom, { ...hips, shade: hem });
    add(ring(0.172, 0.455, 0.8, 0.01), darker(bottom, 0.22), hips);
  } else if (p.bottom === 11) { // 細かいひだの長めのスカート
    const n = 28;
    const g = grid(n * 2, 8, (u, v) => {
      // 1つおきに山と谷を作る
      const a = u * PI * 2;
      const fold = Math.abs((u * n) % 1 - 0.5) * 4 - 1;
      const r = lerp(0.272, 0.17, v ** 0.7) * (1 + fold * 0.035 * (1 - v));
      return V(Math.sin(a) * r, lerp(0.135, 0.46, v), Math.cos(a) * r * 0.82);
    });
    add(g, bottom, { ...hips, paint: (at) => (Math.floor(((Math.atan2(at.x, at.z / 0.82) + PI * 2) % (PI * 2)) / (PI * 2) * n * 2) % 2 ? darker(bottom, 0.14) : bottom) });
    add(ring(0.172, 0.455, 0.8, 0.01), darker(bottom, 0.22), hips);
  } else if (p.bottom === 9) { // ひだの入った太いパンツ
    add(lathe([[0.001, 0.29], [0.16, 0.31], [0.205, 0.36], [0.2, 0.41], [0.183, 0.45], [0.001, 0.455]], 28, 0.74), bottom, { ...hips, shade: hem });
    add(ring(0.184, 0.445, 0.75, 0.011), darker(bottom, 0.25), hips);
  } else {
    add(lathe([[0.001, 0.31], [0.14, 0.33], [0.178, 0.385], [0.178, 0.43], [0.001, 0.44]], 18, 0.72), bottom, { ...hips, shade: hem });
  }
}

/**
 * 靴。足は (s * 0.098, 0.05, 0.028) を中心にした丸い形。
 * p.shoe: 0 丸い靴, 1 スニーカー, 2 ハイカット, 3 ローファー, 4 ブーツ, 5 厚底, 6 ストラップの靴, 7 サンダル
 */
function shoe(add, p, side, s, color, skin) {
  const o = { bone: `shin${side}` };
  const x = s * 0.098;
  const put = (g, hex) => add(g, hex, o);
  const upper = (lift = 0, hex = color, k = 1) => put(sphere(V(x, 0.05 + lift, 0.028), 0.087 * k, 0.056 * k, 0.122 * k), hex);
  /** 靴底。h = 厚み */
  const sole = (h, hex, wide = 1) => put(new THREE.CylinderGeometry(1, 1, h, 20).scale(0.09 * wide, 1, 0.128 * wide).translate(x, h / 2 - 0.004, 0.028), hex);
  /** 甲を横切る帯。z = 前後の位置、w = 太さ */
  const band = (z, w, hex, lift = 0) => {
    const k = Math.sqrt(Math.max(0, 1 - ((z - 0.028) / 0.122) ** 2));
    put(tube(Array.from({ length: 9 }, (_, i) => V(x + Math.cos((i / 8) * PI) * 0.09 * k, 0.045 + lift + Math.sin((i / 8) * PI) * 0.058 * k, z)), w, false, 10), hex);
  };
  const cuff = (top, r, hex) => put(limb(V(s * 0.095, 0.07, -0.005), V(s * 0.095, top, 0), r, r * 0.98), hex);
  const pale = color === '#f4f2ee' ? '#c9c6c0' : WHITE; // 白い靴でも線が見えるように
  if (p.shoe === 1 || p.shoe === 2) {
    sole(0.034, color === '#f4f2ee' ? '#dcd8d0' : WHITE, 1.04);
    upper(0.01);
    if (p.shoe === 2) {
      cuff(0.15, 0.078, color);
      put(sphere(V(x, 0.047, 0.108), 0.066, 0.036, 0.05), pale); // つま先のゴム
    }
    for (const z of [0.03, 0.062, 0.092]) put(limb(V(x - 0.03, 0.112 - (z - 0.03) * 0.42, z), V(x + 0.03, 0.112 - (z - 0.03) * 0.42, z), 0.0075), pale);
  } else if (p.shoe === 3) {
    sole(0.026, darker(color, 0.45), 1.02);
    upper(0.004);
    band(0.068, 0.013, darker(color, 0.3), 0.004);
    put(box(0.034, 0.012, 0.018, V(x, 0.108, 0.07)), darker(color, 0.55));
  } else if (p.shoe === 4) {
    sole(0.03, darker(color, 0.5), 1.04);
    upper(0.008);
    cuff(0.235, 0.084, color);
    put(tube(Array.from({ length: 12 }, (_, i) => V(s * 0.095 + Math.sin((i / 12) * PI * 2) * 0.083, 0.27, Math.cos((i / 12) * PI * 2) * 0.083)), 0.012, true), darker(color, 0.22));
  } else if (p.shoe === 5) {
    sole(0.075, darker(color, 0.4), 1.06);
    upper(0.052);
    band(0.06, 0.012, darker(color, 0.25), 0.052);
  } else if (p.shoe === 6) {
    upper(0, skin, 0.94);
    // 甲のあいた、つま先とかかとだけの靴
    put(new THREE.SphereGeometry(1, 14, 10, 0, PI * 2, PI * 0.42, PI * 0.58).scale(0.092, 0.06, 0.128).translate(x, 0.05, 0.028), color);
    put(sphere(V(x, 0.052, 0.098), 0.07, 0.047, 0.056), color);
    band(0.01, 0.011, color, 0.004);
    put(sphere(V(x + s * 0.07, 0.085, 0.01), 0.013), '#d2ab4c');
  } else if (p.shoe === 7) {
    sole(0.03, darker(color, 0.35), 1.05);
    upper(0.012, skin, 0.92);
    band(0.082, 0.016, color, 0.008);
    band(0.012, 0.016, color, 0.012);
  } else {
    upper();
  }
}

function limbs(add, p, skin, top, bottom, shoes) {
  const sleeve = p.top === 7 || p.top === 19 ? WHITE : top;
  const dress = FaceParts.DRESSES.includes(p.top);
  const skirt = dress || SKIRTS.includes(p.bottom);
  for (const [side, s] of [['L', -1], ['R', 1]]) {
    const shoulder = REST[`arm${side}`];
    const elbow = REST[`fore${side}`];
    const wrist = WRIST[side];
    if (p.top === 20) { // 肩が落ちた太い袖。肩より下に切り替えがある
      const c = top;
      const drop = shoulder.clone().lerp(elbow, 0.36);
      add(limb(shoulder.clone().add(V(-s * 0.03, -0.012, 0)), drop, 0.07, 0.07), c, { bone: `arm${side}` });
      add(limb(drop, drop.clone().lerp(elbow, 0.1), 0.0715, 0.0715), FaceParts.mix(c, '#ffffff', 0.08), { bone: `arm${side}` });
      add(limb(drop, elbow, 0.064, 0.066), c, { bone: `arm${side}` });
      add(limb(elbow, elbow.clone().lerp(wrist, 0.82), 0.066, 0.064), c, { bone: `fore${side}` });
      add(limb(elbow.clone().lerp(wrist, 0.86), wrist, 0.057, 0.055), darker(c, 0.2), { bone: `fore${side}` });
    } else if (LONG[p.top]) {
      add(limb(shoulder.clone().add(V(-s * 0.025, -0.012, 0)), elbow, 0.052, 0.058), sleeve, { bone: `arm${side}` });
      add(limb(elbow, wrist, 0.058, 0.052), sleeve, { bone: `fore${side}` });
    } else {
      add(limb(shoulder.clone().lerp(elbow, 0.45), elbow, 0.046, 0.046), skin, { bone: `arm${side}` });
      add(limb(shoulder.clone().add(V(-s * 0.025, -0.012, 0)), shoulder.clone().lerp(elbow, 0.6), 0.056, 0.062), sleeve, { bone: `arm${side}` });
      add(limb(elbow, wrist, 0.046, 0.042), skin, { bone: `fore${side}` });
    }
    if (p.top === 11) add(limb(shoulder.clone().lerp(elbow, 0.6), shoulder.clone().lerp(elbow, 0.68), 0.064, 0.064), WHITE, { bone: `arm${side}` }); // 袖のふち
    const at = (a, b, t) => a.clone().lerp(b, t);
    if (p.top === 22 || p.top === 24) add(limb(at(elbow, wrist, 0.86), wrist, p.top === 22 ? 0.06 : 0.056, 0.056), p.top === 22 ? darker(top, 0.24) : darker(top, 0.12), { bone: `fore${side}` }); // そで口
    if (p.top === 24) add(limb(at(elbow, wrist, 0.45), at(elbow, wrist, 0.8), 0.061, 0.068), top, { bone: `fore${side}` }); // ふくらんだ袖
    if (p.top === 23) for (const t of [0.82, 0.93]) add(limb(at(elbow, wrist, t), at(elbow, wrist, t + 0.035), 0.0605, 0.0605), pale(top) ? '#3a3a44' : '#f1ede2', { bone: `fore${side}` });
    if (p.top === 25) add(limb(at(shoulder, elbow, 0.5), at(shoulder, elbow, 0.62), 0.065, 0.065), darker(top, 0.14), { bone: `arm${side}` });
    if (p.top === 12 || p.top === 13) add(limb(elbow.clone().lerp(wrist, 0.86), wrist, 0.06, 0.057), darker(top, 0.1), { bone: `fore${side}` });
    add(sphere(wrist.clone().add(V(s * 0.008, -0.035, 0)), 0.058, 0.066, 0.052), skin, { bone: `fore${side}` });
    const hip = REST[`leg${side}`];
    const knee = REST[`shin${side}`];
    const ankle = V(s * 0.095, 0.08, 0);
    const wide = p.bottom === 2 ? 1.3 : 1;
    if (dress || SHORT_SKIRTS.includes(p.bottom)) add(limb(hip, hip.clone().lerp(knee, 0.42), 0.082, 0.08), darker(dress ? top : bottom, 0.1), { bone: `leg${side}` }); // スカートの中の短いパンツ
    const bare = skirt || p.bottom === 1;
    if (!dress && p.bottom === 9) { // ひだの入った太いパンツ。すそは床の近くまで
      add(limb(hip, knee, 0.095, 0.098, 16), bottom, { bone: `leg${side}` });
      const hemAt = V(s * 0.104, 0.038, 0.006);
      const g = new THREE.CylinderGeometry(0.098, 0.114, knee.y - hemAt.y, 24, 1, true);
      g.applyMatrix4(new THREE.Matrix4().makeShear(0, 0, (knee.x - hemAt.x) / (knee.y - hemAt.y), (knee.z - hemAt.z) / (knee.y - hemAt.y), 0, 0));
      add(g.translate((knee.x + hemAt.x) / 2, (knee.y + hemAt.y) / 2, (knee.z + hemAt.z) / 2), bottom, { bone: `shin${side}` });
      const fold = darker(bottom, 0.22);
      for (const [dx, r] of [[0, 1], [s * 0.048, 0.86]]) {
        add(limb(V(hip.x + dx, hip.y - 0.01, 0.094 * r), V(knee.x + dx, knee.y, 0.098 * r), 0.006), fold, { bone: `leg${side}` });
        add(limb(V(knee.x + dx, knee.y, 0.098 * r), V(hemAt.x + dx, hemAt.y + 0.008, hemAt.z + 0.112 * r), 0.006), fold, { bone: `shin${side}` });
      }
    } else if (!dress && p.bottom === 12) { // 折り目のある細いパンツ
      add(limb(hip, knee, 0.074, 0.062), bottom, { bone: `leg${side}` });
      add(limb(knee, ankle, 0.062, 0.052), bottom, { bone: `shin${side}` });
      const crease = pale(bottom) ? darker(bottom, 0.25) : FaceParts.mix(bottom, '#ffffff', 0.3);
      for (const f of [-1, 1]) {
        add(limb(V(hip.x, hip.y - 0.01, f * 0.072), V(knee.x, knee.y, f * 0.061), 0.0055), crease, { bone: `leg${side}` });
        add(limb(V(knee.x, knee.y, f * 0.061), V(ankle.x, ankle.y + 0.012, f * 0.052), 0.0055), crease, { bone: `shin${side}` });
      }
    } else {
      add(limb(hip, knee, bare ? 0.062 : 0.083, bare ? 0.056 : 0.076 * wide), bare ? skin : bottom, { bone: `leg${side}` });
      if (p.bottom === 1 && !dress) add(limb(hip, hip.clone().lerp(knee, 0.8), 0.084, 0.08), bottom, { bone: `leg${side}` });
      add(limb(knee, ankle, bare ? 0.056 : 0.076 * wide, bare ? 0.05 : 0.07 * wide), bare ? skin : bottom, { bone: `shin${side}` });
    }
    if (skirt && p.shoe !== 6 && p.shoe !== 7) add(limb(V(s * 0.095, 0.12, 0), ankle, 0.056, 0.055), '#4a4450', { bone: `shin${side}` }); // 靴下
    shoe(add, p, side, s, shoes, skin);
  }
}

/* ----- 顔の部品のテクスチャ。同じ絵は使い回す ----- */
const textures = new Map();
function faceTexture(parts, mood) {
  const key = `${mood || ''}:${JSON.stringify(parts)}`;
  let entry = textures.get(key);
  if (!entry) {
    const canvas = document.createElement('canvas');
    canvas.width = 384;
    canvas.height = 384;
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 4;
    const img = new Image();
    entry = { map, users: 0, key };
    entry.ready = new Promise((resolve) => {
      img.onload = () => { canvas.getContext('2d').drawImage(img, 0, 0, 384, 384); map.needsUpdate = true; resolve(); };
      img.onerror = resolve;
    });
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(FaceParts.render(parts, { mood, size: 384 }));
    textures.set(key, entry);
  }
  entry.users++;
  return entry;
}
function release(entry) {
  if (--entry.users > 0) return;
  entry.map.dispose();
  textures.delete(entry.key);
}

/** 光の来る向き（人から光源へ）。地面の影は反対側へ伸びる */
export const SUN = V(-2.2, 4.2, 3);
/**
 * 地面の影の形。足元の接地した濃い丸と、光と反対側へ伸びる淡いだ円。
 * list = [[x, z, 半径, 高さ], …]。高さ0は接地の丸だけ。人物を回すときは、影を逆に回して向きをそろえる
 */
export function shadowGeometry(list, cast) {
  const position = [];
  const color = [];
  const along = Math.atan2(-SUN.z, -SUN.x);
  const spot = (cx, cz, long, short, angle, alpha, y) => {
    const n = 16;
    const at = (i, k) => {
      const a = (i / n) * PI * 2;
      const u = Math.cos(a) * long * k;
      const w = Math.sin(a) * short * k;
      return [cx + u * Math.cos(angle) - w * Math.sin(angle), y, cz + u * Math.sin(angle) + w * Math.cos(angle)];
    };
    const put = (p, alphaAt) => { position.push(...p); color.push(1, 1, 1, alphaAt); };
    for (let i = 0; i < n; i++) {
      put([cx, y, cz], alpha); put(at(i + 1, 0.65), alpha); put(at(i, 0.65), alpha);
      put(at(i, 0.65), alpha); put(at(i + 1, 0.65), alpha); put(at(i + 1, 1.15), 0);
      put(at(i, 0.65), alpha); put(at(i + 1, 1.15), 0); put(at(i, 1.15), 0);
    }
  };
  for (const [x, z, r, h = 0] of list) {
    spot(x, z, r * 0.92, r * 0.8, 0, cast ? 0.2 : 0.16, 0.007);
    if (!cast || !h) continue;
    const reach = (h / SUN.y) * Math.hypot(SUN.x, SUN.z);
    const ex = Math.cos(along);
    const ez = Math.sin(along);
    spot(x + ex * reach * 0.42, z + ez * reach * 0.42, reach * 0.5 + r * 0.6, r * 0.85, along, cast, 0.005);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(color, 4));
  return g;
}
export const shadowMaterial = new THREE.MeshBasicMaterial({ color: '#4a2318', vertexColors: true, transparent: true, depthWrite: false });
const geometries = new Map();
function shade(r, h, cast) {
  const key = `${r}:${h}:${cast}`;
  if (!geometries.has(key)) geometries.set(key, shadowGeometry([[0, 0, r, h]], cast));
  return new THREE.Mesh(geometries.get(key), shadowMaterial);
}

/**
 * 人物を作る。moods は先に用意する表情。opts.shade = SHADES の名前
 * 返り値: {group, body（姿勢で上下させる部分）, held（持ち物を置く所）, bones, shadow, k, parts, ready, setMood(名前か null), hand('L'|'R'), dispose()}
 */
/** opts.shade = 影の強さ、opts.detail = 分割の細かさ（1人を大きく映すときは 2） */
export function createPerson(data, moods = [], opts = {}) {
  setDetail(opts.detail || 1);
  try {
    return buildPerson(data, moods, opts);
  } finally {
    setDetail(1);
  }
}

function buildPerson(data, moods, opts) {
  const level = SHADES[opts.shade || 'soft'];
  const k = BODY_SCALE;
  const up = NECK * (k - 1);
  const p = FaceParts.normalize(data);
  const C = FaceParts.COLORS;
  const skin = C.skin[p.skin];
  const hairColor = C.hairColor[p.hairColor];
  const top = C.topColor[p.topColor];
  const bottom = C.bottomColor[p.bottomColor];
  const names = BONES.map(([name]) => name);
  const b = builder(names, level.deep);
  const add = (g, hex, o) => b.add(g, hex, { ...o, scale: k });      // 胴・腕・脚
  const onHead = (g, hex, o) => b.add(g, hex, { ...o, up });         // 頭まわり
  const head = { bone: 'head' };
  const bangs = p.hairFront > 1 ? FRONTS[p.hairFront] : null;
  // 前髪の下の額と、あごの下
  const skinShade = (x, y, z) => {
    let t = (1 - step01(0.88, 1.0, y)) * 0.55;
    if (bangs && z > 0) {
      // 毛先のぎざぎざは均して、なめらかな影にする
      const deg = Math.atan2(x / RX, z / RZ) / DEG;
      let edge = 0;
      for (let d = -16; d <= 16; d += 4) edge += bangs.end(deg + d) / 9;
      t = Math.max(t, step01(edge - 0.13, edge + 0.02, y) * 0.65);
    }
    return t;
  };

  onHead(grid(32, 18, (u, v) => headPoint(p.shape, v * PI, (u - 0.5) * PI * 2)), skin, { ...head, shade: skinShade });
  for (const s of [-1, 1]) onHead(sphere(V(s * 0.425, 1.21, -0.01), 0.055, 0.082, 0.05), skin, head);
  if (p.nose === 5 || p.nose === 8) onHead(sphere(headPoint(p.shape, Math.acos((1.127 - HC.y) / RYB), 0), 0.035, 0.03, 0.028), FaceParts.mix(skin, '#8a3a1c', 0.12), head);
  const covered = p.hat === 1 || p.hat === 2 || p.hat === 4;
  const hairTop = hair(onHead, p, hairColor, covered, p.dye ? { kind: p.dye, color: C.hairColor[p.dyeColor] } : null, skin);
  // ヘッドホンのバンドを通す面。髪があれば髪の上、無ければ頭の上
  const over = hairTop
    ? (deg, t) => hairTop(deg, t, true, p.hairFront === 20 || FRONTS[p.hairFront].spiral ? 0.075 : 0.035)
    : (deg, t) => V(Math.sin(t * PI / 2) * Math.sin(deg * DEG) * (RX + 0.035), HC.y + Math.cos(t * PI / 2) * (RY + 0.035), 0);
  if (p.hat) hat(onHead, p.hat, p.hairFront === 20 && p.hat !== 3 && p.hat !== 7 ? 1.28 : 1, C.hatColor[p.hatColor], over);
  const through = p.glasses ? glasses(onHead, p, C.glassesColor[p.glassesColor], opts.detail > 1) : [];
  torso(add, p, skin, top, bottom);
  limbs(add, p, skin, top, bottom, C.shoeColor[p.shoeColor]);

  const bones = {};
  for (const [name, parent, at] of BONES) {
    const bone = new THREE.Bone();
    bone.position.copy(at).sub(parent ? REST[parent] : V()).multiplyScalar(k);
    bone.userData.rest = bone.position.clone();
    bones[name] = bone;
    if (parent) bones[parent].add(bone);
  }
  const geometry = b.build();
  const mesh = new THREE.SkinnedMesh(geometry, paint);
  mesh.add(bones.hips);
  mesh.updateMatrixWorld(true);
  mesh.bind(new THREE.Skeleton(names.map((n) => bones[n])));
  mesh.frustumCulled = false;

  const textures0 = { '': faceTexture(p, null) };
  for (const mood of moods) textures0[mood] = faceTexture(p, mood);
  const faceMaterial = new THREE.MeshBasicMaterial({ color: '#f4eeea', map: textures0[''].map, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
  const face = new THREE.Mesh(faceGeometry(p.shape), faceMaterial);
  face.position.copy(REST.head).negate();
  bones.head.add(face);
  // 透けるレンズと縁は、顔の絵より後に描く。同じ材質はまとめる
  const lenses = [...new Set(through.map(([, m]) => m))].map((material) => {
    const list = through.filter(([, m]) => m === material).map(([g]) => g);
    const merged = builder();
    for (const g of list) merged.add(g, '#ffffff'); // 高さは face と同じ置き方で合う（up を足すと2回になる）
    const lens = new THREE.Mesh(merged.build(), material);
    lens.position.copy(face.position);
    lens.renderOrder = 2;
    bones.head.add(lens);
    return lens;
  });

  const group = new THREE.Group();
  const body = new THREE.Group();
  const held = new THREE.Group(); // 持ち物。大きさ1の座標で置けば、手と同じ倍率でそろう
  held.scale.setScalar(k);
  body.add(mesh, held);
  const shadow = shade(Math.round(36 * k) / 100, 2, level.cast);
  group.add(body, shadow);

  return {
    group, body, held, bones, shadow, face, lenses, mesh, k, parts: p, props: {},
    hand(side) {
      group.updateMatrixWorld(true);
      return bones[`fore${side}`].localToWorld(WRIST[side].clone().sub(REST[`fore${side}`]).add(V(0, -0.035, 0)).multiplyScalar(k));
    },
    detail: opts.detail || 1,
    ready: Promise.all(Object.values(textures0).map((t) => t.ready)),
    setMood(mood) { faceMaterial.map = (textures0[mood || ''] || textures0['']).map; },
    dispose() {
      geometry.dispose();
      mesh.skeleton.dispose();
      face.geometry.dispose();
      for (const lens of lenses) lens.geometry.dispose();
      faceMaterial.dispose();
      Object.values(textures0).forEach(release);
      group.removeFromParent();
    },
  };
}
export { REST, WRIST, shade };
