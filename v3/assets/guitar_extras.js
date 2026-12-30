/* 楽器の3D: ベースの後付けの装備（ピックアップフェンス・フレットラップ）。組み立ては guitar_build.js */
import * as THREE from './toon/vendor/three.module.js';
import { box, PI, V, darker, lerp } from './face_shapes.js';
import { DARK } from './guitar_paint.js';
import { domeScrew } from './guitar_screws.js';

/** 点の格子を1枚の面にする。at(i, k) = { p: 位置, n: 法線 } */
function sheet(rows, cols, at, flip = false) {
  const [position, normal, index] = [[], [], []];
  for (let i = 0; i <= rows; i++) for (let k = 0; k <= cols; k++) {
    const { p, n } = at(i, k);
    position.push(...p);
    normal.push(...n);
  }
  for (let i = 0; i < rows; i++) for (let k = 0; k < cols; k++) {
    const [a, c] = [i * (cols + 1) + k, (i + 1) * (cols + 1) + k];
    index.push(...(flip ? [a, c, a + 1, a + 1, c, c + 1] : [a, a + 1, c, a + 1, c + 1, c]));
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  g.setIndex(index);
  return g;
}

/**
 * ピックアップフェンス。弦とピックアップをまたぐ、反った1枚の金属板。両端は外へ丸く折れて、ネジで留める平らな耳になる
 * at = { x, y: 中心, w: 耳を除く幅, h: 弦の向きの長さ, foot: 耳を載せる高さ [左, 右], top: 縁の上の面の高さ, mm: 1mm の長さ, metal, detail }
 */
export function pickupFence(b, { x, y, w, h, foot, top, mm, metal, detail }) {
  const thick = 0.0012;
  const ear = 12.5 * mm;
  const half = w / 2;
  // 断面の中心の線。中央から右へ、反った天面 → 肩の丸み → わずかに開く壁 → 足元の丸み → 耳
  const lineOf = (low) => {
    const line = [];
    const arch = 0.0035; // 中央が高い
    const shoulder = [half - 9 * mm, half - 2.2 * mm];
    for (let i = 0; i <= 14; i++) { const q = i / 14; line.push([shoulder[0] * q, top + arch * (1 - q * q)]); }
    const bend = (p0, p1, p2, n) => { for (let i = 1; i <= n; i++) { const q = i / n; line.push([0, 1].map((k) => (1 - q) ** 2 * p0[k] + 2 * q * (1 - q) * p1[k] + q * q * p2[k])); } };
    bend(line.at(-1), [half - 3.4 * mm, top - 0.0006], [shoulder[1], top - 0.0085], 10);
    const z = low + thick / 2;
    line.push([half - 0.8 * mm, z + 0.0042]);
    bend(line.at(-1), [half - 0.2 * mm, z], [half + 3 * mm, z], 8);
    for (const q of [0.3, 0.55, 0.75, 0.88, 0.96, 1]) line.push([lerp(half + 3 * mm, half + ear, q), z]);
    return line;
  };
  const [left, right] = foot.map(lineOf);
  const line = [...left.slice(1).reverse().map(([px, pz]) => [-px, pz]), ...right];
  const n = line.length - 1;
  const norm = line.map((_, i) => {
    const [a, c] = [line[Math.max(0, i - 1)], line[Math.min(n, i + 1)]];
    const len = Math.hypot(c[0] - a[0], c[1] - a[1]) || 1;
    return [-(c[1] - a[1]) / len, (c[0] - a[0]) / len];
  });
  // 耳は、壁より少し短く、外の角が丸い
  const reach = line.map(([px]) => {
    const out = Math.max(0, (Math.abs(px) - half - 1.2 * mm) / (ear - 1.2 * mm));
    return h / 2 * (out ? (1 - 0.1 * Math.min(1, out * 5)) * (0.42 + 0.58 * Math.sqrt(Math.max(0, 1 - out ** 3.4))) : 1);
  });
  const cols = 2;
  const face = (side) => (i, k) => {
    const [nx, nz] = norm[i];
    return { p: [x + line[i][0] + nx * side * thick / 2, y + reach[i] * (2 * k / cols - 1), line[i][1] + nz * side * thick / 2], n: [nx * side, 0, nz * side] };
  };
  b.add(sheet(n, cols, face(1), true), metal, { finish: 'metal' });
  b.add(sheet(n, cols, face(-1)), darker(metal, 0.12), { finish: 'metal' });
  for (const way of [-1, 1]) b.add(sheet(n, 1, (i, k) => { // 板の厚みの見える縁
    const [nx, nz] = norm[i];
    const s = (k - 0.5) * thick;
    return { p: [x + line[i][0] + nx * s, y + reach[i] * way, line[i][1] + nz * s], n: [0, way, 0] };
  }, way > 0), darker(metal, 0.06), { finish: 'metal' });
  for (const side of [0, 1]) {
    const [i, way] = side ? [n, 1] : [0, -1];
    b.add(box(0.0002, reach[i] * 2, thick, V(x + line[i][0], y, line[i][1])), metal, { finish: 'metal' });
    domeScrew(b, x + way * (half + 7.4 * mm), y, foot[side] + thick + 0.0004, 3.1 * mm, metal, 0.7 + side, detail);
  }
}

/**
 * フレットラップ。ナットの真上で弦の上からネックに巻く、伸びる布の帯。弦に当たる側は起毛した厚い布で、帯の下から少しはみ出す
 * at = { y: 帯の中心, long: 帯の幅（弦の向き）, wide: ネックの幅, nut: ナットの y, seam: ネックの木の上の面, top: 弦の上の面, back: 裏の深さ [下の端, 上の端], mm, detail }
 */
export function fretWrap(b, { y, long, wide, nut, seam, top, back, mm, detail }) {
  const around = detail > 2 ? 48 : 24;
  const cloth = (hex) => [hex, { finish: 'matte' }];
  /** ネックと弦を囲む輪の上の点。grow = 外へ広げる量。a = 0 が高い弦の側、PI/2 が弦の上、PI*1.5 が裏 */
  const loop = (a, grow, v = 0) => { // v = 帯の幅の中の位置（-0.5〜0.5）。ヘッドの側ほど広く、厚く、角ばる
    const [c, s] = [Math.cos(a), Math.sin(a)];
    const q = Math.max(0, Math.min(1, v + 0.5));
    const flare = Math.max(0, y + v * long - nut + 1.5 * mm);
    const half = wide / 2 + 0.0008 + grow + flare * 0.08 + flare * flare * 5;
    if (s >= 0) return [Math.sign(c) * Math.abs(c) ** 0.42 * half, seam + s ** 0.42 * (top - seam + grow)];
    return [Math.sign(c) * Math.abs(c) ** lerp(0.7, 0.32, q) * half, seam - (-s) ** lerp(0.5, 0.3, q) * (lerp(back[0], back[1], Math.sqrt(q)) + grow)];
  };
  const normalAt = (a, grow, v = 0) => {
    const [p, q] = [loop(a - 0.02, grow, v), loop(a + 0.02, grow, v)];
    const len = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
    return [(q[1] - p[1]) / len, -(q[0] - p[0]) / len];
  };
  /** 輪の a0〜a1 に、内側 g0・外側 g1 の帯を巻く。縁は丸める */
  const strap = (a0, a1, g0, g1, w, hexes, fuzz = 0, dy = 0) => {
    const n = Math.max(3, Math.round(around * (a1 - a0) / (PI * 2)));
    const ribs = detail > 2 ? 8 : 4;
    const mid = (g0 + g1) / 2;
    const profile = [[-0.5, g0], [-0.5, mid], [-0.47, g1 - 0.0003], ...Array.from({ length: ribs + 1 }, (_, i) => [-0.44 + 0.88 * i / ribs, g1]), [0.47, g1 - 0.0003], [0.5, mid], [0.5, g0]];
    const wild = (i, k) => (fuzz ? (Math.sin(i * 12.9898 + k * 78.233) * 43758.5453 % 1) * fuzz : 0);
    for (let k = 0; k + 1 < profile.length; k++) {
      const [p, q] = [profile[k], profile[k + 1]];
      const lean = Math.atan2(q[1] - p[1], (q[0] - p[0]) * w); // 縁では横を向く
      b.add(sheet(n, 1, (i, j) => {
        const a = lerp(a0, a1, i / n);
        const [v, g] = j ? q : p;
        const edge = Math.abs(v) > 0.46 ? 1 : 0.25;
        const [px, pz] = loop(a, g + wild(i, k + j) * edge * 0.5, v);
        const [nx, nz] = normalAt(a, g, v);
        return { p: [px, y + dy + v * w + wild(i + 7, k + j) * edge * Math.sign(v), pz], n: [nx * Math.cos(lean), -Math.sin(lean), nz * Math.cos(lean)] };
      }), ...cloth(hexes[k % hexes.length]));
    }
    for (const [a, way] of a1 - a0 < PI * 1.99 ? [[a0, -1], [a1, 1]] : []) { // 帯の端
      const [n0, m] = [normalAt(a, g1), a + way * 0.001];
      b.add(sheet(1, 4, (i, j) => { const v = j / 4 - 0.5; const [px, pz] = loop(m, i ? g1 : g0, v); return { p: [px, y + dy + v * w, pz], n: [-n0[1] * way, 0, n0[0] * way] }; }, way > 0), ...cloth(hexes[0]));
    }
  };
  // 弦に当たる起毛の布。左右の側面の途中まで
  strap(-0.35, PI + 0.35, 0, 0.0034, long * 1.1, ['#303035', '#3b3b41', '#28282c'], 0.0011);
  // 伸びる帯。横に細い織り目が走る
  strap(0, PI * 2, 0.0028, 0.0044, long, ['#2b2b2f', '#38383d']);
  // 折り返して重ねた端と、縫い付けた布
  strap(PI * 0.16, PI * 0.8, 0.0044, 0.0056, long * 0.98, ['#303034', '#3d3d43']);
  strap(PI * 0.14, PI * 0.3, 0.0056, 0.0062, long, ['#1d1d20']);
  if (detail > 2) { // 縫い目
    for (const a of [PI * 0.152, PI * 0.288]) for (let i = 0; i < 9; i++) {
      const [[px, pz], [nx, nz]] = [loop(a, 0.0063, (i - 4) * 0.105), normalAt(a, 0.0063, (i - 4) * 0.105)];
      b.add(box(0.0004, long * 0.055, 0.0003).rotateY(Math.atan2(nx, nz)).translate(px, y + (i - 4) * long * 0.105, pz), ...cloth('#6a6a72'));
    }
  }
  // 低い弦の側の横にある、帯を折り返す樹脂の枠
  const a = PI * 1.02;
  const [[px, pz], [nx, nz]] = [loop(a, 0.0062, 0.1), normalAt(a, 0.0062, 0.1)];
  const turn = Math.atan2(nx, nz);
  const bar = (w, l, dx, dy) => b.add(box(w, l, 0.0022).translate(dx, dy, 0).rotateY(turn).translate(px, y, pz), DARK, { finish: 'plastic' });
  const [bw, bl] = [8 * mm, long * 1.16];
  for (const side of [-1, 1]) {
    bar(1.8 * mm, bl, side * bw / 2, 0);
    bar(bw + 1.8 * mm, 1.8 * mm, 0, side * (bl / 2 - 0.9 * mm));
  }
}
