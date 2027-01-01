/* 楽器の3D: ストラップピン。組み立ては guitar_build.js */
import * as THREE from './toon/vendor/three.module.js';
import { FaceParts, V, PI, darker } from './face_shapes.js';
import { fitOf } from './guitar_choice.js';
import { DARK } from './guitar_paint.js';
import { fastener, heldScrew } from './guitar_screws.js';

/**
 * ストラップピンの種類。数値は実物の mm で [半径, 根元からの高さ]。部品の写真と寸法表から起こした。
 * felt = 下に敷くフェルト [半径, 厚み]。line = 外側から頭のくぼみまでの断面で、線ごとに角が立つ。
 * screw = くぼみに沈む丸頭のネジ [半径, 縁の高さ, 中央の高さ]
 */
const STRAP_PINS = {
  // フェンダー型: 頭はすり鉢状で、ネジが底に沈む
  dish: { felt: [6.9, 1.4], screw: [3.3, 6, 7.3], line: [[[5.1, 0], [5.3, 0.9], [4.5, 1.4]], [[4.5, 1.4], [4, 2.9], [4.2, 4.8], [5.3, 6.9], [7.1, 8.4]], [[7.1, 8.4], [7.3, 8.9], [6.8, 9.2]], [[6.8, 9.2], [3.1, 5.9]]] },
  // ギブソン型: ひと回り小さく、ネジの頭がくぼみをほぼ埋める。フェルトは敷かない
  small: { screw: [3.7, 7.6, 8.9], line: [[[4.2, -0.8], [4.4, 0.7], [3.8, 1.2]], [[3.8, 1.2], [3.5, 2.6], [3.8, 4.4], [4.8, 6.3], [6.1, 7.5]], [[6.1, 7.5], [6.25, 8.1], [5.5, 8.8]], [[5.5, 8.8], [3.6, 7.5]]] },
  // ロック式の受けを兼ねる型: 角を落とした太い頭に、まっすぐな穴があく
  lock: { felt: [6.9, 1.2], screw: [3.7, 4.6, 5.6], line: [[[6, 0], [6.2, 0.9], [5.4, 1.4]], [[5.4, 1.4], [4.5, 2.5], [4.5, 3.9], [5.6, 5.2], [7.1, 5.9]], [[7.1, 5.9], [7.3, 7.6]], [[7.3, 7.6], [5.4, 9.4]], [[5.4, 9.4], [4.2, 9.4]], [[4.2, 9.4], [4.1, 4.4]]] },
  // 大きい丸型: 頭がストラップの穴よりずっと広い。縁は丸く、中は深いすり鉢
  big: { felt: [7, 1.6], screw: [3.6, 4.4, 5.8], line: [[[5.2, 0], [5.4, 0.9], [4.6, 1.5]], [[4.6, 1.5], [4.4, 2.8], [5, 4.8], [6.8, 7.4], [8.4, 9]], [[8.4, 9], [9.1, 9.5], [9.1, 10.3], [8.4, 10.7], [7.7, 10.4]], [[7.7, 10.4], [3.4, 4.3]]] },
  // 差し込み式の受け: 細い首から円すいに広がり、軸の入る広い穴が底まで続く
  cup: { felt: [5.8, 1.6], screw: [3.3, 2.6, 3.8], line: [[[5.3, 0], [5.4, 0.9], [4.4, 1.5]], [[4.4, 1.5], [4.1, 2.6], [4.5, 4.6], [6, 7.2], [7.4, 8.6]], [[7.4, 8.6], [7.5, 9.4], [7.1, 9.7]], [[7.1, 9.7], [4.9, 9.7]], [[4.9, 9.7], [4.6, 9.3], [4.6, 2.4]]] },
  // アコギ: ネジを使わず、穴に差し込む樹脂のピン。弦のピンと同じ色で、頭の中央に点が入る
  plug: { color: '#f2ece4', dot: 1.5, line: [[[5.6, -0.8], [5.7, 0.9], [4.6, 1.6]], [[4.6, 1.6], [4, 3.2], [4.3, 5], [5.6, 6.6]], [[5.6, 6.6], [6.2, 7.6], [5.6, 8.8], [3.4, 9.7], [0, 10]]] },
};
const PINS = [null, 'dish', 'small', 'big', 'lock', 'cup'];
/** 付けるピンの種類。選んでいなければ形ごとの標準 */
export const pinKind = (p, pre) => PINS[fitOf(p[`${pre}Fit`], 'Pin')] || (pre === 'ba' ? 'dish' : { 2: 'small', 5: 'small', 6: 'small', 7: 'small', 8: 'small', 21: 'small', 22: 'small', [FaceParts.ACOUSTIC]: 'plug', 12: 'lock' }[p.gtShape] || 'dish');
/** ストラップピン（エンドピン）。at = 胴の面の上の点、way = 面から外へ出る向き */
export function strapPin(b, at, way, metal, kind, detail) {
  const MM = 0.00107; // 楽器の大きさに合わせた 1mm
  const sides = detail > 2 ? 20 : 12;
  const { felt, line, screw, dot, color } = STRAP_PINS[kind];
  const turn = new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), way);
  const base = felt?.[1] || 0;
  const put = (geometry, hex, finish) => b.add(geometry.scale(MM, MM, MM).applyQuaternion(turn).translate(at.x, at.y, at.z), hex, { finish });
  const lathe = (points, hex, finish) => put(new THREE.LatheGeometry(points.map(([r, h]) => new THREE.Vector2(r, h + base)), sides), hex, finish);
  // 胴の面は丸いので、根元は少し埋めて、すき間を作らない
  if (felt) {
    lathe([[felt[0], -base - 0.8], [felt[0], -0.2]], '#17171a', 'matte');
    lathe([[felt[0], -0.2], [4, 0]], '#17171a', 'matte');
  }
  for (const points of line) lathe(points, color || metal, color ? 'plastic' : 'metal');
  if (dot) put(new THREE.CircleGeometry(dot, 10).rotateX(-PI / 2).translate(0, base + 10.02, 0), DARK, 'plastic');
  if (!screw) return;
  const [r, low, high] = screw;
  const dome = (x) => low + (high - low) * Math.sqrt(Math.max(0, 1 - (x / r) ** 2)); // 丸頭の高さ
  heldScrew(b, () => {
    lathe([1, 0.92, 0.65, 0.3, 0].map((k) => [r * k, dome(r * k)]), fastener(b, darker(metal, 0.12)), 'metal');
    // 十字の溝。丸頭に沿わせる
    for (const cross of [0, PI / 2]) {
      const slot = new THREE.PlaneGeometry(r * 1.24, r * 0.26, 4, 1).rotateX(-PI / 2);
      const p = slot.attributes.position;
      for (let i = 0; i < p.count; i++) p.setY(i, base + dome(p.getX(i)) + 0.05);
      put(slot.rotateY(cross + 0.4), '#1b1b1e', 'matte');
    }
  });
}
/** 胴の裏から後ろへ出るストラップピン。z = 胴の裏の面 */
export function strapButton(b, x, y, z, metal, kind, detail) {
  if (kind) return strapPin(b, V(x, y, z), V(0, 0, -1), metal, kind, detail);
  const disc = (r0, r1, deep, at, hex) => b.add(new THREE.CylinderGeometry(r0, r1, deep, 16).rotateX(PI / 2).translate(x, y, z - at), hex);
  disc(0.0075, 0.0075, 0.0018, 0.0009, '#1d1d20'); // 当て布
  disc(0.0045, 0.0045, 0.006, 0.004, metal);
  disc(0.0072, 0.0085, 0.0035, 0.0085, metal);
}
