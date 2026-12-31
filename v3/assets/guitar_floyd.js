/* 楽器の3D: フロイドローズとラップアラウンド。guitar_bridge.js の detailedBridge から呼ばれる */
import * as THREE from './toon/vendor/three.module.js';
import { PI, lerp, outline } from './face_shapes.js';
import { flatMesh } from './guitar_geometry.js';
import { DARK } from './guitar_paint.js';
import { MM, TREMOLO } from './guitar_rules.js';
import { headStud } from './guitar_screws.js';

const BLACK = '#2b2b30'; // ネジとつまみ。パーツの色を変えても黒のまま
const CREST = TREMOLO.floyd.front; // 台のネック側の縁から、弦を支える所まで（mm）
const PLATE = [0.0088, 0.0126]; // 台の下と上の面（胴の面から）。弦を支える所はここから 9.4mm 上

/** アームを差す受けの中心 [x, y]。y = 弦を支える所、span = 両端の弦の間 */
export const floydSocket = (y, span) => [span / 2 + 12 * MM, y + (CREST - 25) * MM];
/** 受けの上の面（胴の面から） */
export const FLOYD_SOCKET_TOP = PLATE[1] + 7.4 * MM;

/** 断面（[前後, 高さ] の並び、mm）を左右に伸ばした塊。x = 左右の中心 */
function rail(t, points, wide, x, y0, z0, hex) {
  const shape = outline(points.map(([v, z]) => [y0 - v * MM, z0 + z * MM]), false);
  t.add(new THREE.ExtrudeGeometry(shape, { depth: wide, bevelEnabled: false }).rotateX(PI / 2).rotateZ(PI / 2).translate(x - wide / 2, 0, 0), hex);
}
/** 縁に刻みのある薄い円柱 */
function knurl(t, r, x, y, z0, z1, teeth, hex) {
  const ring = Array.from({ length: teeth * 2 }, (_, i) => { const a = i / teeth * PI; const k = i % 2 ? r : r * 0.92; return [Math.cos(a) * k, Math.sin(a) * k]; });
  t.add(new THREE.ExtrudeGeometry(outline(ring, false), { depth: z1 - z0, bevelEnabled: false }).translate(x, y, z0), hex);
}

/** 刻印の字。[幅, 線の点の並び…]。大文字の高さが 1 */
const arc = (cx, cy, rx, ry, from, to, n = 8) => Array.from({ length: n + 1 }, (_, i) => { const a = lerp(from, to, i / n); return [cx + Math.cos(a) * rx, cy + Math.sin(a) * ry]; });
const LETTERS = {
  F: [0.62, [[0, 0], [0, 1], [0.55, 1]], [[0, 0.52], [0.45, 0.52]]],
  l: [0.2, [[0, 1], [0, 0]]],
  o: [0.66, arc(0.25, 0.3, 0.25, 0.3, 0, PI * 2, 10)],
  y: [0.6, [[0, 0.6], [0.24, 0.02]], [[0.48, 0.6], [0.1, -0.32]]],
  d: [0.68, arc(0.25, 0.3, 0.25, 0.3, 0, PI * 2, 10), [[0.5, 1], [0.5, 0]]],
  R: [0.7, [[0, 0], [0, 1], ...arc(0.3, 0.75, 0.24, 0.25, PI / 2, -PI / 2, 6), [0, 0.5]], [[0.26, 0.5], [0.56, 0]]],
  s: [0.52, [[0.38, 0.52], [0.2, 0.6], [0.03, 0.48], [0.1, 0.33], [0.3, 0.27], [0.38, 0.12], [0.2, 0], [0, 0.08]]],
  e: [0.55, [[0.02, 0.32], [0.48, 0.32], ...arc(0.25, 0.3, 0.24, 0.3, 0.1, PI * 1.75, 9)]],
};
/** 台の低い弦の側の刻印。テール側から読む。mirrored = 左利き（あとで鏡像になる） */
function engrave(t, x, y0, y1, z, high, mirrored) {
  const text = [...'FloydRose'];
  const k = (y1 - y0) / text.reduce((sum, ch) => sum + LETTERS[ch][0], 0);
  const up = mirrored ? 1 : -1;
  const list = [];
  let along = y0;
  for (const ch of text) {
    const [wide, ...lines] = LETTERS[ch];
    for (const line of lines) for (let i = 1; i < line.length; i++) {
      const [a, c] = [line[i - 1], line[i]].map(([u, v]) => [x + up * (v - 0.5) * high, along + u * k]);
      const n = 0.00032 / Math.hypot(c[0] - a[0], c[1] - a[1]);
      const [dx, dy] = [(c[1] - a[1]) * n, (a[0] - c[0]) * n];
      const q = [[a[0] + dx, a[1] + dy, z], [c[0] + dx, c[1] + dy, z], [c[0] - dx, c[1] - dy, z], [a[0] - dx, a[1] - dy, z]];
      list.push(...q[2], ...q[1], ...q[0], ...q[3], ...q[2], ...q[0]);
    }
    along += wide * k;
  }
  t.add(flatMesh(list), t.dim(0.5));
}

/**
 * フロイドローズ。寸法は公式の図面（mm）。前後は台のネック側の縁から測る。
 * 台は角の切り欠きで2本の柱に掛かり、駒ごとの長いボルトが後ろの棚の下をくぐって外へ出る。棚の上のつまみは微調整
 */
export function floydRose(t, xs, { still, y, f, step, stagger, top, lefty }) {
  const y0 = y + CREST * MM;
  const at = (v) => y0 - v * MM;
  const [low, high] = PLATE.map((z) => f + z);
  const reach = xs[xs.length - 1];
  const post = reach + 10.15 * MM;
  const [left, right] = [post + 6.6 * MM, post + 10.8 * MM]; // アームの受けがある側が広い
  // 台
  const notch = (s, x) => { // ネックの側へ開いた切り欠き。左から右へ
    s.lineTo(x - 5.2 * MM, y0).lineTo(x - 3.6 * MM, at(3)).absarc(x, at(CREST - TREMOLO.floyd.pivot), 3.6 * MM, PI, PI * 2, false).lineTo(x + 5.2 * MM, y0);
  };
  const r = 5 * MM;
  const base = new THREE.Shape().moveTo(-left, at(1));
  base.lineTo(-left + 0.6 * MM, y0);
  notch(base, -post);
  notch(base, post);
  base.lineTo(right - 1.5 * MM, y0).quadraticCurveTo(right, y0, right, at(1.5)).lineTo(right, at(37.2) + r).quadraticCurveTo(right, at(37.2), right - r, at(37.2))
    .lineTo(-left + r, at(37.2)).quadraticCurveTo(-left, at(37.2), -left, at(37.2) + r).closePath();
  const edge = 0.0005;
  t.add(new THREE.ExtrudeGeometry(base, { depth: high - low - edge * 2, bevelEnabled: true, bevelSize: edge, bevelThickness: edge, bevelOffset: -edge, bevelSegments: 2, curveSegments: 7 }).translate(0, 0, low + edge));
  t.block(50 * MM, 9 * MM, 0, at(20), f - 0.001, low, t.dim(0.35)); // 台の下のブロック
  still(() => { for (const x of [-post, post]) { // 首のくびれに台が掛かる支点の柱。台が傾いても動かない。表が丸く下がる形でも浮かないように、深く埋める
    const line = [[4.9, -4], [4.9, 1.2], [3.5, 1.2], [3.5, 8.6], [2.6, 10.4], [4.25, 13.4], [4.25, 13.9], [3.9, 14.2], [1.7, 14.2]].map(([a, h]) => new THREE.Vector2(a * MM, h * MM));
    t.add(new THREE.LatheGeometry(line, 20).rotateX(PI / 2).translate(x, at(CREST - TREMOLO.floyd.pivot), f));
    t.add(new THREE.CircleGeometry(1.75 * MM, 6).translate(x, at(CREST - TREMOLO.floyd.pivot), f + 14.1 * MM), DARK);
  } });
  engrave(t, -post - 0.6 * MM, at(34), at(10.6), high + 0.0002, 3.9 * MM, lefty);
  // 後ろの棚。台から斜めに立ち上がり、上が平ら
  const shelf = (reach + 6.7 * MM) * 2;
  rail(t, [[35, -3.4], [38.6, -3.4], [47.4, 8.4], [55.2, 8.4], [55.2, 11.4], [46.4, 11.4], [38, 0], [35, 0]], shelf, 0, y0, high);
  t.add(new THREE.PlaneGeometry(reach * 2 + step * 0.9, 1.1 * MM).translate(0, at(37.3), high + 0.0003), t.dim(0.6)); // 棚の付け根の影
  const w = step * 0.955;
  const paths = xs.map((x, i) => {
    const d = stagger[i] / MM + 1.6; // 音程を合わせた前後のずれ
    const s0 = at(0) + d * MM;
    const put = (points, wide, dx = 0, hex) => rail(t, points, wide, x + dx, s0, high, hex);
    // 足。手前の低い段に、駒を台に留める黒いネジ
    put([[2 * (d > 0 ? 1 : 0), 0], [2 * (d > 0 ? 1 : 0), 3], [7.6, 3], [7.6, 5.2], [16.4, 5.2], [16.4, 4.2], [33.4, 4.2], [33.4, 0]], w, 0, t.dim(0.06));
    const bolt = s0 - 3.9 * MM;
    t.stud(2.65 * MM, x, bolt, high + 2.9 * MM, high + 5.7 * MM, BLACK, 12);
    t.add(new THREE.CircleGeometry(1.35 * MM, 6).translate(x, bolt, high + 5.75 * MM), '#050506');
    // 弦を支える山と、両わきの低い耳
    put([[7.6, 5], [7.6, 6.6], [10.7, 9.3], [11.5, 9.3], [12.2, 8.6], [12.2, 5]], w * 0.56);
    for (const side of [-1, 1]) {
      put([[7.6, 5], [7.6, 6.2], [8.2, 7.4], [14, 7.4], [14, 5]], w * 0.2, side * w * 0.395);
      t.add(new THREE.PlaneGeometry(w * 0.2, 2.2 * MM).translate(x + side * w * 0.395, s0 - 15.2 * MM, high + 5.4 * MM), DARK); // 耳の後ろのすき間
    }
    // 弦を挟む胴。山から窓まで溝が通る
    const v = (n) => s0 - n * MM;
    const [half, neck, slot, win] = [w / 2, w * 0.245, 0.98 * MM, 2.05 * MM];
    const body = new THREE.Shape().moveTo(-half, v(30.8)).lineTo(half, v(30.8)).lineTo(half, v(16.4)).lineTo(neck, v(16.4)).lineTo(neck, v(12)).lineTo(slot, v(12)).lineTo(slot, v(19.8))
      .lineTo(win - 0.0005, v(19.8)).lineTo(win, v(20.3)).lineTo(win, v(25.6)).lineTo(win - 0.0006, v(26.2)).lineTo(-win + 0.0006, v(26.2)).lineTo(-win, v(25.6)).lineTo(-win, v(20.3)).lineTo(-win + 0.0005, v(19.8))
      .lineTo(-slot, v(19.8)).lineTo(-slot, v(12)).lineTo(-neck, v(12)).lineTo(-neck, v(16.4)).lineTo(-half, v(16.4)).closePath();
    const bevel = 0.0003;
    t.add(new THREE.ExtrudeGeometry(body, { depth: 4.4 * MM - bevel, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelOffset: -bevel, bevelSegments: 1 }).translate(x, 0, high + 4.2 * MM));
    t.add(new THREE.PlaneGeometry(win * 2, 6.4 * MM).translate(x, v(23), high + 5.3 * MM), '#08080a'); // 窓の底
    put([[20.2, 4.4], [20.2, 7.2], [20.6, 7.6], [23.8, 7.6], [23.8, 4.4]], win * 1.8, 0, '#2c2c31'); // 弦を締める黒い駒
    // 弦を締める長いボルト。棚の下を通り、頭が後ろへ出る
    const axis = high + 5.4 * MM;
    t.barY(1.75 * MM, 30 * MM, x, v(45.5), axis, BLACK, 8);
    for (let k = 0; k < 5; k++) t.barY(2.1 * MM, 0.9 * MM, x, v(32 + k * 2), axis, '#3a3a40', 8); // ねじ山
    t.barY(3.2 * MM, 5.6 * MM, x, v(62.6), axis, BLACK, 12);
    t.barY(1.6 * MM, 0.3 * MM, x, v(65.5), axis, '#050506', 6);
    // 微調整のつまみ。棚に付くので、駒と一緒には動かない
    t.stud(2.2 * MM, x, at(50.6), high + 11 * MM, high + 13.4 * MM, BLACK, 6);
    knurl(t, 4.75 * MM, x, at(50.6), high + 13 * MM, high + 15.6 * MM, 20, BLACK);
    t.stud(4.1 * MM, x, at(50.6), high + 15.6 * MM, high + 15.9 * MM, '#34343a', 16);
    const crest = s0 - 11.1 * MM;
    return [[crest, top], [v(12.6), PLATE[1] + 10 * MM], [v(20.6), PLATE[1] + 7.4 * MM]];
  });
  // アームの受け。刻みのある輪が2段
  const [ax, ay] = floydSocket(y, reach * 2);
  t.stud(5 * MM, ax, ay, high, f + FLOYD_SOCKET_TOP - 0.0004, t.dim(0.3), 18);
  knurl(t, 6.1 * MM, ax, ay, high + 0.4 * MM, high + 3 * MM, 22);
  knurl(t, 6.1 * MM, ax, ay, high + 3.9 * MM, high + 7 * MM, 22);
  t.stud(5.5 * MM, ax, ay, high + 7 * MM, f + FLOYD_SOCKET_TOP, undefined, 20);
  return paths;
}

const RIDGE = [-5.2, -3.2, -1.2, -2.9, -1.2, 0]; // 稲妻の形の山の位置（低い弦から、mm）。高い弦の山を 0 とする
/**
 * ラップアラウンド。背の丸い1本の棒に、弦ごとに前後へずれた稲妻の形の山がある。両端の一段低い鉤を、溝のある太い柱に掛ける。
 * 弦はネック側の穴から入り、テール側から出て、背を越えて戻る
 */
export function wrapBar(t, xs, { y, f, step, brass, top, plain }) { // plain = 背に山の無い、古い型の棒
  const reach = xs[xs.length - 1];
  const cy = y - 5 * MM; // 棒の中心
  const half = 7.6 * MM; // 前後の幅の半分
  const inner = reach + step * 0.5; // 背の丸い所の端
  const post = reach + 15.2 * MM;
  const [low, side, crown] = [0.0092, 0.0148, plain ? top - 0.001 : 0.0221]; // 下の面、丸みが始まる高さ、背の高さ
  const crest = top - 0.001;
  const dome = (v) => side + (crown - side) * Math.sqrt(Math.max(0, 1 - Math.abs(v / half) ** 2.6)); // v = 中心から前（ネック側）へ
  /** 断面の並びを面にする。1枚の中はなめらかに、つなぎ目は角を立てる */
  const sheet = (rows, line) => {
    const list = rows.flatMap((row, i) => row.flatMap(([v, z]) => [line[i], cy + v, f + z]));
    const index = [];
    const n = rows[0].length;
    for (let i = 0; i + 1 < rows.length; i++) for (let k = 0; k + 1 < n; k++) {
      const [a, c] = [i * n + k, (i + 1) * n + k];
      index.push(a, a + 1, c, c, a + 1, c + 1);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(list, 3));
    g.setIndex(index);
    g.computeVertexNormals();
    t.add(g);
  };
  const ridge = RIDGE.map((v) => v * MM + (y - cy)); // 中心からの位置
  const line = [];
  const mid = [];
  ridge.forEach((v, i) => {
    const turn = 0.45 * MM; // 山が次の位置へ移る幅の半分
    line.push(i ? xs[i] - step / 2 + turn : -inner, i < 5 ? xs[i] + step / 2 - turn : inner);
    mid.push(v, v);
  });
  const run = (from, to, n) => Array.from({ length: n + 1 }, (_, i) => { // 丸い縁ほど細かく分ける
    const [a, c] = [from, to].map((v) => Math.asin(Math.max(-1, Math.min(1, v / half))));
    const v = Math.sin(lerp(a, c, i / n)) * half;
    return [v, dome(v)];
  });
  const [flat, foot] = [0.75 * MM, 1.5 * MM]; // 山の上と裾の、幅の半分
  const parts = plain ? [-inner, inner].map(() => [[[half, low], [half, side]], run(half, -half, 20), [[-half, side], [-half, low]], [[-half, low], [half, low]]]) : mid.map((v) => {
    const [front, back] = [[v + foot, dome(v + foot)], [v - foot, dome(v - foot)]];
    return [
      [[half, low], [half, side]],
      run(half, v + foot, 9),
      [front, [v + flat, crest]],
      [[v + flat, crest], [v - flat, crest]],
      [[v - flat, crest], back],
      run(v - foot, -half, 9),
      [[-half, side], [-half, low]],
      [[-half, low], [half, low]],
    ];
  });
  for (let k = 0; k < parts[0].length; k++) sheet(parts.map((row) => row[k]), plain ? [-inner, inner] : line);
  for (const [n, x] of [[0, -inner], [parts.length - 1, inner]]) { // 両端の面
    const shape = new THREE.Shape(parts[n].slice(0, -1).flat().map(([v, z]) => new THREE.Vector2(cy + v, z)));
    t.add(new THREE.ShapeGeometry(shape).rotateX(PI / 2).rotateZ(PI / 2).translate(x, 0, f));
  }
  // 両端の鉤。ネックの側へ開き、外の爪が先細りになる
  const [a, hook] = [post, 4.1 * MM];
  const v = (n) => cy + n * MM;
  const ear = new THREE.Shape().moveTo(inner - 0.0006, v(-7.5)).lineTo(a + 1.5 * MM, v(-7.5)).bezierCurveTo(a + 6.5 * MM, v(-7.3), a + 9.2 * MM, v(-3.6), a + 9.2 * MM, v(0.6))
    .bezierCurveTo(a + 9.2 * MM, v(4.2), a + 7.8 * MM, v(7), a + 5.4 * MM, v(8.2)).quadraticCurveTo(a + 4.4 * MM, v(8.2), a + 4.7 * MM, v(6.6)).quadraticCurveTo(a + 5 * MM, v(3), a + hook, v(0.6))
    .absarc(a, v(0.6), hook, 0, -PI, true).lineTo(a - hook, v(7.5)).lineTo(inner - 0.0006, v(7.5)).closePath().getPoints(8);
  const earTop = 0.0181;
  for (const dir of [-1, 1]) {
    const x = dir * post;
    const bevel = 0.0005;
    t.add(new THREE.ExtrudeGeometry(new THREE.Shape(ear.map((q) => new THREE.Vector2(q.x * dir, q.y))), { depth: earTop - low - bevel * 2, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelOffset: -bevel, bevelSegments: 2 }).translate(0, 0, f + low + bevel));
    t.stud(5.6 * MM, x, v(0.6), f - 0.004, f + 0.0012, t.dim(0.1), 20); // 胴に埋めた受け。表が丸く下がる形でも浮かないように、深く埋める
    t.stud(3.6 * MM, x, v(0.6), f, f + earTop, t.dim(0.2));
    headStud(t, x, v(0.6), f + earTop, 6.6 * MM, dir * -0.35);
    t.barY(1.3 * MM, 1.6 * MM, x, v(-8.1), f + 0.0136, t.dim(0.15), 10); // 前後を合わせる小さいネジ
    t.barY(0.7 * MM, 0.2 * MM, x, v(-8.95), f + 0.0136, DARK, 6);
  }
  return xs.map((x, i) => {
    const hole = (r, out, hex) => t.barY(r * MM, 0.0004, x, cy + half + out, f + 0.0122, hex, 14);
    hole(2.5, 0, DARK); // 弦の玉が入る穴
    hole(1.9, 0.0002, brass);
    t.barY(1.5 * MM, 0.0006, x, cy - half, f + 0.0122, DARK, 12);
    const on = (n) => [cy + n * MM, dome(n * MM) + 0.001];
    if (plain) return [[cy + 0.5 * MM, top], ...[-2, -4.6, -6.2, -7.2].map(on), [cy - half - 0.0008, side + 0.0002], [cy - half - 0.0006, 0.0122]];
    const r = ridge[i] / MM;
    return [[cy + ridge[i], top], on(r - 2.4), ...[-4.6, -6.2, -7.2].filter((n) => n < r - 3).map(on), [cy - half - 0.0008, side + 0.0002], [cy - half - 0.0006, 0.0122]];
  });
}
