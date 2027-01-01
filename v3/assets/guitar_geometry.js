/* 楽器の3D: 面と輪郭を作る道具。組み立ては guitar_build.js */
import * as THREE from './toon/vendor/three.module.js';
import { PI, lerp, V, outline } from './face_shapes.js';
import { MM } from './guitar_rules.js';

export const flat = (shape, z) => new THREE.ShapeGeometry(shape, 4).translate(0, 0, z);
export const circle = (r, x, y, z, segments = 16) => new THREE.CircleGeometry(r, segments).translate(x, y, z);
/** 点をつないだ平らな線。閉じた線は最初と最後を同じ点にする。height(y) = 面の高さ */
export function strokes(lines, width, height) {
  const list = [];
  for (const line of lines) {
    const closed = line.length > 2 && Math.hypot(line[0][0] - line.at(-1)[0], line[0][1] - line.at(-1)[1]) < 1e-6;
    const sides = line.slice(1).map(([x, y], i) => { const [px, py] = line[i]; const l = Math.hypot(x - px, y - py); return [(py - y) / l, (x - px) / l]; }); // 辺の左向き
    const rows = line.map(([x, y], i) => {
      const a = sides[i - 1] || (closed ? sides.at(-1) : sides[0]);
      const b = sides[i] || (closed ? sides[0] : sides.at(-1));
      const m = [a[0] + b[0], a[1] + b[1]];
      const k = width / Math.max(0.5, m[0] ** 2 + m[1] ** 2);
      return [[x + m[0] * k, y + m[1] * k, height(y)], [x - m[0] * k, y - m[1] * k, height(y)]];
    });
    rows.slice(1).forEach(([l, r], i) => { const [pl, pr] = rows[i]; list.push(...pl, ...pr, ...r, ...pl, ...r, ...l); });
  }
  return flatMesh(list);
}
/** 頂点の並びから面を作る */
export function flatMesh(list) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(list, 3));
  g.computeVertexNormals();
  return g;
}
/** バインディングの丸みで、隣の面となめらかにつなぐ角度の上限。これより鋭い角は、角のまま残す */
const CREASE = Math.cos(PI / 4);
/** 単位ベクトルの並び（辺や断面の区間の法線）の、i 番目から見た j 番目との境目の法線 */
export function blend(list, i, j) {
  const [a, b] = [list[i], list[j]];
  if (!b || a[0] * b[0] + a[1] * b[1] < CREASE) return a;
  const l = Math.hypot(a[0] + b[0], a[1] + b[1]);
  return [(a[0] + b[0]) / l, (a[1] + b[1]) / l];
}
/* ----- 胴の表。細かい網目にして、頂点の色でぼかしと木目を出す ----- */
/*
 * 点から輪郭（折れ線）までの距離。胴の表は頂点ごとに何度も測るので、辺を続きの束に分けて囲む四角を覚え、
 * 四角が今の一番近い距離より遠い束は飛ばす（結果は全部の辺を調べたときと同じ）。輪郭は、一度測ったら書き換えない
 */
const EDGE_RUN = 12;
const edgeRuns = new WeakMap(); // 輪郭 → { boxes: [左, 下, 右, 上, …], last: 前に一番近かった束 }
function runsOf(poly) {
  let runs = edgeRuns.get(poly);
  if (runs) return runs;
  const boxes = [];
  for (let from = 0; from < poly.length; from += EDGE_RUN) {
    let [left, low, right, high] = [Infinity, Infinity, -Infinity, -Infinity];
    for (let i = from - 1; i < Math.min(from + EDGE_RUN, poly.length); i++) {
      const [x, y] = poly[(i + poly.length) % poly.length];
      [left, low, right, high] = [Math.min(left, x), Math.min(low, y), Math.max(right, x), Math.max(high, y)];
    }
    boxes.push(left, low, right, high);
  }
  edgeRuns.set(poly, (runs = { boxes, last: 0 }));
  return runs;
}
export function toEdge(poly, x, y) {
  const runs = runsOf(poly);
  const { boxes, last } = runs;
  let best = Infinity;
  const look = (run) => {
    const end = Math.min((run + 1) * EDGE_RUN, poly.length);
    for (let i = run * EDGE_RUN; i < end; i++) {
      const [ax, ay] = poly[i ? i - 1 : poly.length - 1];
      const dx = poly[i][0] - ax;
      const dy = poly[i][1] - ay;
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
      const d = (x - ax - dx * t) ** 2 + (y - ay - dy * t) ** 2;
      if (d < best) { best = d; runs.last = run; }
    }
  };
  if (last * 4 < boxes.length) look(last); // 隣の頂点は近いので、先に調べると飛ばせる束が増える
  for (let run = 0; run * 4 < boxes.length; run++) {
    if (run === last) continue;
    const dx = Math.max(boxes[run * 4] - x, 0, x - boxes[run * 4 + 2]);
    const dy = Math.max(boxes[run * 4 + 1] - y, 0, y - boxes[run * 4 + 3]);
    if (dx * dx + dy * dy < best) look(run);
  }
  return Math.sqrt(best);
}
/** 輪郭からの距離。toEdge と違い、縁の全体から決めるので、どこでもなめらかに変わる（縁の近くは同じ、真ん中は少し短い）。外側は負 */
export function softEdge(poly) {
  const line = simplify([...poly, poly[0]], 0.0002);
  const run = (s, d) => { const q = d * d + s * s; return s / (4 * d * d * q * q) + 3 * s / (8 * d ** 4 * q) + 3 * Math.atan(s / d) / (8 * d ** 5); }; // 1 / 距離^6 を、辺に沿って足す
  return (x, y) => {
    let sum = 0;
    for (let i = 1; i < line.length; i++) {
      const [ax, ay] = line[i - 1];
      const [dx, dy] = [line[i][0] - ax, line[i][1] - ay];
      const long = Math.hypot(dx, dy);
      if (long < 1e-9) continue;
      const s = ((x - ax) * dx + (y - ay) * dy) / long;
      const d = Math.max(1e-4, Math.abs((x - ax) * dy - (y - ay) * dx) / long);
      sum += run(long - s, d) + run(s, d);
    }
    const near = (3 * PI / 8 / Math.max(sum, 1e-9)) ** 0.2;
    return underLine(poly, x, y) ? near : -near;
  };
}
/** 輪郭の中を、一辺が size 以下の三角形に割る。隣り合う三角形は同じ辺を同じように割るので、すき間ができない */
function mesh2d(poly, size, rough = null, holes = []) {
  const outer = poly.filter(([x, y], i) => { const [px, py] = poly[(i + poly.length - 1) % poly.length]; return Math.hypot(x - px, y - py) > 1e-5; });
  const points = [...outer, ...holes.flat()];
  const flat = (list) => list.map(([x, y]) => new THREE.Vector2(x, y));
  const out = [];
  // rough[2](a, b) を渡すと、その辺を割るかを辺ごとに決める（曲がった向きだけ細かくする）
  // rough = [一番大きい一辺, 細かくする所か] を渡すと、その所にかかる辺だけ size まで割る。辺の両端だけで決めるので、すき間はできない
  const near = (a, b) => {
    const n = Math.ceil(Math.hypot(a[0] - b[0], a[1] - b[1]) / size);
    for (let i = 0; i <= n; i++) if (rough[1](lerp(a[0], b[0], i / n), lerp(a[1], b[1], i / n))) return true;
    return false;
  };
  const long = (a, b) => {
    const l = Math.hypot(a[0] - b[0], a[1] - b[1]);
    return l > size && (!rough || l > rough[0] || (rough[2] ? rough[2](a, b) : near(a, b)));
  };
  const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  function split(a, b, c, depth) {
    const cut = [long(a, b), long(b, c), long(c, a)];
    const count = cut.filter(Boolean).length;
    if (!count || depth > 12) { out.push(a, b, c); return; }
    const next = (p, q, r) => split(p, q, r, depth + 1);
    if (count === 3) {
      const ab = mid(a, b);
      const bc = mid(b, c);
      const ca = mid(c, a);
      next(a, ab, ca); next(ab, b, bc); next(ca, bc, c); next(ab, bc, ca);
      return;
    }
    // 割る辺が ab（2本なら ab と bc）になるように回す
    let [p, q, r] = [a, b, c];
    let [x, y] = cut;
    for (let i = 0; i < 2 && !(x && (count === 1 || y)); i++) {
      [p, q, r] = [q, r, p];
      [x, y] = [cut[(i + 1) % 3], cut[(i + 2) % 3]];
    }
    const pq = mid(p, q);
    if (count === 1) { next(p, pq, r); next(pq, q, r); return; }
    const qr = mid(q, r);
    next(pq, q, qr); next(p, pq, qr); next(p, qr, r);
  }
  for (const [i, j, k] of THREE.ShapeUtils.triangulateShape(flat(outer), holes.map(flat))) {
    let [a, b, c] = [points[i], points[j], points[k]];
    if ((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]) < 0) [b, c] = [c, b];
    split(a, b, c, 0);
  }
  return out;
}
export const smooth = (t) => { const k = Math.max(0, Math.min(1, t)); return k * k * (3 - 2 * k); };
/** 押し出した胴から、表の平らな面（z）を除く */
export function withoutFront(geo, z) {
  const flat = geo.index ? geo.toNonIndexed() : geo;
  const { position, normal, uv } = flat.attributes;
  const keep = [];
  for (let i = 0; i < position.count; i += 3) {
    if (![0, 1, 2].every((j) => Math.abs(position.getZ(i + j) - z) < 1e-5)) keep.push(i, i + 1, i + 2);
  }
  const out = new THREE.BufferGeometry();
  for (const [name, from] of Object.entries({ position, normal, uv })) {
    if (from) out.setAttribute(name, new THREE.Float32BufferAttribute(keep.flatMap((i) => Array.from({ length: from.itemSize }, (_, j) => from.array[i * from.itemSize + j])), from.itemSize));
  }
  return out;
}
/** 穴のある平らな面。前を向く */
export function flatFace(outer, holes, z) {
  const points = outer.map((v) => v.clone());
  if (points[0].distanceTo(points.at(-1)) < 1e-9) points.pop();
  const cuts = holes.map((hole) => hole.map(([x, y]) => new THREE.Vector2(x, y)));
  const faces = THREE.ShapeUtils.triangulateShape(points, cuts);
  const all = [...points, ...cuts.flat()];
  const position = faces.flatMap(([i, j, k]) => {
    const ccw = (all[j].x - all[i].x) * (all[k].y - all[i].y) - (all[j].y - all[i].y) * (all[k].x - all[i].x) > 0;
    return (ccw ? [i, j, k] : [i, k, j]).flatMap((n) => [all[n].x, all[n].y, z]);
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.computeVertexNormals();
  return g;
}
/*
 * 胴の表の計算は作る時間の大きな部分なので、金具の色だけ違う組み立てでは使い回す。
 * 同じ中身の面は1つだけ持つ（部品を変えても胴の表はほとんど同じ）。点の数が FACE_LIMIT を超えたら全部捨てる
 */
const FACE_LIMIT = 1.5e6; // 1点36バイトで約54MB
const faceSets = new Map(); // 指定 → 面の並び
const facePool = new Map(); // 中身の目印 → 面
let facePoints = 0;
const FACE_KEYS = ['position', 'normal', 'colors'];
const bits = (a) => new Uint32Array(a.buffer);
function shared(face) {
  let hash = face.position.length;
  for (const k of FACE_KEYS) {
    const a = bits(face[k]);
    for (let i = 0; i < a.length; i++) hash = Math.imul(hash ^ a[i], 0x01000193);
  }
  const old = facePool.get(hash);
  if (old && FACE_KEYS.every((k) => { const a = bits(old[k]), b = bits(face[k]); return a.length === b.length && a.every((v, i) => v === b[i]); })) return old;
  facePool.set(hash, face);
  facePoints += face.position.length / 3;
  return face;
}
/** sign = 金具の色のほかの指定すべて。topFace を呼ぶ順が同じなので、next と keep で順に出し入れする */
export function faceMemo(sign) {
  if (facePoints > FACE_LIMIT) { faceSets.clear(); facePool.clear(); facePoints = 0; }
  const set = faceSets.get(sign) || [];
  faceSets.set(sign, set);
  let at = -1;
  return { next: () => set[++at] || null, keep: (face) => { set[at] = shared(face); } };
}
/** 胴の表。height(x, y) = 高さ、color(x, y) = 色、finish = 質感 */
export function topFace(b, poly, size, height, color, finish = 'body', coarse = null, holes = [], calm = 0) {
  // calm = 縁からこの幅の光り方は、その内側の傾きに合わせる。縁の外の高さを混ぜると、縁に沿って映り込みがギザギザになる
  // holes = 面にあける穴の輪郭
  // coarse = [一辺, 細かくする所か] を渡すと、ほかの所は一辺まで粗くする（色が場所で変わらない面に使う）
  // size = [横, 縦] を渡すと、縦横で網目の細かさを変える（横じまは縦だけ細かくする）
  if (b.far) [size, coarse, calm] = [0.03, null, 0];
  const kept = b.faces?.next();
  if (kept) return addFace(b, kept, finish);
  const [sx, sy] = Array.isArray(size) ? size : [size, size];
  const k = sx / sy;
  const corners = mesh2d(poly.map(([x, y]) => [x, y * k]), sx, coarse, holes.map((hole) => hole.map(([x, y]) => [x, y * k]))).map(([x, y]) => [x, y / k]);
  const position = new Float32Array(corners.length * 3);
  const normal = new Float32Array(corners.length * 3);
  const seen = new Map();
  const colors = []; // 頂点の順
  corners.forEach(([x, y], i) => {
    const key = Math.round(x * 1e5) * 1e7 + Math.round(y * 1e5); // 0.01mm で同じ点
    let v = seen.get(key);
    if (!v) {
      const e = 0.004;
      const z = height(x, y);
      let [nx, ny] = [x, y]; // 傾きを測る場所
      const near = calm ? toEdge(poly, x, y) : 1;
      if (near < calm) {
        const ways = Array.from({ length: 8 }, (_, w) => [x + (calm - near) * Math.cos(w * PI / 4), y + (calm - near) * Math.sin(w * PI / 4)]);
        const deep = (at) => (underLine(poly, ...at) ? toEdge(poly, ...at) : -1);
        [nx, ny] = ways.reduce((best, at) => (deep(at) > deep(best) ? at : best));
      }
      const n = V(-(height(nx + e, ny) - height(nx - e, ny)) / (2 * e), -(height(nx, ny + e) - height(nx, ny - e)) / (2 * e), 1).normalize();
      seen.set(key, (v = { z, n, c: color(x, y) }));
    }
    position.set([x, y, v.z], i * 3);
    v.n.toArray(normal, i * 3);
    colors.push(v.c);
  });
  const face = { position, normal, colors: new Float32Array(colors.length * 3) };
  colors.forEach((c, i) => c.toArray(face.colors, i * 3));
  b.faces?.keep(face);
  addFace(b, face, finish);
}
function addFace(b, { position, normal, colors }, finish) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(position, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(normal, 3));
  const c = new THREE.Color();
  b.add(g, '#ffffff', { vertex: (i) => c.fromArray(colors, i * 3), finish });
}
/** 胴の表の網目は、下の胴の面より少し浮く。横から向こうが透けないように、輪郭に沿って base の高さまでの壁を立てる */
export function skirt(b, poly, base, height, color, finish = 'body') {
  const line = simplify([...poly, poly[0]], 0.0003); // 壁は細かい点が要らない（面の数を抑える）
  const area = poly.reduce((sum, [x, y], i) => sum + x * poly[(i + 1) % poly.length][1] - poly[(i + 1) % poly.length][0] * y, 0);
  if (area < 0) line.reverse(); // 外を向くように、反時計回りにそろえる
  const position = [];
  const colors = [];
  const wall = (p, q) => {
    const mid = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
    const [zp, zq, zm] = [p, q, mid].map(([x, y]) => height(x, y));
    const long = Math.hypot(q[0] - p[0], q[1] - p[1]);
    if (long > 0.06 || (long > 0.001 && Math.abs(zm - (zp + zq) / 2) > 0.0002)) { wall(p, mid); wall(mid, q); return; }
    const [cp, cq] = [color(...p), color(...q)];
    const [bp, bq] = [zp, zq].map((z) => Math.min(base, z - 0.0005)); // 面が base より低い所（表の削り）では、面より上に壁を立てない
    position.push(...p, bp, ...q, bq, ...q, zq, ...p, bp, ...q, zq, ...p, zp);
    colors.push(cp, cq, cq, cp, cq, cp);
  };
  line.slice(1).forEach((q, i) => wall(line[i], q));
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.computeVertexNormals();
  b.add(smoothNormals(g), '#ffffff', { vertex: (i) => colors[i], finish });
}
/** 点を間引く。もとの線から tolerance より離れない */
export function simplify(list, tolerance) {
  if (list.length < 3) return list;
  const [a, b] = [list[0], list.at(-1)];
  const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
  let far = 0;
  let at = 0;
  list.forEach(([x, y], i) => {
    const d = l > 1e-9 ? Math.abs((b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0])) / l : Math.hypot(x - a[0], y - a[1]);
    if (d > far) { far = d; at = i; }
  });
  return far <= tolerance ? [a, b] : [...simplify(list.slice(0, at + 1), tolerance).slice(0, -1), ...simplify(list.slice(at), tolerance)];
}
/** 胴の横の面に、差し込み口の丸い穴をあける。穴のまわりの三角形は細かく割って、中に入る分を除く */
export function punch(geo, { centre, out }) {
  const flat = geo.index ? geo.toNonIndexed() : geo;
  const names = Object.keys(flat.attributes);
  const sizes = names.map((name) => flat.attributes[name].itemSize);
  const start = sizes.map((_, i) => sizes.slice(0, i).reduce((a, c) => a + c, 0));
  const spot = names.indexOf('position');
  const where = (v) => new THREE.Vector3().fromArray(v, start[spot]);
  const kept = names.map(() => []);
  const radius = 11 * MM;
  const from = new THREE.Vector3();
  const split = (tri) => {
    const points = tri.map(where);
    const near = new THREE.Triangle(...points);
    // 穴の軸に沿って見た、三角形までの近さ
    const onAxis = (q) => { from.subVectors(q, centre); return from.addScaledVector(out, -from.dot(out)).length(); };
    const edges = [0, 1, 2].map((i) => points[i].distanceTo(points[(i + 1) % 3]));
    const long = Math.max(...edges);
    const middle = near.getMidpoint(new THREE.Vector3());
    const beside = Math.abs(from.subVectors(middle, centre).dot(out)) < 16 * MM + long; // 反対側の面には触れない
    if (beside && onAxis(middle) < radius + long && long > MM) {
      const i = edges.indexOf(long);
      const [a, c, d] = [tri[i], tri[(i + 1) % 3], tri[(i + 2) % 3]];
      const half = a.map((v, j) => (v + c[j]) / 2);
      split([a, half, d]);
      split([half, c, d]);
      return;
    }
    if (beside && onAxis(middle) < radius) return;
    for (const v of tri) names.forEach((_, i) => kept[i].push(...v.slice(start[i], start[i] + sizes[i])));
  };
  const count = flat.attributes.position.count;
  for (let i = 0; i < count; i += 3) {
    split([0, 1, 2].map((j) => names.flatMap((name, a) => Array.from({ length: sizes[a] }, (_, c) => flat.attributes[name].array[(i + j) * sizes[a] + c]))));
  }
  const made = new THREE.BufferGeometry();
  names.forEach((name, i) => made.setAttribute(name, new THREE.Float32BufferAttribute(kept[i], sizes[i])));
  return made;
}
/** 面の大きい板を、一辺が step 以下の三角形に割る。盛り上がりに沿って曲げる前に呼ぶ */
export function finer(geo, step) {
  const flat = geo.index ? geo.toNonIndexed() : geo;
  const [position, normal] = ['position', 'normal'].map((name) => flat.attributes[name].array);
  const out = [[], []];
  const split = (tri) => {
    const long = [0, 1, 2].map((i) => Math.hypot(...[0, 1, 2].map((k) => tri[i][k] - tri[(i + 1) % 3][k])));
    const i = long.indexOf(Math.max(...long));
    if (long[i] <= step) { for (const v of tri) { out[0].push(...v.slice(0, 3)); out[1].push(...v.slice(3)); } return; }
    const [from, to, other] = [tri[i], tri[(i + 1) % 3], tri[(i + 2) % 3]];
    const middle = from.map((v, k) => (v + to[k]) / 2);
    split([from, middle, other]);
    split([middle, to, other]);
  };
  for (let i = 0; i < position.length; i += 9) split([0, 3, 6].map((j) => [...position.slice(i + j, i + j + 3), ...normal.slice(i + j, i + j + 3)]));
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(out[0], 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(out[1], 3));
  return g;
}
/** from から toward へ向かう半直線が、多角形の辺と最初に交わる点 */
export function rayHit(poly, [fx, fy], [tx, ty]) {
  const [rx, ry] = [tx - fx, ty - fy];
  let best = null;
  poly.forEach(([x, y], i) => {
    const [nx, ny] = poly[(i + 1) % poly.length];
    const [sx, sy] = [nx - x, ny - y];
    const det = rx * sy - ry * sx;
    if (!det) return;
    const t = ((x - fx) * sy - (y - fy) * sx) / det;
    const v = ((x - fx) * ry - (y - fy) * rx) / det;
    if (t > 0 && v >= 0 && v <= 1 && (!best || t < best.t)) best = { t, x: fx + rx * t, y: fy + ry * t };
  });
  return best;
}
/**
 * 輪郭から width だけ内側までの帯（フチ）。辺ごとの四角と、角の扇を並べる。
 * 同じ色が重なるだけなので、角の先や深いえぐれでもつぶれたり外へはみ出したりしない
 * thrifty = なめらかな所は扇を省き、隣の辺と内側の点をそろえる（何枚も重ねる線で面を減らす）
 */
export function band(poly, width, z, thrifty = false, skip = null) { // skip(x, y) = 帯を描かない所
  const points = poly.filter(([x, y], i) => { const [px, py] = poly[(i + poly.length - 1) % poly.length]; return Math.hypot(x - px, y - py) > 1e-4; });
  let area = 0;
  points.forEach(([x, y], i) => { const [nx, ny] = points[(i + 1) % points.length]; area += x * ny - nx * y; });
  const turn = area > 0 ? 1 : -1; // 1 = 反時計回り
  const normals = points.map(([x, y], i) => {
    const [cx, cy] = points[(i + 1) % points.length];
    const l = Math.hypot(cx - x, cy - y);
    return [-(cy - y) / l * turn, (cx - x) / l * turn]; // 辺の内向き
  });
  const list = [];
  const triangle = (a, b, c) => {
    const ccw = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]) > 0;
    for (const [x, y] of ccw ? [a, b, c] : [a, c, b]) list.push(x, y, z);
  };
  points.forEach((a, i) => {
    const b = points[(i + 1) % points.length];
    if (skip?.(...a) && skip(...b)) return;
    const n = normals[i];
    const inner = (q, m) => [q[0] + m[0] * width, q[1] + m[1] * width];
    if (thrifty) {
      const before = normals.at(i - 1);
      const [low, high] = [blend(normals, i, (i + points.length - 1) % points.length), blend(normals, i, (i + 1) % points.length)];
      triangle(a, b, inner(b, high));
      triangle(a, inner(b, high), inner(a, low));
      if (n[0] * before[0] + n[1] * before[1] < CREASE) triangle(a, inner(a, n), inner(a, before));
      return;
    }
    triangle(a, b, inner(b, n));
    triangle(a, inner(b, n), inner(a, n));
    triangle(a, inner(a, n), inner(a, normals[(i + points.length - 1) % points.length]));
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(list, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(list.map((_, i) => (i % 3 === 2 ? 1 : 0)), 3));
  return g;
}
/**
 * フチの外側。胴の面取りと同じ断面をたどり、胴の一番外側まで色を付ける（外に胴の色を残さない）。
 * points は胴の押し出しと同じ点、flare は外への広がり、thick は面取りの厚み、rim は表の面の高さ
 */
export function bevelTrim(points, flare, thick, segments, rim, lift = 0.0025, tall = 0.0015, top = 0.0008) {
  const pts = points.filter((p, i) => p.distanceTo(points[(i + points.length - 1) % points.length]) > 1e-6);
  const n = pts.length;
  const turn = THREE.ShapeUtils.area(pts) > 0 ? 1 : -1;
  const normals = pts.map((a, i) => {
    const d = pts[(i + 1) % n].clone().sub(a).normalize();
    return new THREE.Vector2(d.y * turn, -d.x * turn); // 辺の外向き
  });
  const miters = pts.map((_, i) => {
    const a = normals[(i + n - 1) % n];
    const b = normals[i];
    const v = a.clone().add(b).divideScalar(Math.max(0.05, 1 + a.dot(b)));
    if (v.lengthSq() > 2) v.multiplyScalar(Math.sqrt(2 / v.lengthSq())); // とがった角は伸ばしすぎない
    return v;
  });
  const rings = [];
  for (let k = 0; k <= segments; k++) {
    const t = k / segments * PI / 2;
    rings.push([k ? flare * Math.sin(t) + 0.0008 : -0.0004, rim - thick + thick * Math.cos(t) + (k ? top : lift + 0.0001)]); // 内側は表の帯に少し重ねる
  }
  rings.push([flare + 0.0008, rim - thick - tall]); // 側面の端まで
  const at = (i, [off, z]) => V(pts[i].x + miters[i].x * off, pts[i].y + miters[i].y * off, z);
  // 法線は胴の丸みと同じく、輪郭に沿う向きと断面の向きの両方をなめらかにつなぐ。三角形ごとの法線だと面の境目が見える
  const sides = normals.map((v) => [v.x, v.y]);
  const steps = rings.slice(1).map(([off, z], k) => { const l = Math.hypot(off - rings[k][0], z - rings[k][1]); return [(rings[k][1] - z) / l, (off - rings[k][0]) / l]; }); // 断面の区間の法線 [外向き, 前向き]
  const list = [];
  const normal = [];
  const triangle = (corners, out) => {
    const [a, b, c] = corners.map(([v]) => v);
    const face = b.clone().sub(a).cross(c.clone().sub(a));
    for (const [v, tilt] of face.dot(out) > 0 ? corners : [corners[0], corners[2], corners[1]]) {
      list.push(v.x, v.y, v.z);
      normal.push(tilt.x, tilt.y, tilt.z);
    }
  };
  for (let k = 0; k + 1 < rings.length; k++) {
    const profile = [blend(steps, k, k - 1), blend(steps, k, k + 1)];
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      const along = [blend(sides, i, (i + n - 1) % n), blend(sides, i, j)];
      const corner = (end, row) => [at(end ? j : i, rings[k + row]), V(along[end][0] * profile[row][0], along[end][1] * profile[row][0], profile[row][1]).normalize()];
      const out = V(normals[i].x, normals[i].y, 1);
      triangle([corner(0, 0), corner(1, 0), corner(1, 1)], out);
      triangle([corner(0, 0), corner(1, 1), corner(0, 1)], out);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(list, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  return g;
}
/**
 * 穴の縁の線。outline の外側へ width の帯を張る。
 * くびれや先の切れ込みでは外側の点どうしが追い越して帯が重なるので、輪郭に近すぎる点は捨て、隣の点へまとめる
 */
export function holeRim(outline, width) {
  const pts = outline.filter(([x, y], i) => { const [px, py] = outline[(i + outline.length - 1) % outline.length]; return Math.hypot(x - px, y - py) > 1e-4; });
  const n = pts.length;
  const turn = Math.sign(pts.reduce((sum, [x, y], i) => sum + x * pts[(i + 1) % n][1] - pts[(i + 1) % n][0] * y, 0)) || 1;
  const out = pts.map(([x, y], i) => { // 辺の外向き
    const [nx, ny] = pts[(i + 1) % n];
    return Math.atan2(-(nx - x) * turn, (ny - y) * turn);
  });
  const near = (x, y) => pts.some(([ax, ay], i) => {
    const [bx, by] = pts[(i + 1) % n];
    const [dx, dy] = [bx - ax, by - ay];
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy)));
    return Math.hypot(x - ax - dx * t, y - ay - dy * t) < width * 0.97;
  });
  const pairs = []; // [穴の側の点, 外の点]
  pts.forEach(([x, y], i) => { // 角は丸くつなぐ
    const from = out[(i + n - 1) % n];
    const swing = Math.atan2(Math.sin(out[i] - from), Math.cos(out[i] - from));
    const steps = swing * turn > 0.2 ? Math.ceil(Math.abs(swing) / 0.2) : 1;
    for (let k = 0; k <= steps; k++) {
      const a = from + swing * (steps === 1 ? 0.5 : k / steps);
      const q = [x + Math.cos(a) * width, y + Math.sin(a) * width];
      pairs.push([[x, y], near(...q) ? null : q]);
      if (steps === 1) break;
    }
  });
  let last = pairs.findLast(([, q]) => q)?.[1];
  for (const pair of pairs) last = pair[1] = pair[1] || last;
  const list = [];
  const triangle = (a, b, c) => {
    const area = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    if (Math.abs(area) < 1e-12) return;
    for (const [x, y] of area > 0 ? [a, b, c] : [a, c, b]) list.push(x, y, 0);
  };
  pairs.forEach(([a, p], i) => {
    const [b, q] = pairs[(i + 1) % pairs.length];
    triangle(a, p, q);
    triangle(a, q, b);
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(list, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(list.map((_, i) => (i % 3 === 2 ? 1 : 0)), 3));
  return g;
}
/** 前後を裏返す。面の向きが保たれるように、三角形の頂点の順も入れ替える */
export function mirrorZ(geometry) {
  const g = geometry.index ? geometry.toNonIndexed() : geometry;
  for (const { array, itemSize } of Object.values(g.attributes)) {
    for (let i = 0; i < array.length; i += itemSize * 3) {
      for (let n = 0; n < itemSize; n++) [array[i + itemSize + n], array[i + itemSize * 2 + n]] = [array[i + itemSize * 2 + n], array[i + itemSize + n]];
    }
  }
  for (const name of ['position', 'normal']) {
    const attr = g.getAttribute(name);
    if (attr) for (let i = 0; i < attr.count; i++) attr.setZ(i, -attr.getZ(i));
  }
  return g;
}
export const inside = (poly, x, y) => {
  let hit = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i];
    const [xj, yj] = poly[j];
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) hit = !hit;
  }
  return hit;
};
/** 胴の輪郭を細かい点にしたもの（はみ出しの判定と、しまの長さに使う） */
export const edge = (body) => (body.curves ? body.pts : outline(body.pts, !body.sharp).getPoints(8).map((p) => [p.x, p.y]));
/** 直線 y = v（axis 1）か x = v（axis 0）が輪郭の中を通る区間の端を、小さい順に並べる */
export function spans(poly, axis, v) {
  const out = [];
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i];
    const b = poly[j];
    if ((a[axis] > v) !== (b[axis] > v)) out.push(a[1 - axis] + (b[1 - axis] - a[1 - axis]) * (v - a[axis]) / (b[axis] - a[axis]));
  }
  return out.sort((x, y) => x - y);
}
/** 点が輪郭の中か（spans で下にある端を数えるのと同じ。頂点ごとに呼ぶので、並べ替えない） */
export function underLine(poly, x, y) {
  let odd = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i];
    const b = poly[j];
    if ((a[0] > x) !== (b[0] > x) && a[1] + (b[1] - a[1]) * (x - a[0]) / (b[0] - a[0]) < y) odd = !odd;
  }
  return odd;
}
/** detail = 2 は大きく映すとき（曲線と表の網目を細かくする） */
/** 両端の丸い板。r = 角の丸み */
export function roundPlate(w, h, r, deep, x, y, z, turn = 0, bevel = 0) {
  // bevel は縁の丸み。外側の大きさ（w, h）は変えず、形を bevel 分だけ内側に縮めてから丸める
  const [bw, bh, br] = [w - bevel * 2, h - bevel * 2, Math.max(0.0005, r - bevel)];
  const s = new THREE.Shape();
  const [a, c] = [bw / 2 - br, bh / 2 - br];
  s.absarc(a, c, br, 0, PI / 2).absarc(-a, c, br, PI / 2, PI).absarc(-a, -c, br, PI, PI * 1.5).absarc(a, -c, br, PI * 1.5, PI * 2);
  if (!bevel) return smoothExtrude(s, { depth: deep, bevelEnabled: false, curveSegments: 3 }).rotateZ(turn).translate(x, y, z);
  // 丸みの分は前後に出るので、下の面が z に来るように送る（上の面は deep + 2 × bevel）
  return smoothExtrude(s, { depth: deep, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelOffset: 0, bevelSegments: 6, curveSegments: 8 }).rotateZ(turn).translate(x, y, z + bevel);
}
/** 縁を丸め、上を少し膨らませた板。中を含む面のあるメッシュ（ExtrudeGeometry は中に点が無く膨らまないため）。
 *  bevel: 縁の丸み（外の大きさは変えない）。dome: 中心の膨らみ。底は開いたまま */
export function coverPlate(w, h, r, deep, bevel, dome, x, y, z, turn = 0, K = 6) { // K = 角の分割
  const S = bevel ? 6 : 0, J = 8; // 角の分割、縁の分割、上の段
  const A = w / 2, B = h / 2, R = Math.min(r, A, B);
  const outline = (i) => { // 外側から i だけ内側へ寄せた角丸の輪郭（K 点ずつ、角 4 つ）
    const a = Math.max(A - i, 0.0005), bb = Math.max(B - i, 0.0005), rr = Math.max(Math.min(R - i, a, bb), 0.0003);
    const cx = a - rr, cy = bb - rr, pts = [];
    for (const [sx, sy, a0] of [[1, 1, 0], [-1, 1, PI / 2], [-1, -1, PI], [1, -1, PI * 1.5]]) {
      for (let k = 0; k < K; k++) { const ang = a0 + (k / K) * PI / 2; pts.push([sx * cx + Math.cos(ang) * rr, sy * cy + Math.sin(ang) * rr]); }
    }
    return pts;
  };
  const rings = []; // 各段 = [{ pts: [[x,y]...] | null, z }]
  rings.push({ ring: outline(0), z: 0 }); // 底
  rings.push({ ring: outline(0), z: deep });
  for (let s = 1; s <= S; s++) { // 縁の丸み（1/4 円）
    const a = (s / S) * PI / 2;
    rings.push({ ring: outline(bevel - bevel * Math.cos(a)), z: deep + bevel * Math.sin(a) });
  }
  const span = Math.min(A, B) - bevel - 0.0002;
  for (let j = 1; j < J; j++) { // 上の膨らみ（縁は top、中心に向かって dome 分だけ上がる）
    const f = j / J;
    rings.push({ ring: outline(bevel + f * span), z: deep + bevel + dome * Math.sin(f * PI / 2) });
  }
  const N = K * 4, pos = [];
  for (const { ring, z: rz } of rings) for (const [px, py] of ring) pos.push([px, py, rz]);
  const center = pos.length; pos.push([0, 0, deep + bevel + dome]);
  const idx = [];
  const ringCount = rings.length;
  for (let i = 0; i < ringCount - 1; i++) {
    for (let k = 0; k < N; k++) {
      const k2 = (k + 1) % N;
      const a = i * N + k, bb = i * N + k2, c = (i + 1) * N + k, d = (i + 1) * N + k2;
      idx.push(a, bb, c, bb, d, c);
    }
  }
  const last = (ringCount - 1) * N;
  for (let k = 0; k < N; k++) idx.push(last + k, last + (k + 1) % N, center);
  const g = new THREE.BufferGeometry();
  const arr = new Float32Array(pos.length * 3);
  pos.forEach(([px, py, pz], i) => { arr.set([px, py, pz], i * 3); });
  g.setAttribute('position', new THREE.BufferAttribute(arr, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g.rotateZ(turn).translate(x, y, z);
}
/** 押し出した形。平らな面はそのままに、側面の向きだけを平均して、カーブが段に見えないようにする（三角形は増えない） */
export const smoothExtrude = (shape, options) => smoothNormals(new THREE.ExtrudeGeometry(shape, options), true);
/** 同じ位置の頂点の向きを、角度の近いものどうしで平均して、丸みを滑らかに見せる */
export function smoothNormals(g, flat = false) { // flat = 前と後ろの平らな面の光り方は変えない
  const p = g.attributes.position;
  const n = g.attributes.normal;
  const key = (i) => `${Math.round(p.getX(i) * 1e6)},${Math.round(p.getY(i) * 1e6)},${Math.round(p.getZ(i) * 1e6)}`;
  const flats = Array.from({ length: p.count }, (_, i) => V().fromBufferAttribute(n, i));
  const at = new Map();
  for (let i = 0; i < p.count; i++) {
    const k = key(i);
    if (!at.has(k)) at.set(k, []);
    if (!flat || Math.abs(flats[i].z) < 0.999) at.get(k).push(flats[i]);
  }
  for (let i = 0; i < p.count; i++) {
    if (flat && Math.abs(flats[i].z) >= 0.999) continue;
    const sum = V();
    for (const other of at.get(key(i))) if (other.dot(flats[i]) > 0.5) sum.add(other);
    sum.normalize();
    n.setXYZ(i, sum.x, sum.y, sum.z);
  }
  return g;
}
const SPRAY = 0.036; // 吹き付けの広がり（m）
const SPRAY_CELL = 0.004;
const sprays = new WeakMap();
/** 標準正規分布の下側確率。まっすぐな縁から z 離れた所に届く塗料の割合 */
const reach = (z) => { const t = 1 / (1 + 0.33267 * Math.abs(z)); const tail = Math.exp(-z * z / 2) * 0.39894 * t * (0.43618 + t * (-0.12017 + t * 0.9373)); return z < 0 ? tail : 1 - tail; };
/** 塗料の割合から、まっすぐな縁ならどれだけ離れた所か（SPRAY の倍数）。REACH[i] は割合 i / 200 */
const REACH = Array.from({ length: 201 }, (_, i) => { let [lo, hi] = [-3, 3]; for (let n = 0; n < 24; n++) { const z = (lo + hi) / 2; if (reach(-z) > i / 200) lo = z; else hi = z; } return lo; });
/**
 * 縁から吹いたサンバーストの深さ（m）。輪郭の外をぼかして、届く塗料の量をまっすぐな縁からの距離に直す。
 * 両側から塗料が届く角は浅く（縁の色が残る）、へこんだくびれは深くなる
 */
export function sprayDepth(poly, x, y) {
  let map = sprays.get(poly);
  if (!map) {
    const pad = SPRAY * 3;
    const xs = poly.map((v) => v[0]);
    const ys = poly.map((v) => v[1]);
    const [left, low] = [Math.min(...xs) - pad, Math.min(...ys) - pad];
    const wide = Math.ceil((Math.max(...xs) + pad - left) / SPRAY_CELL) + 1;
    const high = Math.ceil((Math.max(...ys) + pad - low) / SPRAY_CELL) + 1;
    let field = new Float32Array(wide * high).fill(1);
    for (let j = 0; j < high; j++) { // 横の線ごとに、輪郭の中を 0 にする
      const row = low + j * SPRAY_CELL;
      const cuts = [];
      for (let i = 0; i < poly.length; i++) {
        const [a, b] = [poly[i ? i - 1 : poly.length - 1], poly[i]];
        if ((a[1] > row) !== (b[1] > row)) cuts.push(a[0] + (b[0] - a[0]) * (row - a[1]) / (b[1] - a[1]));
      }
      cuts.sort((a, b) => a - b);
      for (let c = 0; c + 1 < cuts.length; c += 2) {
        for (let i = 0; i < wide; i++) { // 端のマスは、かかる割合だけ
          const at = left + i * SPRAY_CELL;
          const inside = Math.min(at + SPRAY_CELL / 2, cuts[c + 1]) - Math.max(at - SPRAY_CELL / 2, cuts[c]);
          if (inside > 0) field[j * wide + i] -= inside / SPRAY_CELL;
        }
      }
    }
    const half = Math.ceil(pad / SPRAY_CELL);
    const weights = Array.from({ length: half * 2 + 1 }, (_, i) => Math.exp(-(((i - half) * SPRAY_CELL / SPRAY) ** 2) / 2));
    const sum = weights.reduce((a, b) => a + b, 0);
    const blur = (from, step, count, lines, stride) => {
      const to = new Float32Array(from.length);
      for (let l = 0; l < lines; l++) for (let i = 0; i < count; i++) {
        let v = 0;
        for (let w = 0; w < weights.length; w++) {
          const at = i + w - half;
          v += weights[w] * (at < 0 || at >= count ? 1 : from[l * stride + at * step]);
        }
        to[l * stride + i * step] = v / sum;
      }
      return to;
    };
    field = blur(blur(field, 1, wide, high, wide), wide, high, wide, 1);
    sprays.set(poly, map = { field, left, low, wide, high });
  }
  const { field, left, low, wide, high } = map;
  const [u, v] = [(x - left) / SPRAY_CELL, (y - low) / SPRAY_CELL];
  const [i, j] = [Math.max(0, Math.min(wide - 2, Math.floor(u))), Math.max(0, Math.min(high - 2, Math.floor(v)))];
  const at = j * wide + i;
  const [s, t] = [u - i, v - j];
  const paint = (field[at] * (1 - s) + field[at + 1] * s) * (1 - t) + (field[at + wide] * (1 - s) + field[at + wide + 1] * s) * t;
  const k = Math.max(0, Math.min(199.999, paint * 200));
  return lerp(REACH[Math.floor(k)], REACH[Math.floor(k) + 1], k % 1) * SPRAY;
}
/**
 * 左右対称の縦の線（中央から cuts の幅）で面を切り分ける。[中央から数えて奇数番目の帯, 偶数番目の帯] を返す（貼り合わせの木の色分け）
 * colors = 頂点の色の並び（THREE.Color）。渡すと [面, 色] の組で返す
 */
export function splitStripes(geo, cuts, colors = null) {
  const flat = geo.index ? geo.toNonIndexed() : geo;
  const [position, normal] = ['position', 'normal'].map((name) => flat.attributes[name].array);
  const lines = [...cuts, ...cuts.map((x) => -x)];
  const out = [0, 1].map(() => ({ position: [], normal: [], color: [] }));
  const cut = (tri, n) => {
    if (n === lines.length) {
      const x = Math.abs(tri[0][0] + tri[1][0] + tri[2][0]) / 3;
      const { position: p, normal: q, color: c } = out[cuts.filter((v) => x > v).length % 2];
      for (const v of tri) { p.push(v[0], v[1], v[2]); q.push(v[3], v[4], v[5]); if (colors) c.push(new THREE.Color(v[6], v[7], v[8])); }
      return;
    }
    const side = tri.map((v) => v[0] - lines[n]);
    const alone = [0, 1, 2].find((i) => side[i] * side[(i + 1) % 3] < -1e-14 && side[i] * side[(i + 2) % 3] < -1e-14);
    if (alone === undefined) {
      const i = [0, 1, 2].find((j) => side[(j + 1) % 3] * side[(j + 2) % 3] < -1e-14); // 1つの頂点が線の上
      if (i === undefined) { cut(tri, n + 1); return; }
      const [a, c, d] = [tri[i], tri[(i + 1) % 3], tri[(i + 2) % 3]];
      const t = side[(i + 1) % 3] / (side[(i + 1) % 3] - side[(i + 2) % 3]);
      const m = c.map((v, k) => v + (d[k] - v) * t);
      cut([a, c, m], n + 1);
      cut([a, m, d], n + 1);
      return;
    }
    const [i, j, k] = [alone, (alone + 1) % 3, (alone + 2) % 3];
    const at = (o) => tri[i].map((v, e) => v + (tri[o][e] - v) * side[i] / (side[i] - side[o]));
    const [p, q] = [at(j), at(k)];
    cut([tri[i], p, q], n + 1);
    cut([p, tri[j], tri[k]], n + 1);
    cut([p, tri[k], q], n + 1);
  };
  const index = geo.index?.array;
  for (let i = 0; i < position.length / 3; i += 3) cut([i, i + 1, i + 2].map((v) => {
    const c = colors?.[index ? index[v] : v];
    return [...position.slice(v * 3, v * 3 + 3), ...normal.slice(v * 3, v * 3 + 3), ...(c ? [c.r, c.g, c.b] : [])];
  }), 0);
  return out.map(({ position: p, normal: q, color }) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(q, 3));
    return colors ? [g, color] : g;
  });
}
/**
 * 胴の側面だけを回る帯。points は胴の押し出しと同じ点、out は輪郭から側面までの幅、high〜low は帯の上下の端の高さ。
 * 上下の端は胴へ折り込み、浮いた隙間を見せない
 */
export function sideTrim(points, out, high, low, lift) {
  const pts = points.filter((p, i) => p.distanceTo(points[(i + points.length - 1) % points.length]) > 1e-6);
  const n = pts.length;
  const turn = THREE.ShapeUtils.area(pts) > 0 ? 1 : -1;
  const normals = pts.map((a, i) => { const d = pts[(i + 1) % n].clone().sub(a).normalize(); return [d.y * turn, -d.x * turn]; }); // 辺の外向き
  const miters = normals.map((b, i) => {
    const a = normals[(i + n - 1) % n];
    const v = new THREE.Vector2(a[0] + b[0], a[1] + b[1]).divideScalar(Math.max(0.05, 1 + a[0] * b[0] + a[1] * b[1]));
    if (v.lengthSq() > 2) v.multiplyScalar(Math.sqrt(2 / v.lengthSq())); // とがった角は伸ばしすぎない（胴と同じ）
    return v;
  });
  const list = [];
  const normal = [];
  const rows = [[[out - 0.0004, high], [out + lift, high - lift], 1], [[out + lift, high - lift], [out + lift, low + lift], 0], [[out + lift, low + lift], [out - 0.0004, low], -1]];
  for (const [upper, lower, up] of rows) for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const at = (k, [off, z]) => [pts[k].x + miters[k].x * off, pts[k].y + miters[k].y * off, z];
    const tilt = (other) => { const [x, y] = blend(normals, i, other); return V(x, y, up).normalize().toArray(); };
    const [a, b] = [tilt((i + n - 1) % n), tilt(j)];
    const quad = [[at(i, upper), a], [at(i, lower), a], [at(j, lower), b], [at(j, upper), b]];
    for (const k of turn > 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]) { list.push(...quad[k][0]); normal.push(...quad[k][1]); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(list, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  return g;
}
/**
 * 胴のフチから、ネックが入る所を切り落とす。half = ネックの半分の幅、side = 舌の脇の x。
 * 胴の輪郭 points がネックと並んで立ち上がる所から先も切る（残すと、ネックの横に細い帯が立つ）
 */
export function besideNeck(geo, points, half, side) {
  const flat = geo.index ? geo.toNonIndexed() : geo;
  let kept = [0, 1].map((k) => [...flat.attributes[['position', 'normal'][k]].array]);
  const asGeo = (parts) => {
    const g = new THREE.BufferGeometry();
    ['position', 'normal'].forEach((name, k) => g.setAttribute(name, new THREE.Float32BufferAttribute(parts[k], 3)));
    return g;
  };
  const turned = (list) => list.map((_, i) => list[i % 3 === 2 ? i : i % 3 ? i - 1 : i + 1]); // x と y の入れ替え
  const slice = (line, drop, turn = (list) => list) => { // 線で切り分けて、drop(x, y) の面を捨てる
    const next = [[], []];
    for (const g of splitStripes(asGeo(kept.map(turn)), [line])) {
      const parts = ['position', 'normal'].map((name) => turn([...g.attributes[name].array]));
      const p = parts[0];
      for (let i = 0; i < p.length; i += 9) {
        if (drop((p[i] + p[i + 3] + p[i + 6]) / 3, (p[i + 1] + p[i + 4] + p[i + 7]) / 3)) continue;
        parts.forEach((list, k) => next[k].push(...list.slice(i, i + 9)));
      }
    }
    kept = next;
  };
  slice(half, (x, y) => y > 0 && Math.abs(x) < half);
  for (const s of [-1, 1]) {
    const rise = Math.max(...points.filter((v) => v.x * s > side + 0.0008 && v.x * s < side + 0.012).map((v) => v.y)) + 0.0055; // 0.0055 = 縁の丸みが外へ出る分
    if (rise > 0) slice(rise, (x, y) => y > rise && x * s > 0 && x * s < half + 0.014, turned);
  }
  return asGeo(kept);
}
