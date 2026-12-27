/*
 * =====================================================================
 *  assets/face_model.js — 顔メーカーの3D人物と持ち物（three.js）
 * =====================================================================
 *  parts（整数だけのデータ。assets/face_parts.js）→ 3Dの人物。形はすべてコードで作る（外部のモデルは使わない）。
 *  体・頭・髪・服は1つの SkinnedMesh にまとめ、顔の部品（SVG のテクスチャ）と足元の影を足して、1体の描画は3回。
 *  単位は身長がおよそ 2。足の裏が y=0、正面が +z。腕と脚の L / R は画面の左（-x）/ 右（+x）。
 *  face_parts.js を先に読み込んでおく（window.FaceParts）。
 * ===================================================================== */
import * as THREE from './toon/vendor/three.module.js';

const FaceParts = window.FaceParts;
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const { clamp, lerp } = THREE.MathUtils;
const PI = Math.PI;
const DEG = PI / 180;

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

/* 重なる所の影。黒を混ぜず、元の色を少し濃く暖かくする */
const SHADE_TINT = [0.8, 0.66, 0.6];
const step01 = (from, to, v) => THREE.MathUtils.smoothstep(v, from, to);
const collar = (x, y) => step01(0.76, 0.85, y) * 0.7;          // あごの下の襟元
const hem = (x, y) => step01(0.34, 0.43, y) * 0.8;             // 服の裾の下

/** 見た目の強さ。amb と sun は明るさ、deep は焼き込みの濃さ、cast は地面に伸びる影の濃さ */
export const SHADES = {
  none: { amb: 0, sun: 0, deep: 0, cast: 0 },
  soft: { amb: 2.4, sun: 1.3, deep: 0.8, cast: 0.14 },
  strong: { amb: 1.8, sun: 2.3, deep: 1.35, cast: 0.24 },
};
/** 胴・腕・脚の大きさ（頭は変えない）。骨・服・持ち物・姿勢はすべてこの値に合わせて動く */
export const BODY_SCALE = 1.12;
const NECK = 0.86; // 首の高さ（大きさ1のとき）

/* ----- 形をまとめる（描画の回数を増やさない） ----- */
export function builder(bones = null, deep = 0) {
  const position = [];
  const normal = [];
  const color = [];
  const skin = [];
  const index = [];
  const c = new THREE.Color();
  /** geo を color で足す。o.bone = 骨の名前、o.paint(面の中心) = 面ごとの色、o.shade(x,y,z) = 影の濃さ 0〜1、o.scale と o.up = 大きさと上への移動 */
  function add(geo, hex, o = {}) {
    let g = geo;
    if (o.paint) { g = geo.index ? geo.toNonIndexed() : geo; }
    if (!g.attributes.normal) g.computeVertexNormals();
    const p = g.attributes.position;
    const n = g.attributes.normal;
    const base = position.length / 3;
    const bone = bones ? bones.indexOf(o.bone) : 0;
    const at = V();
    for (let i = 0; i < p.count; i++) {
      const k = o.scale || 1;
      position.push(p.getX(i) * k, p.getY(i) * k + (o.up || 0), p.getZ(i) * k);
      normal.push(n.getX(i), n.getY(i), n.getZ(i));
      if (o.paint) {
        const f = i - (i % 3);
        at.set((p.getX(f) + p.getX(f + 1) + p.getX(f + 2)) / 3, (p.getY(f) + p.getY(f + 1) + p.getY(f + 2)) / 3, (p.getZ(f) + p.getZ(f + 1) + p.getZ(f + 2)) / 3);
      }
      c.set(o.paint ? o.paint(at) : hex);
      const t = o.shade && deep ? Math.min(1, o.shade(p.getX(i), p.getY(i), p.getZ(i)) * deep) : 0;
      const warm = SHADE_TINT.map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
      color.push(c.r * lerp(1, warm[0], t), c.g * lerp(1, warm[1], t), c.b * lerp(1, warm[2], t));
      skin.push(bone);
    }
    if (g.index) for (const i of g.index.array) index.push(base + i);
    else for (let i = 0; i < p.count; i++) index.push(base + i);
    if (g !== geo) g.dispose();
    geo.dispose();
  }
  function build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
    if (bones) {
      g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skin.flatMap((b) => [b, 0, 0, 0]), 4));
      g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skin.flatMap(() => [1, 0, 0, 0]), 4));
    }
    g.setIndex(index);
    return g;
  }
  return { add, build };
}

/* ----- 形の道具 ----- */
const sphere = (at, rx, ry = rx, rz = rx, w = 10, h = 8) => new THREE.SphereGeometry(1, w, h).scale(rx, ry, rz).translate(at.x, at.y, at.z);
/** a から b への、両端が丸い筒。ra・rb は太さ */
function limb(a, b, ra, rb = ra, sides = 8) {
  const len = a.distanceTo(b);
  const pts = [];
  for (let i = 0; i <= 3; i++) { const t = -PI / 2 + (PI / 2) * i / 3; pts.push(new THREE.Vector2(Math.cos(t) * ra, Math.sin(t) * ra)); }
  for (let i = 0; i <= 3; i++) { const t = (PI / 2) * i / 3; pts.push(new THREE.Vector2(Math.cos(t) * rb, len + Math.sin(t) * rb)); }
  const g = new THREE.LatheGeometry(pts, sides);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), b.clone().sub(a).normalize()));
  return g.translate(a.x, a.y, a.z);
}
const lathe = (profile, sides = 18, depth = 1, start = 0, length = PI * 2) =>
  new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), sides, start, length).scale(1, 1, depth);
const tube = (points, radius, closed = false, segments = 16) =>
  new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points, closed), segments, radius, 4, closed);
const box = (x, y, z, at = V()) => new THREE.BoxGeometry(x, y, z).translate(at.x, at.y, at.z);
const darker = (hex, t = 0.2) => FaceParts.mix(hex, '#2a140e', t);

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
function headPoint(shape, theta, phi, off = 0) {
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

/** 格子の点から面を作る。point(u, v)（0〜1） */
function grid(nu, nv, point, uv = null) {
  const pos = [];
  const uvs = [];
  const idx = [];
  for (let j = 0; j <= nv; j++) {
    for (let i = 0; i <= nu; i++) {
      const p = point(i / nu, j / nv);
      pos.push(p.x, p.y, p.z);
      if (uv) uvs.push(...uv(p));
    }
  }
  for (let j = 0; j < nv; j++) {
    for (let i = 0; i < nu; i++) {
      const a = j * (nu + 1) + i;
      idx.push(a, a + nu + 1, a + 1, a + 1, a + nu + 1, a + nu + 2);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  if (uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/* 顔の SVG の座標と3Dの対応: SVG の 1 = 0.0067、SVG (120, 138) = (x 0, y 1.24) */
const UNIT = 0.0067;
const faceUv = (p) => {
  const [bx, by, bw, bh] = FaceParts.FACE_BOX;
  return [(120 + p.x / UNIT - bx) / bw, 1 - (138 - (p.y - 1.24) / UNIT - by) / bh];
};
/** 頭の前面に重ねる、顔の部品を貼る面（正面からそのまま写すので、目や口が丸みで崩れにくい） */
const faceGeometry = (shape) => grid(16, 16, (u, v) => headPoint(shape, lerp(62, 176, v) * DEG, lerp(-78, 78, u) * DEG, 0.004), faceUv);

/* ----- 髪。前髪は [正面からの角度, 毛先の高さ] の折れ線、後ろ髪は長さと落ち方 ----- */
const line = (points) => (deg) => {
  if (deg <= points[0][0]) return points[0][1];
  for (let i = 1; i < points.length; i++) {
    const [b, y] = points[i];
    if (deg <= b) { const [a, x] = points[i - 1]; return lerp(x, y, (deg - a) / (b - a)); }
  }
  return points[points.length - 1][1];
};
// 試作は参考の4人ぶんだけ。ほかの番号は先頭の形で描く
const FRONTS = {
  3: { end: line([[-95, 1.3], [-80, 1.13], [-62, 1.3], [-50, 1.55], [-40, 1.45], [-30, 1.68], [-14, 1.5], [-4, 1.72], [12, 1.47], [24, 1.69], [40, 1.45], [50, 1.62], [62, 1.28], [80, 1.13], [95, 1.3]]), spikes: [[-55, 34], [-20, 18], [15, 8], [50, 24], [90, 40], [-95, 44], [160, 30]] },
  4: { end: line([[-95, 1.28], [-80, 1.13], [-58, 1.38], [-40, 1.43], [-24, 1.53], [-14, 1.47], [-2, 1.64], [8, 1.54], [22, 1.69], [30, 1.6], [42, 1.76], [54, 1.52], [80, 1.13], [95, 1.28]]), sweep: 0.5 },
  6: { end: line([[-95, 1.0], [-68, 0.98], [-55, 1.3], [-40, 1.45], [-22, 1.6], [0, 1.8], [22, 1.6], [40, 1.45], [55, 1.3], [68, 0.98], [95, 1.0]]), sweep: 0.25 },
  9: { end: line([[-95, 0.95], [-66, 0.99], [-54, 1.47], [-40, 1.44], [-33, 1.54], [-27, 1.43], [-13, 1.45], [-7, 1.55], [-1, 1.44], [13, 1.45], [19, 1.55], [25, 1.43], [39, 1.44], [46, 1.54], [54, 1.47], [66, 0.99], [95, 0.95]]) },
};
const BACKS = {
  0: { end: 1.13, hang: false, tips: 0.035 },
  2: { end: 0.88, hang: true, flare: 0.13, curl: 0.13, tips: 0 },
  6: { end: 0.83, hang: true, flare: 0.25, curl: 0.08, tips: 0.05, wave: 0.065, round: true },
};

/** 髪の表面。point(正面からの角度, 根元0〜毛先1, 外側か, 浮かせる量) */
function hairSurface(front, back) {
  const column = (deg) => {
    const a = Math.abs(deg);
    const zig = (1 - Math.cos(deg * DEG * (back.round ? 13 : 24))) * 0.5;
    const backEnd = back.end + zig * back.tips;
    let end = a <= 82 ? front.end(deg) : a >= 110 ? backEnd : lerp(front.end(deg), backEnd, (a - 82) / 28);
    let hang = back.hang && a > 58;
    if (back.hang && a > 58 && a <= 80) { end = lerp(front.end(deg), backEnd, (a - 58) / 22); hang = end < HC.y; }
    return { phi: deg * DEG, end, hang };
  };
  return (deg, s, outer = true, lift = 0) => {
    const { phi, end, hang } = column(deg);
    // 毛束の溝。前髪は流す向きへ少しねじる
    const ridge = Math.abs(Math.sin((phi + s * (front.sweep || 0)) * 7)) * 0.022;
    const thick = (outer ? lerp(0.075, 0.022, clamp((s - 0.72) / 0.28, 0, 1)) + ridge * clamp(s * 3, 0, 1) : 0.008) + lift;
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
    const r = 1 + back.flare * Math.sin(k * PI * 0.62) - back.curl * k ** 3 + (back.wave || 0) * Math.sin(k * PI * 3 + phi * 4);
    const keep = outer ? 1 : 0.94;
    return V(rx * cx * r * keep, HC.y - (at - arc), rz * cz * r * keep);
  };
}

/** 頭をおおう1枚の厚い髪。てっぺんから毛先まで切れ目がないので、頭の地肌や隙間は出ない。内側は毛先の近くだけ張る */
function hairShell(surface) {
  const COLS = 72;
  const deg = (u) => u * 360 - 180;
  const outer = grid(COLS, 14, (u, v) => surface(deg(u), v));
  const inner = grid(COLS, 4, (u, v) => surface(deg(1 - u), lerp(0.62, 1, v), false));
  const edge = grid(COLS, 1, (u, v) => surface(deg(u), 1, !v));
  // うしろの継ぎ目の陰をそろえる
  const n = outer.attributes.normal;
  for (let j = 0; j <= 14; j++) {
    const a = j * (COLS + 1);
    const b = a + COLS;
    const m = V(n.getX(a) + n.getX(b), n.getY(a) + n.getY(b), n.getZ(a) + n.getZ(b)).normalize();
    n.setXYZ(a, m.x, m.y, m.z);
    n.setXYZ(b, m.x, m.y, m.z);
  }
  return [outer, inner, edge];
}

/** 表面に重ねる毛束。中心の角度と幅（度）、根元から毛先まで（0〜1）。毛先は細くとがる */
const lock = (surface, [deg, width, from, to]) => grid(4, 8, (u, v) => {
  const taper = Math.sqrt(Math.max(0, 1 - v ** 3));
  const d = deg + (u - 0.5) * width * taper + v * v * 6 * Math.sign(deg || 1);
  const lift = 0.004 + Math.sin(u * PI) * 0.035 * Math.min(1, v * 3) * (0.35 + 0.65 * taper);
  return surface(((d + 540) % 360) - 180, lerp(from, to, v), true, lift);
});
/** 横とうしろの毛束（左右そろえる） */
const LOCKS = [[152, 34, 0.38, 1.05], [126, 34, 0.22, 0.86], [100, 30, 0.42, 1.06], [167, 30, 0.55, 1.08]]
  .flatMap(([d, w, a, b]) => [[d, w, a, b], [-d, w, a, b]]).concat([[180, 38, 0.2, 0.8]]);

/** 髪の束の先（根元が太く、先がとがって曲がる） */
function spike(phi, theta) {
  const base = V(Math.sin(theta) * Math.sin(phi) * (RX + 0.04), HC.y + Math.cos(theta) * (RY + 0.04), Math.sin(theta) * Math.cos(phi) * (RZ + 0.04));
  const out = base.clone().sub(HC).normalize();
  const tip = base.clone().addScaledVector(out, 0.17).add(V(0.085, -0.02, 0));
  const g = new THREE.ConeGeometry(0.125, base.distanceTo(tip), 8);
  g.translate(0, base.distanceTo(tip) / 2, 0);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), tip.clone().sub(base).normalize()));
  return g.translate(base.x, base.y - 0.02, base.z);
}

/* ----- めがね（フレームだけ） ----- */
function glasses(add, type, hex, shape) {
  const y = 1.236;
  const theta = Math.acos((y - HC.y) / RYB);
  const z = headPoint(shape, theta, 24 * DEG).z + 0.055;
  const square = type === 2 || type === 6;
  const w = 0.012 + (type === 6 ? 0.012 : type === 3 || type === 5 ? -0.003 : 0.004);
  for (const s of [-1, 1]) {
    const pts = Array.from({ length: 24 }, (_, i) => {
      const a = (i / 24) * PI * 2;
      const c = Math.cos(a);
      const d = Math.sin(a);
      const e = square ? 0.45 : 1;
      const px = Math.sign(c) * Math.abs(c) ** e * 0.12;
      return V(s * 0.17 + px, y + Math.sign(d) * Math.abs(d) ** e * (square ? 0.09 : 0.118), z - s * px * 0.22);
    });
    add(tube(pts, w, true, 24), hex, { bone: 'head' });
    add(tube([V(s * 0.3, y + 0.03, z - 0.03), V(s * 0.44, y + 0.04, z - 0.16), V(s * 0.46, y + 0.02, -0.02)], w * 0.9), hex, { bone: 'head' });
    if (type === 7) add(sphere(V(s * 0.17, y, z - 0.01), 0.12, 0.11, 0.015, 20, 12), '#2a2830', { bone: 'head' });
  }
  add(tube([V(-0.064, y + 0.02, z + 0.015), V(0, y + 0.05, z + 0.03), V(0.064, y + 0.02, z + 0.015)], w), hex, { bone: 'head' });
}

/* ----- 体と服 ----- */
const WHITE = '#f6f4ef';
const SHOE = '#55403a';
const LONG = [false, true, true, true, true, true, false, true, false, false]; // top ごとの袖の長さ
const TORSO = [[0.001, 0.37], [0.19, 0.385], [0.202, 0.45], [0.19, 0.6], [0.168, 0.73], [0.135, 0.805], [0.07, 0.855], [0.001, 0.862]];
const grow = (k) => TORSO.map(([r, y]) => [r * k, y]);

function torso(add, p, skin, top, bottom) {
  const bone = 'chest';
  add(limb(V(0, 0.8, 0), V(0, 0.93, 0), 0.075), darker(skin, 0.08), { bone });
  if (p.top === 3) { // ジャケット
    add(lathe(TORSO, 18, 0.76), WHITE, { bone });
    add(lathe(grow(1.07).slice(1, 7), 20, 0.8, 24 * DEG, 312 * DEG), top, { bone });
    for (const s of [-1, 1]) add(tube([V(s * 0.055, 0.855, 0.075), V(s * 0.085, 0.72, 0.148), V(s * 0.08, 0.56, 0.158), V(s * 0.084, 0.4, 0.162)], 0.016), darker(top, 0.25), { bone });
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
  } else {
    add(ring(0.078, 0.848, 0.85, 0.016), p.top === 3 ? '#d9d5cd' : darker(top, 0.2), { bone });
    if (p.top !== 3) add(ring(0.197, 0.41, 0.76, 0.012), darker(top, 0.14), { bone });
  }
  // 腰
  const hips = { bone: 'hips' };
  if (p.bottom === 3 || p.bottom === 4 || p.bottom === 5) {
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
  } else {
    add(lathe([[0.001, 0.31], [0.14, 0.33], [0.178, 0.385], [0.178, 0.43], [0.001, 0.44]], 18, 0.72), bottom, { ...hips, shade: hem });
  }
}

function limbs(add, p, skin, top, bottom) {
  const sleeve = p.top === 7 ? WHITE : p.top === 3 ? top : top;
  const skirt = p.bottom >= 3;
  for (const [side, s] of [['L', -1], ['R', 1]]) {
    const shoulder = REST[`arm${side}`];
    const elbow = REST[`fore${side}`];
    const wrist = WRIST[side];
    if (LONG[p.top]) {
      add(limb(shoulder.clone().add(V(-s * 0.025, -0.012, 0)), elbow, 0.052, 0.058), sleeve, { bone: `arm${side}` });
      add(limb(elbow, wrist, 0.058, 0.052), sleeve, { bone: `fore${side}` });
    } else {
      add(limb(shoulder.clone().lerp(elbow, 0.45), elbow, 0.046, 0.046), skin, { bone: `arm${side}` });
      add(limb(shoulder.clone().add(V(-s * 0.025, -0.012, 0)), shoulder.clone().lerp(elbow, 0.6), 0.056, 0.062), sleeve, { bone: `arm${side}` });
      add(limb(elbow, wrist, 0.046, 0.042), skin, { bone: `fore${side}` });
    }
    add(sphere(wrist.clone().add(V(s * 0.008, -0.035, 0)), 0.058, 0.066, 0.052), skin, { bone: `fore${side}` });
    const hip = REST[`leg${side}`];
    const knee = REST[`shin${side}`];
    const ankle = V(s * 0.095, 0.08, 0);
    const wide = p.bottom === 2 ? 1.3 : 1;
    const bare = skirt || p.bottom === 1;
    add(limb(hip, knee, bare ? 0.062 : 0.083, bare ? 0.056 : 0.076 * wide), bare ? skin : bottom, { bone: `leg${side}` });
    if (p.bottom === 1) add(limb(hip, hip.clone().lerp(knee, 0.8), 0.084, 0.08), bottom, { bone: `leg${side}` });
    add(limb(knee, ankle, bare ? 0.056 : 0.076 * wide, bare ? 0.05 : 0.07 * wide), bare ? skin : bottom, { bone: `shin${side}` });
    if (skirt) add(limb(V(s * 0.095, 0.12, 0), ankle, 0.056, 0.055), '#4a4450', { bone: `shin${side}` });
    add(sphere(V(s * 0.098, 0.05, 0.028), 0.087, 0.056, 0.122), SHOE, { bone: `shin${side}` });
  }
}

/* ----- 顔の部品のテクスチャ。同じ絵は使い回す ----- */
const textures = new Map();
function faceTexture(parts, mood) {
  const key = `${mood || ''}:${JSON.stringify(parts)}`;
  let entry = textures.get(key);
  if (!entry) {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 512;
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 4;
    const img = new Image();
    entry = { map, users: 0, key };
    entry.ready = new Promise((resolve) => {
      img.onload = () => { canvas.getContext('2d').drawImage(img, 0, 0, 512, 512); map.needsUpdate = true; resolve(); };
      img.onerror = resolve;
    });
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(FaceParts.render(parts, { mood, size: 512 }));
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

/* ----- 共通の材質 ----- */
const paint = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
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
 * 人物を作る。moods は先に用意する表情。
 * opts.shade = SHADES の名前、opts.scale = 胴の大きさ
 * 返り値: {group, body（姿勢で上下させる部分）, held（持ち物を置く所）, bones, shadow, k, ready, setMood(名前か null), hand('L'|'R'), dispose()}
 */
export function createPerson(data, moods = [], opts = {}) {
  const level = SHADES[opts.shade || 'soft'];
  const k = opts.scale || BODY_SCALE;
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
  const bangs = p.hairFront > 1 ? (FRONTS[p.hairFront] || FRONTS[3]) : null;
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

  onHead(grid(40, 22, (u, v) => headPoint(p.shape, v * PI, (u - 0.5) * PI * 2)), skin, { ...head, shade: skinShade });
  for (const s of [-1, 1]) onHead(sphere(V(s * 0.425, 1.21, -0.01), 0.055, 0.082, 0.05), skin, head);
  if (p.nose === 5 || p.nose === 8) onHead(sphere(headPoint(p.shape, Math.acos((1.127 - HC.y) / RYB), 0), 0.035, 0.03, 0.028), FaceParts.mix(skin, '#8a3a1c', 0.12), head);
  if (p.hairFront > 1) {
    const front = FRONTS[p.hairFront] || FRONTS[3];
    const back = BACKS[p.hairBack] || BACKS[0];
    const surface = hairSurface(front, back);
    for (const g of hairShell(surface)) onHead(g, hairColor, head);
    for (const [d, w, a, z] of LOCKS) onHead(lock(surface, [d, w, a, back.hang ? Math.min(z, 0.99) : z]), FaceParts.mix(hairColor, '#ffffff', 0.05), head);
    for (const [deg, theta] of front.spikes || []) onHead(spike(deg * DEG, theta * DEG), hairColor, head);
  }
  if (p.glasses) glasses(onHead, p.glasses, C.glassesColor[p.glassesColor], p.shape);
  torso(add, p, skin, top, bottom);
  limbs(add, p, skin, top, bottom);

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

  const group = new THREE.Group();
  const body = new THREE.Group();
  const held = new THREE.Group(); // 持ち物。大きさ1の座標で置けば、手と同じ倍率でそろう
  held.scale.setScalar(k);
  body.add(mesh, held);
  const shadow = shade(Math.round(36 * k) / 100, 2, level.cast);
  group.add(body, shadow);

  return {
    group, body, held, bones, shadow, k, parts: p,
    hand(side) {
      group.updateMatrixWorld(true);
      return bones[`fore${side}`].localToWorld(WRIST[side].clone().sub(REST[`fore${side}`]).add(V(0, -0.035, 0)).multiplyScalar(k));
    },
    ready: Promise.all(Object.values(textures0).map((t) => t.ready)),
    setMood(mood) { faceMaterial.map = (textures0[mood || ''] || textures0['']).map; },
    dispose() {
      geometry.dispose();
      mesh.skeleton.dispose();
      face.geometry.dispose();
      faceMaterial.dispose();
      Object.values(textures0).forEach(release);
      group.removeFromParent();
    },
  };
}

/* ----- 持ち物。試作は犬・ケーキ・アイス・コーヒー・ギター ----- */
const mesh = (b) => new THREE.Mesh(b.build(), paint);

export function createCake() {
  const b = builder();
  b.add(new THREE.CylinderGeometry(0.14, 0.11, 0.022, 24), '#cfe0f0');
  const wedge = (r, h, y) => new THREE.CylinderGeometry(r, r, h, 12, 1, false, -0.55, 1.1).translate(0, y, -r / 2);
  b.add(wedge(0.17, 0.05, 0.036), '#ffe3a8');
  b.add(wedge(0.171, 0.016, 0.068), '#f4788a');
  b.add(wedge(0.17, 0.045, 0.098), '#ffe3a8');
  b.add(wedge(0.175, 0.022, 0.13), '#fffaf4');
  b.add(sphere(V(0, 0.17, 0.02), 0.035, 0.042, 0.035), '#e0414a');
  b.add(sphere(V(0, 0.212, 0.02), 0.022, 0.008, 0.022), '#4f9a50');
  return mesh(b);
}
/** フォーク。原点が持ち手で、+y の先が口へ向く（長さは scale.y で合わせる） */
export function createFork() {
  const b = builder();
  b.add(new THREE.CylinderGeometry(0.01, 0.01, 0.85, 8).translate(0, 0.42, 0), '#aab2c0');
  b.add(box(0.045, 0.16, 0.012, V(0, 0.92, 0)), '#aab2c0');
  b.add(sphere(V(0, 0.99, 0), 0.04, 0.08, 0.035), '#fff3d8');
  return mesh(b);
}
export function createIce() {
  const b = builder();
  b.add(new THREE.ConeGeometry(0.07, 0.18, 14).rotateX(PI).translate(0, -0.02, 0), '#d99a4e');
  b.add(sphere(V(0, 0.09, 0), 0.085), '#f59ab5');
  b.add(sphere(V(0, 0.2, 0), 0.07), '#fff0c9');
  return mesh(b);
}
export function createCoffee() {
  const b = builder();
  b.add(new THREE.CylinderGeometry(0.075, 0.062, 0.14, 18), '#f6f1ea');
  b.add(new THREE.CylinderGeometry(0.067, 0.067, 0.004, 18).translate(0, 0.071, 0), '#6e4128');
  b.add(new THREE.CylinderGeometry(0.0745, 0.07, 0.045, 18), '#d9594c');
  b.add(new THREE.TorusGeometry(0.04, 0.012, 8, 16).translate(0.086, 0, 0), '#f6f1ea');
  return mesh(b);
}
export function createGuitar() {
  const b = builder();
  const s = new THREE.Shape();
  s.moveTo(0, -0.2);
  s.bezierCurveTo(0.2, -0.22, 0.21, 0.0, 0.11, 0.04);
  s.bezierCurveTo(0.17, 0.1, 0.13, 0.2, 0, 0.19);
  s.bezierCurveTo(-0.13, 0.2, -0.17, 0.1, -0.11, 0.04);
  s.bezierCurveTo(-0.21, 0, -0.2, -0.22, 0, -0.2);
  b.add(new THREE.ExtrudeGeometry(s, { depth: 0.07, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.012, bevelSegments: 2, curveSegments: 14 }).translate(0, 0, -0.035), '#e8873a');
  b.add(new THREE.CylinderGeometry(0.052, 0.052, 0.006, 20).rotateX(PI / 2).translate(0, -0.02, 0.049), '#3f2620');
  b.add(box(0.1, 0.022, 0.012, V(0, -0.11, 0.05)), '#3f2620');
  b.add(box(0.052, 0.4, 0.035, V(0, 0.36, 0.02)), '#8a5a36');
  b.add(box(0.085, 0.11, 0.03, V(0, 0.6, 0.02)), '#5a3a28');
  b.add(box(0.006, 0.68, 0.004, V(0, 0.22, 0.054)), '#fff3e0');
  return mesh(b);
}
/** 犬。正面は +z。脚の骨を前後に振って歩く */
export function createDog(opts = {}) {
  const names = ['body', 'f1', 'f2', 'b1', 'b2', 'tail'];
  const at = { body: V(0, 0.19, 0), f1: V(-0.07, 0.16, 0.12), f2: V(0.07, 0.16, 0.12), b1: V(-0.07, 0.16, -0.12), b2: V(0.07, 0.16, -0.12), tail: V(0, 0.25, -0.2) };
  const b = builder(names);
  const fur = '#e3a55f';
  b.add(limb(V(0, 0.2, -0.13), V(0, 0.22, 0.11), 0.11, 0.115), fur, { bone: 'body' });
  b.add(sphere(V(0, 0.4, 0.2), 0.14, 0.13, 0.13), fur, { bone: 'body' });
  b.add(sphere(V(0, 0.365, 0.31), 0.075, 0.06, 0.07), '#fbe6c6', { bone: 'body' });
  b.add(sphere(V(0, 0.385, 0.375), 0.028), '#4a2c24', { bone: 'body' });
  for (const s of [-1, 1]) {
    b.add(sphere(V(s * 0.052, 0.43, 0.315), 0.018), '#2b201d', { bone: 'body' });
    b.add(sphere(V(s * 0.13, 0.41, 0.18), 0.04, 0.09, 0.06), '#a9663a', { bone: 'body' });
  }
  b.add(new THREE.TorusGeometry(0.095, 0.018, 8, 20).rotateX(PI / 2 - 0.5).translate(0, 0.3, 0.15), '#d2453f', { bone: 'body' });
  for (const n of ['f1', 'f2', 'b1', 'b2']) b.add(limb(at[n], V(at[n].x, 0.035, at[n].z), 0.042, 0.038), fur, { bone: n });
  b.add(limb(at.tail, V(0, 0.38, -0.29), 0.035, 0.022), '#a9663a', { bone: 'tail' });
  const bones = names.map((n) => {
    const bone = new THREE.Bone();
    bone.position.copy(at[n]).sub(n === 'body' ? V() : at.body);
    return bone;
  });
  bones.slice(1).forEach((bone) => bones[0].add(bone));
  const g = new THREE.SkinnedMesh(b.build(), paint);
  g.add(bones[0]);
  g.updateMatrixWorld(true);
  g.bind(new THREE.Skeleton(bones));
  g.frustumCulled = false;
  const group = new THREE.Group();
  const shadow = shade(0.2, 0.45, SHADES[opts.shade || 'soft'].cast);
  group.add(g, shadow);
  return {
    group,
    shadow,
    walk(phase) {
      bones.slice(1, 5).forEach((bone, i) => { bone.rotation.x = Math.sin(phase + (i === 0 || i === 3 ? 0 : PI)) * 0.55; });
      bones[5].rotation.z = Math.sin(phase * 1.7) * 0.5;
    },
  };
}

/** 寝るときの敷き布団・枕・掛けぶとん。体は高さ 0.37 で横になり、頭は枕にのる */
function createBed() {
  const b = builder();
  const half = (x, len, ry, rz, color) => b.add(new THREE.CylinderGeometry(1, 1, len, 24, 1, false, 0, PI).rotateZ(PI / 2).scale(1, ry, rz).translate(x, 0.13, 0), color);
  b.add(box(2.45, 0.13, 1.24, V(0.2, 0.065, 0)), '#f0b7a4');
  half(0.72, 1.22, 0.62, 0.59, '#8fb5dc');
  half(0.08, 0.1, 0.635, 0.605, '#fffdf8');
  b.add(sphere(V(-0.48, 0.13, -0.02), 0.52, 0.1, 0.5, 20, 10), '#fffdf8');
  return mesh(b);
}
function createZ() {
  const b = builder();
  b.add(box(0.14, 0.032, 0.03, V(0, 0.062, 0)), '#5b76c8');
  b.add(box(0.032, 0.165, 0.03).rotateZ(-0.78), '#5b76c8');
  b.add(box(0.14, 0.032, 0.03, V(0, -0.062, 0)), '#5b76c8');
  return mesh(b);
}

/* ----- 姿勢 ----- */
/** 口の前の点（大きさ1の体の座標） */
function mouthAt(person) {
  person.group.updateMatrixWorld(true);
  const at = V(0, 1.019 - person.parts.mouthY * 0.017 - NECK, 0.43);
  return person.body.worldToLocal(person.bones.head.localToWorld(at)).divideScalar(person.k);
}

const q = new THREE.Quaternion();
/** 手首を target（体の座標）へ持っていく。ひじは外の下へ曲がる */
function reach(person, side, target) {
  // target は大きさ1の座標（胴を大きくしても角度は同じ）
  const s = side === 'L' ? -1 : 1;
  const S = REST[`arm${side}`];
  const upper = REST[`fore${side}`].clone().sub(S);
  const lower = WRIST[side].clone().sub(REST[`fore${side}`]);
  const a = upper.length();
  const c = lower.length();
  const to = target.clone().sub(S);
  const d = clamp(to.length(), Math.abs(a - c) + 0.001, a + c - 0.001);
  to.normalize();
  const along = (a * a - c * c + d * d) / (2 * d);
  const bend = V(s, -0.7, -0.35).addScaledVector(to, -V(s, -0.7, -0.35).dot(to)).normalize();
  const elbow = to.clone().multiplyScalar(along).addScaledVector(bend, Math.sqrt(Math.max(0, a * a - along * along)));
  const hand = to.clone().multiplyScalar(d);
  const arm = person.bones[`arm${side}`];
  arm.quaternion.setFromUnitVectors(upper.normalize(), elbow.clone().normalize());
  person.bones[`fore${side}`].quaternion.setFromUnitVectors(lower.normalize(), hand.sub(elbow).normalize().applyQuaternion(q.copy(arm.quaternion).invert()));
}

export const STRIDE = 0.37 * BODY_SCALE; // 歩くとき、位相が π 進む間に前へ出る距離（足が地面ですべらない）
export const SEAT = 0.22;  // ベンチの座面の高さ

/**
 * 姿勢を付ける。t = 秒、o.phase = 歩く・走る位相。名前: idle walk run hop sit floor sleep wave cake ice coffee guitar leash cheer
 * 持ち物は体の座標に置き、同じ点へ手を伸ばすので、手と物がずれない
 */
export function pose(person, name, t, o = {}) {
  const { bones: k, body, held, group, shadow, k: size } = person;
  for (const bone of Object.values(k)) { bone.rotation.set(0, 0, 0); bone.position.copy(bone.userData.rest); }
  body.position.set(0, 0, 0);
  body.rotation.set(0, 0, 0);
  shadow.visible = true;
  const breath = Math.sin(t * 2.2);
  k.chest.position.y += breath * 0.004;
  k.head.rotation.z = Math.sin(t * 0.7) * 0.03;
  k.armL.rotation.z = -0.06 - breath * 0.02;
  k.armR.rotation.z = 0.06 + breath * 0.02;
  const phase = o.phase ?? t * 6;
  const step = (amp, knee, arm) => {
    const s = Math.sin(phase);
    // 地面に着いた足が一定の速さで後ろへ動く角度にする（すべらないように）
    const swing = Math.asin(Math.sin(amp) * (2 / PI) * Math.asin(s));
    k.legL.rotation.x = swing;
    k.legR.rotation.x = -swing;
    k.shinL.rotation.x = Math.max(0, -Math.cos(phase)) * knee;
    k.shinR.rotation.x = Math.max(0, Math.cos(phase)) * knee;
    k.armL.rotation.x = -s * arm;
    k.armR.rotation.x = s * arm;
    body.position.y = (Math.cos(s * amp) - 1) * 0.3 * size;
    k.head.rotation.z = s * 0.04;
    k.chest.rotation.y = s * 0.09;
  };
  if (name === 'walk' || name === 'leash') step(0.6, 0.7, 0.55);
  if (name === 'leash') reach(person, 'R', V(0.36, 0.55, 0.14));
  if (name === 'run') { step(0.95, 1.4, 1.1); body.rotation.x = 0.14; body.position.y = Math.abs(Math.sin(phase)) * 0.07; }
  if (name === 'hop' || name === 'cheer') {
    const up = Math.abs(Math.sin(t * 5));
    body.position.y = up * 0.2;
    reach(person, 'L', V(-0.54, 0.95 + up * 0.08, 0.22));
    reach(person, 'R', V(0.54, 0.95 + (name === 'cheer' ? up * 0.08 : 0), 0.22));
    k.shinL.rotation.x = k.shinR.rotation.x = (1 - up) * 0.5;
  }
  if (name === 'wave') {
    const sway = Math.sin(t * 8);
    k.armR.rotation.set(0, -0.5, 1.45);
    k.foreR.rotation.z = 1.0 + sway * 0.3;
    k.head.rotation.z = -0.08;
  }
  if (name === 'sit' || name === 'floor') {
    const floor = name === 'floor';
    body.position.y = floor ? -0.27 * size : SEAT - 0.3 * size;
    for (const s of ['L', 'R']) {
      k[`leg${s}`].rotation.x = -1.52;
      k[`shin${s}`].rotation.x = floor ? 0.1 : 1.45;
      k[`leg${s}`].rotation.y = (s === 'L' ? -1 : 1) * (floor ? 0.3 : 0.1);
    }
    reach(person, 'L', V(-0.13, 0.46, 0.2));
    reach(person, 'R', V(0.13, 0.46, 0.2));
  }
  if (name === 'sleep') { // 横向きに寝る。体は敷物（高さ 0.26）、頭は枕の高さまで
    body.rotation.z = PI / 2;
    body.position.set(NECK * size + 0.52 - 0.43, 0.13 + 0.22 * size, 0);
    shadow.visible = false;
    k.head.rotation.set(0, 0.3, -0.12); // 顔を少し上へ向ける
    k.head.position.x += 0.3;           // 枕の高さへ
    const rest = (key, make) => { group.userData.props ||= {}; if (!group.userData.props[key]) { group.userData.props[key] = make(); group.add(group.userData.props[key]); } return group.userData.props[key]; };
    o.zz = [0, 1, 2].map((i) => {
      const z = rest(`z${i}`, createZ);
      const f = (t * 0.3 + i / 3) % 1;
      z.position.set(-0.35 + f * 0.45 + i * 0.05, 0.98 + f * 0.6, 0.2);
      z.scale.setScalar(0.6 + f * 0.7);
      return z;
    });
    o.bed = rest('bed', createBed);
    k.legL.rotation.x = -0.35;
    k.legR.rotation.x = -0.55;
    k.shinL.rotation.x = 0.55;
    k.shinR.rotation.x = 0.75;
    reach(person, 'L', V(-0.08, 0.6, 0.2));
    reach(person, 'R', V(0.1, 0.56, 0.18));
  }
  group.userData.props ||= {};
  const prop = (key, make) => {
    if (!group.userData.props[key]) { const m = make(); group.userData.props[key] = m; held.add(m); }
    return group.userData.props[key];
  };
  for (const m of Object.values(group.userData.props)) m.visible = false;
  if (name === 'sleep') { o.bed.visible = true; o.zz.forEach((z) => { z.visible = true; }); }
  const show = (key, make) => { const m = prop(key, make); m.visible = true; return m; };
  const bite = Math.max(0, Math.min(1, Math.sin(t * 2) * 1.8)); // 0 = 皿の上、1 = 口の前
  if (name === 'cake') {
    k.head.rotation.x += bite * 0.16;
    const plate = V(-0.17, 0.6, 0.34);
    show('cake', createCake).position.copy(plate);
    reach(person, 'L', plate.clone().add(V(-0.07, -0.05, -0.04)));
    const hand = V(0.07, 0.69, 0.37).lerp(V(0.2, 0.82, 0.38), bite);
    const tip = plate.clone().add(V(0.04, 0.13, 0)).lerp(mouthAt(person), bite);
    reach(person, 'R', hand);
    const fork = show('fork', createFork);
    fork.position.copy(hand).add(V(0, -0.03, 0.04));
    fork.scale.set(1, tip.distanceTo(fork.position), 1);
    fork.quaternion.setFromUnitVectors(V(0, 1, 0), tip.sub(fork.position).normalize());
    if (bite > 0.95) person.setMood('smile');
    else person.setMood(o.mood);
  }
  if (name === 'ice' || name === 'coffee') {
    const at = V(0.17, 0.62, 0.3).lerp(mouthAt(person).add(V(0.02, name === 'ice' ? -0.2 : -0.07, 0.04)), bite);
    reach(person, 'R', at.clone().add(V(0.03, -0.02, -0.04)));
    show(name, name === 'ice' ? createIce : createCoffee).position.copy(at);
  }
  if (name === 'guitar') {
    const g = show('guitar', createGuitar);
    g.position.set(-0.01, 0.53, 0.23);
    g.rotation.set(0, 0, -1.08);
    reach(person, 'R', V(0.28, 0.7, 0.29));
    reach(person, 'L', V(-0.08 + Math.sin(t * 9) * 0.012, 0.52 + Math.sin(t * 9) * 0.045, 0.32));
    k.head.rotation.z = Math.sin(t * 3) * 0.08;
    body.position.y = Math.abs(Math.sin(t * 3)) * 0.025;
  }
  if (name !== 'sleep') k.head.rotation.x -= o.lookUp || 0; // 見下ろすカメラへ少し顔を上げる
  if (name !== 'cake') person.setMood(name === 'sleep' ? 'sleep' : o.mood);
}
