/*
 * =====================================================================
 *  assets/keyboard_shapes.js — キーボードの部品（鍵・つまみ・ボタン・印字・筐体）
 * =====================================================================
 *  単位は mm。弾く人から見て x が右、y が上、z が手前（弾く人の側）。
 *  返す形はどれも原点に置いたもので、置き場所は keyboard_build.js が決める。
 * ===================================================================== */
import * as THREE from './toon/vendor/three.module.js';
import { PI } from './face_shapes.js';

const { lerp } = THREE.MathUtils;
let coarse = false; // 角の丸みと分割を省く。何体も並ぶアビーコレクション用
export const setCoarse = (on) => { coarse = on; };
const sidesOf = (n) => (coarse ? Math.min(n, 10) : n);
const bevelOf = (bevel, bevelSegments) => (coarse ? { bevelEnabled: false } : { bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments });
const flatten = (g) => g.rotateX(-PI / 2); // 絵の上（y+）を奥（z-）へ向けて寝かせる
const shapeOf = (points) => new THREE.Shape(points.map(([x, z]) => new THREE.Vector2(x, -z)));

/** 角の丸い四角の輪郭 */
export function roundRect(w, d, r, Type = THREE.Shape) {
  const s = new Type();
  const [x, y] = [w / 2, d / 2];
  s.moveTo(-x + r, -y).lineTo(x - r, -y).absarc(x - r, -y + r, r, -PI / 2, 0).lineTo(x, y - r).absarc(x - r, y - r, r, 0, PI / 2);
  return s.lineTo(-x + r, y).absarc(-x + r, y - r, r, PI / 2, PI).lineTo(-x, -y + r).absarc(-x + r, -y + r, r, PI, PI * 1.5);
}
/** 面に貼る薄い絵。shape は上が奥 */
export const decal = (shape, segments = 6) => flatten(new THREE.ShapeGeometry(shape, coarse ? 1 : segments));
/** 上から見た点 [x, z] を面に貼る */
export const patch = (points) => decal(shapeOf(points));
/** 角の丸い枠線 */
export function frame(w, d, r, line) {
  const s = roundRect(w, d, r);
  s.holes.push(roundRect(w - line * 2, d - line * 2, Math.max(0.1, r - line), THREE.Path));
  return decal(s, 8);
}
/** 輪。gap = 手前の切れ目の角度（つまみの目盛りの線） */
export const ring = (r0, r1, gap = 0) => flatten(new THREE.RingGeometry(r0, r1, sidesOf(28), 1, -PI / 2 + gap / 2, PI * 2 - gap));
export const disc = (r) => flatten(new THREE.CircleGeometry(r, sidesOf(24)));

/** 板。上から見た輪郭 [x, z] を高さ h に押し出し、縁を丸める */
export function slab(shape, h, bevel = 0.5, steps = 1) {
  const s = Array.isArray(shape) ? shapeOf(shape) : shape;
  return flatten(new THREE.ExtrudeGeometry(s, { depth: coarse ? h : h - bevel * 2, curveSegments: coarse ? 1 : 4, ...bevelOf(bevel, steps) })).translate(0, coarse ? 0 : bevel, 0);
}
/** 角の丸いボタン */
export const button = (w, d, h, r = 1) => slab(roundRect(w, d, r), h, Math.min(0.6, h / 3));

/** 筐体。輪郭を押し出したあと、上の面を top(x, z)、底を bottom(x, z) の高さに合わせる。継ぎ目が出ないよう1つの形で作る */
export function shell(outline, top, bottom, bevel = 2.4) {
  const g = slab(outline, 40, bevel, 3);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)];
    p.setY(i, y > 20 ? top(x, z) - (40 - y) : bottom(x, z) + y);
  }
  g.computeVertexNormals();
  return g;
}
/** 横から見た形 [z, y] を幅 w に押し出す */
export function profile(points, w, bevel) {
  const s = new THREE.Shape(points.map(([z, y]) => new THREE.Vector2(-z, y)));
  return new THREE.ExtrudeGeometry(s, { depth: coarse ? w : w - bevel * 2, ...bevelOf(bevel, 2) })
    .translate(0, 0, coarse ? -w / 2 : bevel - w / 2).rotateY(PI / 2);
}
/** 白鍵。付け根（z = 0）から手前へ long。上の板の端が、下の前板より少し張り出す */
export function whiteKey(w, long) {
  return [
    profile([[0, -5], [long, -5], [long, -1.2], [long - 1.2, 0], [24, 0], [0, 0]], w, 0.5),
    new THREE.BoxGeometry(w - 0.6, 11, long - 3).translate(0, -10.4, (long - 3) / 2),
  ];
}
/** 黒鍵。上がせまく、手前の端が斜めに落ちる */
export function blackKey(w, long, h) {
  const g = profile([[0, -4], [long, -4], [long, 0], [long - 5, h - 1.6], [long - 7, h], [0, h]], w, 1.1);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) p.setX(i, p.getX(i) * lerp(1, 0.74, Math.max(0, p.getY(i)) / h));
  g.computeVertexNormals();
  return g;
}
/** つまみ。裾が広く、上が少しせまい。sides を減らすと指をかける面が付く */
export function knob(r, h, sides = 24) {
  const points = [[r, 0], [r, h * 0.16], [r * 0.84, h * 0.26], [r * 0.76, h * 0.93], [r * 0.68, h], [0, h]].map(([x, y]) => new THREE.Vector2(x, y));
  const g = new THREE.LatheGeometry(points, sidesOf(sides)).toNonIndexed();
  g.computeVertexNormals();
  return g;
}
/** スライダーのつまみ。指をかける所が反っている */
export const fader = (w, d, h) => profile([[d / 2, 0], [d * 0.36, h * 0.7], [d / 2, h], [d * 0.1, h * 0.86], [-d * 0.1, h * 0.86], [-d / 2, h], [-d * 0.36, h * 0.7], [-d / 2, 0]], w, 0.4);
/** 背面の丸い端子 [縁, 穴]。奥（客席の側）を向く */
export const jack = (r) => [
  new THREE.TorusGeometry(r * 0.8, r * 0.2, coarse ? 4 : 6, sidesOf(20)),
  new THREE.CircleGeometry(r * 0.78, 20).rotateY(PI).translate(0, 0, -0.05),
];

/*
 * 印字。1文字を横 0〜2・縦 0〜4 のます目の線で表す。「2414…」は (2,4) から (1,4) へ…の折れ線、空白で線を分ける
 */
const FONT = {
  A: '0003142320 0222', B: '0004142322120200 12212010', C: '24140301 011020', D: '00041423211000', E: '24040020 0212', F: '240400 0212', G: '24140301102022 2212', H: '0004 2024 0222', I: '1410',
  J: '24211001', K: '0004 240220', L: '040020', M: '0004122420', N: '00042024', O: '0004242000', P: '0004242202', Q: '0004242000 1120', R: '0004242202 1220', S: '240402222000', T: '0424 1410',
  U: '04002024', V: '041024', W: '0400122024', X: '0024 0420', Y: '041224 1210', Z: '04240020', 0: '0004242000', 1: '031410', 2: '042422020020', 3: '04242000 0222', 4: '040222 2420', 5: '240402222000',
  6: '240400202202', 7: '042410', 8: '0004242000 0222', 9: '220204242000', '+': '0222 1311', '-': '0222', '/': '0024', '<': '230221', '>': '032201', '.': '1011',
};
for (const c of ['B', 'D']) FONT[c] += ' 0010'; // 下の線
/** 文字の形。size = 文字の高さ、中心が原点 */
export function text(string, size, bold = 0.15) {
  const u = size / 4;
  const half = size * bold / 2;
  const step = u * 3.1;
  const left = -(string.length * step - u * 1.1) / 2;
  const out = [];
  [...string].forEach((c, n) => {
    for (const line of (FONT[c] || '').split(' ')) {
      const dots = (line.match(/../g) || []).map(([x, y]) => [left + n * step + x * u, (y - 2) * u]);
      for (let i = 1; i < dots.length; i++) {
        const [[ax, ay], [bx, by]] = [dots[i - 1], dots[i]];
        const long = Math.hypot(bx - ax, by - ay);
        const [dx, dy] = [(bx - ax) / long * half, (by - ay) / long * half];
        const q = [[ax - dx + dy, ay - dy - dx], [bx + dx + dy, by + dy - dx], [bx + dx - dy, by + dy + dx], [ax - dx - dy, ay - dy + dx]];
        for (const k of [0, 1, 2, 0, 2, 3]) out.push(q[k][0], 0, -q[k][1]);
      }
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(out, 3));
  g.computeVertexNormals();
  return g;
}
