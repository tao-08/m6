/* 楽器の3D: バインディングの線と柄。組み立ては guitar_build.js */
import * as THREE from './toon/vendor/three.module.js';
import { toEdge } from './guitar_geometry.js';

/*
 * ----- バインディングの種類と色（gtBind・baBind。番号の意味は face_parts.js の bindOf） -----
 * 寸法は実物から（m）。ギブソンのレスポール・カスタムは表が7枚重ね、ヘッドと裏が5枚重ね。ES-345 は白・黒・白の3枚重ね。
 * リッケンバッカーの点線は、外の白い帯（側面へ回る）の内側に、白と黒の四角が並ぶ帯が付く。1組 3.5mm
 */
export const BIND_LINES = { // outer = 外側の帯の幅、lines = その内側の [幅, 地の色か線の色か]。front 胴の表, back 胴の裏, head ヘッド
  1: { outer: 0.0018, front: [[0.0007, 1], [0.0008, 0]], back: [[0.0007, 1], [0.0008, 0]], head: [[0.0005, 1], [0.0006, 0]] },
  2: { outer: 0.0018, front: Array.from({ length: 6 }, (_, i) => [0.0006, 1 - i % 2]), back: Array.from({ length: 4 }, (_, i) => [0.0006, 1 - i % 2]), head: Array.from({ length: 4 }, (_, i) => [0.00045, 1 - i % 2]) },
  3: { outer: 0.0015, front: [[0.0019, 0]], checks: { period: 0.0035, dark: 0.0016 } },
  4: { outer: 0.0018, front: [[0.0005, 1], [0.0026, 0], [0.0004, 1]], checks: { period: 0.0026, dark: 0.0013, slant: 0.0013 } },
};
export const BIND_SIDE = 5; // 胴の側面だけに付く種類（face_parts.js の bindOf）
export const SIDE_LIP = 0.0012; // そのときの、表の角の丸みの高さ。小さくして、帯を角のすぐ下から始める
export const SIDE_TALL = 0.006; // 側面の帯の幅
export const BIND_STEP = 0.00006; // 重ねる帯の高さの差
export const BIND_FINISHES = { 5: 'guard:tortoise', 7: 'body:0-1-5', 8: 'guard:abalone', 9: 'body:1-1-0' }; // 色の番号 → 柄を描く質感（リアル）
const BIND_WHITE = '#f4f0e4';
/** 線の色。地が暗いときは白 */
export const bindLineColor = (color) => ([3, 5].includes(color) ? BIND_WHITE : '#17150f');
/** 線と線の間の色。ラメと貝は外側の帯だけで、間は白（グレッチのホワイトファルコン、マーティンの D-45） */
export const bindGapColor = (color) => ([7, 8].includes(color) ? BIND_WHITE : null);
/**
 * フチの帯の中に並ぶ柄（リッケンバッカーの四角、ヘリンボーン）。poly の内側 from〜to の間に、1組 period ごとに dark の長さの四角を置く。
 * slant = 斜めにずらす長さ。付けると2列に分けて、互いに逆へ傾ける
 */
export function bindChecks(poly, from, to, z, { period, dark, slant = 0 }) {
  const pts = poly.filter(([x, y], i) => { const [px, py] = poly.at(i - 1); return Math.hypot(x - px, y - py) > 1e-4; });
  const n = pts.length;
  const turn = Math.sign(pts.reduce((sum, [x, y], i) => sum + x * pts[(i + 1) % n][1] - pts[(i + 1) % n][0] * y, 0)) || 1;
  const normals = pts.map(([x, y], i) => { const [cx, cy] = pts[(i + 1) % n]; const l = Math.hypot(cx - x, cy - y); return [-(cy - y) / l * turn, (cx - x) / l * turn]; }); // 辺の内向き
  const middle = (from + to) / 2;
  // 帯の中心線。とがった所で追い越した点は捨てる
  const line = pts.map(([x, y], i) => {
    const [a, b] = [normals.at(i - 1), normals[i]];
    const k = middle / Math.max(0.3, 1 + a[0] * b[0] + a[1] * b[1]);
    return [x + (a[0] + b[0]) * k, y + (a[1] + b[1]) * k];
  }).filter(([x, y]) => toEdge(pts, x, y) > middle * 0.97);
  const ends = [0];
  line.forEach(([x, y], i) => { const [nx, ny] = line[(i + 1) % line.length]; ends.push(ends[i] + Math.hypot(nx - x, ny - y)); });
  const total = ends.at(-1);
  const many = Math.round(total / period); // つなぎ目が出ないように、1周で割り切れる数にする
  const step = total / many;
  let seg = 0;
  /** 中心線の上の、始まりから s の所。[位置, 内向き] */
  const at = (s) => {
    const q = ((s % total) + total) % total;
    if (q < ends[seg]) seg = 0;
    while (q > ends[seg + 1]) seg++;
    const [a, b] = [line[seg], line[(seg + 1) % line.length]];
    const l = ends[seg + 1] - ends[seg] || 1;
    const t = (q - ends[seg]) / l;
    return [[a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], [-(b[1] - a[1]) / l * turn, (b[0] - a[0]) / l * turn]];
  };
  const list = [];
  const corner = (s, d) => { const [[x, y], [nx, ny]] = at(s); return [x + nx * d, y + ny * d, z]; };
  const half = (to - from) / 2;
  const rows = slant ? [[-half, 0, 0, slant], [0, half, slant, 0]] : [[-half, half, 0, 0]]; // [外, 内, 外のずれ, 内のずれ]
  for (let i = 0; i < many; i++) for (const [low, high, s0, s1] of rows) {
    const s = i * step;
    const [a, b, c, d] = [corner(s + s0, low), corner(s + s0 + dark, low), corner(s + s1 + dark, high), corner(s + s1, high)];
    for (const v of turn > 0 ? [a, b, c, a, c, d] : [a, c, b, a, d, c]) list.push(...v);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(list, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(list.map((_, i) => (i % 3 === 2 ? 1 : 0)), 3));
  return g;
}
