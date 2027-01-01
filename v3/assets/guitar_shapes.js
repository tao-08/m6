/*
 * 楽器の3D: ギターとベースの形の番号（GUITARS・BASSES）と、形を組み立て用に直す処理。組み立ては guitar_build.js
 * 形のデータはメーカーごとの guitar_shapes_*.js。ここには並び順だけを置く（番号は保存した楽器が指すので、並べ替えず末尾に足す）
 * curves を持つ形は曲線の形（下の fromCurves）。座標は絵のまま持つ
 */
import * as THREE from './toon/vendor/three.module.js';
import { PI, outline } from './face_shapes.js';
import { headShapeOf } from './guitar_choice.js';
import { STRAT, TELE, JAZZMASTER, MUSTANG, PRECISION, PRECISION_5_CURVES, JAZZ_BASS, JAZZ_BASS_5_CURVES } from './guitar_shapes_fender.js';
import { LES_PAUL, LP_SPECIAL, LP_DOUBLE_CUT, ES335, SG, FLYING_V, EXPLORER, DREADNOUGHT } from './guitar_shapes_gibson.js';
import { NASHVILLE, WHITE_FALCON, TENNESSEE_ROSE } from './guitar_shapes_gretsch.js';
import { RICK_330, RICK_360, RICK_620, RICK_660, RICK_4003, RICK_4001 } from './guitar_shapes_rickenbacker.js';
import { REVSTAR, PACIFICA, TRBX, TRBX_5_CURVES, BB } from './guitar_shapes_yamaha.js';
import { STINGRAY, STINGRAY_5_CURVES } from './guitar_shapes_musicman.js';
import { PRS, DINKY, DONNER, HIDDEN_GUITAR, HIDDEN_BASS_3, HIDDEN_BASS_4, HIDDEN_BASS_5 } from './guitar_shapes_other.js';

export const GUITARS = [
  STRAT, // 0
  TELE, // 1
  LES_PAUL, // 2
  JAZZMASTER, // 3
  HIDDEN_GUITAR, // 4
  ES335, // 5
  SG, // 6
  FLYING_V, // 7
  EXPLORER, // 8
  PRS, // 9
  DREADNOUGHT, // 10
  REVSTAR, // 11
  NASHVILLE, // 12
  DINKY, // 13
  MUSTANG, // 14
  PACIFICA, // 15
  RICK_330, // 16
  RICK_360, // 17
  RICK_620, // 18
  RICK_660, // 19
  DONNER, // 20
  LP_SPECIAL, // 21
  LP_DOUBLE_CUT, // 22
  WHITE_FALCON, // 23
  TENNESSEE_ROSE, // 24
];
export const BASSES = [
  PRECISION, // 0
  JAZZ_BASS, // 1
  STINGRAY, // 2
  HIDDEN_BASS_3, // 3
  HIDDEN_BASS_4, // 4
  HIDDEN_BASS_5, // 5
  TRBX, // 6
  BB, // 7
];
/*
 * ----- 5弦のベース -----
 * 胴は4弦と同じ形（写真で、つまみとピックガードのネジの位置が重なる）。違う所だけを書く。of = もとの形の番号
 *   size         実物の寸法（guitar_neck.js の REAL_SIZES と同じ並び）
 *   puSlots      ピックアップの位置（guitar_pickup.js の BASS_SLOTS と同じ並び）
 *   bridgeWall   ブリッジの後ろの立ち上がりの手前の高さ
 *   stringHoles  弦が板の穴へ落ちる高さ。胴の裏へ抜ける
 *   mutes        スティングレイ5のブリッジ（guitar_bridge.js の mutedBridge）
 *   ferrules     裏の、弦の端を受ける丸い金具の高さ
 *   boltRows     ネックプレートのネジの段の数
 */
const FIVE_STRINGS = [
  { of: 0, curves: PRECISION_5_CURVES },
  { of: 1, curves: JAZZ_BASS_5_CURVES },
  { of: 2, curves: STINGRAY_5_CURVES },
  { of: 6, curves: TRBX_5_CURVES },
];
/** 5弦の形の番号 => もとの4弦の番号。5弦は 8〜11 */
export const FIVE_OF = {};
for (const { of, curves } of FIVE_STRINGS) {
  const own = BASSES[of];
  FIVE_OF[BASSES.length] = of;
  const screws = own.curves.screws || curves.screws ? { ...own.curves.screws, ...curves.screws } : undefined;
  BASSES.push({ ...own, strings: 5, curves: { ...own.curves, oneSide: false, headScaleY: 1, gear: undefined, realHead: undefined, variants: undefined, ...curves, screws } });
}
BASSES.push(RICK_4003, RICK_4001); // 12・13。胴は同じで、金具とピックガードと縁が違う
export const BASS_SCALE = 1.04;
/* ----- 曲線の形 ----- */
/** M・L・C・Z だけの d を THREE.Shape にする。k = 縮尺（絵の 1000 が 1。y は上下が逆） */
export function curveShape(d, k) {
  const shape = new THREE.Shape();
  const u = k / 1000;
  for (const [, command, rest] of d.matchAll(/([MLCZ])([^MLCZ]*)/g)) {
    const n = (rest.match(/-?[\d.]+/g) || []).map(Number);
    const at = (i) => [n[i] * u, -n[i + 1] * u];
    if (command === 'M') shape.moveTo(...at(0));
    if (command === 'L') shape.lineTo(...at(0));
    if (command === 'C') shape.bezierCurveTo(...at(0), ...at(2), ...at(4));
  }
  return shape;
}
/** 胴の getPoints にこの分割数を渡すと、区間ごとの分割数を曲がりの大きさと長さで決める */
export const SMOOTH = 30;
/** どの区間も同じ数で割ると大きく曲がる所がカクつくので、大きく映すときは 1 辺の曲がりと長さに上限を付ける */
export function smoothOutline(shape) {
  for (const curve of shape.curves) {
    if (!curve.isCubicBezierCurve) continue;
    const plain = curve.getPoints;
    curve.getPoints = (divisions) => {
      if (divisions !== SMOOTH) return plain.call(curve, divisions);
      let turn = 0, length = 0, last = null;
      for (let i = 0; i <= 16; i++) {
        const way = curve.getTangent(i / 16);
        if (last) turn += Math.acos(Math.max(-1, Math.min(1, way.dot(last))));
        last = way;
        if (i) length += curve.getPoint(i / 16).distanceTo(curve.getPoint((i - 1) / 16));
      }
      return plain.call(curve, Math.min(48, Math.max(2, Math.ceil(turn / (3 * Math.PI / 180)), Math.ceil(length / 0.01))));
    };
  }
  return shape;
}
/**
 * 胴の付け根の端を、ネックの下まで水平に延ばす。絵の輪郭はネックの幅の辺りで切れているので、
 * そのままだとネックの横にすき間と小さなとげが出る
 */
function tuck(d, k) {
  const inside = 15 / k; // ネックの半分の幅より内側（絵の単位）
  const [, x, y] = d.match(/^M\s*(-?[\d.]+)\s+(-?[\d.]+)/);
  if (d.endsWith(` ${x} ${y} Z`)) return d; // 裏まで見える胴は、ネックの下も曲線で閉じてある
  let out = Number(x) < -inside ? d.replace(/^M[^A-Z]*/, `M ${-inside} ${y} L ${x} ${y} `) : d;
  const last = out.match(/(-?[\d.]+)\s+(-?[\d.]+)\s*Z\s*$/);
  if (last && Number(last[1]) > inside) out = out.replace(/\s*Z\s*$/, ` L ${inside} ${last[2]} Z`);
  return out;
}
/** 曲線の絵から、ほかの形と同じ項目を作る。部品の四角は [左, 上, 幅, 高さ]、丸は [x, y, 半径]（半径が小さいものは切り替えのレバー） */
function fromCurves(body) {
  const c = body.curves;
  const u = c.scale / 1000;
  const rect = ([x, y, w, h]) => ({ x: (x + w / 2) * u, y: -(y + h / 2) * u, w: w * u, h: h * u });
  c.outline = tuck(c.body, c.scale);
  body.pts = curveShape(c.outline, c.scale).getPoints(8).map((p) => [p.x, p.y]);
  // 細長いものは1列のピックアップ（両端が丸い）、ほかは2列
  body.pickups = c.pickups.map((r) => { const p = rect(r); return [r[5] || (r[3] < r[2] * 0.3 ? 'pill' : 'box'), p.y, p.x, p.w, p.h, -(r[4] || 0) * PI / 180]; });
  if (c.jack) { const [x, y, rx, ry, turn] = c.jack; body.jack = [x * u, -y * u, rx * u, ry * u, -turn * PI / 180]; }
  body.bridge = c.saddles === undefined ? rect(c.bridge).y : -c.saddles * u;
  body.bridgeSize = { ...rect(c.bridge), turn: c.bridge[4] || 0 };
  body.tail = c.tail ? rect(c.tail) : false;
  body.knobs = c.knobs.map(([x, y, r]) => [x * u, -y * u, r * u]);
}
for (const body of [...GUITARS, ...BASSES]) if (body.curves) fromCurves(body);
/**
 * リアルモードの形。curves.real = 実物の写真で測った値（絵の単位）
 * string 弦を支える位置から糸巻きの手前まで、frets フレットの数、neck ネックの幅 [糸巻き側, 胴側の端]、spread 弦を支える位置での弦の広がり。
 * body や guardLarge を書くと、その絵だけ差し替える。largeGuard は、書いた部品だけ差し替える。holes = 胴の幅を狭めたときに、f字孔を中央へ寄せる割合
 */
const realBodies = new Map();
function realBody(body) {
  if (!body.curves?.real) return body;
  if (!realBodies.has(body)) {
    const { curves } = body;
    const own = { ...body, curves: { ...curves, ...curves.real, largeGuard: curves.largeGuard && { ...curves.largeGuard, ...curves.real.largeGuard } } };
    fromCurves(own);
    realBodies.set(body, own);
  }
  return realBodies.get(body);
}
/**
 * 選んだ形の胴。curves.variants[ピックガードの番号] = 型違い。書いた項目だけを元の形から差し替える（screws はまるごと）
 * guard ピックガードの輪郭、guardFine 輪郭を大と同じ細かさで描く、art その上の絵、slab 胴を削らない、puSlots BASS_SLOTS の代わり、fingerRest 指を掛ける木の棒 [左, 上, 幅, 高さ]
 */
const variantBodies = new Map();
export function bodyOf(p, bass) {
  const pre = bass ? 'ba' : 'gt';
  const shape = (bass && p.baFive) || p[`${pre}Shape`]; // baFive は、組み立ての間だけ使う5弦の形の番号
  const body = (bass ? BASSES : GUITARS)[shape];
  const model = p.real && headShapeOf(p, pre)?.body; // ヘッドの違うモデルは、胴も変わる
  if (model) {
    if (!variantBodies.has(model)) {
      const own = { ...body, ...model, curves: { ...body.curves, ...model.curves } };
      fromCurves(own);
      variantBodies.set(model, own);
    }
    return variantBodies.get(model);
  }
  const base = p.real ? realBody(body) : body;
  const guard = p[`${pre}Guard`];
  const changes = body.curves?.variants?.[guard];
  if (!changes) return base;
  const key = `${pre}-${shape}-${guard}-${p.real ? 1 : 0}`;
  if (!variantBodies.has(key)) {
    const own = { ...base, jack: undefined, curves: { ...base.curves, ...changes } };
    fromCurves(own);
    variantBodies.set(key, own);
  }
  return variantBodies.get(key);
}
/** 選んだ形の curves。ピックガードで替わる部品も入れる */
export function curvesOf(p, bass) {
  const { curves } = bodyOf(p, bass), guard = p[bass ? 'baGuard' : 'gtGuard'];
  return curves && { ...curves, ...((guard === 2 && curves.largeGuard) || (guard === 1 && curves.smallGuard)) };
}
/** 糸巻きの手前から n 番目のフレットまでの長さ（弦の長さを1とする） */
export const fretAt = (n) => 1 - 2 ** (-n / 12);
export const pastOf = (real) => real.past ?? 0.012;
/** 胴の輪郭。曲線の形は絵の曲線のまま、ほかは点をつなぐ */
export const bodyShape = (body) => (body.curves ? smoothOutline(curveShape(body.curves.outline, body.curves.scale)) : outline(body.pts, !body.sharp));
