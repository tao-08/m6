/*
 * =====================================================================
 *  assets/guitar_neck_holes.js — 組み立てモードで見せる、部品の付いていないネックの穴
 * =====================================================================
 *  ペグの穴（表から裏へ抜ける）、ペグの回り止めの小さい穴、トラスロッドの溝、ボルトの下穴。
 *  描き方は胴の穴と同じ（instrument_stage.js）。抜けた先は、背景の透ける板（see）で見せる。
 *  寸法: ペグの穴は Fender 系 8.73mm・左右3つずつの形 10mm（販売元の表記）、ベース 17mm（表記の 14〜17.6mm と写真3個体の割合から）。
 *  小さい穴の位置と溝の大きさは、外したネックの写真（ストラト3・テレ3・ベース4・Gibson 系4個体）の割合からの目測。
 * ===================================================================== */
import * as THREE from './toon/vendor/three.module.js';
import { MM } from './guitar_rules.js';

const LIFT = 0.0003;
const [TUNER, TUNER_33, TUNER_BASS] = [8.73, 10, 17];
const NUT_DEEP = 3.2 * MM;
const TURNS = 28;
const WOOD = '#c99a62';

/** ネックの面の高さを調べる。at(x, y, 表か)。parts = 調べる部品の名前 */
function surfaceOf(geometry, parts = ['neck']) {
  const { position } = geometry.attributes;
  const index = geometry.index.array;
  const list = [];
  const { names, owner } = geometry.userData.parts;
  const wanted = parts.map((name) => names.indexOf(name));
  for (let i = 0; i < index.length; i += 3) if (wanted.includes(owner[index[i]])) list.push([0, 1, 2].flatMap((n) => { const v = index[i + n]; return [position.getX(v), position.getY(v), position.getZ(v)]; }));
  return (x, y, front) => {
    let best = null;
    for (const [ax, ay, az, bx, by, bz, cx, cy, cz] of list) {
      if ((ay < y && by < y && cy < y) || (ay > y && by > y && cy > y) || (ax < x && bx < x && cx < x) || (ax > x && bx > x && cx > x)) continue;
      const d = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy);
      if (Math.abs(d) < 1e-14) continue;
      const u = ((by - cy) * (x - cx) + (cx - bx) * (y - cy)) / d;
      const v = ((cy - ay) * (x - cx) + (ax - cx) * (y - cy)) / d;
      if (u < -1e-6 || v < -1e-6 || u + v > 1 + 1e-6) continue;
      const z = u * az + v * bz + (1 - u - v) * cz;
      if (best === null || (front ? z > best : z < best)) best = z;
    }
    return best;
  };
}

/** 同じ点の並びを、三角の面にまとめる */
function meshes() {
  const [position, colors] = [[], []];
  return {
    tri(tone, ...points) { for (const p of points) { position.push(...p); colors.push(tone.r, tone.g, tone.b); } },
    build() {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
      g.computeVertexNormals();
      return g;
    },
  };
}

/**
 * geometry = 部品の名前の付いた、楽器全体の形、posts = ペグの中心 [[x, y]…]（ナットに近い順でなくてよい）、oneSide = 片側に並ぶ、k = 1mm（ヘッド）、
 * rod = トラスロッドのカバー { edge }（guitar_head_data.js）、top = ナットの高さ、bolts = ボルトの位置 [[x, y]…]、slot = ナットの溝を掘る形
 * 返り値 { mask, walls, see }。穴が無ければ null
 */
export function neckHoles({ geometry, posts, oneSide, bass, k, rod, top, bolts, slot = false, wood = WOOD }) {
  const at = surfaceOf(geometry);
  const [mask, walls, see] = [meshes(), meshes(), meshes()];
  const base = new THREE.Color(wood);
  const tone = (v) => base.clone().multiplyScalar(v);
  /** ring = 輪郭。front = 表からあける。deep = 深さ（null は抜ける） */
  const drill = (ring, front, deep, on = at) => {
    const side = front ? 1 : -1;
    const near = ring.map(([x, y]) => on(x, y, front));
    if (near.some((z) => z === null)) return;
    const far = ring.map(([x, y], i) => (deep === null ? at(x, y, !front) : near[i] - side * deep));
    if (far.some((z) => z === null)) return;
    const centre = (zs, lift) => [ring.reduce((s, p) => s + p[0], 0) / ring.length, ring.reduce((s, p) => s + p[1], 0) / ring.length, zs.reduce((s, z) => s + z, 0) / zs.length + lift];
    const [cn, cf] = [centre(near, side * LIFT), centre(far, 0)];
    ring.forEach(([x, y], i) => {
      const j = (i + 1) % ring.length;
      const [nx, ny] = ring[j];
      mask.tri(base, cn, [x, y, near[i] + side * LIFT], [nx, ny, near[j] + side * LIFT]);
      if (deep === null) {
        mask.tri(base, [cf[0], cf[1], cf[2] - side * LIFT], [x, y, far[i] - side * LIFT], [nx, ny, far[j] - side * LIFT]);
        for (const [c, zs, s] of [[cn, near, 1], [cf, far, -1]]) see.tri(base, [c[0], c[1], c[2] - (s > 0 ? side * LIFT : 0)], [x, y, zs[i]], [nx, ny, zs[j]]);
      } else walls.tri(tone(0.2), cf, [x, y, far[i]], [nx, ny, far[j]]);
      const [a, b, c, d] = [[x, y, near[i]], [nx, ny, near[j]], [nx, ny, far[j]], [x, y, far[i]]];
      walls.tri(tone(0.62), a, b, c);
      walls.tri(tone(0.62), a, c, d);
    });
  };
  const circle = (x, y, r, n = TURNS) => Array.from({ length: n }, (_, i) => { const a = i / n * Math.PI * 2; return [x + Math.cos(a) * r, y + Math.sin(a) * r]; });

  const across = (bass ? TUNER_BASS : oneSide ? TUNER : TUNER_33) * k / 2;
  for (const [x, y] of posts) {
    drill(circle(x, y, across), true, null);
    // 回り止め。ナットの側の、隣のペグへ向かう線の上
    const mates = posts.filter((q) => Math.sign(q[0]) === Math.sign(x) || oneSide);
    const next = mates.filter((q) => q[1] < y - 1e-5).sort((p, q) => q[1] - p[1])[0] || (() => { const up = mates.filter((q) => q[1] > y + 1e-5).sort((p, q) => p[1] - q[1])[0]; return up ? [2 * x - up[0], 2 * y - up[1]] : [x, y - 1]; })();
    const long = Math.hypot(next[0] - x, next[1] - y);
    const far = (bass ? 15 : 12) * k;
    drill(circle(x + (next[0] - x) / long * far, y + (next[1] - y) / long * far, 1.1 * k, 10), false, 6 * k);
  }
  if (rod) {
    const ys = rod.edge.map(([, y]) => -y);
    const [low, high] = [Math.max(4, Math.min(...ys) + 3), Math.min(36, Math.max(...ys) * 0.7)];
    const half = Math.min(5.5, Math.max(...rod.edge.map(([x]) => x)) * 0.62); // 溝は幅が約11mm、長さが約30mm
    const ring = [];
    for (let i = 0; i <= 10; i++) { const a = i / 10 * Math.PI; ring.push([Math.cos(a) * half, high - half + Math.sin(a) * half]); } // 先は丸い
    ring.push([-half, low], [half, low]);
    drill(ring.map(([x, y]) => [x * k, top + y * k]), true, 5 * k);
    for (const [x, y] of rod.screws || []) if (-y > high + 2 || Math.abs(x) > half + 1.5) drill(circle(x * k, top - y * k, 0.9 * k, 8), true, 5 * k);
  }
  if (slot) { // ナットの溝。指板を横に切り通してある（外したネックの写真）。幅と深さはナットに合わせる
    const { names, owner } = geometry.userData.parts;
    const { position } = geometry.attributes;
    const box = new THREE.Box3();
    for (const i of geometry.index.array) if (names[owner[i]] === 'nut') box.expandByPoint(new THREE.Vector3().fromBufferAttribute(position, i));
    const [low, high, half] = [box.min.y, box.max.y, box.max.x - 0.15 * MM];
    const row = Array.from({ length: 9 }, (_, i) => half * (i / 4 - 1));
    drill([...row.map((x) => [x, low]), ...row.reverse().map((x) => [x, high])], true, NUT_DEEP, surfaceOf(geometry, ['neck', 'board']));
  }
  for (const [x, y] of bolts) drill(circle(x, y, 1.5 * MM, 12), false, 15 * MM);
  if (!posts.length && !bolts.length) return null;
  return { mask: mask.build(), walls: walls.build(), see: see.build() };
}
