/* 楽器の3D: 指板のインレイ。組み立ては guitar_build.js */
import * as THREE from './toon/vendor/three.module.js';
import { PI } from './face_shapes.js';
import { flat, circle } from './guitar_geometry.js';
import { PEARL, AURORA } from './guitar_paint.js';
import { fretAt } from './guitar_shapes.js';

const INLAYS = [null, 'dot', 'trapezoid', 'block', 'thumb', 'fin', 'diamond', 'bird']; // gtInlay・baInlay の番号 → 形
const INLAY_COLORS = ['#f4f2ee', '#2b2b30', '#f0dfb4', '#f1f0ec', '#f1eef0', '#d2ab4c']; // InlayColor の番号 → 色
const INLAY_PEARLS = { 3: PEARL, 4: AURORA }; // 柄はピックガードと同じ材質で描く
const EDGE_INLAYS = ['block', 'thumb', 'fin']; // 1フレットにも入る形
// 鳥（PRS）の輪郭。3・5・7・9・12・15・17・19・21 フレットの順。[指板に沿ってナット側へ, 高い弦の側へ] の絵の座標で、頭は胴の側を向く
const BIRD_FRETS = [3, 5, 7, 9, 12, 15, 17, 19, 21];
const BIRDS = [
  '1383 34 1386 38 1372 60 1364 84 1384 95 1414 96 1414 106 1384 108 1372 112 1380 132 1392 155 1376 146 1353 112 1342 106 1343 98 1356 90 1353 78 1364 58', // ハヤブサ
  '1165 28 1171 30 1163 66 1164 102 1206 108 1208 117 1180 116 1176 124 1194 138 1213 147 1190 145 1166 134 1156 122 1138 118 1125 121 1127 110 1137 104 1142 80 1150 50', // ハイイロチュウヒ
  '990 58 988 66 974 94 984 108 1007 109 1007 116 976 115 962 118 950 110 938 106 922 117 922 112 936 96 944 91 952 96 958 92 960 76 966 72 972 76', // ハチドリ
  '791 37 778 46 764 66 766 100 806 108 806 112 788 113 802 117 800 121 772 116 756 120 760 142 750 136 736 118 728 124 723 122 728 108 733 101 746 97 738 76 742 66 766 48', // アジサシ
  '562 30 575 28 582 42 590 70 590 90 618 95 619 104 606 108 590 108 588 134 579 162 566 164 561 150 562 120 566 102 557 96 557 90 564 86 561 60', // クーパーハイタカ
  '429 47 431 52 426 68 429 90 440 100 460 108 444 109 454 118 452 122 437 114 428 118 429 147 424 148 414 126 409 106 398 88 406 83 414 90 417 74 415 62', // トビ
  '325 70 318 88 310 106 303 112 306 128 300 126 292 128 296 112 290 96 289 84 280 82 280 77 288 76 295 68 300 74 307 68 310 78', // スズメ
  '195 66 198 68 190 84 192 96 212 100 209 105 192 108 189 122 183 118 180 108 172 104 172 99 180 97 182 84', // ウミツバメ
  '84 66 90 66 90 74 96 66 100 68 101 88 100 108 104 131 96 128 90 128 85 122 86 116 78 112 79 104 84 96', // 降り立つタカ
].map((text) => {
  const n = text.split(' ').map(Number);
  const points = Array.from({ length: n.length / 2 }, (_, i) => [n[i * 2], n[i * 2 + 1]]);
  const [xs, ys] = [points.map((q) => q[0]), points.map((q) => q[1])];
  const mid = [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2];
  return { long: Math.max(...xs) - Math.min(...xs), points: points.map(([x, y]) => [x - mid[0], y - mid[1]]) };
});
/** 選んだインレイ（形・位置・色・質感）。形ごとの位置と白の色味は curves の marks に合わせる */
export function inlayOf(p, pre, curves, skins) {
  const shape = INLAYS[p[`${pre}Inlay`]];
  if (!shape) return null;
  const own = curves?.marks;
  const color = p[`${pre}InlayColor`];
  const last = Math.max(...(own?.at || [curves?.frets ? curves.frets - 1 : 21]));
  const full = shape === 'fin' && own?.full; // 指板の幅いっぱいの三角（リッケンバッカー）
  const at = shape === 'bird' ? BIRD_FRETS.filter((n) => n <= last) : own?.shape === shape ? own.at : [1, 3, 5, 7, 9, 12, 15, 17, 19, 21].filter((n) => n <= last && (n > 1 || EDGE_INLAYS.includes(shape)));
  return { slim: p.board || 1, shape: full ? 'triangle' : shape, at, color: color === 0 && own?.color !== INLAY_COLORS[1] && own?.color || INLAY_COLORS[color], dots: shape === 'dot' && own?.dots, finish: skins && INLAY_PEARLS[color] ? `guard:${INLAY_PEARLS[color]}` : skins && color === 5 ? 'metal' : undefined };
}
/** 指板のインレイ。実際のフレットの並びの割合で置く。slim = 横へ伸ばして見せる指板（instrument_neck.js）で、丸と鳥の形が崩れないように、先に縦へ伸ばす倍率 */
export function fretMarks(target, c, { shape, at, color, finish, dots, slim = 1 }, { top, length, front, width, dot = 0.0055, half = () => width / 2 - 0.002 }) { // half(y) = 指板の幅の半分
  const b = { add: (g, hex) => target.add(g, hex, finish && { finish }) };
  const long = (g, y, room) => (slim === 1 ? g : g.translate(0, -y, 0).scale(1, Math.min(slim, room), 1).translate(0, y, 0)); // フレットには重ねない
  const reach = fretAt(c?.frets || 22);
  const place = (n) => top - length * fretAt(n) / reach;
  for (const n of at) {
    const y = (place(n) + place(n - 1)) / 2;
    const z = front + 0.0152; // 指板の面（front + 0.015）に埋め込んで見える高さ。0.2mm はちらつき防止
    const gap = place(n - 1) - place(n);
    if (shape === 'bird') { // 実物の写真の比率（指板の幅に対して鳥の幅は 2〜6割）。フレットの間からは出さない
      const bird = BIRDS[BIRD_FRETS.indexOf(n)];
      const s = Math.min(half(y) * 2 * 0.0047, gap * 0.8 / bird.long);
      b.add(flat(new THREE.Shape(bird.points.map(([along, across]) => new THREE.Vector2(across * s, y + along * s * Math.min(slim, gap * 0.9 / bird.long / s)))), z), color);
    } else if (shape === 'thumb') b.add(new THREE.CircleGeometry(Math.min(gap * 0.36, width * 0.2), 10, -Math.PI / 2, Math.PI).translate(-half(y), y, z), color); // 低い弦の側の縁の半円
    else if (shape === 'dot') {
      if (dots) for (const x of n % 12 ? dots.slice(0, 1) : dots) b.add(long(circle(dot * 0.6, x * half(y) * 2, y, z, slim === 1 ? 10 : 24), y, gap * 0.35 / dot / 0.6), color); // 低い弦の側へ寄った小さい点
      else for (const x of n % 12 ? [0] : [-width * 0.22, width * 0.22]) b.add(long(circle(dot, x, y, z, slim === 1 ? 10 : 24), y, gap * 0.35 / dot), color);
    } else if (shape === 'triangle') { // 指板の端から端まで。胴に近いフレットに沿い、高い弦の側へ細くなる
      const [low, side] = [y - gap / 2 + 0.0014, half(y) - 0.0006];
      const [thick, slim] = [Math.min(gap - 0.0036, 0.006 + gap * 0.5), 0.0024 + gap * 0.1];
      b.add(flat(new THREE.Shape([[-side, low], [side, low], [side, low + slim], [-side, low + thick]].map(([x, yy]) => new THREE.Vector2(x, yy))), z), color);
    } else if (shape === 'fin') { // サメのひれ。低い弦の側が広く、高い弦の側の、胴に近いフレットの角へとがる
      const [low, high] = [y - gap * 0.36, y + gap * 0.36];
      const fin = new THREE.Shape().moveTo(-width * 0.44, high).lineTo(-width * 0.44, low + gap * 0.12).quadraticCurveTo(-width * 0.1, low + gap * 0.06, width * 0.4, low).quadraticCurveTo(-width * 0.1, y + gap * 0.02, -width * 0.44, high);
      b.add(new THREE.ShapeGeometry(fin, 6).translate(0, 0, z), color);
    } else if (shape === 'diamond') {
      const [w, h] = [width * 0.2, Math.min(gap * 0.36, width * 0.34)];
      b.add(flat(new THREE.Shape([[0, y - h], [w, y], [0, y + h], [-w, y]].map(([x, yy]) => new THREE.Vector2(x, yy))), z), color);
    } else {
      // 台形は上下の辺がフレットと平行で左右対称。ボディ側の辺が少し短い
      const trapezoid = shape === 'trapezoid';
      const h = gap * (trapezoid ? 0.4 : 0.6);
      const upper = width * (trapezoid ? 0.32 : 0.34);
      const lower = trapezoid ? upper * 0.76 : upper;
      const form = new THREE.Shape([[-lower, y - h / 2], [lower, y - h / 2], [upper, y + h / 2], [-upper, y + h / 2]].map(([x, yy]) => new THREE.Vector2(x, yy)));
      b.add(flat(form, z), color);
    }
  }
}
export const SEAM_DOTS = { gt: [0, 1, 3, 14], ba: [0, 1, 8, 9] }; // 横の点が指板とネックの継ぎ目にまたがる形（フェンダー）
/**
 * 指板の横の点。低い弦の側だけに付き、12・24 フレットは2つ。インレイの形や有無とは関係なく、どの楽器にも付く
 * under = 指板の横の色（フチがあればフチの色）。明るい横には黒、暗い横には白。wide(y) = 指板の幅、z = 点の高さ
 */
export function sideDots(b, { top, span, frets, wide, z, under, radius, first }) { // first = 1フレットにも付ける形
  const { r, g, b: blue } = new THREE.Color(under).convertLinearToSRGB();
  const color = 0.299 * r + 0.587 * g + 0.114 * blue > 0.45 ? '#1b1a1c' : '#f4f2ee';
  const place = (n) => top - span * fretAt(n);
  const lean = Math.atan((wide(top - span / 2) - wide(top)) / span); // 指板は胴へ向かって広がるので、横の面に向きを合わせる
  for (const n of [...(first ? [1] : []), 3, 5, 7, 9, 12, 15, 17, 19, 21, 24].filter((v) => v <= frets)) {
    const gap = place(n - 1) - place(n);
    for (const shift of n % 12 ? [0] : [-1, 1]) {
      const y = place(n) + gap / 2 + shift * Math.min(gap * 0.22, radius * 3);
      b.add(flat(new THREE.Shape(Array.from({ length: 10 }, (_, i) => new THREE.Vector2(Math.cos(i * PI / 5), Math.sin(i * PI / 5)).multiplyScalar(radius))), 0).rotateY(-PI / 2).rotateZ(-lean).translate(-wide(y) / 2 - 0.00015, y, z), color); // 0.15mm はちらつき防止
    }
  }
}
