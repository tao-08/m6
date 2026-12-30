/* 楽器の3D: ベースの、付け替えるブリッジ。標準のブリッジは guitar_bridge.js */
import * as THREE from './toon/vendor/three.module.js';
import { PI, V, sphere } from './face_shapes.js';
import { DARK } from './guitar_paint.js';
import { bridgeTools, domeScrew } from './guitar_screws.js';

const M = 0.000935; // 実物の 1mm。弦の間 19mm が、この楽器の弦の間（4弦）になる大きさ
const TOP = 0.024; // 駒の上での弦の中心
const CREST = 0.0226; // 駒の上の面
const LEAN = [-0.003, -0.0015, 0, 0.0012, 0.002]; // 音程を合わせた駒の並び。太い弦ほど後ろ

/** y と高さで描いた断面を、横へ伸ばす。points = [[y, z]…]、round = 角の丸み */
function profile(t, points, x, wide, hex, round = 0.0005) {
  const shape = new THREE.Shape(points.map(([y, z]) => new THREE.Vector2(y, z)));
  t.add(new THREE.ExtrudeGeometry(shape, { depth: wide - round * 2, bevelEnabled: true, bevelSize: round, bevelThickness: round, bevelOffset: -round, bevelSegments: 2 }).rotateX(PI / 2).rotateZ(PI / 2).translate(x - wide / 2 + round, 0, 0), hex);
}
/** 六角穴のある小さなネジの頭 */
function hexStud(t, x, y, z0, z1, r, hex) {
  t.stud(r, x, y, z0, z1, hex, 10);
  t.dot(r * 0.55, x, y, z1 + 0.0001, DARK);
}
/** 台を胴に留める皿ネジ。周りに、面を落とした影の輪 */
function mount(b, t, x, y, z, turn) {
  t.dot(0.0039, x, y, z + 0.0001, t.dim(0.45));
  domeScrew(b, x, y, z + 0.0004, 0.0032, t.dim(0.08), turn, 3);
}
/** 端が丸い、上から見た形。縁の面を少し落とす */
function slab(t, shape, z0, z1, bevel = 0.0006, hex) {
  t.add(new THREE.ExtrudeGeometry(shape, { depth: z1 - z0 - bevel, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelOffset: -bevel, bevelSegments: 2, curveSegments: 8 }).translate(0, 0, z0), hex);
}
const rounded = (half, low, high, r) => new THREE.Shape().moveTo(-half + r, low).lineTo(half - r, low).quadraticCurveTo(half, low, half, low + r).lineTo(half, high - r).quadraticCurveTo(half, high, half - r, high)
  .lineTo(-half + r, high).quadraticCurveTo(-half, high, -half, high - r).lineTo(-half, low + r).quadraticCurveTo(-half, low, -half + r, low);
/** 弦の間と両端。台のネジが並ぶ所 */
const betweens = (xs, step, edge) => [-edge, ...xs.slice(1).map((x) => x - step / 2), edge];

/** バダス。削り出しの台に山が並び、その間の溝をネジが通る。駒の上の面には細かい溝がある */
function badass({ b, t, xs, y, f, step, w, low }) {
  const high = y + 13 * M;
  slab(t, rounded(w / 2, low, high, 0.0008), f, f + 0.0058);
  const lip = low + 8 * M;
  profile(t, [[low, f], [lip, f], [lip, f + 0.0165], [low + 0.0014, f + 0.0165], [low, f + 0.0148]], 0, w + 0.0012, undefined, 0.0007);
  const gap = 8.5 * M; // 溝の幅
  const lands = [[-w / 2, xs[0] - gap / 2], ...xs.slice(1).map((x, i) => [xs[i] + gap / 2, x - gap / 2]), [xs.at(-1) + gap / 2, w / 2]];
  const land = f + 0.0104;
  for (const [l, r] of lands) profile(t, [[lip - 0.001, f + 0.005], [high, f + 0.005], [high, land - 0.0012], [high - 0.0016, land], [lip - 0.001, land]], (l + r) / 2, r - l);
  betweens(xs, step, w / 2 - 4 * M).forEach((x, i) => mount(b, t, x, lip + 12 * M, land, i * 1.3));
  return xs.map((x, i) => {
    const yi = y + LEAN[i];
    const wide = Math.min(step * 0.93, 18.4 * M);
    const [front, back] = [yi + 5.5 * M, yi - 7 * M];
    profile(t, [[back, land + 0.0004], [front, land + 0.0004], [front, f + 0.019], [yi + 0.0022, f + CREST - 0.0004], [yi - 0.0004, f + CREST], [yi - 0.0024, f + CREST - 0.0012], [back, f + 0.0178]], x, wide);
    for (let k = -3; k <= 3; k++) t.block(0.0005, 0.0036, x + k * 0.0011, yi + 0.0003, f + CREST - 0.0006, f + CREST + 0.0001, t.dim(0.5)); // 弦の位置を選べる溝
    for (const side of [-1, 1]) hexStud(t, x + side * wide * 0.4, front - 0.0024, f + 0.0185, f + 0.0212, 0.0015, t.dim(0.35));
    const sx = x + 2.6 * M;
    t.block(0.0052, 0.004, sx, back - 0.001, f + 0.0068, f + 0.0166);
    t.screw(sx, back - 0.003, lip, f + 0.0108);
    t.barY(0.0023, 0.0012, sx, low - 0.0005, f + 0.0108, t.dim(0.3), 10);
    return [[yi, TOP], [yi - 0.0045, 0.0212], [lip - 0.0004, 0.0126]];
  });
}
/** ハイマス。平らな台の後ろが内側へ丸く立ち上がり、弦をその壁で受ける。駒は太い円柱。寸法は部品の図面から */
function highMass({ b, t, xs, y, f, step, w, low, mm }) {
  const base = f + 0.0036;
  const high = low + 53 * mm;
  slab(t, rounded(w / 2, low, high, 0.0012), f, base);
  const wall = low + 7.5 * mm;
  profile(t, [[low, f], [wall + 0.0035, f + 0.003], [wall + 0.0012, f + 0.0042], [wall, f + 0.0062], [wall, f + 0.0158], [wall - 0.0012, f + 0.0172], [low + 0.0016, f + 0.0172], [low, f + 0.0156]], 0, w, undefined, 0.0006);
  betweens(xs, step, w / 2 - 5 * mm).forEach((x, i) => mount(b, t, x, wall + 7 * mm, base, i * 1.3 + 0.4));
  return xs.map((x, i) => {
    const yi = y + LEAN[i];
    const wide = Math.min(step * 0.95, 18.6 * M);
    const r = 0.005;
    const z = f + CREST - r;
    const groove = 0.0011;
    const line = [[0, -wide / 2], [r - 0.0006, -wide / 2], [r, -wide / 2 + 0.0006], [r, -groove * 1.5], [r - groove, 0], [r, groove * 1.5], [r, wide / 2 - 0.0006], [r - 0.0006, wide / 2], [0, wide / 2]];
    for (let n = 1; n < line.length; n++) t.add(new THREE.LatheGeometry([line[n - 1], line[n]].map(([a, h]) => new THREE.Vector2(a, h)), 20).rotateZ(-PI / 2).translate(x, yi, z));
    for (const side of [-1, 1]) {
      const sx = x + side * wide * 0.36;
      t.block(0.0026, 22 * mm, sx, high - 14 * mm, base - 0.001, base + 0.0001, t.dim(0.6)); // 高さのネジが載る長い溝
      t.stud(0.0013, sx, yi, base, z, t.dim(0.2), 8);
      hexStud(t, sx, yi, z + 0.003, z + r + 0.0004, 0.0016, t.dim(0.3));
    }
    const sx = x + Math.max(3 * M, 0.0028);
    t.screw(sx, yi - r, wall, f + 0.0128);
    t.barY(0.0024, 0.0014, sx, low - 0.0006, f + 0.0128, undefined, 10);
    return [[yi - 0.0002, TOP - 0.0007], [yi - 0.0042, 0.0213], [wall - 0.0004, 0.0128]];
  });
}
/** ブロック。厚い塊に弦ごとの深い溝を掘り、前の広い所に小さい駒が沈む */
function block({ b, t, xs, y, f, step, w, low, mm }) {
  const high = y + 10 * M;
  const base = f + 0.0046;
  const tall = f + 0.0158;
  slab(t, rounded(w / 2 - 0.0003, low + 0.0003, high - 0.0003, 0.0008), f, base);
  const bay = step * 0.4; // 駒の入る所の幅の半分
  const slot = 3 * M;
  const turn = y - 15 * mm;
  // 溝が前まで抜けるので、弦の間の壁を1つずつの塊にする
  const walls = [];
  for (let i = 0; i <= xs.length; i++) {
    const s = new THREE.Shape();
    if (i) s.moveTo(xs[i - 1] + slot, low).lineTo(xs[i - 1] + slot, turn - 0.004).bezierCurveTo(xs[i - 1] + bay, turn - 0.003, xs[i - 1] + bay, turn + 0.002, xs[i - 1] + bay, turn + 0.005).lineTo(xs[i - 1] + bay, high);
    else s.moveTo(-w / 2, low).lineTo(-w / 2, high);
    if (i < xs.length) s.lineTo(xs[i] - bay, high).lineTo(xs[i] - bay, turn + 0.005).bezierCurveTo(xs[i] - bay, turn + 0.002, xs[i] - bay, turn - 0.003, xs[i] - slot, turn - 0.004).lineTo(xs[i] - slot, low);
    else s.lineTo(w / 2, high).lineTo(w / 2, low);
    walls.push(s);
  }
  for (const s of walls) slab(t, s, base - 0.0005, tall, 0.0005);
  return xs.map((x, i) => {
    const yi = y + LEAN[i];
    const half = bay - 0.0005;
    const arm = half * 0.62;
    for (const side of [-1, 1]) { // 両脇の角ばった柱。それぞれ2本のネジで高さを決める
      const cx = x + side * (half - arm / 2);
      t.block(arm, 12 * M, cx, yi - 1.5 * M, f + 0.0075, f + 0.0218);
      for (const dy of [2.6, -5.6]) hexStud(t, cx, yi + dy * M, f + 0.0215, f + 0.0226, 0.0014, t.dim(0.45));
    }
    t.block(half * 1.2, 3 * M, x, yi - 6 * M, f + 0.0075, f + 0.0168); // 柱をつなぐ後ろ
    t.barX(0.0036, half * 0.8, x, yi, f + CREST - 0.0036, DARK, 14); // 弦を受ける黒いローラー
    t.screw(x, yi - 7.5 * M, low + 0.003, f + 0.0088);
    mount(b, t, x, turn + 0.0006, base, i * 1.3);
    t.barY(0.0026, 0.002, x, low + 0.001, f + 0.0088, t.dim(0.35), 12);
    return [[yi, TOP], [yi - 0.0045, 0.0214], [low + 0.0014, 0.0128]];
  });
}
/** バビッツ。偏心した太い駒が台に触れたまま回り、前の舌をネジで押さえる。寸法はメーカーの図面から */
function babicz({ b, t, xs, y, f, step, w, low, mm }) {
  const base = f + 0.0036;
  const high = low + 66.8 * mm;
  slab(t, rounded(w / 2, low, high, 5 * M), f, base);
  const wall = low + 11 * mm;
  profile(t, [[wall - 0.0026, f + 0.003], [wall - 0.0026, f + 0.0142], [wall, f + 0.0142], [wall, f + 0.0162], [low + 0.0018, f + 0.0162], [low, f + 0.0144], [low, f]], 0, w, undefined, 0.0006);
  betweens(xs, step, w / 2 - 5 * mm).forEach((x, i) => mount(b, t, x, wall + 5.5 * mm, base, i * 1.3 + 0.8));
  return xs.map((x, i) => {
    const yi = y + LEAN[i];
    const wide = Math.min(step * 0.95, 18.4 * M);
    const r = (CREST + f - base) / 2; // 台から弦の下までを1つの円柱が埋める
    const z = base + r;
    const [a, c] = [wide / 2, wide * 0.17];
    const line = [[r * 0.62, -a], [r - 0.0008, -a], [r, -a + 0.0008], [r, -c], [r - 0.0016, -c + 0.0004], [r - 0.0016, -0.0012], [r - 0.0026, 0], [r - 0.0016, 0.0012], [r - 0.0016, c - 0.0004], [r, c], [r, a - 0.0008], [r - 0.0008, a], [r * 0.62, a]];
    const up = 0.0026; // 溝の底が弦の下に来る高さ
    for (let n = 1; n < line.length; n++) t.add(new THREE.LatheGeometry([line[n - 1], line[n]].map(([q, h]) => new THREE.Vector2(q, h)), 28).rotateZ(-PI / 2).translate(x, yi, z + up));
    for (const side of [-1, 1]) t.barX(r * 0.62, 0.0004, x + side * (a - 0.0008), yi, z + up, t.dim(0.35), 16);
    t.block(wide * 0.94, r * 1.2, x, yi, base, z);
    // 前へ伸びる舌と、押さえる丸い頭のボルト
    const [tx, ty] = [x + 1.5 * M, yi + r + 4.5 * M];
    t.plate(9 * M, 11 * M, 0.003, tx, ty - 1.5 * M, base, base + 0.0022);
    t.block(2.4 * M, 5 * M, tx, ty + 2 * M, base + 0.0016, base + 0.0023, t.dim(0.6));
    t.stud(0.0034, tx, ty, base + 0.0022, base + 0.003, undefined, 16);
    t.add(sphere(V(tx, ty, base + 0.003), 0.0028, 0.0028, 0.0024, 14, 8));
    t.dot(0.0012, tx, ty, base + 0.0055, DARK);
    t.dot(0.0011, tx, Math.min(ty + 9 * M, high - 0.002), base + 0.0001, DARK); // ボルトの位置を変える穴
    t.screw(x - 4 * M, yi - r, wall - 0.001, f + 0.0112);
    return [[yi, TOP], [yi - 0.005, 0.0216], [wall - 0.0004, 0.0118]];
  });
}
/** 独立型。弦ごとに分かれた細長い台。寸法はメーカーの図面から */
function single({ b, t, xs, y, f, step, low, mm }) {
  const base = f + 0.0032;
  const half = Math.min(16.2 * M, step * 0.92) / 2;
  const high = low + 57.3 * mm;
  return xs.map((x, i) => {
    const yi = y + LEAN[i];
    const foot = new THREE.Shape().moveTo(x - half, low).lineTo(x + half, low).lineTo(x + half, high - 0.0045).bezierCurveTo(x + half * 0.8, high, x - half * 0.8, high, x - half, high - 0.0045).closePath();
    slab(t, foot, f, base, 0.0004);
    const lug = 6.5 * M; // ネジを受ける、後ろの立ち上がり
    const lx = x - half + lug / 2;
    t.block(lug, 0.0024, lx, low + 0.0012, f + 0.002, f + 0.0152);
    t.barY(0.0034, 0.0024, lx, low + 0.0012, f + 0.0132, undefined, 16);
    t.barY(0.0026, 0.0016, lx, low - 0.0006, f + 0.0132, t.dim(0.3), 6);
    t.block(half * 2 - lug - 0.0024, 0.0024, x + half - (half * 2 - lug - 0.0024) / 2, low + 0.0012, f + 0.002, f + 0.0098); // 弦の端の玉が掛かる側
    mount(b, t, x + 1.5 * M, low + 9 * mm, base, i * 1.3);
    t.dot(0.0021, x + 1.5 * M, low + 20 * mm, base + 0.0001, DARK);
    mount(b, t, x, high - 6 * mm, base, i * 1.7);
    // 駒は、弦の両脇の頬と、その間の黒いローラー
    const [front, back] = [yi + 5 * M, yi - 11 * M];
    const cheek = half * 0.66;
    for (const side of [-1, 1]) {
      const cx = x + side * (half - 0.0004 - cheek / 2);
      profile(t, [[back, base + 0.0003], [front, base + 0.0003], [front, f + 0.0232], [yi - 3 * M, f + 0.0232], [back + 0.0014, f + 0.0216], [back, f + 0.0196]], cx, cheek, undefined, 0.0004);
      hexStud(t, cx, yi + 2.6 * M, f + 0.023, f + 0.0234, 0.0013, t.dim(0.5));
    }
    hexStud(t, x + half - 0.0004 - cheek / 2, yi - 6 * M, f + 0.022, f + 0.0232, 0.0013, t.dim(0.5));
    t.barX(0.0036, half * 0.7, x, yi, f + CREST - 0.0036, DARK, 14);
    t.block(half * 0.8, 3.5 * M, x, back + 1.75 * M, base + 0.0003, f + 0.0165);
    t.screw(lx, back, low + 0.0024, f + 0.0132);
    return [[yi, TOP], [yi - 0.0045, 0.0215], [low + 0.0012, 0.0106]];
  });
}
// back = 弦を支える所から台の後ろの端まで（mm）。番号は face_parts.js の Fit の Bridge（1 は guitar_bridge.js の曲げた鉄板）
const KINDS = [null, null, { draw: badass, back: 49 }, { draw: highMass, back: 38 }, { draw: block, back: 41 }, { draw: babicz, back: 44 }, { draw: single, back: 42 }];
/** 選んだブリッジを描き、弦ごとの道を返す。at = detailedBridge と同じ。room = 弦を支える所から胴の端までの長さ */
export function chosenBassBridge(b, pick, { bridge: y, front: f, metal, step, strings, room }) {
  const t = bridgeTools(b, metal);
  const { draw, back } = KINDS[pick];
  const xs = Array.from({ length: strings }, (_, i) => (i - (strings - 1) / 2) * step);
  const reach = Math.min(back * M, room - 0.0035); // 胴の端の丸みには載せない
  return draw({ b, t, xs, y, f, step, w: step * (strings - 1) + 23 * M, low: y - reach, mm: M * Math.min(1, reach / (back * M)) });
}
