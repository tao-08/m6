/* 楽器の3D: 変わり種のつまみ（サイコロ・ガイコツ・アビー）。長さは mm。選ぶ番号は guitar_choice.js */
import * as THREE from './toon/vendor/three.module.js';
import { darker, PI, real, forColor } from './face_shapes.js';
import { MM } from './guitar_rules.js';
import { lathed, placer } from './guitar_knob.js';

const mesh = (position, normal, index) => {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  g.setIndex(index);
  return g;
};

/* ----- サイコロ ----- */
const DIE = { half: 8, soft: 1.7, lift: 0.4 }; // 一辺 16mm、角の丸み、胴から浮かせる高さ
const PIPS = [null, [[0, 0]], [[-1, 1], [1, -1]], [[-1, 1], [0, 0], [1, -1]], [[-1, -1], [-1, 1], [1, -1], [1, 1]], [[-1, -1], [-1, 1], [1, -1], [1, 1], [0, 0]], [[-1, -1], [-1, 0], [-1, 1], [1, -1], [1, 0], [1, 1]]];
/** 角の丸い立方体。平らな所は1枚、丸みは steps 枚に分ける */
function softCube(half, soft, steps) {
  const [position, normal, index] = [[], [], []];
  const arc = Array.from({ length: steps + 1 }, (_, i) => i / steps * PI / 4);
  const line = [...arc.map((a) => [-half + soft, -Math.tan(PI / 4 - a)]), ...arc.map((a) => [half - soft, Math.tan(a)])]; // [丸みの中心, 傾き]
  const n = line.length;
  for (const axis of [0, 1, 2]) for (const side of [1, -1]) {
    const base = position.length / 3;
    for (const [cu, tu] of line) for (const [cv, tv] of line) {
      const out = new THREE.Vector3(tu, tv, 1).normalize();
      const put = (list, u, v, w) => { const at = [0, 0, 0]; at[axis] = w * side; at[(axis + 1) % 3] = u * side; at[(axis + 2) % 3] = v; list.push(...at); };
      put(normal, out.x, out.y, out.z);
      put(position, cu + out.x * soft, cv + out.y * soft, half - soft + out.z * soft);
    }
    for (let i = 0; i < n - 1; i++) for (let j = 0; j < n - 1; j++) { const a = base + i * n + j; index.push(a, a + n, a + n + 1, a, a + n + 1, a + 1); }
  }
  return mesh(position, normal, index);
}
/** 目のくぼみ。面の上に置いた円の法線を中心へ傾けて、えぐれて見せる */
function dimple(r, sides) {
  const rings = [[1, 0.75], [0.72, 0.5], [0, 0]]; // [半径, 傾き]
  const [position, normal, index] = [[], [], []];
  for (const [k, lean] of rings) for (let i = 0; i < sides; i++) {
    const [x, y] = [Math.cos(i / sides * PI * 2), Math.sin(i / sides * PI * 2)];
    position.push(x * r * k, y * r * k, 0);
    normal.push(-x * lean, -y * lean, Math.sqrt(1 - lean * lean));
  }
  for (let ring = 0; ring < rings.length - 1; ring++) for (let i = 0; i < sides; i++) {
    const [a, c] = [ring * sides + i, ring * sides + (i + 1) % sides];
    index.push(a, c, a + sides);
    if (ring < rings.length - 2) index.push(c, c + sides, a + sides);
  }
  return mesh(position, normal, index);
}
const isBright = (hex) => { const { r, g, b } = new THREE.Color(hex).convertLinearToSRGB(); return 0.3 * r + 0.59 * g + 0.11 * b > 0.5; };
/** サイコロ。n = 何個目のつまみか。上の目は 1 から順に変わる。向かい合う面の和は 7 */
export function dieKnob(b, { hex, n = 0, ...at }) {
  const put = placer(b, at);
  const { half, soft, lift } = DIE;
  const up = n % 6 + 1;
  const front = up === 2 || up === 5 ? 1 : 2;
  const right = [1, 2, 3, 4, 5, 6].find((v) => ![up, front, 7 - up, 7 - front].includes(v));
  put(softCube(half * MM, soft * MM, 4).translate(0, 0, (half + lift) * MM), hex, 'knob');
  const ink = forColor(hex, (h) => (isBright(h) ? '#121114' : '#f6f4ee'));
  const gap = 4;
  const face = (count, turnTo) => {
    const one = count === 1;
    for (const [u, v] of PIPS[count]) put(turnTo(dimple((one ? 2.7 : 1.55) * MM, one ? 24 : 14).translate(u * gap * MM, v * gap * MM, (half + 0.03) * MM)).translate(0, 0, (half + lift) * MM), one && isBright(hex) ? '#c3121c' : ink, 'knob');
  };
  face(up, (g) => g);
  [front, right, 7 - front, 7 - right].forEach((count, i) => face(count, (g) => g.rotateX(PI / 2).rotateZ(i * PI / 2)));
  put(lathed([[4, 0], [4, lift + 0.3]], 16), '#17171a', 'plastic');
}

/* ----- ガイコツ ----- */
// 形は式で決める。x = 右、y = 頭のてっぺん、z = 正面。面までの距離を返し、滑らかに足し引きする
const oval = (x, y, z, rx, ry, rz) => { const [k, d] = [Math.hypot(x / rx, y / ry, z / rz), Math.hypot(x / rx / rx, y / ry / ry, z / rz / rz)]; return d ? k * (k - 1) / d : -Math.min(rx, ry, rz); };
const blend = (a, c, k) => { const h = Math.max(k - Math.abs(a - c), 0) / k; return Math.min(a, c) - h * h * k / 4; };
const carve = (a, c, k) => -blend(-a, c, k); // a から c をえぐる
const rod = (x, y, z, [ax, ay, az], [bx, by, bz], r) => {
  const [dx, dy, dz, px, py, pz] = [bx - ax, by - ay, bz - az, x - ax, y - ay, z - az];
  const t = Math.min(1, Math.max(0, (px * dx + py * dy + pz * dz) / (dx * dx + dy * dy + dz * dz)));
  return Math.hypot(px - dx * t, py - dy * t, pz - dz * t) - r;
};
const leaned = (x, y, a) => [x * Math.cos(a) + y * Math.sin(a), y * Math.cos(a) - x * Math.sin(a)];
/** whole = 目・鼻・口をえぐる前の形 */
export function skullAt(px, y, z, whole) {
  const x = Math.abs(px); // 左右対称
  let d = oval(x, y - 3, z - 5, 10, 9.4, 11.4); // 頭
  d = blend(d, oval(x, y + 5, z - 7, 6, 6.4, 8), 3.5); // 顔
  d = blend(d, rod(x, y, z, [5.4, -3.2, 13], [8.9, -1.6, 7.5], 1.35), 1.6); // 頬骨
  d = blend(d, rod(x, y, z, [1.4, 1.7, 15.7], [6.6, 3, 12.9], 1.25), 2.2); // 眉の出っぱり
  d = blend(d, rod(x, y, z, [7, 2.8, 12.3], [7.9, -1.6, 10.8], 1.15), 1.4); // 目の外側の縁
  d = blend(d, oval(x, y + 10.4, z - 6.6, 5.2, 2.5, 6), 1.6); // あご
  d = blend(d, rod(x, y, z, [6.6, -4.5, 6], [5, -10.2, 8], 1.4), 1.6); // えら
  d = carve(d, oval(x - 12.4, y - 1.4, z - 10.5, 2.8, 4.6, 5), 3); // こめかみ
  d = carve(d, oval(x - 6.6, y + 6.4, z - 12.2, 1.9, 2.4, 4), 1.2); // こけた頬
  if (whole) return d;
  const [ex, ey] = leaned(x - 3.75, y + 0.6, 0.28);
  d = carve(d, oval(ex, ey, z - 15.6, 3.05, 2.75, 4.6), 1.5); // 目
  const [nx, ny] = leaned(x - 0.85, y + 4.2, -0.3);
  d = carve(d, oval(nx, ny, z - 16, 0.8, 1.65, 4), 0.4); // 鼻
  d = carve(d, oval(x, y + 8.05, z - 15, 4.4, 1.75, 2.6), 0.6); // 歯の並ぶ所のくぼみ
  return d;
}
const CORE = [0, -1, -5]; // 胴の面より下。ここから外へ光線を伸ばして、面を探す
function skullHit(way) {
  const at = (t) => CORE.map((c, i) => c + way[i] * t);
  let [t, last] = [30, 30];
  for (let d = 1; t > 0 && (d = skullAt(...at(t))) > 0;) { last = t; t -= Math.max(0.06, d * 0.6); }
  for (let i = 0; i < 12; i++) { const mid = (t + last) / 2; if (skullAt(...at(mid)) > 0) last = mid; else t = mid; }
  return at(t);
}
const slopeAt = ([x, y, z]) => { const e = 0.12; return new THREE.Vector3(skullAt(x + e, y, z) - skullAt(x - e, y, z), skullAt(x, y + e, z) - skullAt(x, y - e, z), skullAt(x, y, z + e) - skullAt(x, y, z - e)).normalize(); };
/*
 * 額のひび。面を切り抜き、底へ下りる斜面でつないだ溝。[x, y, 幅の半分, つながる先…]。幅 0 は先端
 */
const CRACK = [[1.5, 10.3, 0, 1], [2.5, 9.4, 0.3, 0, 2], [2.1, 8.5, 0.36, 1, 3], [3.3, 7.4, 0.42, 2, 4, 6], [2.9, 6.4, 0.34, 3, 5], [3.6, 5.1, 0, 4], [4.6, 7, 0.28, 3, 7], [5.3, 6, 0, 6]];
const CRACK_DEEP = 1.3;
/** ひびの縁を1周する点 [x, y, 底の点の番号] */
function crackEdge() {
  const edge = [];
  let [from, at] = [0, 1];
  edge.push([CRACK[0][0], CRACK[0][1], 0]);
  do {
    const [x, y, wide, ...next] = CRACK[at];
    const angle = (n) => Math.atan2(CRACK[n][1] - y, CRACK[n][0] - x);
    const back = angle(from), gap = (n) => ((angle(n) - back) % (PI * 2) + PI * 2) % (PI * 2) || PI * 2;
    const to = next.reduce((best, n) => (gap(n) < gap(best) ? n : best)); // 来た向きから左回りに最初の枝
    if (wide) { const half = gap(to) / 2, far = wide / Math.max(0.5, Math.sin(half)); edge.push([x + Math.cos(back + half) * far, y + Math.sin(back + half) * far, at]); } else edge.push([x, y, at]);
    [from, at] = [at, to];
  } while (at !== 0);
  return edge;
}
/** 面の (i, j) の格子から、ひびの周りを切り抜いて張り直す。返り値 = 切り抜いた範囲と、足す面 */
function crackMesh(count, spots) {
  const edge = crackEdge();
  const high = (x, y) => { let [low, top] = [0, 20]; for (let z = 20; z > 0; z -= 0.2) if (skullAt(x, y, z) < 0) { [low, top] = [z, z + 0.2]; break; } for (let i = 0; i < 10; i++) { const mid = (low + top) / 2; if (skullAt(x, y, mid) < 0) low = mid; else top = mid; } return low; };
  const at = (i, j) => spots[i * (count + 1) + j];
  // ひびが収まるまで広げた、格子の四角
  const box = { i: [count, 0], j: [count, 0] };
  for (let i = count / 2; i < count; i++) for (let j = count / 2; j < count; j++) {
    const cell = [at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)];
    const [xs, ys] = [0, 1].map((k) => cell.map((p) => p[k]));
    if (!edge.some(([x, y]) => x >= Math.min(...xs) - 0.1 && x <= Math.max(...xs) + 0.1 && y >= Math.min(...ys) - 0.1 && y <= Math.max(...ys) + 0.1)) continue;
    for (const [k, v] of [['i', i], ['j', j]]) box[k] = [Math.min(box[k][0], v), Math.max(box[k][1], v + 1)];
  }
  const { i: [i0, i1], j: [j0, j1] } = box, rim = [];
  for (let i = i0; i < i1; i++) rim.push(at(i, j0));
  for (let j = j0; j < j1; j++) rim.push(at(i1, j));
  for (let i = i1; i > i0; i--) rim.push(at(i, j1));
  for (let j = j1; j > j0; j--) rim.push(at(i0, j));
  const lip = edge.map(([x, y]) => [x, y, high(x, y)]);
  const flat = (list) => list.map(([x, y]) => new THREE.Vector2(x, y));
  const points = [...rim, ...lip];
  const position = [], normal = [], dents = [], index = [];
  for (const p of points) { const out = slopeAt(p); position.push(...p.map((v) => v * MM)); normal.push(out.x, out.y, out.z); dents.push(0); }
  for (const face of THREE.ShapeUtils.triangulateShape(flat(rim), [flat(lip)])) index.push(...face);
  const floor = CRACK.map(([x, y, wide]) => [x, y, high(x, y) - (wide ? CRACK_DEEP : 0)]);
  edge.forEach(([, , mine], n) => {
    const m = (n + 1) % edge.length, quad = [lip[n], lip[m], floor[edge[m][2]], floor[mine]];
    const wall = new THREE.Vector3(...quad[1]).sub(new THREE.Vector3(...quad[0])).cross(new THREE.Vector3(...quad[CRACK[mine][2] ? 3 : 2]).sub(new THREE.Vector3(...quad[0]))).normalize();
    if (wall.z < 0) wall.negate();
    const base = position.length / 3;
    quad.forEach((p, k) => { position.push(...p.map((v) => v * MM)); normal.push(wall.x, wall.y, wall.z); dents.push(k < 2 ? 0.72 : 1); });
    index.push(base, base + 1, base + 2, base, base + 2, base + 3);
  });
  const crack = mesh(position, normal, index);
  crack.userData.dents = dents;
  return { crack, inside: (i, j) => i >= i0 && i < i1 && j >= j0 && j < j1 };
}
const skulls = {}; // 細かさごとに1回だけ計算する
/** ガイコツの面。正面ほど細かい格子。dents = 点ごとのくぼみの深さ 0〜1 */
function skullShell(count) {
  if (skulls[count]) return skulls[count];
  const [position, normal, index, dents, spots] = [[], [], [], [], []];
  const wayAt = (turn, theta) => [Math.cos(turn) * Math.sin(theta), Math.sin(turn) * Math.sin(theta), Math.cos(theta)];
  const ends = {}; // 向きごとの、胴の面に届く角度
  const endAt = (turn) => ends[turn.toFixed(6)] ??= (() => { let [low, high] = [0.6, 1.4]; for (let i = 0; i < 14; i++) { const mid = (low + high) / 2; if (skullHit(wayAt(turn, mid))[2] > 0) low = mid; else high = mid; } return low; })();
  for (let i = 0; i <= count; i++) for (let j = 0; j <= count; j++) {
    const [u, v] = [i / count * 2 - 1, j / count * 2 - 1];
    const turn = Math.atan2(v, u);
    const way = wayAt(turn, Math.max(Math.abs(u), Math.abs(v)) ** 1.25 * endAt(turn));
    const p = skullHit(way), out = slopeAt(p);
    const open = [1.2, 2.6, 4.5].reduce((sum, d) => sum + Math.min(1, Math.max(0, skullAt(p[0] + out.x * d, p[1] + out.y * d, p[2] + out.z * d) / d)), 0) / 3;
    position.push(...p.map((v) => v * MM));
    normal.push(out.x, out.y, out.z);
    spots.push(p);
    const mouth = Math.abs(p[1] + 8.05) < 1.7 && Math.abs(p[0]) < 4 ? 1 : 0; // 歯のすき間
    dents.push(Math.min(1, Math.max(mouth, (0.9 - open) * 1.6, -skullAt(...p, true) / 1.7 - 0.15)));
  }
  const { crack, inside } = count > 20 ? crackMesh(count, spots) : {}; // 小さく見せるときは、ひびを省く
  for (let i = 0; i < count; i++) for (let j = 0; j < count; j++) {
    if (inside?.(i, j)) continue;
    const a = i * (count + 1) + j, c = a + count + 1;
    index.push(...((i < count / 2) === (j < count / 2) ? [a, c, c + 1, a, c + 1, a + 1] : [a, c, a + 1, c, c + 1, a + 1]));
  }
  return skulls[count] = { position, normal, index, dents, crack };
}
/** 金属のガイコツ。くぼみは、いぶしたように黒い */
export function skullKnob(b, { hex, detail, ...at }) {
  const put = placer(b, at);
  const { position, normal, index, dents, crack } = skullShell(detail > 2 ? 34 : 18);
  const deep = darker(hex, 0.5);
  const sunk = (k) => new THREE.Color(real(hex)).lerp(new THREE.Color(real(deep)).multiplyScalar(0.05), k);
  put(mesh(position, normal, index), hex, 'pewter', { vertex: (i) => sunk(dents[i]) });
  // 歯。上下6本ずつ
  const tooth = (x, y, wide, tall) => {
    const g = new THREE.PlaneGeometry(1, 1, 3, 3), { position: p, normal: n } = g.attributes; // 縁を後ろへ曲げた板
    for (let i = 0; i < p.count; i++) {
      const [u, v] = [p.getX(i) * 2, p.getY(i) * 2], [eu, ev] = [Math.abs(u) > 0.9, Math.abs(v) > 0.9];
      p.setXYZ(i, (eu ? u : u * 1.8) * wide / 2 * MM, (ev ? v : v * 1.8) * tall / 2 * MM, (eu || ev ? -1.6 : 0) * MM);
      const out = new THREE.Vector3(eu ? u : u * 0.8, ev ? v * 0.8 : v * 0.5, eu || ev ? 0.5 : 1).normalize();
      n.setXYZ(i, out.x, out.y, out.z);
    }
    put(g.rotateY(x * 0.13).translate(x * MM, y * MM, (14.2 - x * x * 0.072) * MM), hex, 'pewter');
  };
  for (const [y, tall, wides] of [[-7.15, 1.75, [1.45, 1.25, 1.15]], [-8.95, 1.55, [1.15, 1.15, 1.1]]]) {
    let x = 0;
    for (const wide of wides) { for (const side of [1, -1]) tooth(side * (x + wide / 2), y, wide * 0.9, tall); x += wide; }
  }
  if (crack) put(crack.clone(), hex, 'pewter', { vertex: (i) => sunk(crack.userData.dents[i]) });
}

/* ----- アビー ----- */
// サイトのロゴの A（logo-a.svg）
const LOGO_A = { size: [229, 217], outer: [[0, 217], [129, 1], [229, 1], [204, 217], [136, 217], [139, 182], [89, 182], [68, 217]], hole: [[123, 126], [145, 125], [148, 84]] };
export const RED = '#c40d12';
/** 文字の A だけの立体。tall = 文字の高さ、high = 胴からの高さ */
export function letterKnob(b, { hex, ...at }) {
  const put = placer(b, at);
  const [tall, high, round] = [19, 14, 0.7];
  const k = tall / LOGO_A.size[1] * MM;
  const spot = ([x, y]) => new THREE.Vector2((x - LOGO_A.size[0] / 2) * k * (at.lefty ? -1 : 1), (LOGO_A.size[1] / 2 - y) * k);
  const shape = new THREE.Shape(LOGO_A.outer.map(spot));
  shape.holes.push(new THREE.Path(LOGO_A.hole.map(spot)));
  put(new THREE.ExtrudeGeometry(shape, { depth: (high - round * 2) * MM, bevelEnabled: true, bevelThickness: round * MM, bevelSize: round * MM, bevelOffset: -round * MM, bevelSegments: 3 }).translate(0, 0, (round + 0.4) * MM), hex, 'knob');
  put(lathed([[4, 0], [4, 0.8]], 16), '#17171a', 'plastic');
}
