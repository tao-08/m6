/*
 * =====================================================================
 *  assets/amp_panel.js — アンプの実物の3D（本体・操作パネル・1つずつ回るノブ）
 * =====================================================================
 *  createAmpPanel(kind) の kind は instrument_amp.js の AMPS の名前。
 *  並び・印字・目盛りは実物の写真（1機種につき複数台）から読み、位置は箱の公表の幅を物差しにして写真から測った。
 *  中の寸法はすべて mm。できあがりは 1 = 1m、床が y = 0、客席側が +z。メーカーのロゴは入れない（guitar_head_data.js の HEAD_LOGOS と同じ扱い）。
 *  映り込みは scene.environment を使う。照明は持たない。
 * ===================================================================== */
import * as THREE from './toon/vendor/three.module.js';

const { PI, sin, cos, abs, min, max, hypot, floor } = Math;
const RAD = PI / 180;
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const at = (x, y, z) => new THREE.Matrix4().makeTranslation(x, y, z);
const turned = (axis, angle) => new THREE.Matrix4()[`makeRotation${axis}`](angle);

/* ----- 形の道具 ----- */

/** 面の向きを付ける。angle より浅い角は丸く見せる */
function crease(positions, angle = 35) {
  const count = positions.length / 9, faces = [], spots = new Map(), limit = cos(angle * RAD);
  const [a, b, c] = [V(), V(), V()];
  const key = (i) => `${Math.round(positions[i] * 50)},${Math.round(positions[i + 1] * 50)},${Math.round(positions[i + 2] * 50)}`;
  for (let f = 0; f < count; f++) {
    a.fromArray(positions, f * 9); b.fromArray(positions, f * 9 + 3); c.fromArray(positions, f * 9 + 6);
    const big = b.sub(a).cross(c.sub(a)).clone();
    faces.push({ big, unit: big.clone().normalize() });
    for (let k = 0; k < 3; k++) { const id = key(f * 9 + k * 3); if (!spots.has(id)) spots.set(id, []); spots.get(id).push(f); }
  }
  const normals = new Float32Array(positions.length), sum = V();
  for (let f = 0; f < count; f++) {
    for (let k = 0; k < 3; k++) {
      sum.set(0, 0, 0);
      for (const other of spots.get(key(f * 9 + k * 3))) if (faces[other].unit.dot(faces[f].unit) > limit) sum.add(faces[other].big);
      sum.normalize().toArray(normals, f * 9 + k * 3);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(count * 6), 2));
  return geo;
}

/** 点の格子 rows[i][j] = [x, y, z] を面にする。round = 横が輪になる */
function grid(rows, round = false, angle = 35) {
  const out = [], tri = (a, b, c) => { if (hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) > 1e-6 && hypot(c[0] - b[0], c[1] - b[1], c[2] - b[2]) > 1e-6 && hypot(a[0] - c[0], a[1] - c[1], a[2] - c[2]) > 1e-6) out.push(...a, ...b, ...c); };
  for (let i = 0; i + 1 < rows.length; i++) {
    const n = rows[i].length;
    for (let j = 0; j < (round ? n : n - 1); j++) {
      const k = (j + 1) % n;
      tri(rows[i][j], rows[i][k], rows[i + 1][k]);
      tri(rows[i][j], rows[i + 1][k], rows[i + 1][j]);
    }
  }
  return crease(out, angle);
}

/** 折れ線 [[y, z], ...] の、高さ y での z */
const along = (line) => (y) => {
  if (y <= line[0][0]) return line[0][1];
  for (let i = 1; i < line.length; i++) if (y <= line[i][0]) return line[i - 1][1] + (line[i][1] - line[i - 1][1]) * (y - line[i - 1][0]) / (line[i][0] - line[i - 1][0]);
  return line.at(-1)[1];
};

/** 角の丸い四角の輪郭（左回り）。縦の辺は ys の高さで必ず区切る。notch = 上の辺のくぼみ { x0, x1, deep, r } */
function frameLine(x0, y0, x1, y1, r, ys = [], notch = null) {
  const pts = [];
  const line = (ax, ay, bx, by) => {
    const stops = [0], long = hypot(bx - ax, by - ay);
    for (let i = 1; i < long / 60; i++) stops.push(i * 60 / long);
    if (ax === bx) for (const y of ys) { const t = (y - ay) / (by - ay); if (t > 0.001 && t < 0.999) stops.push(t); }
    for (const t of [...new Set(stops)].sort((p, q) => p - q)) pts.push([ax + (bx - ax) * t, ay + (by - ay) * t]);
  };
  const arc = (x, y, from, to, rr = r) => { if (rr) for (let i = 0; i < 6; i++) { const a = (from + (to - from) * i / 6) * RAD; pts.push([x + rr * cos(a), y + rr * sin(a)]); } };
  line(x0 + r, y0, x1 - r, y0); arc(x1 - r, y0 + r, -90, 0);
  line(x1, y0 + r, x1, y1 - r); arc(x1 - r, y1 - r, 0, 90);
  if (notch) {
    const { x0: a, x1: b, deep, r: q } = notch, low = y1 - deep;
    line(x1 - r, y1, b, y1);
    line(b, y1, b, low + q); arc(b - q, low + q, 0, -90, q);
    line(b - q, low, a + q, low); arc(a + q, low + q, 270, 180, q);
    line(a, low + q, a, y1); line(a, y1, x0 + r, y1);
  } else line(x1 - r, y1, x0 + r, y1);
  arc(x0 + r, y1 - r, 90, 180);
  line(x0, y1 - r, x0, y0 + r); arc(x0 + r, y0 + r, 180, 270);
  return pts;
}

/** 輪郭（と穴）を z の方向に押し出す。sections = 後ろから前へ [{ z: (y) => z, inset }]。inset は端を丸めるときの内側への引っ込み（穴の側は小さく丸める） */
function loft(outer, holes, sections) {
  const loops = [outer, ...holes.map((hole) => [...hole].reverse())];
  const slopes = loops.map((loop) => loop.map((p, i) => {
    const [a, b] = [loop.at(i - 1), loop[(i + 1) % loop.length]], one = [p[1] - a[1], a[0] - p[0]], two = [b[1] - p[1], p[0] - b[0]];
    const [m, n] = [hypot(...one) || 1, hypot(...two) || 1], x = one[0] / m + two[0] / n, y = one[1] / m + two[1] / n, s = 2 / max(0.5, x * x + y * y);
    return [x * s, y * s];
  }));
  const ring = (l, s) => loops[l].map(([x, y], i) => { const [nx, ny] = slopes[l][i]; return [x - nx * s.inset, y - ny * s.inset, s.z(y)]; });
  const out = [];
  loops.forEach((loop, l) => {
    const rings = sections.map((s) => ring(l, l ? { ...s, inset: s.inset * 0.3 } : s));
    for (let k = 0; k + 1 < rings.length; k++) for (let i = 0; i < loop.length; i++) {
      const j = (i + 1) % loop.length;
      out.push(...rings[k][i], ...rings[k][j], ...rings[k + 1][j], ...rings[k][i], ...rings[k + 1][j], ...rings[k + 1][i]);
    }
  });
  for (const [s, front] of [[sections[0], false], [sections.at(-1), true]]) {
    const rings = loops.map((_, l) => ring(l, l ? { ...s, inset: s.inset * 0.3 } : s)), all = rings.flat();
    for (const [a, b, c] of THREE.ShapeUtils.triangulateShape(rings[0].map(([x, y]) => new THREE.Vector2(x, y)), rings.slice(1).map((r) => r.map(([x, y]) => new THREE.Vector2(x, y))))) out.push(...all[a], ...(front ? all[b] : all[c]), ...(front ? all[c] : all[b]));
  }
  return crease(out);
}
/** 端を半径 e で丸めた押し出しの区切り */
function rounded(back, front, eBack, eFront) {
  const steps = Array.from({ length: 5 }, (_, i) => i / 4 * PI / 2);
  return [
    ...(eBack ? steps.map((a) => ({ z: (y) => back(y) + eBack * (1 - cos(a)), inset: eBack * (1 - sin(a)) })) : [{ z: back, inset: 0 }]),
    ...(eFront ? steps.map((a) => ({ z: (y) => front(y) - eFront * (1 - sin(a)), inset: eFront * (1 - cos(a)) })) : [{ z: front, inset: 0 }]),
  ];
}

/** 前を向いた板。zOf = 高さごとの z */
function sheet(x0, x1, y0, y1, zOf, ys = []) {
  const stops = [y0, ...ys.filter((y) => y > y0 + 0.01 && y < y1 - 0.01), y1];
  return grid(stops.map((y) => [[x0, y, zOf(y)], [x1, y, zOf(y)]]), false, 5);
}
/** 外の枠から奥の枠へ、内側に傾いた額縁。outer と inner = [幅の半分, 下, 上, z] */
const funnel = (outer, inner) => grid([outer, inner].map(([x, low, high, z]) => [[-x, low, z], [x, low, z], [x, high, z], [-x, high, z]]), true, 20);
/** 角を落とした箱。中心が原点 */
function brick(w, h, d, e = 1) {
  const line = frameLine(-w / 2, -h / 2, w / 2, h / 2, 0).filter((p, i, all) => i === 0 || hypot(p[0] - all[i - 1][0], p[1] - all[i - 1][1]) > 0.01);
  return loft(line, [], [{ z: () => -d / 2, inset: 0 }, { z: () => d / 2 - e, inset: 0 }, { z: () => d / 2, inset: e }]);
}
/** 断面 [[半径, 高さ], ...] を z の周りに回した形 */
const spin = (profile, segments = 32) => new THREE.LatheGeometry(profile.map(([r, z]) => new THREE.Vector2(max(r, 0.0001), z)), segments).rotateX(PI / 2);
/** 溝のある回転体。profile = [[半径, 高さ, 溝の深さ], ...] 下から上へ。soft が大きいほど、溝が細く山が広い */
function fluted(profile, teeth, soft = 1, each = 4) {
  const n = teeth * each;
  return grid(profile.map(([r, z, deep]) => Array.from({ length: n }, (_, i) => {
    const a = i / n * 2 * PI, k = r - deep * (0.5 + 0.5 * cos(a * teeth)) ** soft;
    return [k * cos(a), k * sin(a), z];
  })), true, 32);
}
/** 点をつなぐ丸い棒 */
function cord(points, r, closed = false, segments = 8) {
  const n = points.length;
  return grid([...points, ...(closed ? [points[0]] : [])].map((_, i) => {
    const p = V(...points[i % n]), a = V(...points[closed ? (i - 1 + n) % n : max(0, i - 1)]), b = V(...points[closed ? (i + 1) % n : min(n - 1, i + 1)]);
    const way = b.sub(a).normalize(), side = abs(way.z) > 0.9 ? V(1, 0, 0) : V(0, 0, 1), u = side.clone().addScaledVector(way, -side.dot(way)).normalize(), v = way.clone().cross(u);
    return Array.from({ length: segments }, (_, k) => { const t = k / segments * 2 * PI; return p.clone().addScaledVector(u, r * cos(t)).addScaledVector(v, r * sin(t)).toArray(); });
  }), true, 60);
}
/** 取っ手の帯。x に長く y に膨らむ */
function strap(long, lift, wide, thick, power = 1) {
  const rows = [];
  for (let i = 0; i <= 24; i++) {
    const t = i / 24, x = (t - 0.5) * long, h = (y) => lift * sin(PI * y) ** power, slope = (h(min(1, t + 0.01)) - h(max(0, t - 0.01))) / (long * (min(1, t + 0.01) - max(0, t - 0.01)));
    const m = hypot(1, slope), [nx, ny] = [-slope / m, 1 / m], y = h(t);
    const e = thick * 0.35;
    rows.push([[-wide / 2, e], [-wide / 2 + e, thick], [wide / 2 - e, thick], [wide / 2, e], [wide / 2 - e, 0], [-wide / 2 + e, 0]].map(([z, up]) => [x + nx * up, y + ny * up, z]));
  }
  return grid(rows, true, 40);
}
/** 箱の角に付ける金具。原点が角の頂点で、+x +y +z が外。r = 箱の角の丸み */
function cornerCap(size, r, thick) {
  const n = 9, out = [], reach = r + thick;
  const point = (p) => { const q = p.map((v) => min(v, -r)), d = p.map((v, i) => v - q[i]), m = hypot(...d) || 1; return q.map((v, i) => v + d[i] / m * reach); };
  for (const [a, b, c] of [[0, 1, 2], [1, 2, 0], [2, 0, 1]]) for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    const spot = (u, v) => { const p = []; const step = (t) => (t < 3 ? -size + (size - r) * t / 3 : -r + r * (t - 3) / 6); p[a] = step(u); p[b] = step(v); p[c] = 0; return point(p); };
    // 3つの端がつながる角（外の頂点）から遠い隅は、斜めに落とす
    if (i + j < 1) continue;
    const [p, q, s, t] = [spot(i, j), spot(i + 1, j), spot(i + 1, j + 1), spot(i, j + 1)];
    if (i + j === 1 && i === 0) out.push(...q, ...s, ...t); else if (i + j === 1) out.push(...q, ...s, ...t);
    else out.push(...p, ...q, ...s, ...p, ...s, ...t);
  }
  return crease(out, 50);
}
/** 裏返した形（面の向きも直す） */
function mirrored(geo, ...signs) {
  const g = geo.clone(), odd = signs.filter((s) => s < 0).length % 2;
  for (const name of ['position', 'normal']) {
    const { array } = g.attributes[name];
    for (let i = 0; i < array.length; i++) array[i] *= signs[i % 3];
    if (odd) for (let i = 0; i < array.length; i += 9) for (let k = 0; k < 3; k++) [array[i + 3 + k], array[i + 6 + k]] = [array[i + 6 + k], array[i + 3 + k]];
  }
  return g;
}
const hexNut = (across, tall) => spin([[across * 0.3, tall], [across * 0.5, tall], [across * 0.577, tall * 0.8], [across * 0.577, 0]].reverse(), 6).toNonIndexed();

/* ----- 絵（印字・布・革） ----- */
const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
function texture(c, { color = true, tile = null } = {}) {
  const t = new THREE.CanvasTexture(c);
  if (color) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  if (tile) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(1 / tile[0], 1 / tile[1]); }
  return t;
}
/** 毎回同じ乱数 */
const dice = (seed) => () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };

/** 革のしわ。点の間の境目を溝にする（端がつながる） */
function leather(count, stretch = 1) {
  const n = 256, c = canvas(n, n), g = c.getContext('2d'), image = g.createImageData(n, n), next = dice(count), dots = Array.from({ length: count }, () => [next() * n, next() * n, next()]);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    let one = 1e9, two = 1e9, tone = 0;
    for (const [px, py, t] of dots) {
      const dx = abs(x - px), dy = abs(y - py), d = hypot(min(dx, n - dx), min(dy, n - dy) * stretch);
      if (d < one) { two = one; one = d; tone = t; } else if (d < two) two = d;
    }
    const v = 70 + 150 * min(1, (two - one) / (n / Math.sqrt(count)) * 2.2) ** 0.6 + 30 * tone, i = (y * n + x) * 4;
    image.data[i] = image.data[i + 1] = image.data[i + 2] = v; image.data[i + 3] = 255;
  }
  g.putImageData(image, 0, 0);
  return c;
}
/** 織り目の絵を1模様ぶん描く。px = 1mm あたりの点 */
function cloth([w, h], px, draw) {
  const c = canvas(Math.round(w * px), Math.round(h * px)), g = c.getContext('2d');
  g.scale(c.width / w, c.height / h);
  draw(g, w, h);
  return texture(c, { tile: [w, h] });
}
const threads = (g, w, h, colors, step, next = dice(7)) => { for (let y = 0; y < h; y += step) { g.fillStyle = colors[floor(next() * colors.length)]; g.fillRect(0, y, w, step * 0.8); } };

/* 布と革。写真の近くの物（パネルの高さ、ノブの間隔）を物差しに、模様の大きさを読んだ */
const CLOTH = {
  // 黒い短い線が段ごとに並ぶ銀の布。段の間隔 5.6mm
  fender: () => cloth([24, 11.2], 12, (g, w, h) => {
    g.fillStyle = '#77746e'; g.fillRect(0, 0, w, h);
    threads(g, w, h, ['#8f8c85', '#a19e96', '#7f7c76', '#b4b1a8'], 0.42);
    for (let r = 0; r < 2; r++) for (let i = 0; i < 2; i++) {
      const x = i * 12, y = r * 5.6 + 1.6;
      g.fillStyle = '#23211f'; g.fillRect(x + 0.9, y, 10.4, 2.1);
      g.fillStyle = '#6d6a64'; for (let k = 0; k < 12; k++) g.fillRect(x + 1.3 + k * 0.85, y, 0.24, 2.1);
      g.fillStyle = '#5b5750'; g.fillRect(x, y - 1.6, 0.35, 5.6);
    }
  }),
  marshall: () => cloth([6, 6], 24, (g, w, h) => {
    g.fillStyle = '#0c0c0d'; g.fillRect(0, 0, w, h);
    for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) {
      const flat = (x + y) % 2; g.fillStyle = flat ? '#2b2b2d' : '#1b1b1d';
      for (let k = 0; k < 3; k++) flat ? g.fillRect(x * 1.5 + 0.08, y * 1.5 + 0.12 + k * 0.46, 1.34, 0.34) : g.fillRect(x * 1.5 + 0.12 + k * 0.46, y * 1.5 + 0.08, 0.34, 1.34);
    }
  }),
  dsl: () => CLOTH.marshall(),
  // 茶の布に、薄茶の線のひし形。線の中に赤と緑の糸
  vox: () => cloth([44, 58], 10, (g, w, h) => {
    g.fillStyle = '#1d1310'; g.fillRect(0, 0, w, h);
    threads(g, w, h, ['#241814', '#1b110e', '#2b1d18'], 0.5);
    const cross = (width, color, dash = []) => { g.lineWidth = width; g.strokeStyle = color; g.setLineDash(dash); g.beginPath(); for (const s of [-1, 0, 1]) { g.moveTo(s * w - w, -h); g.lineTo(s * w + 2 * w, 2 * h); g.moveTo(s * w - w, 2 * h); g.lineTo(s * w + 2 * w, -h); } g.stroke(); };
    cross(1.7, '#6e5a45'); cross(0.9, '#b39a78', [1.2, 0.8]); cross(0.55, '#7c2f28', [1.4, 5.6]); cross(0.55, '#3f6a4a', [0.01, 3.4, 1.4, 2.2]);
  }),
  // 細い2本組みの生成りの線の格子。間隔 5.1mm
  jc: () => cloth([10.2, 10.2], 24, (g, w, h) => {
    g.fillStyle = '#1a1917'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 24; i++) { g.fillStyle = i % 2 ? '#24221f' : '#151412'; g.fillRect(0, i * h / 24, w, h / 48); g.fillRect(i * w / 24, 0, w / 48, h); }
    g.fillStyle = '#b9b39d';
    for (const p of [1, 6.1]) { g.fillRect(p, 0, 0.42, h); g.fillRect(0, p, w, 0.42); }
  }),
  // 黒い布。横の段に、明るい糸の点が細かく並ぶ（黒い SVT-810E 2台の写真）
  svt: () => cloth([6, 12], 24, (g, w, h) => {
    g.fillStyle = '#101114'; g.fillRect(0, 0, w, h);
    for (let r = 0; r < 2; r++) for (let i = 0; i < 4; i++) {
      const x = i * 1.5 + r * 0.75, y = r * 6;
      g.fillStyle = '#1f2126'; g.fillRect(x + 0.1, y + 0.7, 1.2, 3.6);
      g.fillStyle = '#2c2f36'; g.fillRect(x + 0.35, y + 2.6, 0.5, 1.5);
      g.fillStyle = '#6c7078'; g.fillRect(x + 0.45, y + 1, 0.3, 1);
    }
    g.fillStyle = '#33363d'; for (const y of [5, 11]) g.fillRect(0, y, w, 0.3);
  }),
  // 薄茶の太い糸の平織り
  orange: () => cloth([10, 10], 20, (g, w, h) => {
    g.fillStyle = '#3f2c18'; g.fillRect(0, 0, w, h);
    const next = dice(17), tones = ['#a5875a', '#b3966a', '#977a4f', '#bca377'];
    for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) {
      const flat = (x + y) % 2;
      for (let k = 0; k < 3; k++) { g.fillStyle = tones[floor(next() * 4)]; flat ? g.fillRect(x * 2.5, y * 2.5 + 0.3 + k * 0.68, 2.5, 0.52) : g.fillRect(x * 2.5 + 0.3 + k * 0.68, y * 2.5, 0.52, 2.5); }
    }
  }),
  hartke: () => CLOTH.marshall(),
  // 赤茶の布に、金の混ざった横の筋
  bassman: () => cloth([10, 9], 20, (g, w, h) => {
    g.fillStyle = '#23130f'; g.fillRect(0, 0, w, h);
    for (let r = 0; r < 2; r++) for (let i = -1; i < 3; i++) {
      const x = i * 5 + r * 2.5, y = r * 4.5;
      g.fillStyle = '#4b2c22'; g.fillRect(x + 0.2, y + 0.5, 4.6, 2.4);
      g.fillStyle = '#6a4331'; g.fillRect(x + 0.4, y + 0.9, 4.2, 0.7);
      g.fillStyle = '#a78659'; g.fillRect(x + 0.7, y + 1.7, 3.2, 0.28);
    }
  }),
};
/** 斜めの綾織りのツイード */
const tweed = () => cloth([6, 6], 24, (g, w, h) => {
  g.fillStyle = '#bd9a58'; g.fillRect(0, 0, w, h);
  g.lineWidth = 0.75; g.strokeStyle = '#7e5722'; g.beginPath();
  for (let i = -4; i < 8; i++) { g.moveTo(i * 2, h); g.lineTo(i * 2 + 6, 0); } g.stroke();
  g.fillStyle = 'rgba(226, 192, 118, .4)'; for (let y = 0; y < 12; y++) g.fillRect(0, y * 0.5, w, 0.2);
});
/** 縦と横の短い糸が交わる、細かい布目（AC30 の表皮） */
function basket() {
  const n = 256, c = canvas(n, n), g = c.getContext('2d'), next = dice(31);
  g.fillStyle = '#808080'; g.fillRect(0, 0, n, n);
  for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) {
    const v = 90 + floor(next() * 150); g.fillStyle = `rgb(${v},${v},${v})`;
    if ((x + y) % 2) g.fillRect(x * 8, y * 8 + 1, 9 + next() * 5, 5); else g.fillRect(x * 8 + 1, y * 8, 5, 9 + next() * 5);
  }
  return c;
}

/** パネルに描く道具。長さは mm、原点は左下、y は上 */
const DENSE = 5;
function pen(g, h) {
  const font = (weight, tall, italic, family) => `${italic ? 'italic ' : ''}${weight} ${tall / 0.72}px ${family || '"Helvetica Neue", Arial, "Liberation Sans", sans-serif'}`;
  const p = {
    g,
    fill(color, x, y, w, t, r = 0) { g.fillStyle = color; g.beginPath(); g.roundRect(x, h - y - t, w, t, r); g.fill(); },
    frame(color, x, y, w, t, r, line) { g.strokeStyle = color; g.lineWidth = line; g.beginPath(); g.roundRect(x, h - y - t, w, t, r); g.stroke(); },
    line(color, width, ...points) { g.strokeStyle = color; g.lineWidth = width; g.beginPath(); points.forEach(([x, y], i) => (i ? g.lineTo(x, h - y) : g.moveTo(x, h - y))); g.stroke(); },
    /** tall = 大文字の高さ、y = 文字の下の端 */
    text(words, x, y, tall, color, { weight = 600, italic = false, align = 'center', wide = 1, gap = 0, family = '' } = {}) {
      g.save(); g.translate(x, h - y); g.scale(wide, 1); g.fillStyle = color; g.font = font(weight, tall, italic, family); g.textAlign = align; g.letterSpacing = `${gap}px`; g.fillText(words, 0, 0); g.restore();
    },
    width(words, tall, { weight = 600, wide = 1, gap = 0 } = {}) { g.font = font(weight, tall, false, ''); g.letterSpacing = `${gap}px`; return (g.measureText(words).width || 0) * wide; },
    /** 角度 deg（真上が 0、右回り）、半径 r の所 */
    around: (x, y, r, deg) => [x + r * sin(deg * RAD), y + r * cos(deg * RAD)],
    /** SVG の線の書き方（y は下）で描く。原点は (x, y) */
    path(d, x, y, { fill = null, stroke = null, width = 0.7, size = 1 }) { g.save(); g.translate(x, h - y); g.scale(size, size); const shape = new Path2D(d); if (fill) { g.fillStyle = fill; g.fill(shape); } if (stroke) { g.strokeStyle = stroke; g.lineWidth = width; g.lineJoin = g.lineCap = 'round'; g.stroke(shape); } g.restore(); },
    /** 真上から右回りに from〜to 度の弧 */
    arc(color, width, x, y, r, from, to) { g.strokeStyle = color; g.lineWidth = width; g.lineCap = 'butt'; g.beginPath(); g.arc(x, h - y, r, (from - 90) * RAD, (to - 90) * RAD); g.stroke(); },
    ticks(color, x, y, from, to, degs, width) { for (const d of degs) p.line(color, width, p.around(x, y, from, d), p.around(x, y, to, d)); },
  };
  return p;
}

/* ----- 材質 ----- */
const LOOK = {
  black: { color: '#0d0d0e', roughness: 0.32 }, // つやのある樹脂
  matte: { color: '#101011', roughness: 0.75 },
  hole: { color: '#020202', roughness: 1 },
  chrome: { color: '#d4d6da', roughness: 0.16, metalness: 1 },
  steel: { color: '#b4b6b9', roughness: 0.38, metalness: 0.95 },
  brass: { color: '#c9a04e', roughness: 0.34, metalness: 0.9 },
  bronze: { color: '#6e655c', roughness: 0.42, metalness: 0.85 },
  white: { color: '#e6e1d2', roughness: 0.5 },
  grey: { color: '#4b4e52', roughness: 0.55 },
  brown: { color: '#3b2018', roughness: 0.5 },
  wood: { color: '#a5814f', roughness: 0.85 },
  red: { color: '#5c0709', roughness: 0.12, emissive: '#a80d0b', emissiveIntensity: 0.22 },
  maroon: { color: '#5a1c14', roughness: 0.35 },
  paint: { color: '#121214', roughness: 0.38, metalness: 0.2 }, // 黒く塗った鉄の箱
  rib: { color: '#77736b', roughness: 0.6 },
  rocker: { color: '#6d0d0b', roughness: 0.25, emissive: '#b01810', emissiveIntensity: 0.16 },
  cone: { color: '#8d897c', roughness: 0.9, transparent: true, opacity: 0.07, depthWrite: false },
  dome: { color: '#cbc7b8', roughness: 0.6, transparent: true, opacity: 0.16, depthWrite: false },
};

/** 削り出しのアルミの面。見る角度で光る筋が、中心から放射状に出る */
function spunArt(line) {
  const n = 256, c = canvas(n, n), g = c.getContext('2d'), next = dice(5);
  g.fillStyle = '#b9bbbe'; g.fillRect(0, 0, n, n);
  for (let i = 0; i < 180; i++) {
    const a = i / 180 * 2 * PI, v = floor(178 + 46 * cos(a * 2 + 0.7) + 18 * cos(a * 6) + 14 * (next() - 0.5));
    g.fillStyle = `rgb(${v},${v},${v + 2})`; g.beginPath(); g.moveTo(n / 2, n / 2); g.arc(n / 2, n / 2, n * 0.75, a, a + 0.045); g.fill();
  }
  if (line) { g.fillStyle = '#0c0c0d'; g.fillRect(n / 2 - n * 0.032, 0, n * 0.064, n * line); }
  return c;
}
/** Twin のノブのスカート。1〜10 が左回りに 33°ずつ並び、ノブと一緒に回る */
function dialArt() {
  const n = 512, c = canvas(n, n), g = c.getContext('2d');
  g.fillStyle = '#0c0c0d'; g.fillRect(0, 0, n, n);
  g.translate(n / 2, n / 2); g.scale(n / 29, n / 29);
  g.fillStyle = '#e9e8e2'; g.font = '700 4.1px "Helvetica Neue", Arial, "Liberation Sans", sans-serif'; g.textAlign = 'center';
  for (let i = 1; i <= 10; i++) { g.save(); g.rotate(-(i - 1) * DIAL_STEP * RAD); g.fillText(String(i), 0, -10.1); g.restore(); }
  return c;
}
const DIAL_STEP = 33;
/** 六角の穴の並ぶ鉄の網。穴の間隔 7mm */
const meshArt = () => cloth([7, 12.12], 14, (g, w, h) => {
  g.fillStyle = '#ffffff'; g.fillRect(0, 0, w, h); g.globalCompositeOperation = 'destination-out';
  for (const [x, y] of [[3.5, 3.03], [0, 9.09], [7, 9.09]]) { g.beginPath(); for (let i = 0; i < 6; i++) g.lineTo(x + 3.35 * sin(i * PI / 3), y + 3.35 * cos(i * PI / 3)); g.fill(); }
});
/* ----- ノブ。原点がパネルの面、+z が手前。真上（+y）を指す向きで作る ----- */
const topUv = (geo, r) => { const { position, uv } = geo.attributes; for (let i = 0; i < position.count; i++) uv.setXY(i, position.getX(i) / r / 2 + 0.5, position.getY(i) / r / 2 + 0.5); return geo; };
const cap = (r, z, dome = 0.4) => topUv(spin([[r, z - 0.8], [r, z], [r - 0.35, z + 0.3], [r * 0.5, z + 0.3 + dome * 0.75], [0, z + 0.3 + dome]]), r);

/** 後ろが四角く、先が細くとがった「チキンヘッド」。line = 先の白い線 */
function chicken(line) {
  const stops = [[-12.5, 4.1, 3, 14.4], [-12, 4.4, 2.6, 14.9], [-5, 4.3, 2, 16.2], [0, 4.1, 2, 16.4], [5, 3.6, 2.4, 15.6], [9, 2.8, 3, 13.6], [12.5, 1.9, 3.6, 11], [15.5, 1, 4.4, 8], [16.6, 0.5, 4.9, 6.6]]; // [先への位置, 幅の半分, 下, 上]
  const body = stops.map(([y, w, low, high]) => [[-w, y, low], [-w * 0.86, y, high - 0.8], [-w * 0.6, y, high], [w * 0.6, y, high], [w * 0.86, y, high - 0.8], [w, y, low]]);
  const close = (row) => row.map(() => row.reduce((s, p) => s.map((v, i) => v + p[i] / row.length), [0, 0, 0]));
  const mark = stops.slice(4).map(([y, w, , high]) => [[-min(0.55, w * 0.55), y, high + 0.12], [min(0.55, w * 0.55), y, high + 0.12]]);
  return [
    ['black', spin([[9.4, 0.3], [9.5, 1.2], [9.2, 3.4], [8, 6.2], [6, 8.4], [3.5, 9.6], [0, 10]])],
    ['black', grid([close(body[0]), ...body, close(body.at(-1))], true, 38)],
    ...(line ? [['white', grid(mark)]] : []),
  ];
}
const KNOBS = {
  // 黒い数字入りのスカート + 溝のあるつまみ + 金属のふた。真上の数字を読む
  dial: { from: 0, sweep: DIAL_STEP * 9, parts: () => [
    ['dial', topUv(spin([[14.5, 0.8], [14.5, 1.6], [14.1, 2], [9, 3.8], [8, 3.9]], 48), 14.5)],
    ['black', fluted([[8.7, 3.4, 0.9], [7.9, 13.6, 0.9], [7.3, 14.4, 0.5], [6.2, 14.6, 0]], 30)],
    ['cap', cap(6.4, 15, 0.9)],
  ] },
  // 細かい溝の黒い胴 + アルミのふた + 黒い線
  ribbed: { from: 150, sweep: 300, parts: () => [
    ['black', fluted([[10, 0.4, 0.7], [9.3, 14.2, 0.7], [8.7, 15.2, 0.2]], 36)],
    ['line', cap(8.6, 15.6)],
  ] },
  // 太い山が並ぶ胴。下は広いスカート
  lobed: { from: 150, sweep: 300, parts: () => [
    ['black', spin([[12.6, 0.4], [12.6, 1.6], [11.6, 3.2], [9.6, 4.4]], 40)],
    ['black', fluted([[10.9, 3.2, 2], [9.6, 14, 1.9], [8.8, 15, 1], [7.7, 15.3, 0]], 14, 1.6, 6)],
    ['line', cap(7.8, 15.7)],
  ] },
  knurled: { from: 135, sweep: 270, parts: () => [
    ['black', fluted([[11.6, 0.4, 0.5], [11.2, 16.2, 0.5], [10.6, 17.2, 0.1]], 44)],
    ['line', cap(9.7, 17.6)],
  ] },
  // 広い皿に白い点。溝に薄い色の入った胴と、黒い平らなふた
  dish: { from: 150, sweep: 300, parts: () => [
    ['black', spin([[17, 0.5], [17, 1.4], [15.6, 2.6], [11, 4.4]], 48)], ['white', new THREE.CircleGeometry(0.85, 14).applyMatrix4(at(0, 14.6, 3.15).multiply(turned('X', -0.38)))],
    ['black', fluted([[11.6, 4, 1.1], [11.9, 17.4, 1.1]], 32)], ['rib', spin([[10.9, 4.2], [11.2, 17]], 48)],
    ['black', spin([[12.4, 17], [12.8, 18], [12.6, 20.4], [11.6, 20.9], [11.2, 20.2], [0, 20.2]], 48)],
  ] },
  six: { from: 75, sweep: 150, parts: () => KNOBS.dish.parts() }, // 30度ごとに6段
  button: { from: 150, sweep: 300, parts: () => [
    ['black', fluted([[8.3, 0.5, 0.7], [7.6, 11, 0.7], [7, 12, 0.2], [0.01, 12, 0]], 22)], ['white', new THREE.CircleGeometry(0.6, 12).translate(0, 5.4, 12.1)],
  ] },
  // 先が細い溝の胴と、白いふた。白い線が指す
  slim: { from: 150, sweep: 300, parts: () => [
    ['black', fluted([[7.7, 0.6, 0.45], [7.5, 3, 0.45], [5.9, 7.5, 0.4], [5.7, 17, 0.35]], 18)], ['white', spin([[5.6, 16.6], [5.6, 18.2], [5, 18.7], [0, 18.8]], 32)],
    ['white', brick(0.9, 0.5, 9.4, 0.1).translate(0, 5.9, 12)], ['black', brick(0.8, 5, 0.2, 0.05).translate(0, 2.9, 18.85)],
  ] },
  chicken: { from: 150, sweep: 300, parts: () => chicken(true) },
};

/* ----- パネルの上の、回らない部品。[材質, 形] を返す ----- */
const FITTING = {
  jack: (nut = 'steel', across = 14) => [
    [nut, spin([[across * 0.56, 0], [across * 0.56, 0.8], [5, 0.9]].map(([r, z]) => [r, z]))], [nut, hexNut(across * 0.9, 2.6)],
    [nut === 'white' ? 'black' : nut, spin([[5, 2], [5, 3.6], [3.6, 3.7], [3.3, 3.2]])], ['hole', spin([[3.4, 3.25], [0, 3.25]])],
  ],
  toggle: (tip = 'chrome', lean = 0.38, sideways = false, nut = 'steel') => {
    const lever = spin([[1.5, 3], [1.7, 9], [2.6, 17], [2.7, 19], [1.6, 20.6], [0, 21]], 16), lean4 = turned(sideways ? 'Y' : 'X', lean);
    return [[nut, hexNut(12, 3)], ['chrome', spin([[4.4, 2.6], [4.2, 5.4], [3, 6], [0, 6]], 20)], [tip, lever.applyMatrix4(lean4)]];
  },
  lamp: (r = 5, ring = 'chrome') => [[ring, spin([[r * 1.6, 0], [r * 1.6, 1.4], [r * 1.35, 3], [r, 3.4]], 28)], ['red', spin([[r, 2.4], [r * 0.95, 4.4], [r * 0.6, 6.2], [0, 6.9]], 10).toNonIndexed()]],
  dot: (r, color = 'red') => [[color, spin([[r, 0.2], [r * 0.9, 1.6], [r * 0.5, 2.6], [0, 2.9]], 18)]],
  screw: (r = 2.4) => [['steel', spin([[r, 0], [r * 0.9, 0.8], [0, 1.3]], 14)], ['hole', brick(r * 1.3, 0.5, 0.2, 0.05).translate(0, 0, 1.2)]],
  button: () => [['black', spin([[3.6, 0], [3.6, 3.6], [3.2, 4.2], [0, 4.5]], 20)]],
  slide: () => [['matte', brick(6.4, 13, 0.6, 0.1).translate(0, 0, 0.3)], ['black', brick(5.6, 6, 5, 0.6).translate(0, 3, 2.5)]],
  rocker: (color) => [['matte', brick(21, 26, 2.4, 0.8).translate(0, 0, 1.2)], [color, brick(16.5, 11, 3.4, 0.8).applyMatrix4(turned('X', 0.17)).translate(0, 5.3, 2.6)], [color, brick(16.5, 11, 3.4, 0.8).applyMatrix4(turned('X', -0.05)).translate(0, -5.3, 2)]],
  fuse: () => [['black', spin([[8.5, 0], [8.5, 2], [7.4, 2.6]], 24)], ['black', fluted([[7, 2, 0.6], [6.4, 10, 0.6], [5.4, 11, 0], [0.01, 11, 0]], 20)], ['matte', brick(8, 1.2, 0.3, 0.05).translate(0, 0, 11.1)]],
  selector: () => [['black', spin([[14, 0], [14, 1.6], [12.6, 2.4], [11.6, 9], [10.4, 10.4], [0, 10.6]], 36)], ['chrome', spin([[2.4, 10.4], [2.2, 11.2], [0, 11.4]], 14)]],
  // 上下に動く、白い四角のつまみ
  fader: () => [['white', brick(5.4, 7.6, 9, 0.7).translate(0, 0, 6.5)], ['black', brick(5.2, 0.7, 0.3, 0.05).translate(0, 0, 11)]],
  ivory: () => [['hole', brick(8.8, 12, 0.5, 0.1).translate(0, 0, 0.2)], ['white', brick(7.4, 10.4, 7, 0.7).translate(0, 0, 3.5)]],
  push: () => [['black', brick(17, 6.5, 5, 0.6).translate(0, 0, 2.5)], ['black', brick(5, 6.5, 6, 0.8).translate(4.6, 0, 6.5)]],
  lever: () => [['hole', brick(2.6, 21, 0.4, 0.1).translate(0, 0, 0.2)], ['black', brick(6.4, 4.6, 8, 0.8).translate(0, 0, 4)]],
  bat: () => [['hole', brick(4.4, 11, 0.4, 0.1).translate(0, 0, 0.2)], ['white', brick(3.6, 4.6, 6, 0.7).translate(0, -2.6, 3)]],
};

/** ヘアラインの入った真ちゅうの板 */
function brushed(p, w, h) {
  const next = dice(11);
  for (let i = 0; i < 420; i++) p.fill(`rgba(${next() > 0.5 ? '255,232,170' : '96,66,18'},${(0.04 + next() * 0.09).toFixed(3)})`, 0, next() * h, w, 0.12 + next() * 0.25);
}
/** マーシャルのヘッドと、上が傾いた 1960A。low = パネルの下の端の高さ、wide と tall = パネルの大きさ */
function marshallStack(b, { w, h, d, low, wide, tall, metal }) {
  const cab = { w: 770, h: 755, y0: 60, d: 365 }, front = [[0, 365], [350, 365], [755, 275]], face = along(front);
  const feet = 14, head = { w, h, d, y0: cab.y0 + cab.h + feet, z: 34 };
  // 下の箱
  b.shell({ w: cab.w, h: cab.h, y0: cab.y0, r: 16, side: 22, top: 22, bottom: 24, front, back: [[0, 0], [cab.h, 0]], edge: 14 });
  const deep = (y) => face(y) - 12;
  b.add('cloth', sheet(-363, 363, 24, 734, deep, [350]), at(0, cab.y0, 0), true);
  const ys = [36, 350, 721], side = (s) => ys.map((y) => [s * 351, y + cab.y0, deep(y) + 1]);
  b.add('white', cord([...side(1), ...side(-1).reverse()], 2.6, true));
  for (const s of [-1, 1]) {
    b.sideHandle(s * cab.w / 2, cab.y0 + 415, 150);
    // 上に載るヘッドの足の受け皿
    b.add('black', brick(74, 236, 2.6, 1), at(s * 290, cab.y0 + cab.h + 1, 142).multiply(turned('X', -PI / 2)));
  }
  b.corners({ ...cab, front: face, back: () => 0, r: 16, size: 48, metal: 'black' });
  b.board({ w: cab.w - 44, y0: cab.y0 + 22, y1: cab.y0 + cab.h - 22, z: 9 });
  b.casters({ x: cab.w / 2 - 70, z: [60, 300], tall: cab.y0 });
  // ヘッド
  const hz = (z) => z + head.z;
  b.shell({ ...head, r: 17, side: 24, top: 26, bottom: 20, front: [[0, hz(head.d)], [head.h, hz(head.d)]], back: [[0, hz(0)], [head.h, hz(0)]], edge: 14 });
  const z = hz(head.d - 13), y = head.y0;
  b.add('tolex', sheet(-w / 2 + 23, w / 2 - 23, 19, h - 24, () => z - 3), at(0, y, 0), true);
  b.add('cloth', sheet(-w / 2 + 36, w / 2 - 36, low + tall - 1, h - 38, () => z), at(0, y, 0), true);
  const edge = [[w / 2 - 50, low + tall - 5], [w / 2 - 41, low + tall + 1], [w / 2 - 36, low + tall + 12], [w / 2 - 36, h - 42], [w / 2 - 40, h - 37]]; // 布の上と横だけ。下の端はパネルの角へ曲がり込む
  b.add('white', cord([...edge, ...[...edge].reverse().map(([x, up]) => [-x, up])].map(([x, up]) => [x, up + y, z + 2]), 2.6));
  b.panelAt(at(-wide / 2, y + low, z + 1));
  for (const s of [-1, 1]) for (const zz of [42, 172]) b.add('matte', spin([[16, 0], [14, feet]], 20), at(s * 290, y - feet, hz(zz)).multiply(turned('X', -PI / 2)));
  b.corners({ ...head, front: () => hz(head.d), back: () => hz(0), r: 17, size: 42, metal: 'black' });
  b.strapHandle({ x: 0, y: y + head.h, z: hz(106), long: 230, lift: 20, wide: 27, metal, plate: [30, 32], strap: 'black' });
  b.board({ w: head.w - 46, y0: y + 20, y1: y + head.h - 26, z: hz(12) });
}

/* ----- 9機種 ----- */
/**
 * size = 箱 [幅, 高さ, 奥行き]、panel = { size, draw, knobs: [印字, x, y, スライダーの名前, チャンネル, ノブの種類], fit: [部品, x, y, ...引数] }。x と y はパネルの左下から mm。
 * jacks = { 入力の名前: [fit の中の何番目の jack か, チャンネル] }。先頭が、はじめに刺す所（音の計算の、もとの回路に当たる所）
 * スライダーの名前の無いノブは飾り。実物に無いつまみ（全体の音量など）は作らない
 */
const AMP = {
  /* 1963〜67年の黒いパネル（'65 の復刻も同じ）。音はビブラート側の回路 */
  fender: {
    panel: {
      size: [632, 51], knob: 'dial',
      jacks: { vibrato1: [2, 'vibrato'], vibrato2: [3, 'vibrato'], normal1: [0, 'normal'], normal2: [1, 'normal'] },
      knobs: [['VOLUME', 91.3, 27, 'gain', 'normal'], ['TREBLE', 124, 27, 'treble', 'normal'], ['MIDDLE', 156.5, 27, 'mid', 'normal'], ['BASS', 189, 27, 'bass', 'normal'],
        ['VOLUME', 295, 27, 'gain', 'vibrato'], ['TREBLE', 327.5, 27, 'treble', 'vibrato'], ['MIDDLE', 360, 27, 'mid', 'vibrato'], ['BASS', 392.3, 27, 'bass', 'vibrato'], ['REVERB', 424.5, 27, 'reverb'], ['SPEED', 456.8, 27, 'speed'], ['INTENSITY', 489, 27, 'depth']],
      fit: [['jack', 22.3, 29], ['jack', 45.4, 29], ['jack', 227.6, 29], ['jack', 250, 29], ['slide', 65.3, 27], ['slide', 269.7, 27],
        ...[65.3, 269.7].flatMap((x) => [['screw', x, 46.4], ['screw', x, 10.5]]), ['lamp', 607, 32, 6]],
      draw(p, w, h, knobs) {
        const ink = '#efeee8', black = '#0b0b0c';
        p.fill(ink, 0, 0, w, h); // 白い地に黒を塗り、残った所が白い線になる
        const cells = (from, to, xs) => {
          p.fill(black, from, 1.6, to - from, h - 12);
          const stops = [from, ...xs, to];
          for (let i = 0; i + 1 < stops.length; i++) { const a = stops[i] + (i ? 0.45 : 0), b = stops[i + 1] - (i + 2 < stops.length ? 0.45 : 0); p.fill(black, a, h - 22, b - a, 20.4, 5); if (!i) p.fill(black, a, h - 12, 8, 10.4); if (i + 2 === stops.length) p.fill(black, b - 8, h - 12, 8, 10.4); }
        };
        cells(1.8, 208.2, knobs.slice(0, 4).map((k) => k[1])); cells(209.4, w - 1.8, knobs.slice(4).map((k) => k[1]));
        for (const [x, words] of [[22.3, '1'], [45.4, '2'], [227.6, '1'], [250, '2']]) p.text(words, x, 41.6, 4.2, ink, { weight: 700 });
        p.text('NORMAL', 34, 10, 4.6, ink, { weight: 700 }); p.text('VIBRATO', 239, 10, 4.6, ink, { weight: 700 });
        for (const x of [65.3, 269.7]) { p.text('BRIGHT', x, 38.6, 3, ink, { weight: 700 }); p.frame(ink, x - 4.2, 19.6, 8.4, 15, 0.4, 1); }
        for (const [words, x] of knobs) p.text(words, x, 4.6, 3.3, ink, { weight: 700 });
        p.text('DESIGN & CIRCUITS', 607, 9.4, 1.9, ink, { weight: 700, wide: 0.9 }); p.text('PATENTED  42-1', 607, 6, 1.9, ink, { weight: 700, wide: 0.9 });
      },
    },
    build(b) {
      const [w, h, d] = [673, 495, 267], knee = h - 74, front = [[0, d], [knee, d], [h, d - 25]], face = along(front), y0 = 10;
      b.shell({ w, h, y0, r: 13, side: 20, top: 20, bottom: 23, front, back: [[0, 0], [h, 0]], edge: 11 });
      const deep = (y) => face(y) - 9, tilt = Math.atan2(25, 74);
      b.add('cloth', sheet(-w / 2 + 19, w / 2 - 19, 22, knee + 1, deep, []), at(0, y0, 0), true);
      b.add('matte', sheet(-w / 2 + 19, w / 2 - 19, knee, h - 15, (y) => deep(y) - 1), at(0, y0, 0));
      b.panelAt(at(-316, y0 + knee + 2, deep(knee) - 0.4).multiply(turned('X', -tilt)));
      b.strapHandle({ x: 0, y: y0 + h, z: d / 2 - 12, long: 215, lift: 34, wide: 24, metal: 'chrome', plate: [44, 30] });
      for (const s of [-1, 1]) {
        b.add('chrome', brick(20, 118, 2.4, 1), at(s * (w / 2 - 42), y0 + h + 1.2, d / 2 - 8).multiply(turned('X', -PI / 2)));
        for (const z of [48, -48]) b.put(FITTING.screw(3.4), at(s * (w / 2 - 42), y0 + h + 2.4, d / 2 - 8 + z).multiply(turned('X', -PI / 2)));
        // 前に傾けて立てる脚
        const leg = at(s * (w / 2 + 2.6), y0 + 232, 95).multiply(turned('X', 0.08)).multiply(turned('Y', s * PI / 2));
        b.add('chrome', brick(22, 330, 3, 1), leg.clone().multiply(at(0, -40, 0))); b.put(FITTING.screw(8), leg.clone().multiply(at(0, 100, 1.5)));
      }
      b.corners({ w, h, y0, front: face, back: () => 0, r: 13, size: 30, metal: 'chrome', which: ['bottom'] });
      b.backBoards({ w, h, y0, side: 20, z: 12, boards: [[23, 150], [370, h - 20]], speakers: { y: 235, xs: [-150, 150], r: 150, z: d - 24 } });
      b.casters({ w, z: [40, d - 40], x: w / 2 - 60, tall: 10, foot: true });
    },
  },
  /* 1981年ごろの 2203（100W、入力が縦並び。音の回路と同じ年式）と、上が傾いた 1960A */
  marshall: {
    panel: {
      size: [642, 50], knob: 'ribbed', art: 'brass',
      jacks: { high: [0], low: [1] },
      knobs: [['PRESENCE', 251, 25, 'presence'], ['BASS', 294, 25, 'bass'], ['MIDDLE', 337, 25, 'mid'], ['TREBLE', 380, 25, 'treble'], ['MASTER', 424, 25, 'master'], ['PRE-AMP', 469, 25, 'gain']],
      fit: [['rocker', 40, 25, 'rocker'], ['rocker', 77, 25, 'black'], ['jack', 492, 36, 'black', 15], ['jack', 492, 15, 'black', 15]],
      draw(p, w, h, knobs) {
        const ink = '#17130c';
        brushed(p, w, h);
        for (const [x, words] of [[40, 'POWER'], [77, 'STANDBY']]) { p.text('0', x, 41.6, 2.4, ink); p.text('1', x, 5.6, 2.4, ink); p.text(words, x, 1.6, 2.2, ink); }
        p.text('JCM 800', 125, 25.5, 12, ink, { italic: true, align: 'left', weight: 500, wide: 0.86 }); p.text('LEAD SERIES', 129, 12.6, 7.6, ink, { italic: true, align: 'left', weight: 500, wide: 0.86 });
        for (const [words, x, y] of knobs) {
          p.text(words, x, 43.2, 2.7, ink, { wide: 0.92 });
          p.ticks(ink, x, y, 12, 14, [-120, -60, 0, 60, 120], 0.45);
          for (let n = 0; n <= 10; n += 2) { const [tx, ty] = p.around(x, y, n % 10 ? 14.4 : 15.2, -150 + n * 30); p.text(String(n), tx + (n === 10 ? 1 : 0), ty - 1.25, 2.5, ink); }
        }
        for (const x of [424, 469]) p.text('VOLUME', x, 3.6, 2.6, ink, { wide: 0.92 });
        p.line(ink, 0.4, [251, 11.4], [251, 7.4], [380, 7.4], [380, 11.4]); for (const x of [294, 337]) p.line(ink, 0.4, [x, 11.4], [x, 7.4]);
        for (const [words, y] of [['HIGH', 34.8], ['SENSITIVITY', 24.3], ['LOW', 13.8]]) p.text(words, 503.5, y, 2.5, ink, { align: 'left', wide: 0.92 });
      },
    },
    build: (b) => marshallStack(b, { w: 740, h: 268, d: 212, low: 23, wide: 642, tall: 50, metal: 'brass' }),
  },
  /* 1997〜2007年の JCM2000 DSL100。チャンネルごとに GAIN と VOLUME があり、setMode で選んだほうが gain と master になる */
  dsl: {
    panel: {
      size: [644, 64], knob: 'ribbed', art: 'brass',
      jacks: { input: [0] },
      knobs: [['PRESENCE', 228, 32.5, 'presence'], ['TREBLE', 258.3, 32.5, 'treble'], ['MIDDLE', 288.6, 32.5, 'mid'], ['BASS', 319, 32.5, 'bass'], ['CHANNEL B', 355.5, 32.5], ['CHANNEL A', 385.8, 32.5],
        ['VOLUME', 416.7, 32.5, 'master', 'ultra'], ['GAIN', 453.4, 32.5, 'gain', 'ultra'], ['VOLUME', 515.2, 32.5, 'master', 'classic'], ['GAIN', 551.9, 32.5, 'gain', 'classic']],
      // 音の出し方 → 使うチャンネルと、押し込むボタン
      modes: { lead1: ['ultra'], lead2: ['ultra', 'ultra'], clean: ['classic'], crunch: ['classic', 'classic'] },
      buttons: { ultra: [435, 37.5], classic: [533.5, 37.5] }, lights: { ultra: [471.4, 40, '#ff2a1c'], classic: [496.8, 40, '#22e07a'] },
      fit: [['rocker', 60.5, 31, 'rocker'], ['rocker', 91.5, 31, 'black'], ...[210, 337.3, 484.2].map((x) => ['button', x, 37.5]), ['jack', 583, 35, 'black', 17]],
      draw(p, w, h, knobs) {
        const ink = '#15120c', bold = { weight: 700, wide: 0.86 }, thin = { weight: 400, wide: 0.86 }, slant = { weight: 700, wide: 0.86, italic: true };
        brushed(p, w, h);
        for (const [x, words, side] of [[60.5, 'POWER', -1], [91.5, 'STANDBY', 1]]) { p.text(words, x, 11, 2.7, ink, slant); p.text('OFF', x + side * 15.5, 43.4, 1.8, ink, slant); p.text('ON', x + side * 15.5, 18, 1.8, ink, slant); }
        p.text('JCM 2000', 153, 29, 12, ink, { weight: 800, italic: true, wide: 0.76 }); p.text('DUAL SUPER LEAD', 152, 21.4, 4.6, ink, { weight: 700, italic: true, wide: 0.86 });
        for (const [words, x, y] of knobs) {
          p.text(words, x, 13.4, 2.6, ink, bold);
          p.ticks(ink, x, y, 11, 12.4, [-120, -60, 0, 60, 120], 0.35);
          for (let n = 0; n <= 10; n += 2) { const [tx, ty] = p.around(x, y, n % 10 ? 13 : 13.6, -150 + n * 30); p.text(String(n), tx + (n === 10 ? 1 : 0), ty - 1.1, 2.2, ink, { weight: 500, wide: 0.9 }); }
        }
        // つまみのまとまりを結ぶ細い線
        const top = 51.6, tie = (from, to, low, stems) => { p.line(ink, 0.3, [from, low], [from, top - 1.5], [from + 1.5, top], [to - 1.5, top], [to, top - 1.5], [to, low]); for (const x of stems) p.line(ink, 0.3, [x, top], [x, 47]); };
        tie(210, 337.3, 41, [228, 258.3, 288.6, 319]); tie(355.5, 385.8, 47, []); tie(416.7, 471.4, 42, [435, 453.4]); tie(496.8, 551.9, 42, [515.2, 533.5]);
        p.line(ink, 0.3, [471.4, 38], [471.4, 26], [472.9, 24.5], [495.3, 24.5], [496.8, 26], [496.8, 38]);
        for (const [x, low] of [[210, 11], [337.3, 12], [435, 13], [533.5, 13]]) p.line(ink, 0.3, [x, 34], [x, low]);
        for (const [words, x] of [['EQUALISATION', 273.6], ['REVERB', 370.6], ['ULTRA GAIN', 434], ['CLASSIC GAIN', 511]]) p.text(words, x, 54, 3, ink, slant);
        p.text('/ CHANNEL B', 455.5, 54, 2.3, ink, { ...thin, italic: true }); p.text('/ CHANNEL A', 535, 54, 2.3, ink, { ...thin, italic: true });
        p.text('DEEP', 210, 7.4, 2.4, ink, thin); p.text('TONE SHIFT', 338, 8.6, 2.4, ink, thin); p.text('CHANNEL', 484.2, 13.4, 2.6, ink, bold);
        for (const [x, one, two] of [[435, 'LEAD 1', 'LEAD 2'], [533.5, 'CLEAN', 'CRUNCH']]) {
          p.text(one, x, 9.2, 2.2, ink, thin); p.text(two, x, 5.4, 2.2, ink, thin);
          p.line(ink, 0.35, [x + 9.4, 9.2], [x + 11, 9.2], [x + 11, 11], [x + 14, 11], [x + 14, 9.2], [x + 15.6, 9.2]); p.line(ink, 0.35, [x + 9.4, 5.6], [x + 15.6, 5.6]); p.fill(ink, x + 11, 5.6, 3, 1);
        }
        p.text('INPUT', 583, 13.4, 3, ink, slant); p.text('DSL 100', 582, 4.6, 2.8, ink, bold);
      },
    },
    build: (b) => marshallStack(b, { w: 748, h: 273, d: 214, low: 21, wide: 644, tall: 64, metal: 'black' }),
  },
  /* 1960年代の Top Boost。パネルは天板の後ろ寄りで、後ろに立って読む向き */
  vox: {
    panel: {
      size: [490, 66], knob: 'chicken',
      jacks: { brilliant1: [4, 'brilliant'], brilliant2: [5, 'brilliant'], normal1: [2, 'normal'], normal2: [3, 'normal'], vib1: [0, 'vib'], vib2: [1, 'vib'] },
      knobs: [['SPEED', 109, 32, 'speed'], ['VIB-TREM', 148, 32], ['VIB-TREM', 183, 32, 'gain', 'vib'], ['NORMAL', 224, 32, 'gain', 'normal'], ['BRILLIANT', 262, 32, 'gain', 'brilliant'], ['TREBLE', 298, 32, 'treble'], ['BASS', 334, 32, 'bass'], ['CUT', 371, 32, 'cut']],
      fit: [[20, 'white'], [46, 'black'], [72, 'black']].flatMap(([x, color]) => [['jack', x, 44, color, 16], ['jack', x, 20.5, color, 16]]).concat([['toggle', 403.6, 36, 'chrome', -0.38], ['dot', 428.5, 49, 6], ['fuse', 428.5, 24], ['selector', 459, 35]]),
      draw(p, w, h, knobs) {
        const ink = '#cfd2d2';
        p.fill('#1f2d40', 0, 0, w, h);
        const [top, low, from, to] = [61, 8.6, 7, 482];
        p.frame(ink, from, low, to - from, top - low, 4, 0.9);
        for (const x of [90, 166, 279, 390]) { p.line(ink, 0.9, [x, low + 2.5], [x, top - 2.5]); for (const s of [-1, 1]) { p.line(ink, 0.9, [x, top - 2.5], [x + s * 2.5, top]); p.line(ink, 0.9, [x, low + 2.5], [x + s * 2.5, low]); } }
        p.line(ink, 0.8, [2.5, 5.6], [w - 2.5, 5.6]); p.line(ink, 1.6, [2.5, 2.6], [w - 2.5, 2.6]); p.line(ink, 0.8, [2.5, 5.6], [2.5, h - 2]); p.line(ink, 0.8, [2.5, h - 2], [w - 2.5, h - 2]); p.line(ink, 0.8, [w - 2.5, 5.6], [w - 2.5, h - 2]);
        const style = { weight: 700, gap: 0.25 };
        const label = (words, x, y, size = 2.9) => { const wide = p.width(words, size, style) + 2.4; p.fill('#1f2d40', x - wide / 2, y - 1, wide, 2.4); p.text(words, x, y - size / 2, size, ink, style); };
        for (const [words, x] of [['VIB-TREM', 20], ['NORMAL', 46.5], ['BRILLIANT', 73], ...knobs, ['MAINS', 402], ['WARNING', 429], ['SELECTOR', 460]]) label(words, x, top, words.length > 7 ? 2.6 : 2.9);
        for (const [words, x] of [['INPUTS', 46], ['VIBRATO', 128], ['VOLUME', 223], ['TONE', 334]]) label(words, x, low);
        p.text('OFF', 403.6, 45.5, 2.4, ink, style); p.text('ON', 403.6, 25, 2.4, ink, style); p.text('FUSE', 441, 13, 2.3, ink, style);
        for (const [words, x, y] of [['115', 440.5, 35], ['160', 443, 44], ['205', 459, 52.4], ['225', 475.6, 44], ['245', 477, 33.6]]) p.text(words, x, y, 2.2, ink, style);
      },
    },
    build(b) {
      const [w, h, d, y0] = [702, 540, 265, 12], x0 = -258, wide = 498, z = 92;
      b.shell({ w, h, y0, r: 10, side: 18, top: 26, bottom: 18, front: [[0, d], [h, d]], back: [[0, 0], [h, 0]], edge: 9, notch: { x0: -(x0 + wide), x1: -x0, deep: 16, r: 1, z } });
      const face = d - 10;
      b.add('tolex', sheet(-w / 2 + 17, w / 2 - 17, 17, h - 25, () => face - 4), at(0, y0, 0), true);
      b.add('tolex', sheet(-323, 323, 398, 514, () => face), at(0, y0, 0), true);
      b.add('cloth', sheet(-323, 323, 26, 390, () => face), at(0, y0, 0), true);
      b.add('brass', brick(646, 8, 5, 1.6), at(0, y0 + 394, face + 1));
      b.add('white', cord(frameLine(-325, 24, 325, 516, 12).map(([x, y]) => [x, y + y0, face]), 3.2, true));
      b.add('brass', cord(frameLine(-329.5, 19.5, 329.5, 520.5, 15).map(([x, y]) => [x, y + y0, face - 1]), 1.8, true));
      // 読む人は後ろにいる。x が左右逆、文字の上が客席側
      const back = new THREE.Matrix4().makeBasis(V(-1, 0, 0), V(0, 0, 1), V(0, 1, 0));
      b.panelAt(at(254, y0 + h - 16.4, z - 74).multiply(back), true);
      b.strapHandle({ x: 0, y: y0 + h, z: 142, long: 205, lift: 24, wide: 24, metal: 'chrome', strap: 'black', plate: null });
      for (const s of [-1, 1]) b.strapHandle({ x: s * (w / 2 - 44), y: y0 + h, z: 132, long: 176, lift: 22, wide: 24, metal: 'chrome', strap: 'black', plate: null, turn: true });
      for (const x of [-205, 0, 205]) { // 空気抜き
        b.add('matte', brick(140, 17, 2, 0.8), at(x, y0 + h + 0.8, 226).multiply(turned('X', -PI / 2)));
        for (let i = 0; i < 6; i++) b.add('hole', brick(19, 7, 0.4, 0.1), at(x - 55 + i * 22, y0 + h + 1.9, 226).multiply(turned('X', -PI / 2)));
      }
      b.corners({ w, h, y0, front: () => d, back: () => 0, r: 10, size: 36, metal: 'black' });
      b.backBoards({ w, h, y0, side: 18, z: 12, boards: [[18, 190], [330, h - 42]], speakers: { y: 205, xs: [-158, 158], r: 148, z: d - 26 } });
      b.casters({ x: w / 2 - 60, z: [40, d - 40], tall: y0, foot: true });
    },
  },
  /* 1980年代の JC-120。歪みのある CHANNEL-2 を使う */
  jc: {
    panel: {
      size: [678, 71], knob: 'lobed',
      jacks: { ch2high: [2, 'ch2'], ch2low: [3, 'ch2'], ch1high: [0, 'ch1'], ch1low: [1, 'ch1'] },
      knobs: [['VOLUME', 70, 31, 'master', 'ch1'], ['TREBLE', 104, 31, 'treble', 'ch1'], ['MIDDLE', 138, 31, 'mid', 'ch1'], ['BASS', 172, 31, 'bass', 'ch1'],
        ['VOLUME', 261, 31, 'master', 'ch2'], ['TREBLE', 295, 31, 'treble', 'ch2'], ['MIDDLE', 328.5, 31, 'mid', 'ch2'], ['BASS', 362, 31, 'bass', 'ch2'], ['DISTORTION', 396, 31, 'gain', 'ch2'], ['REVERB', 430, 31, 'reverb'], ['SPEED', 483.5, 31, 'speed'], ['DEPTH', 517.5, 31, 'depth']],
      fit: [['jack', 23.5, 46, 'black', 14], ['jack', 23.5, 21, 'black', 14], ['jack', 216, 46, 'black', 14], ['jack', 216, 21, 'black', 14], ['bat', 45.5, 28], ['bat', 236.5, 28], ['lever', 547, 30], ['dot', 620.5, 26, 3.6], ['toggle', 655, 27, 'chrome', 0.4, true]],
      draw(p, w, h, knobs) {
        const ink = '#e8e6df', silver = '#b9b8b2', grey = '#45433f', olive = '#544c35';
        p.fill('#121213', 0, 0, w, h);
        p.fill(silver, 0, h - 3.6, w, 1.6); p.fill(silver, 0, 4, w, 2.6);
        for (const x of [198, 563]) p.fill(silver, x - 0.9, 5, 1.8, h - 8);
        for (const [x, to] of [[8, 194], [202, 559], [567, 672]]) p.frame('#8b8a85', x, 9, to - x, h - 15.6, 2, 0.45);
        p.fill(grey, 37, 11, 155, 48.6, 1); p.fill(grey, 228.5, 11, 222, 48.6, 1); p.fill(olive, 461, 11, 97, 48.6, 1);
        for (const [words, x] of [['CHANNEL-1', 104], ['CHANNEL-2', 378]]) { p.fill('#121213', x - 16, h - 9.6, 32, 6); p.text(words, x, h - 8.4, 2.6, ink, { weight: 500 }); }
        for (const x of [54, 87, 121, 155, 245, 278, 311.8, 345, 379, 413, 500.5, 533]) p.line(ink, 0.45, [x, 14], [x, 57]);
        for (const [words, x, y] of knobs) {
          p.text(words, x, 53, 2.4, ink, { weight: 500, wide: words.length > 8 ? 0.86 : 1 });
          p.ticks(ink, x, y, 13.2, 15.2, Array.from({ length: 11 }, (_, i) => -150 + i * 30), 0.45);
          p.text('5', x, 47.4, 2, ink, { weight: 500 }); p.text(words === 'DISTORTION' ? 'OFF' : '0', x - 8.8, 13.4, 1.9, ink, { weight: 500 }); p.text('10', x + 9.4, 13.4, 1.9, ink, { weight: 500 });
        }
        for (const x of [23.5, 216]) { p.text('HIGH', x, 55.6, 2.3, ink, { weight: 500 }); p.text('LOW', x, 31, 2.3, ink, { weight: 500 }); }
        for (const x of [45.5, 236.5]) { p.text('BRI.', x, 53, 2.2, ink, { weight: 500 }); p.text('OFF', x, 37, 1.9, ink, { weight: 500 }); p.text('ON', x, 15.6, 1.9, ink, { weight: 500 }); }
        p.text('VIB.', 547, 53, 2.3, ink, { weight: 500 }); p.text('OFF', 553.6, 29, 1.7, ink, { weight: 500 }); p.text('CHORUS', 546, 13, 2.2, ink, { weight: 500, wide: 0.9 });
        p.line('#8b8a85', 0.45, [567, 42.5], [672, 42.5]);
        p.text('JAZZ CHORUS-120', 619.5, 47, 7.4, ink, { weight: 600, wide: 0.66 });
        p.frame('#8b8a85', 611, 12, 19, 27, 1.5, 0.45); p.fill('#7e7c76', 616, 21.5, 9, 9, 0.6);
        p.text('POWER', 650, 36.6, 2.3, ink, { weight: 500 }); for (const [words, y] of [['ON', 31], ['OFF', 25.6], ['ON', 20.2]]) p.text(words, 640, y, 1.8, ink, { weight: 500 });
      },
    },
    build(b) {
      const [w, h, d, y0] = [760, 555, 280, 60], face = d - 26;
      b.shell({ w, h, y0, r: 7, side: 32, top: 38, bottom: 34, front: [[0, d], [h, d]], back: [[0, 0], [h, 0]], edge: 6 });
      b.add('matte', sheet(-w / 2 + 31, w / 2 - 31, 33, h - 37, () => face - 4), at(0, y0, 0));
      b.panelAt(at(-339, y0 + h - 40 - 73, face));
      b.add('white', brick(686, 9, 7, 2), at(0, y0 + 434, face + 1)); b.add('white', brick(686, 8, 7, 2), at(0, y0 + 40, face + 1));
      b.add('cloth', sheet(-343, 343, 44, 430, () => face - 1), at(0, y0, 0), true);
      for (const s of [-1, 1]) { // 布ごしに透けて見えるスピーカー
        b.add('cone', new THREE.CircleGeometry(136, 48), at(s * 172, y0 + 236, face - 0.4)); b.add('dome', new THREE.CircleGeometry(35, 32), at(s * 172, y0 + 236, face + 0.1));
      }
      // 縁の帯と鋲
      const rivet = spin([[6.4, 0], [5.6, 2], [3.4, 3.8], [0, 4.6]], 14), edge = 36;
      const row = (from, to, n) => Array.from({ length: n }, (_, i) => from + (to - from) * i / (n - 1));
      const band = (long, matrix) => { b.add('trim', brick(long, edge - 4, 2, 0.8), matrix, true); };
      for (const y of [h - edge / 2 - 1, edge / 2]) { band(w - 14, at(0, y0 + y, d + 0.4)); for (const x of row(-w / 2 + 62, w / 2 - 62, 13)) b.add('bronze', rivet, at(x, y0 + y, d + 1.4)); }
      for (const s of [-1, 1]) {
        const x = s * (w / 2 - 15);
        b.add('trim', brick(28, h - 20, 2, 0.8), at(x, y0 + h / 2, d + 0.4), true);
        for (const y of row(80, h - 80, 8)) b.add('bronze', rivet, at(x, y0 + y, d + 1.4));
        for (const z of [18, d - 18]) { // 横と天板の縁
          const out = at(s * (w / 2 + 0.4), y0 + h / 2, z).multiply(turned('Y', s * PI / 2));
          b.add('trim', brick(30, h - 16, 2, 0.8), out, true);
          for (const y of row(80 - h / 2, h / 2 - 80, 8)) b.add('bronze', rivet, out.clone().multiply(at(0, y, 1)));
        }
      }
      for (const z of [18, d - 18]) { const up = at(0, y0 + h + 0.4, z).multiply(turned('X', -PI / 2)); b.add('trim', brick(w - 16, 30, 2, 0.8), up, true); for (const x of row(-w / 2 + 62, w / 2 - 62, 13)) b.add('bronze', rivet, up.clone().multiply(at(x, 0, 1))); }
      b.corners({ w, h, y0, front: () => d, back: () => 0, r: 7, size: 46, metal: 'trim', thick: 3 });
      b.strapHandle({ x: 0, y: y0 + h, z: d / 2, long: 220, lift: 24, wide: 24, metal: 'bronze', plate: [42, 30], strap: 'black' });
      b.backBoards({ w, h, y0, side: 32, z: 12, boards: [[34, 150], [300, h - 38]], speakers: { y: 236, xs: [-172, 172], r: 148, z: d - 60 } });
      b.casters({ x: w / 2 - 80, z: [50, d - 50], tall: y0 });
    },
  },
  /* 1970年代の青い印刷の SVT と、10インチ8発の箱。布は黒（ユーザーの指定） */
  svt: {
    panel: {
      size: [578, 73], knob: 'knurled', art: 'steel',
      jacks: { normal1: [1, 'one'], bright1: [0, 'one'], normal2: [3, 'two'], bright2: [2, 'two'] },
      knobs: [['volume', 170, 43, 'gain', 'one'], ['treble', 210, 43, 'treble', 'one'], ['midrange', 250, 43, 'mid', 'one'], ['bass', 290, 43, 'bass', 'one'], ['volume', 329.5, 43, 'gain', 'two'], ['treble', 369.5, 43, 'treble', 'two'], ['bass', 409, 43, 'bass', 'two']],
      fit: [...[62, 95].flatMap((x) => [['jack', x, 54.6, 'steel', 13], ['jack', x, 31, 'steel', 13]]), ['toggle', 465.5, 40, 'maroon', -0.3], ['toggle', 518, 40, 'maroon', 0.45], ['dot', 491, 39.5, 4]],
      draw(p, w, h, knobs) {
        const ink = '#27313c', blue = '#2f86c4', next = dice(23);
        for (let i = 0; i < 500; i++) p.fill(`rgba(${next() > 0.5 ? '255,255,255' : '60,64,70'},${(0.03 + next() * 0.08).toFixed(3)})`, 0, next() * h, w, 0.12 + next() * 0.25);
        p.frame(blue, 45, 14, 66, 48, 0, 1.4); p.line(blue, 1.4, [78, 14], [78, 62]); p.line(blue, 1.4, [45, 42], [132, 42]);
        const plain = { weight: 400 };
        p.text('bright', 122, 46.4, 4, ink, plain); p.text('normal', 123, 34.6, 4, ink, plain); p.text('one', 61, 17.4, 3.6, ink, plain); p.text('two', 95, 17.4, 3.6, ink, plain);
        for (const [x, to, words, mid] of [[152, 307, 'CHANNEL ONE', 230], [311, 429, 'CHANNEL TWO', 370]]) {
          p.line(blue, 1.4, [mid - 5, 13], [x, 13], [x, 64], [to, 64], [to, 13], [mid + 5, 13]);
          p.text(words, mid, 58.4, 2.7, ink, { weight: 600, gap: 0.2 });
        }
        for (const [words, x, y] of knobs) {
          p.text(words, x, 18.6, 4.7, ink, plain);
          for (let i = 0; i < 7; i++) { // 青い三角が7つ。下だけ空く
            const a = -135 + i * 45, [one, two, tip] = [p.around(x, y, 11.4, a - 13), p.around(x, y, 11.4, a + 13), p.around(x, y, 15.4, a)];
            p.g.fillStyle = blue; p.g.beginPath(); for (const [px, py] of [one, tip, two]) p.g.lineTo(px, h - py); p.g.fill();
          }
        }
        p.text('cut', 236, 26, 3.2, ink, plain); p.text('boost', 268, 26, 3.2, ink, plain);
        for (const [words, x] of [['ultra-hi•', 210], ['1 • 2 • 3', 250], ['bass-cut•off•ultra-lo', 288], ['ultra-hi•', 369.5], ['ultra-lo•', 409]]) p.text(words, x, 67.4, 2.8, ink, { weight: 400, wide: words.length > 12 ? 0.86 : 1 });
        p.text('SVT', 505, 58, 4, blue, { weight: 500 }); p.text('polarity', 465.5, 17, 4.7, ink, plain); p.text('power', 518, 17, 4.7, ink, plain);
      },
    },
    build(b) {
      const cab = { w: 660, h: 1190, y0: 14, d: 406 }, face = () => cab.d;
      const cut = [[0, 0], [1060, 0], [1190, 112]]; // 後ろの上の角は斜めに落ちている
      b.shell({ ...cab, r: 9, side: 20, top: 22, bottom: 24, front: [[0, cab.d], [cab.h, cab.d]], back: cut, edge: 7 });
      b.add('cloth', sheet(-311, 311, 23, cab.h - 21, () => cab.d - 9), at(0, cab.y0, 0), true);
      b.add('white', cord(frameLine(-307, 28, 307, cab.h - 26, 10).map(([x, y]) => [x, y + cab.y0, cab.d - 8]), 2.4, true));
      b.board({ w: cab.w - 38, y0: cab.y0 + 22, y1: cab.y0 + 1060, z: 8, fabric: 'tolex' });
      b.add('tolex', sheet(-311, 311, 0, 158, () => 0), at(0, cab.y0 + 1056, 10).multiply(turned('Y', PI)).multiply(turned('X', -Math.atan2(112, 130))), true);
      b.corners({ ...cab, front: face, back: along(cut), r: 9, size: 40, metal: 'chrome', which: ['bottom', 'topFront'] });
      for (const s of [-1, 1]) for (const [z, r] of [[cab.d - 50, 0], [30, 30]]) r ? b.add('matte', spin([[r, -14], [r, 14]], 28), at(s * 250, cab.y0 + 20, -16).multiply(turned('Y', PI / 2))) : b.add('matte', spin([[18, 0], [16, 14]], 20), at(s * 280, 0, z).multiply(turned('X', -PI / 2)));
      // ヘッド。下の布の面は上へせり出し、パネルは後ろへ倒れる
      const feet = 14, head = { w: 610, h: 277, y0: cab.y0 + cab.h + feet, d: 324 }, z0 = 70, knee = 146;
      const front = [[0, z0 + 306], [knee, z0 + 324], [head.h, z0 + 297]], look = along(front);
      b.shell({ ...head, r: 11, side: 16, top: 19, bottom: 18, front, back: [[0, z0], [head.h, z0]], edge: 9 });
      const deep = (y) => look(y) - 11, y = head.y0, tilt = Math.atan2(27, head.h - knee), slope = at(0, y + knee, deep(knee)).multiply(turned('X', -tilt));
      b.add('cloth', sheet(-290, 290, 17, knee - 13, deep), at(0, y, 0), true);
      b.add('grey', sheet(-290, 290, knee - 13, knee, deep), at(0, y, 1));
      for (let i = 0; i < 3; i++) b.add('steel', brick(580, 2.4, 2.4, 0.8), at(0, y + knee - 11 + i * 4.6, deep(knee) + 1.6));
      b.panelAt(slope.clone().multiply(at(-289, 1, 1)));
      b.add('grey', brick(580, 40, 2, 0.3), slope.clone().multiply(at(0, 95, 0)));
      for (const x of [211, 250, 290, 365, 406]) b.put(FITTING.push(), slope.clone().multiply(at(x - 289, 87, 1)));
      b.corners({ ...head, front: look, back: () => z0, r: 11, size: 36, metal: 'chrome', which: ['bottom', 'topBack'] });
      for (const s of [-1, 1]) {
        const side = at(s * (head.w / 2), y + 140, z0 + 165).multiply(turned('Y', s * PI / 2));
        b.add('black', strap(180, 20, 26, 4, 0.5), side.clone().multiply(turned('X', PI / 2)));
        for (const x of [-92, 92]) b.add('chrome', brick(30, 32, 7, 2), side.clone().multiply(at(x, 0, 3)));
        for (const z of [z0 + 40, z0 + 280]) b.add('matte', spin([[15, 0], [13, feet]], 18), at(s * 250, y - feet, z).multiply(turned('X', -PI / 2)));
      }
      b.board({ w: head.w - 30, y0: y + 18, y1: y + head.h - 18, z: z0 + 10 });
    },
  },
  /* 1970年代前半の OR120（文字の無い、絵だけのパネル）と 4×12。中音と全体の音量は実物に無い */
  orange: {
    panel: {
      size: [450, 167], knob: 'dish',
      jacks: { high: [0], low: [1] },
      knobs: [['F.A.C.', 109, 38, 'fac', null, 'six'], ['BASS', 158, 38, 'bass', null, 'button'], ['TREBLE', 193.5, 38, 'treble', null, 'button'], ['H.F. DRIVE', 258, 38, 'drive'], ['GAIN', 314.6, 38, 'gain']],
      fit: [['jack', 64.5, 49], ['jack', 64.5, 26], ['jack', 354, 49], ['jack', 354, 27], ['lamp', 383.5, 51, 4.6, 'black'], ['toggle', 383.5, 25, 'black', -0.4, false, 'black']],
      draw(p, w, h, knobs) {
        const ink = '#0d0c0b', paper = '#f1efe9', orange = '#e25c04', white = '#f4f2ec';
        p.fill(paper, 0, 0, w, h);
        p.frame(ink, 4, 4, w - 8, h - 8, 2, 0.8);
        p.frame(ink, 52, 89, 342, 64, 5, 2.2); p.frame(ink, 338, 98, 49, 48, 5, 2);
        // 左右の黒い列と、オレンジの枠2つ
        p.fill(orange, 52, 13, 164, 68, 5); p.fill(ink, 52, 13, 25, 68, 5); p.fill(ink, 66, 13, 11, 68); p.frame(ink, 52, 13, 164, 68, 5, 1.2);
        p.fill(orange, 228, 13, 111, 68, 5); p.frame(ink, 228, 13, 111, 68, 5, 1.2); p.fill(ink, 371, 13, 25, 68, 5);
        p.line(ink, 1, [77, 63], [216, 63]); p.line(ink, 1, [228, 63], [339, 63]); p.line(white, 0.8, [54, 63], [75, 63]); p.line(white, 0.8, [373, 63], [394, 63]);
        // 絵: 差し込み、波、ヘ音記号と下矢印、ト音記号と上矢印、こぶし、スピーカー、山びこ、稲妻
        const y = 72, plain = { stroke: ink, width: 0.9 };
        p.path('M-10 0H-6M-6 -1.6H2V1.6H-6ZM2 -1H8M2 1H8M8 -1.6A1.8 1.8 0 1 1 8 1.6', 64.5, y, { stroke: white, width: 0.6 }); p.path('M-5.6 -1.2H1.6V1.2H-5.6Z', 64.5, y, { fill: white });
        p.path('M-18 4.5C-15 4.5 -15.5 -5 -13 -5C-10.5 -5 -11 4.5 -8.5 4.5C-6 4.5 -6.5 -5 -4 -5C-1.5 -5 -2 4.5 .5 4.5C3 4.5 2.5 -3.4 5 -3.4C7 -3.4 6.6 2.4 8.4 2.4C9.8 2.4 9.4 0 11 0H18', 109, y, plain);
        p.path('M-1.2 -4C-2.6 -6.2 -9.4 -5.6 -9.4 -.4C-9.4 4 -5 5.6 -1.6 5.4C-4.6 4.6 -6 2.6 -6 -.4C-6 -3 -4.6 -4 -3.4 -3.6Z', 158, y, { fill: ink }); p.path('M.6 -2.4h1.4v1.4h-1.4ZM.6 .6h1.4v1.4h-1.4Z', 158, y, { fill: ink });
        p.path('M4.4 -5.4H7.6V1H9.8L6 5.6L2.2 1H4.4Z', 160, y, plain); p.path('M4.4 5.4H7.6V-1H9.8L6 -5.6L2.2 -1H4.4Z', 195.5, y, plain);
        p.path('M-5 4.6C-3.4 6.6 -1.4 5 -1.8 3L-3.4 -4C-3.6 -6.6 -1 -6.8 -1.4 -4.2C-1.8 -2 -6.6 -1.4 -6.4 1.4C-6.2 4 -1.2 3.8 -1.2 1.2C-1.2 -.8 -4.2 -.6 -4 1.2', 193.5, y, plain);
        p.path('M-10 -2.4H-4.4C-2 -5.6 1 -5.4 3.4 -5.4C6 -5.4 7.6 -4.6 8.4 -3C9.4 -1 9 1.6 7.4 3.6C6 5.2 2.6 5.4 -.4 4.4C-2.4 3.8 -3.4 3.2 -4.6 3H-10M1 -3.4C3 -2.6 3 -.6 1.4 0M4 -3.6C6 -2.6 6 -.4 4.4 .4M6.8 -3C8 -1.6 7.8 .4 6.6 1.2M1.4 0C-.4 .6 -.6 2.6 1.2 3.2', 258, y, plain);
        p.path('M-14 -2.6H-10.6V2.6H-14ZM-10.6 -2.6L-6.6 -5.8V5.8L-10.6 2.6M-6.6 -5.8H-5.2V5.8H-6.6', 314.6, y, plain); p.path('M-2.4 -1.8L14 -5.6M-2.4 -.6L14 -1.9M-2.4 .6L14 1.9M-2.4 1.8L14 5.6', 314.6, y, plain);
        p.path('M-7.4 5.6L-1.4 -4.2L1.4 -.4L4 -4.4L10 5.6Z', 354, y - 0.6, { fill: orange, stroke: ink, width: 0.8 }); p.path('M-3.4 -1L-1.4 -4.2L.6 -1.5L-.6 -.2L-1.6 -1.4L-2.4 0ZM2.4 -1.9L4 -4.4L6 -1.1L4.8 .2L3.8 -1L3 .2Z', 354, y - 0.6, { fill: white, stroke: ink, width: 0.5 });
        p.path('M-10 -6L-3.6 -4.4L-9.6 .4', 354, y, { stroke: ink, width: 0.8 }); p.path('M-11 1.4L-9.8 -1.6L-8 .6Z', 354, y, { fill: ink });
        p.path('M8 -5.6L.6 -2.6L2 -1.4L-3.6 .8L-2 2L-8 5.8L1.6 2.4L.2 1.2L6 -1.2L4.4 -2.4Z', 383.5, y, { fill: white });
        for (const [at2, tip] of [[37.6, 'M-3.4 0H1M-.6 -1.4L1.2 0L-.6 1.4'], [15.6, 'M1.4 0H-5.4M-3.6 -1.4L-5.4 0L-3.6 1.4']]) { p.path('M-1.6 -1.2V-3H4V3H-1.6V1.2', 354, at2, { stroke: ink, width: 0.8 }); p.path(tip, 354, at2, { stroke: ink, width: 0.8 }); }
        for (const [words, x, ky, , , small] of knobs) {
          if (small === 'button') { p.ticks(ink, x, ky, 9.6, 12.8, [-135, -90, -45, 0, 45, 90, 135], 0.8); continue; }
          // 段で切り替わる F.A.C. は上半分だけに6つ、ほかは一周の目盛り
          const [from, to, steps] = words === 'F.A.C.' ? [-75, 75, 5] : [-140, 140, 9];
          p.arc(ink, 0.9, x, ky, 20.3, from, to);
          for (let i = 0; i <= steps; i++) { const a = from + (to - from) * i / steps; p.arc(ink, 3, x, ky, 18.8, a - 4, a + 4); }
        }
      },
    },
    build(b) {
      const cab = { w: 780, h: 740, y0: 60, d: 370 }, feet = 12, head = { w: 540, h: 241, d: 241, y0: cab.y0 + cab.h + feet }, z0 = 70, flat = (z, h) => [[0, z], [h, z]];
      b.shell({ ...cab, r: 14, side: 22, top: 22, bottom: 22, front: flat(cab.d, cab.h), back: flat(0, cab.h), edge: 12 });
      b.add('tolex', funnel([369, 21, cab.h - 21, cab.d - 5], [321, 70, cab.h - 70, cab.d - 40]), at(0, cab.y0, 0));
      b.add('cloth', sheet(-323, 323, 68, cab.h - 68, () => cab.d - 39), at(0, cab.y0, 0), true);
      b.board({ w: cab.w - 42, y0: cab.y0 + 20, y1: cab.y0 + cab.h - 20, z: 9 });
      for (const s of [-1, 1]) b.sideHandle(s * cab.w / 2, cab.y0 + 410, 175);
      b.corners({ ...cab, front: () => cab.d, back: () => 0, r: 14, size: 44, metal: 'black' });
      b.casters({ x: cab.w / 2 - 70, z: [60, 310], tall: cab.y0 });
      const z = z0 + head.d, y = head.y0;
      b.shell({ ...head, r: 14, side: 20, top: 18, bottom: 18, front: flat(z, head.h), back: flat(z0, head.h), edge: 11 });
      b.add('tolex', funnel([251, 17, head.h - 17, z - 5], [225, 37, 204, z - 42]), at(0, y, 0));
      b.panelAt(at(-225, y + 37, z - 44));
      for (const x of [-200.4, 201]) { const [low, high, back, out] = [y + 48, y + 194, z - 42, z - 14]; b.add('chrome', cord([[x, low, back], [x, low, out - 5], [x, low + 1.6, out - 1.6], [x, low + 5, out], [x, high - 5, out], [x, high - 1.6, out - 1.6], [x, high, out - 5], [x, high, back]], 5, false, 14)); }
      b.corners({ ...head, front: () => z, back: () => z0, r: 14, size: 36, metal: 'black' });
      b.strapHandle({ x: 0, y: y + head.h, z: z0 + 120, long: 200, lift: 22, wide: 25, metal: 'chrome', plate: null });
      b.board({ w: head.w - 38, y0: y + 17, y1: y + head.h - 17, z: z0 + 10 });
      for (const s of [-1, 1]) for (const p of [36, head.d - 36]) b.add('matte', spin([[15, 0], [13, feet]], 18), at(s * 220, y - feet, z0 + p).multiply(turned('X', -PI / 2)));
    },
  },
  /* Hartke HA3500 と 410XL（アルミの振動板の10インチ4発）。パネルの場所は説明書の図面から。
     gain = 真空管の PRE AMP A、solid = B、bass・treble = CONTOUR の LOW PASS・HIGH PASS。中音のつまみは無く、10本のスライダーで作る */
  hartke: {
    panel: {
      size: [435, 88], knob: 'slim',
      jacks: { passive: [0], active: [1] },
      knobs: [['TUBE', 66.3, 33.5, 'gain'], ['SOLID STATE', 91, 33.5, 'solid'], ['COMPRESSION', 118.7, 33.5, 'comp'], ['LOW PASS', 267, 33.5, 'bass'], ['HIGH PASS', 293.5, 33.5, 'treble'], ['VOLUME', 323.2, 33.5, 'master']],
      sliders: ['30Hz', '64Hz', '125Hz', '250Hz', '500Hz', '1KHz', '2KHz', '3KHz', '5KHz', '8KHz'].map((words, i) => [words, 155 + i * 9.38, 33.6, `eq${i + 1}`, 15.1]),
      fit: [['jack', 39.6, 44.5], ['jack', 39.6, 22.8], ['ivory', 141.5, 33.5], ['rocker', 405.4, 33.5, 'black'], ['dot', 405.6, 52, 1.8], ['dot', 118.7, 49.4, 1.6, 'steel'], ...[[7, 75.2], [7, 12], [428, 75.2], [428, 12]].map(([x, y]) => ['screw', x, y, 3.2])],
      draw(p, w, h, knobs) {
        const ink = '#eceded', blue = '#1f7fc4', thin = { weight: 600, wide: 0.95 }, next = dice(5);
        p.fill('#0c0c0d', 0, 0, w, h);
        for (let i = 0; i < 300; i++) p.fill(`rgba(190,195,205,${(next() * 0.05).toFixed(3)})`, 0, next() * h, w, 0.1 + next() * 0.2);
        p.fill(blue, 14.6, 76.8, 405, 2.2); for (const y of [75.2, 73.2, 71.2]) p.fill(blue, 104, y, 315.6, 0.45); p.fill(blue, 14.6, 5, 405, 1.5);
        p.text('MODEL HA3500   350 WATTS', 14.6, 71.2, 4.6, ink, { weight: 700, align: 'left' });
        for (const [from, to] of [[14.6, 51.8], [53.4, 104], [105.6, 131.8], [133.4, 250.2], [251.8, 308.4], [310, 336.4], [390.6, 420]]) p.frame(ink, from, 8.4, to - from, 58.4, 1.8, 0.45);
        for (const x of [52.6, 104.8, 132.6, 251, 309.2]) p.line(ink, 0.8, [x, 10.4], [x, 64.8]);
        // かっこで結ぶ見出し
        const tie = (words, x, y, a, b, down = 3) => { const half = p.width(words, 2.9, thin) / 2 + 1; p.line(ink, 0.35, [a, y + 1 - down], [a, y + 1], [x - half, y + 1]); p.line(ink, 0.35, [x + half, y + 1], [b, y + 1], [b, y + 1 - down]); p.text(words, x, y, 2.9, ink, thin); };
        p.text('INPUT', 33, 57.2, 3.1, ink, thin); p.text('PASSIVE', 23.2, 43.2, 2.5, ink, thin); p.text('ACTIVE', 23.8, 21.5, 2.5, ink, thin); p.line(ink, 0.35, [47, 44.5], [49.6, 44.5], [49.6, 22.8], [47, 22.8]);
        tie('PRE AMP', 78.4, 57.2, 66.3, 91, 4.4); p.text('A', 66.3, 47.6, 3, ink, thin); p.text('B', 91, 47.6, 3, ink, thin); tie('GRAPHIC EQUALIZER', 197.2, 61.6, 155, 239.4, 2.6); tie('CONTOUR', 280, 57.2, 267, 293.5, 9.6); p.text('MASTER', 323.2, 57.2, 2.9, ink, thin); p.line(ink, 0.35, [323.2, 55.6], [323.2, 47.6]);
        p.text('POWER', 405.4, 15.5, 2.5, ink, thin); p.line(ink, 0.35, [66.3, 14.2], [66.3, 11], [91, 11], [91, 14.2]);
        for (const [words, x, y] of knobs) {
          p.text(words, x, 15.6, 2.5, ink, thin);
          const marks = words.endsWith('PASS') ? ['-18', '15', '10', '5', '3', '0', '3', '5', '10', '15', '+18'] : words === 'COMPRESSION' ? ['OFF', '1', '2', '3', '4', '5', '6', '7', '8', '9', '∞'] : [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(String);
          marks.forEach((mark, i) => { const a = -150 + i * 30, far = 11 + (abs(a) > 100 ? 0.9 : 0); p.fill(ink, x + sin(a * RAD) * 9.2 - 0.35, y + cos(a * RAD) * 9.2 - 0.35, 0.7, 0.7, 0.35); p.text(mark, x + sin(a * RAD) * far * (mark.length > 1 ? 1.06 : 1), y + cos(a * RAD) * far - 0.7, 1.9, ink, thin); });
        }
        for (let i = 0; i <= 12; i++) { const y = 18.5 + i * 30.2 / 12; p.line(ink, i === 6 ? 0.5 : 0.28, [150, y], [244, y]); p.text(['-15', '-12', '-9', '-6', '-3', '-2', '0', '+2', '+3', '+6', '+9', '+12', '+15'][i], 246.6, y - 0.6, 1.6, ink, thin); }
        p.text('+15', 147.4, 48.1, 1.7, ink, thin); p.text('0', 148, 32.8, 1.7, ink, thin); p.text('-15', 147.4, 17.9, 1.7, ink, thin); p.text('IN', 141.5, 40.6, 2.1, ink, thin); p.text('OUT', 141.5, 24.2, 2.1, ink, thin);
        ['30Hz', '64Hz', '125Hz', '250Hz', '500Hz', '1KHz', '2KHz', '3KHz', '5KHz', '8KHz'].forEach((words, i) => { const x = 155 + i * 9.38; p.fill('#020202', x - 1.8, 14.6, 3.6, 38, 1.8); p.text(words, x, 10.8, 1.75, ink, thin); p.text(words, x, 54.6, 1.75, ink, thin); });
      },
    },
    build(b) {
      const cab = { w: 610, h: 610, y0: 0, d: 381 }, flat = (z) => [[0, z], [610, z]], deep = 381 - 46;
      b.shell({ ...cab, r: 12, side: 38, top: 42, bottom: 38, front: flat(381), back: flat(0), edge: 9 });
      // 前の板。スピーカーと、左右の空気の穴をくり抜く
      const front = new THREE.Shape([[-268, 37], [268, 37], [268, 569], [-268, 569]].map(([x, y]) => new THREE.Vector2(x, y)));
      for (const [x, y, hole] of [[-130, 179, 114], [130, 179, 114], [-130, 445, 114], [130, 445, 114], [-226, 311, 35], [226, 311, 35]]) front.holes.push(new THREE.Path().absarc(x, y, hole, 0, PI * 2, true));
      b.add('matte', new THREE.ShapeGeometry(front, 40), at(0, 0, deep + 28));
      for (const s of [-1, 1]) { b.add('hole', spin([[35, 28], [35, 0], [0, 0]], 36), at(s * 226, 311, deep)); }
      // 溝の寄ったアルミの振動板。奥の黒いふたまで、輪が13本
      const rings = Array.from({ length: 27 }, (_, i) => { const t = i / 26; return [91 - 45 * t, 28 - 24 * t + (i % 2 ? 1.5 : 0)]; });
      for (const x of [-130, 130]) for (const y of [179, 445]) {
        const spot = at(x, y, deep);
        b.add('black', spin([[128, 27.5], [128, 30], [126, 31], [115, 31], [112, 29]], 48), spot); b.add('matte', spin([[112, 29], [106, 32], [100, 29], [96, 31], [91, 28]], 48), spot);
        b.add('cone', spin(rings, 56), spot); b.add('matte', spin([[46, 4], [42, 9], [28, 14], [0, 17]], 36), spot);
        for (let i = 0; i < 8; i++) { const a = (i + 0.5) * PI / 4; b.put(FITTING.screw(3), spot.clone().multiply(at(sin(a) * 121, cos(a) * 121, 31))); }
      }
      b.add('mesh', sheet(-268, 268, 37, 569, () => 381 - 7), undefined, true);
      for (const x of [-252, 0, 252]) for (const y of [52, 311, 554]) if (x || y === 311) b.put(FITTING.screw(3.4), at(x, y, 381 - 7));
      for (const s of [-1, 1]) b.sideHandle(s * 305, 430, 190);
      b.corners({ ...cab, front: () => 381, back: () => 0, r: 12, size: 54, metal: 'black' });
      b.add('tolex', brick(538, 536, 6, 1), at(0, 304, 7), true);
      b.add('black', brick(150, 72, 3, 1.2), at(-150, 420, 6).multiply(turned('Y', PI))); b.add('hole', brick(118, 42, 1, 0.3), at(-150, 420, 4).multiply(turned('Y', PI)));
      for (const x of [-22, 22]) b.put(FITTING.jack('black', 14), at(-150 + x, 416, 3.4).multiply(turned('Y', PI)));
      // 頭。2U の鉄の箱と、左右の耳
      const y = 610 + 9, z = 352, back = z - 330;
      b.add('paint', brick(431, 86, 327, 1.4), at(0, y + 44, z - 165)); b.add('black', brick(435, 88, 3, 0.5), at(0, y + 44, z - 1.6));
      b.panelAt(at(-217.5, y, z - 1.4));
      for (const s of [-1, 1]) {
        b.add('black', loft(frameLine(-12, 0, 12, 88, 1.5), [frameLine(-3.5, 9, 6, 15.4, 3), frameLine(-3.5, 72.6, 6, 79, 3)], [{ z: () => 0, inset: 0 }, { z: () => 3, inset: 0 }]), at(s * 229.8, y, z - 3));
        for (const p of [24, 306]) b.add('matte', spin([[13, 0], [11, 9]], 16), at(s * 190, y - 9, z - p).multiply(turned('X', -PI / 2)));
      }
      const side = at(215.6, y + 40, z - 170).multiply(turned('Y', PI / 2));
      b.add('black', strap(150, 14, 24, 4, 0.5), side.clone()); for (const x of [-84, 84]) { b.add('black', brick(36, 30, 9, 3), side.clone().multiply(at(x, 0, 4))); b.put(FITTING.screw(4), side.clone().multiply(at(x, 0, 8.4))); }
      // 裏。扇風機の針金、差し込み、空気の穴
      const rear = (u, v) => at(217 - u, y + v, back).multiply(turned('Y', PI));
      b.add('hole', spin([[38, 0.5], [0, 0.5]], 40), rear(210, 44)); for (const r of [8, 16, 24, 32, 38]) b.add('chrome', cord(Array.from({ length: 28 }, (_, i) => [sin(i * PI / 14) * r, cos(i * PI / 14) * r, 5]), 0.9, true, 5), rear(210, 44));
      for (const a of [1, 3, 5, 7]) { const [c, d] = [sin(a * PI / 4), cos(a * PI / 4)]; b.add('chrome', cord([[c * 8, d * 8, 5], [c * 50, d * 50, 5]], 1, false, 5), rear(210, 44)); b.put(FITTING.screw(4), rear(210 + c * 50, 44 + d * 50 * 0.76)); }
      b.add('matte', brick(30, 62, 4, 1.2), rear(112, 44)); b.add('hole', brick(22, 18, 1, 0.3), rear(112, 26).multiply(at(0, 0, 4)));
      for (const v of [58, 30]) { b.put(FITTING.jack('steel', 13), rear(140, v)); b.put(FITTING.jack('steel', 13), rear(268, v)); }
      b.put(KNOBS.slim.parts(), rear(291, 30)); for (const u of [320, 340]) b.put(FITTING.ivory(), rear(u, 58)); b.add('steel', spin([[13, 0], [13, 1.6], [10, 2]], 28), rear(327, 30)); b.add('hole', spin([[10, 1.2], [0, 1.2]], 28), rear(327, 30));
      for (let i = 0; i < 7; i++) b.add('hole', brick(4, 44 - abs(i - 3) * 2, 0.8, 0.3), rear(375 + i * 8, 44));
    },
  },
  /* 1958〜60年の 5F6-A。パネルは天板の後ろ寄りで、後ろに立って読む向き */
  bassman: {
    panel: {
      size: [474, 58], knob: 'chicken', art: 'mirror',
      jacks: { normal1: [3, 'normal'], normal2: [2, 'normal'], bright1: [1, 'bright'], bright2: [0, 'bright'] },
      knobs: [['PRESENCE', 171, 30, 'presence'], ['MIDDLE', 211.5, 30, 'mid'], ['BASS', 252, 30, 'bass'], ['TREBLE', 292.5, 30, 'treble'], ['VOL. BRIGHT', 333, 30, 'gain', 'bright'], ['VOL. NORMAL', 373.5, 30, 'gain', 'normal']],
      fit: [...[413, 451].flatMap((x) => [['jack', x, 42, 'steel', 13], ['jack', x, 21, 'steel', 13]]), ['toggle', 18, 30, 'chrome', -0.35], ['fuse', 46, 30], ['toggle', 76, 30, 'chrome', 0.35], ['toggle', 103, 30, 'chrome', 0.35], ['lamp', 132, 30, 5.6]],
      draw(p, w, h, knobs) {
        const ink = '#f4f3ee', style = { weight: 500 };
        for (const [words, x, y] of knobs) {
          p.text(words, x, 3.4, 2.7, ink, { weight: 500, wide: words.length > 8 ? 0.9 : 1 });
          for (let n = 1; n <= 12; n++) { const [tx, ty] = p.around(x, y, 17.4, -150 + (n - 1) * 300 / 11); p.text(String(n), tx, ty - 1.2, 2.4, ink, style); }
        }
        for (const [words, x] of [['BRIGHT', 413], ['NORMAL', 451], ['GROUND', 18], ['FUSE', 46]]) p.text(words, x, 6.4, 2.6, ink, style);
        for (const x of [413, 451]) { p.text('2', x + 11, 40.8, 2.4, ink, style); p.text('1', x + 11, 19.8, 2.4, ink, style); }
        p.text('OFF', 74, 45.6, 2.6, ink, style); p.text('STANDBY', 100, 45.6, 2.6, ink, style); p.text('ON', 76, 13.6, 2.6, ink, style); p.text('ON', 103, 13.6, 2.6, ink, style); p.text('3 AMP', 46, 45.6, 2.6, ink, style);
      },
    },
    build(b) {
      const [w, h, d, y0] = [597, 566, 267, 6], z = 74;
      b.shell({ w, h, y0, r: 12, side: 16, top: 22, bottom: 18, front: [[0, d], [h, d]], back: [[0, 0], [h, 0]], edge: 10, notch: { x0: -241, x1: 241, deep: 13, r: 8, z } });
      const board = (y, tall) => b.add('tolex', brick(w - 30, tall, 14, 2), at(0, y0 + y + tall / 2, d - 9), true);
      board(17, 24); board(h - 60, 44);
      for (const s of [-1, 1]) b.add('tolex', brick(12, h - 80, 14, 2), at(s * (w / 2 - 20), y0 + h / 2 - 8, d - 9), true);
      b.add('cloth', sheet(-w / 2 + 16, w / 2 - 16, 34, h - 54, () => d - 10), at(0, y0, 0), true);
      b.add('brown', brick(150, 24, 2.4, 0.8), at(0, y0 + h - 36, d - 1));
      for (const x of [-w / 2 + 42, w / 2 - 42]) { b.put(FITTING.screw(4), at(x, y0 + h - 40, d - 2)); b.put(FITTING.screw(4), at(x, y0 + 28, d - 2)); }
      const back = new THREE.Matrix4().makeBasis(V(-1, 0, 0), V(0, 0, 1), V(0, 1, 0));
      b.panelAt(at(237, y0 + h - 13.4, z - 66).multiply(back), true);
      b.strapHandle({ x: 0, y: y0 + h, z: 138, long: 178, lift: 30, wide: 25, metal: 'chrome', strap: 'brown', plate: null });
      b.backBoards({ w, h, y0, side: 16, z: 10, boards: [[18, 180], [372, h - 38]], speakers: { y: 270, xs: [-128, 128], ys: [150, 396], r: 124, z: d - 26 }, fabric: 'tolex' });
      b.casters({ x: w / 2 - 50, z: [36, d - 36], tall: y0, foot: true });
    },
  },
};
/** 箱の表皮。tile = 模様1つの大きさ mm */
const SKIN = {
  fender: { color: '#141415', roughness: 0.52, bump: () => leather(300), tile: 42, scale: 1.3 },
  marshall: { color: '#131416', roughness: 0.55, bump: () => leather(240, 1.5), tile: 52, scale: 1.5 },
  get dsl() { return this.marshall; },
  orange: { color: '#cc6c1c', roughness: 0.6, bump: basket, tile: 40, scale: 1.1 },
  hartke: { color: '#161617', roughness: 0.95, bump: () => leather(900), tile: 40, scale: 1.6 }, // けば立った黒いカーペット
  vox: { color: '#17181a', roughness: 0.58, bump: basket, tile: 46, scale: 1.2 },
  jc: { color: '#141416', roughness: 0.55, bump: () => leather(260), tile: 60, scale: 0.9 },
  svt: { color: '#121214', roughness: 0.55, bump: () => leather(320), tile: 40, scale: 1 },
  bassman: { color: '#cfc6b6', roughness: 0.8, map: tweed },
};

/* ----- 組み立て ----- */
/** 同じ材質の形を1つにまとめながら箱を組む */
function builder(kind) {
  const heaps = new Map();
  let panel = null, tall = 0;
  /** fabric = 模様の大きさを保つため、絵の位置を実際の長さ（mm）から決める */
  const add = (name, geometry, matrix, fabric = name === 'tolex' || name === 'trim') => {
    const g = geometry.index ? geometry.toNonIndexed() : geometry.clone();
    if (matrix) g.applyMatrix4(matrix);
    if (fabric) {
      const { position, normal, uv } = g.attributes, way = V();
      for (let i = 0; i < position.count; i += 3) {
        way.set(0, 0, 0); for (let k = 0; k < 3; k++) way.x += abs(normal.getX(i + k)), way.y += abs(normal.getY(i + k)), way.z += abs(normal.getZ(i + k));
        for (let k = i; k < i + 3; k++) { const [x, y, z] = [position.getX(k), position.getY(k), position.getZ(k)]; if (way.z >= way.x && way.z >= way.y) uv.setXY(k, x, y); else if (way.x >= way.y) uv.setXY(k, z, y); else uv.setXY(k, x, z); }
      }
    }
    if (!heaps.has(name)) heaps.set(name, []);
    heaps.get(name).push(g);
  };
  const put = (list, matrix) => { for (const [name, geometry] of list) add(name, geometry, matrix); };
  const flat = (z) => () => z;
  const b = {
    add, put,
    /** 前と後ろが開いた箱。front と back は [高さ, z] の折れ線 */
    shell({ w, h, y0, r, side, top, bottom, front, back, edge, notch }) {
      const ys = [...front, ...back].map(([y]) => y).filter((y) => y > r && y < h - r), up = at(0, y0, 0), hole = (low = 0) => frameLine(-w / 2 + side, bottom, w / 2 - side, h - top - low, 2, ys);
      const [face, rear] = [along(front), along(back)];
      if (!notch) add('tolex', loft(frameLine(-w / 2, 0, w / 2, h, r, ys), [hole()], rounded(rear, face, edge * 0.7, edge)), up);
      else {
        add('tolex', loft(frameLine(-w / 2, 0, w / 2, h, r, ys), [hole()], rounded(flat(notch.z), face, 0, edge)), up);
        add('tolex', loft(frameLine(-w / 2, 0, w / 2, h, r, ys, notch), [hole(notch.deep * 0.6)], rounded(rear, flat(notch.z), edge * 0.4, 0)), up);
      }
      tall = max(tall, y0 + h);
    },
    panelAt(matrix, behind = false) { panel = { matrix, behind }; },
    corners({ w, h, y0, front, back, r, size, metal, which = ['bottom', 'topFront', 'topBack'], thick = 1.6, fronts = false }) {
      const piece = cornerCap(size, r, thick);
      for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) {
        const name = sy < 0 ? 'bottom' : sz > 0 ? 'topFront' : 'topBack';
        if (!which.includes(name) || (fronts && sz < 0)) continue;
        const g = mirrored(piece, sx, sy, sz), edge = sz > 0 ? front : back, y = sy > 0 ? h : 0, { position } = g.attributes;
        for (let i = 0; i < position.count; i++) position.setZ(i, position.getZ(i) + edge(y + position.getY(i))); // 傾いた面に沿わせる
        add(metal, g, at(sx * w / 2, y0 + y, 0));
      }
    },
    strapHandle({ x, y, z, long, lift, wide, metal, plate, strap: skin = 'black', turn = false }) {
      const spot = at(x, y, z); if (turn) spot.multiply(turned('Y', PI / 2));
      const base = plate ? 5 : 12;
      add(skin, strap(long, lift, wide, 5, plate ? 0.8 : 0.45), spot.clone().multiply(at(0, base, 0)));
      for (const s of [-1, 1]) {
        if (plate) { add(metal, brick(plate[0], plate[1], 9, 2.4), spot.clone().multiply(at(s * (long / 2 + 4), 4.5, 0)).multiply(turned('X', -PI / 2))); continue; }
        // 金具の輪で吊る形
        add(metal, spin([[8, 0], [7.4, 2.4], [0, 3.4]], 20), spot.clone().multiply(at(s * (long / 2 + 9), 0, 0)).multiply(turned('X', -PI / 2)));
        add(metal, brick(5, 9, 17, 1.6), spot.clone().multiply(at(s * (long / 2 + 3), 9, 0)));
      }
    },
    /** 箱の横の、手を入れるくぼみ */
    sideHandle(x, y, z) {
      const out = at(x, y, z).multiply(turned('Y', Math.sign(x) * PI / 2));
      add('black', loft(frameLine(-72, -120, 72, 120, 12), [frameLine(-48, -88, 48, 88, 8)], [{ z: () => 0, inset: 0 }, { z: () => 2.4, inset: 0 }, { z: () => 3.4, inset: 1.4 }]), out);
      add('hole', sheet(-49, 49, -89, 89, () => 0.4), out); // くぼみの中
      add('black', brick(94, 16, 5, 2), out.clone().multiply(at(0, -22, 2)));
      for (const u of [-60, 60]) for (const v of [-108, 0, 108]) put(FITTING.screw(3.6), out.clone().multiply(at(u, v, 3.2)));
    },
    board({ w, y0, y1, z, fabric = 'matte' }) { add(fabric, sheet(-w / 2, w / 2, y0, y1, flat(0)), at(0, 0, z).multiply(turned('Y', PI)), true); },
    /** 後ろが開いた箱の裏。板のすき間からスピーカーの裏が見える */
    backBoards({ w, h, y0, side, z, boards, speakers, fabric = 'tolex' }) {
      const wide = w - side * 2 + 2;
      for (const [low, high] of boards) add(fabric, brick(wide, high - low, 9, 1), at(0, y0 + (low + high) / 2, z + 4).multiply(turned('Y', PI)), true);
      add('matte', sheet(-wide / 2, wide / 2, 10, h - 30, flat(0)), at(0, y0, speakers.z).multiply(turned('Y', PI)));
      for (const x of speakers.xs) for (const y of speakers.ys || [speakers.y]) {
        const spot = at(x, y0 + y, speakers.z - 2).multiply(turned('Y', PI)), k = speakers.r / 150;
        add('matte', spin([[150 * k, 0], [148 * k, 8], [118 * k, 40], [62 * k, 74], [58 * k, 78]], 36), spot);
        add('grey', spin([[74 * k, 76], [76 * k, 80], [76 * k, 112], [72 * k, 116], [0, 116]], 32), spot);
      }
    },
    casters({ x, z, tall: up, foot = false }) {
      for (const s of [-1, 1]) for (const p of z) {
        if (foot) { add('matte', spin([[15, 0], [13, up]], 16), at(s * x, 0, p).multiply(turned('X', -PI / 2))); continue; }
        const r = up * 0.42;
        add('matte', spin([[r * 0.4, -11], [r, -11], [r, 11], [r * 0.4, 11]], 24), at(s * x, r, p - 8).multiply(turned('Y', PI / 2)));
        add('steel', brick(30, up - r, 4, 1), at(s * x - 14, r + (up - r) / 2, p).multiply(turned('Y', PI / 2))); add('steel', brick(30, up - r, 4, 1), at(s * x + 14, r + (up - r) / 2, p).multiply(turned('Y', PI / 2)));
        add('steel', brick(62, 50, 3, 1), at(s * x, up - 1.6, p).multiply(turned('X', PI / 2)));
      }
    },
  };
  AMP[kind].build(b);
  return { heaps, put, add, panel: () => panel, tall: () => tall };
}
function merge(list) {
  const total = list.reduce((s, g) => s + g.attributes.position.count, 0), out = new THREE.BufferGeometry();
  for (const [name, size] of [['position', 3], ['normal', 3], ['uv', 2]]) {
    const all = new Float32Array(total * size);
    let from = 0;
    for (const g of list) { all.set(g.attributes[name].array, from); from += g.attributes[name].array.length; }
    out.setAttribute(name, new THREE.BufferAttribute(all, size));
  }
  return out;
}

/** 材質を名前で返す。初めて使うときに作る */
function materials(kind) {
  const made = {}, { panel } = AMP[kind], [w, h] = panel.size;
  const art = () => {
    // 金属のパネルは、印字だけ金属でなくする（mask）。絵の色 → 金属の色
    const base = { brass: '#b38f4b', steel: '#a9acb0', mirror: '#5f6367' }[panel.art];
    const c = canvas(w * DENSE, h * DENSE), g = c.getContext('2d');
    if (base) { g.fillStyle = base; g.fillRect(0, 0, c.width, c.height); }
    g.scale(DENSE, DENSE);
    panel.draw(pen(g, h), w, h, panel.knobs);
    const map = texture(c);
    if (!base) return new THREE.MeshStandardMaterial({ map, roughness: 0.42, metalness: 0.05 });
    if (panel.art !== 'mirror') return new THREE.MeshStandardMaterial({ map, roughness: 0.42, metalness: 0.62 });
    const m = canvas(w * DENSE, h * DENSE), k = m.getContext('2d');
    k.fillStyle = 'rgb(0,30,255)'; k.fillRect(0, 0, m.width, m.height); // 緑 = 粗さ、青 = 金属
    k.scale(DENSE, DENSE);
    const mask = pen(k, h), text = mask.text;
    mask.text = (words, x, y, size, color, style) => text(words, x, y, size, 'rgb(0,150,0)', style);
    panel.draw(mask, w, h, panel.knobs);
    const metal = texture(m, { color: false });
    return new THREE.MeshStandardMaterial({ map, roughness: 1, metalness: 1, roughnessMap: metal, metalnessMap: metal });
  };
  const skin = () => {
    const { color, roughness, bump, map, tile, scale } = SKIN[kind];
    return new THREE.MeshStandardMaterial({ color, roughness, ...(map ? { map: map() } : { bumpMap: texture(bump(), { color: false, tile: [tile, tile] }), bumpScale: scale }) });
  };
  const special = {
    panel: art, tolex: skin,
    trim: () => new THREE.MeshStandardMaterial({ color: '#1d1d20', roughness: 0.5 }),
    cloth: () => new THREE.MeshStandardMaterial({ map: CLOTH[kind](), roughness: 0.82 }),
    mesh: () => new THREE.MeshStandardMaterial({ map: meshArt(), color: '#1b1b1e', roughness: 0.6, transparent: true, depthWrite: false }),
    ...(kind === 'hartke' && { cone: () => new THREE.MeshStandardMaterial({ color: '#d3d6da', roughness: 0.32, metalness: 0.75 }) }), // アルミの振動板。ほかのアンプは、網から透けて見えるだけ
    dial: () => new THREE.MeshStandardMaterial({ map: texture(dialArt()), roughness: 0.3 }),
    cap: () => new THREE.MeshStandardMaterial({ map: texture(spunArt(0)), roughness: 0.3, metalness: 0.8 }),
    line: () => new THREE.MeshStandardMaterial({ map: texture(spunArt(0.5)), roughness: 0.36, metalness: 0.7 }),
  };
  return { made, of: (name) => (made[name] ||= Object.assign((special[name] || (() => new THREE.MeshStandardMaterial(LOOK[name])))(), { name })) };
}

/** 3Dのあるアンプの名前 */
export const AMP_KINDS = Object.keys(AMP);
/** 操作パネルに出るノブの名前。実物に無いつまみは null になる */
export const AMP_DIALS = ['gain', 'bass', 'mid', 'treble', 'master', 'presence', 'cut'];

/**
 * アンプ1台。kind = AMPS の名前
 *  object  1 = 1m。床が y = 0、左右の真ん中が x = 0、客席側が +z
 *  knobs   AMP_DIALS の名前。実物に無いものは null。OR120 は fac・drive、HA3500 は solid・comp、残響と揺れのあるアンプは reverb・speed・depth も入る。
 *  sliders HA3500 の eq1〜eq10（30Hz〜8kHz）。{ node, turn(v), label, at, up, reach = 中央から端までの長さ }。ほかは空
 *          { node: 回る部品（userData.knob に名前）, turn(v): 0〜1 で回す, at: 軸の根元, axis: 軸の向き（手前）, up: 真上の目盛りの向き, from と sweep: 0 の位置と回る幅（ラジアン。上から右回りに −from 〜 −from + sweep）, label: 実物の印字 }
 *          at・axis・up は object の中の座標。値が増えると、手前から見て右に回る
 *  modes   音の出し方の名前（JCM2000 だけ。ほかは空）。setMode(名前) で、knobs の gain と master がそのチャンネルのノブに替わり、ボタンとランプも変わる。
 *  jacks   入力の差し込み口。{ 名前: { at, axis, up } }。並びの先頭がはじめの所。setJack(名前) で、そのチャンネルのノブに替わる
 *          使っていないチャンネルのノブは userData.knob が null になる（最後の位置のまま残る）
 *  panel   { center, normal, up, width, height }。カメラを寄せる位置。AC30 と Bassman は天板にあり、後ろから読む
 *  size    全体の大きさ（m）
 *  dispose() 使い終わったら呼ぶ
 */
export function createAmpPanel(kind) {
  if (!Object.hasOwn(AMP, kind)) throw new Error(`アンプ ${kind} の3Dは無い`);
  const { panel } = AMP[kind], [w, h] = panel.size, { made, of } = materials(kind), work = builder(kind), { matrix } = work.panel();
  const object = new THREE.Group(), inner = new THREE.Group(), geometries = [];
  object.name = `amp:${kind}`;
  inner.scale.setScalar(0.001);
  object.add(inner);
  const mesh = (name, geometry, parent) => { const m = new THREE.Mesh(geometry, of(name)); m.name = name; m.castShadow = m.receiveShadow = true; geometries.push(geometry); parent.add(m); return m; };

  // パネルの板。裏まわりは黒い箱
  const board = new THREE.PlaneGeometry(w, h).translate(w / 2, h / 2, 1.5);
  work.add('panel', board, matrix);
  work.add('matte', brick(w, h, 1.4, 0.1).translate(w / 2, h / 2, 0.7), matrix);
  for (const [name, x, y, ...options] of panel.fit) work.put(FITTING[name](...options), matrix.clone().multiply(at(x, y, 1.5)));

  // ノブ。同じ種類の形は1組だけ作る。回さない飾りは箱と一緒にまとめる
  const knobs = Object.fromEntries(AMP_DIALS.map((id) => [id, null])), turn3 = new THREE.Quaternion().setFromRotationMatrix(matrix), types = {};
  const typeOf = (name) => (types[name] ||= (() => {
    const type = KNOBS[name], parts = type.parts(), heaps = new Map();
    for (const [material, g] of parts) heaps.set(material, [...(heaps.get(material) || []), g.index ? g.toNonIndexed() : g]);
    return { ...type, list: parts, shared: [...heaps].map(([material, list]) => [material, merge(list)]), angle: (v) => (type.from - type.sweep * v) * RAD };
  })());
  const live = [];
  for (const [label, x, y, id, channel = null, look = panel.knob] of panel.knobs) {
    const type = typeOf(look), spot = matrix.clone().multiply(at(x, y, 1.5));
    if (!id) { work.put(type.list, spot.multiply(turned('Z', type.angle(0.5)))); continue; }
    const holder = new THREE.Group(), node = new THREE.Group();
    holder.position.setFromMatrixPosition(spot); holder.quaternion.copy(turn3);
    holder.add(node); inner.add(holder);
    node.name = `knob:${id}`;
    for (const [name, geometry] of type.shared) mesh(name, geometry, node);
    const turn = (v) => { node.rotation.z = type.angle(min(1, max(0, Number(v) || 0))); };
    turn(0.5);
    const knob = { node, turn, label, at: holder.position.clone().multiplyScalar(0.001), axis: V(0, 0, 1).applyQuaternion(turn3), up: V(0, 1, 0).applyQuaternion(turn3), from: type.from * RAD, sweep: type.sweep * RAD };
    live.push([id, channel, knob]);
  }
  // 上下に動くスライダー。値 0〜1 が下から上
  const sliders = {};
  let fader = null;
  for (const [label, x, y, id, reach] of panel.sliders || []) {
    const node = new THREE.Group(), holder = new THREE.Group(), spot = matrix.clone().multiply(at(x, y, 1.5));
    holder.position.setFromMatrixPosition(spot); holder.quaternion.copy(turn3); holder.add(node); inner.add(holder);
    node.name = `slider:${id}`;
    for (const [name, geometry] of fader ||= FITTING.fader()) mesh(name, geometry, node).userData.slider = id;
    const turn = (v) => { node.position.y = reach * (2 * min(1, max(0, Number(v) || 0)) - 1); };
    turn(0.5);
    sliders[id] = { node, turn, label, at: holder.position.clone().multiplyScalar(0.001), up: V(0, 1, 0).applyQuaternion(turn3), reach: reach / 1000 };
  }
  // チャンネルのあるアンプの、押し込むボタンと光るランプ
  const buttons = {}, lights = {};
  for (const [channel, [x, y]] of Object.entries(panel.buttons || {})) {
    const node = buttons[channel] = new THREE.Group();
    node.applyMatrix4(matrix.clone().multiply(at(x, y, 1.5)));
    node.userData.up = node.position.clone(); inner.add(node);
    for (const [name, geometry] of FITTING.button()) mesh(name, geometry, node);
  }
  for (const [channel, [x, y, color]] of Object.entries(panel.lights || {})) {
    lights[channel] = made[`light:${channel}`] = new THREE.MeshStandardMaterial({ color: new THREE.Color(color).multiplyScalar(0.25), roughness: 0.2, emissive: color, emissiveIntensity: 0 });
    mesh(`light:${channel}`, FITTING.dot(2)[0][1].applyMatrix4(matrix.clone().multiply(at(x, y, 1.5))), inner);
  }
  const modes = Object.keys(panel.modes || {});
  const holes = panel.fit.filter(([name]) => name === 'jack'), jacks = Object.fromEntries(Object.entries(panel.jacks).map(([id, [n]]) => {
    const [, x, y] = holes[n];
    return [id, { at: V(0, 0, 0).setFromMatrixPosition(matrix.clone().multiply(at(x, y, 1.5))).multiplyScalar(0.001), axis: V(0, 0, 1).applyQuaternion(turn3), up: V(0, 1, 0).applyQuaternion(turn3) }];
  }));
  const using = { mode: null, jack: null }; // 音の出し方と差し込み口が選ぶ、使うチャンネル
  const choose = () => {
    for (const [id, own] of live) if (own) knobs[id] = null;
    for (const [id, own, knob] of live) {
      const on = !own || own === using.mode || own === using.jack;
      if (on) knobs[id] = knob;
      knob.node.traverse((o) => { o.userData.knob = on ? id : null; });
    }
  };
  const setJack = (id) => { using.jack = (panel.jacks[id] || Object.values(panel.jacks)[0])[1] || null; choose(); };
  const setMode = (mode) => {
    const [channel, pressed = null] = panel.modes?.[mode] || panel.modes?.[modes[0]] || [null];
    using.mode = channel; choose();
    for (const [name, node] of Object.entries(buttons)) node.position.copy(node.userData.up).addScaledVector(V(0, 0, 1).applyQuaternion(turn3), name === pressed ? -2.4 : 0);
    for (const [name, material] of Object.entries(lights)) material.emissiveIntensity = name === channel ? 1.4 : 0;
  };
  setJack();
  setMode(modes[0]);
  for (const [name, list] of work.heaps) mesh(name, merge(list), inner);
  const box = new THREE.Box3().setFromObject(object);
  return {
    object, knobs, sliders, modes, setMode, jacks, setJack,
    panel: { center: V(w / 2, h / 2, 1.5).applyMatrix4(matrix).multiplyScalar(0.001), normal: V(0, 0, 1).applyQuaternion(turn3), up: V(0, 1, 0).applyQuaternion(turn3), width: w / 1000, height: h / 1000 },
    size: box.getSize(V()),
    dispose() {
      for (const g of new Set(geometries)) g.dispose();
      for (const m of Object.values(made)) { for (const key of ['map', 'bumpMap', 'roughnessMap']) m[key]?.dispose(); m.dispose(); }
    },
  };
}

/* 形の道具は、スネアの3D（snare_model.js）でも使う */
export { crease, grid, loft, frameLine, brick, spin, fluted, cord, canvas, texture };
