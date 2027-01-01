/* 楽器の3D: 別売りや別の年代のテールピース（gtArm 12〜20）。リッケンバッカーとストップテールは guitar_tail.js、組み立ては guitar_build.js */
import * as THREE from './toon/vendor/three.module.js';
import { FaceParts, V, PI, box, cylinder, darker, lerp, rod, sphere, mixColor } from './face_shapes.js';
import { finer, smooth } from './guitar_geometry.js';
import { DARK } from './guitar_paint.js';
import { BRASS, ballColor, bridgeTools, domeScrew, slotScrew, fastener, heldScrew } from './guitar_screws.js';

export const TAIL = { TRAPEZE: 12, THROUGH: 13, SHORT_VIBROLA: 14, V_PLATE: 15, FINE: 16, LES_TREM: 17, SIDEWAYS: 18, FREQUENSATOR: 19, RICK_R: 20 };

/** V プレートの弦の穴。1弦から6弦まで、駒からの距離（mm） */
const V_HOLES = [52, 38, 27, 27, 38, 52];
const THROUGH_AT = 24; // 裏通しの穴。駒からの距離（mm）
/** 弦が胴を抜ける穴の、駒からの距離（mm）。抜けない弦留めは null */
export const throughHoles = (kind) => (kind === TAIL.THROUGH ? Array(6).fill(THROUGH_AT) : kind === TAIL.V_PLATE ? V_HOLES : null);

/**
 * 寸法はすべて実物の mm。x は中央から、d は駒の頂点から胴の端へ向かう距離、h は胴の表からの高さ。
 * m = 1mm の長さ、on(x, y) = 胴の表の高さ（front からの差）、low = 胴の下の端
 */
function tailKit(b, { bridge, low, front, metal, detail, m, on }) {
  const fine = detail > 2;
  const t = bridgeTools(b, metal);
  const Y = (d) => bridge - d * m;
  const Z = (h, d, x = 0) => front + on(x * m, Math.max(Y(d), low + 0.002)) + h * m;
  const shapeOf = (points) => { // [x, d] の並び。4つなら角を丸める曲線
    const s = new THREE.Shape();
    points.forEach((q, i) => {
      const n = q.map((v, j) => (j % 2 ? Y(v) : v * m));
      if (!i) s.moveTo(...n); else if (q.length === 4) s.quadraticCurveTo(...n); else if (q.length === 6) s.bezierCurveTo(...n); else s.lineTo(...n);
    });
    return s;
  };
  const kit = {
    ...t, fine, m, Y, Z, shapeOf, moving: b.moving, hinge: (at) => { b.hinge = at; }, end: (bridge - low) / m,
    /** 厚みのある板。high(d) = 胴の表からの底の高さ */
    sheet(points, thick, high, hex = metal, holes = [], bevel = 0.5) {
      const shape = shapeOf(points);
      for (const hole of holes) shape.holes.push(shapeOf(hole));
      const g = finer(new THREE.ExtrudeGeometry(shape, { depth: (thick - bevel * 2) * m, bevelEnabled: fine, bevelSize: bevel * m, bevelThickness: bevel * m, bevelOffset: -bevel * m, bevelSegments: 2, curveSegments: fine ? 8 : 3 }), 18 * m);
      const [v, n] = [g.attributes.position, g.attributes.normal];
      const at = (y) => Z(high((bridge - y) / m), (bridge - y) / m);
      for (let i = 0; i < v.count; i++) {
        const y = v.getY(i);
        const normal = V(n.getX(i), n.getY(i) - n.getZ(i) * (at(y + 1e-4) - at(y - 1e-4)) / 2e-4, n.getZ(i)).normalize();
        v.setZ(i, v.getZ(i) + bevel * m + at(y));
        n.setXYZ(i, normal.x, normal.y, normal.z);
      }
      t.add(g, hex);
    },
    /** 横から見た線 [d, h] に厚みを付けた、幅 x0〜x1 の曲げた板 */
    folded(line, thick, x0, x1, hex = metal) {
      const points = line.map(([d, h]) => [Y(d), Z(h, d)]);
      const edgeOf = (s) => points.map(([y, z], i) => {
        const [[ay, az], [cy, cz]] = [points[Math.max(0, i - 1)], points[Math.min(points.length - 1, i + 1)]];
        const len = Math.hypot(cy - ay, cz - az) || 1;
        return new THREE.Vector2(y - s * thick * m / 2 * (cz - az) / len, z + s * thick * m / 2 * (cy - ay) / len);
      });
      t.add(new THREE.ExtrudeGeometry(new THREE.Shape([...edgeOf(1), ...edgeOf(-1).reverse()]), { depth: (x1 - x0) * m, bevelEnabled: false }).rotateX(PI / 2).rotateZ(PI / 2).translate(x0 * m, 0, 0), hex);
    },
    at: (x, d, h) => V(x * m, Y(d), Z(h, d)),
    wire: (r, points, hex = metal) => points.slice(1).forEach((q, i) => t.add(rod(points[i], q, r * m, fine ? 10 : 6), hex)),
    tube: (r, points, hex = metal, steps = 16) => t.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points, false, 'catmullrom', 0.2), fine ? steps : 6, r * m, fine ? 10 : 6, false), hex),
    barAcross: (r, long, d, h, hex, x = 0, seg = 16) => t.barX(r * m, long * m, x * m, Y(d), Z(h, d), hex, fine ? seg : 8),
    post: (r, x, d, h0, h1, hex, seg = 18) => t.stud(r * m, x * m, Y(d), Z(h0, d), Z(h1, d), hex, fine ? seg : 8),
    head: (r, x, d, h, holds = true) => domeScrew(b, x * m, Y(d), Z(h, d), r * m, metal, 0.5, detail, holds),
    ball: (x, d, h, i, count) => t.add(cylinder(2 * m, 2 * m, 3.6 * m, V(x * m, Y(d), Z(h, d)), 10), ballColor(i, count)),
    /** 胴の端で折れて側面へ下り、3本のネジで留まる板。from = 表で板が始まる所、wide = 幅 */
    footing(wide, from, high = 1.5) {
      const end = kit.end;
      kit.folded([[from, high], [end - 1, high], [end + 0.9, high - 1], [end + 1.4, high - 3], [end + 1.4, -30]], 1.6, -wide / 2, wide / 2);
      const face = low - 2.2 * m;
      for (const [x, h] of [[-wide * 0.32, -9], [wide * 0.32, -9], [wide * 0.32, -24], [-wide * 0.32, -24]]) heldScrew(b, () => t.add(sphere(V(x * m, face, front + h * m), 2.6 * m, 1 * m, 2.6 * m, fine ? 10 : 6, 6), fastener(b, metal)));
    },
  };
  return kit;
}

/** 2本の針金で吊るす台形の弦留め */
function trapeze(k, xs) {
  const { end } = k;
  const near = Math.max(36, Math.min(73, end - 82)); // 弦を留める棒の手前の縁
  const high = () => 7.5;
  k.sheet([[-40, near + 1.5], [-40, near, -38.5, near], [38.5, near], [40, near, 40, near + 1.5], [40, near + 22.5], [40, near + 24, 38.5, near + 24], [-38.5, near + 24], [-40, near + 24, -40, near + 22.5]], 8.5, high, undefined, [], 0.8);
  if (k.fine) for (const s of [-1, 1]) for (const [[x0, d0], [x1, d1]] of [[[0, 4], [25, 12]], [[25, 12], [0, 20]]]) k.wire(0.45, [k.at(s * x0, near + d0, 16), k.at(s * x1, near + d1, 16)], k.dim(0.18)); // ひし形の筋
  const hinge = end - 21;
  for (const s of [-1, 1]) {
    k.wire(1.6, [k.at(s * 31, near - 5, 11), k.at(s * 30.5, near + 25, 11), k.at(s * 20, hinge, 6)]);
    k.barY(2.9 * k.m, 4.4 * k.m, s * 31 * k.m, k.Y(near - 2.4), k.Z(11, near), undefined, 12); // 針金の先のナット
  }
  k.barAcross(3.6, 37, hinge, 5.6);
  k.barAcross(1.7, 43, hinge, 5.6, k.dim(0.2));
  k.sheet([[-18.5, hinge], [18.5, hinge], [17, hinge + 7], [15, hinge + 9, 17, hinge + 12], [20, end - 1], [-20, end - 1], [-17, hinge + 12], [-15, hinge + 9, -17, hinge + 7]], 1.8, (d) => lerp(7, 0.8, smooth((d - hinge) / 12)));
  k.footing(40, end - 4);
  xs.forEach((x, i) => k.ball(x, near + 25.6, 9.5, i, xs.length));
  return xs.map(() => [[near + 0.5, 9], [near + 24, 9]]);
}

/** グレッチの、G の形を抜いた板 */
function cutoutTail(k, xs) {
  const { end } = k;
  const long = Math.min(159, end - 45);
  const s = long / 159;
  const from = end - long;
  const q = (list) => list.map((n) => n.map((v, i) => (i % 2 ? from + v * s : v)));
  const high = (d) => lerp(15, 2, smooth((d - from - 50 * s) / (92 * s)));
  // 弦を隠す波形の棒。高い弦の側ほど前へ出る
  const wave = [[-36, 17], [-28, 17, -22, 14, -14, 12], [-4, 10, 4, 5, 13, 3], [22, 1, 28, 1, 36, 0]];
  const bar = [...wave, [35, 17], [27, 18, 21, 18, 13, 20], [4, 22, -4, 27, -14, 29], [-22, 31, -28, 34, -35, 34]];
  k.sheet(q(bar), 10, (d) => high(d) - 4.5, undefined, [], 1);
  const slots = xs.map((x) => { const d = lerp(33, 21, (x + 26) / 52); return [[x - 2.3, d - 3], [x + 2.3, d - 3], [x + 2.3, d + 3], [x + 2.3, d + 6, x, d + 6], [x - 2.3, d + 6, x - 2.3, d + 3]]; });
  const g = [[7, 60], [-2, 65, -5, 68, -5.5, 72], [-7, 92], [-7, 95, -5, 94], [3, 91], [5, 73], [-0.5, 74.5], [-0.8, 78], [1.4, 77.5], [0.2, 87.5], [-3.6, 89.5], [-2.4, 73], [-2, 70, 0, 69], [6.4, 65.5]];
  const mark = [[-10, 123], [0, 110], [10, 121.5]];
  const plate = [[-32, 24], [32, 10], [27, 32, 20, 56, 19.5, 76], [19, 98, 20, 112, 22, 122], [25, 128, 25, 134], [-25, 134], [-25, 128, -22, 122], [-20, 112, -19, 98, -20, 76], [-21, 56, -28, 44, -32, 24]];
  const close = (n) => n.map((v, i) => (i % 2 && v > from + 120 * s ? lerp(v, end - 1, smooth((v - from - 120 * s) / (14 * s))) : v)); // 下の角は胴の端まで伸ばす
  k.sheet(q(plate).map(close), 2.5, high, undefined, k.fine ? [...slots, g, mark].map(q) : []);
  k.folded([[end - 7, 3.2], [end - 2, 2.7], [end + 1, 1], [end + 1.4, -2], [end + 1.4, -26]], 2.4, -25, 25);
  if (k.fine) xs.forEach((x, i) => k.ball(x, from + (lerp(33, 21, (x + 26) / 52) + 0.4) * s, high(from + 26 * s) + 0.4, i, xs.length));
  return xs.map((x) => { const d = from + lerp(17, 1, (x + 34) / 68) * s; return [[d, high(d) - 3], [from + lerp(33, 21, (x + 26) / 52) * s, high(d) - 1]]; });
}

/** 低い3本と高い3本を、長さの違う2組の針金で留める弦留め */
function frequensator(k, xs) {
  const { end } = k;
  const hook = end - 26;
  const [short, long] = [Math.min(174, hook - 36), Math.min(90, hook - 90)]; // 低い弦、高い弦を留める所
  for (const [at, list] of [[short, xs.slice(0, 3)], [long, xs.slice(3)]]) {
    const x = list[1];
    k.sheet([[x - 12.6, at + 1], [x - 12.6, at, x - 11.6, at], [x + 11.6, at], [x + 12.6, at, x + 12.6, at + 1], [x + 12.6, at + 18], [x - 12.6, at + 18]], 7, () => 8, undefined, [], 0.7);
    for (const s of [-1, 1]) {
      k.wire(1.4, [k.at(x + s * 9.8, at - 5, 11.5), k.at(x + s * 9.8, at + 18, 11.5), k.at(x + s * 9.8, hook + 1, 6)]);
      k.barY(2.5 * k.m, 4 * k.m, (x + s * 9.8) * k.m, k.Y(at - 2.4), k.Z(11.5, at), undefined, 12);
    }
    k.barAcross(2.6, 23, hook, 6, undefined, x);
    for (const n of list) k.ball(n, at + 19.6, 9.6, xs.indexOf(n), xs.length);
  }
  k.sheet([[-32, hook - 1], [32, hook - 1], [32.5, hook + 6], [31, hook + 13, 26, end - 1], [-26, end - 1], [-31, hook + 13, -32.5, hook + 6]], 2, (d) => lerp(5, 1, smooth((d - hook) / 14)));
  k.footing(46, end - 4);
  return xs.map((_, i) => { const at = i < 3 ? short : long; return [[at + 0.5, 10], [at + 18, 10]]; });
}

/** V 型の矢じりの板。1958年の実物は両端が 213mm 離れるが、つまみに当たらない幅に詰める。弦は板の穴から胴を抜けて裏で留まる */
function vPlate(k, xs) {
  const [thick, base] = [1.8, 2.7]; // ピックガードの上に載る
  k.sheet([[0, 9], [74, 112], [0, 58], [-74, 112]], thick, () => base, undefined, [], 0.6);
  for (const [x, d] of [[0, 19], [-41, 77], [41, 77]]) k.head(2.6, x, d, base + thick);
  xs.forEach((x, i) => k.dot(1.3 * k.m, x * k.m, k.Y(V_HOLES[i]), k.Z(base + thick + 0.15, V_HOLES[i]), DARK));
  return xs.map((_, i) => [[V_HOLES[i] - 0.5, base + thick], [V_HOLES[i], 0.5]]);
}

/** 裏通し。表は弦の穴に付く小さな輪だけ */
function through(k, xs) {
  for (const x of xs) {
    k.post(3.2, x, THROUGH_AT, -0.5, 0.7);
    k.dot(1.7 * k.m, x * k.m, k.Y(THROUGH_AT), k.Z(0.85, THROUGH_AT), DARK);
  }
  return xs.map(() => [[THROUGH_AT - 0.6, 1.2], [THROUGH_AT, 0.3]]);
}

const HOLE = 0.9; // 弦の通る穴の半径（mm）。弦より大きく、ボールエンド（半径 1.9）より小さい
export const FLOOR = -6; // 穴の底の、胴の裏の面からの高さ（mm）。マイナスは奥
const SEAT = FLOOR + Math.sqrt(1.9 ** 2 - HOLE ** 2); // ボールエンドの中心。下端が穴の縁で止まる高さ
/** 裏通しの弦を留める金具。胴の裏の面 z に並べる。穴のある輪の中に、弦を掛けたボールエンドが縦向きに沈んで見える */
export function backFerrules(b, { bridge, z, m, xs, holes, metal, detail }) {
  const round = detail > 2 ? 18 : 8;
  // 外の側面 → 上の面 → 穴の内側の順に並べると、どの面も表が見える向きになる
  const lathe = (pairs) => new THREE.LatheGeometry(pairs.map(([r, h]) => new THREE.Vector2(r * m, h * m)), round).rotateX(PI / 2);
  b.drill(xs.map((x, i) => [x, bridge - holes[i] * m, 3.4 * m]), z); // 縁は金具のつばに隠れる
  xs.forEach((x, i) => {
    const y = bridge - holes[i] * m;
    const put = (g, hex, finish) => b.add(g.rotateX(PI).translate(x, y, z), hex, finish && { finish });
    put(lathe([[4.4, -0.4], [4.4, 0.9], [3.9, 1.5], [3.1, 1.5], [2.9, 1.3]]), metal, 'metal');
    put(lathe([[2.9, 1.3], [2.9, FLOOR]]), '#57534d', 'metal'); // 穴の内側
    put(new THREE.RingGeometry(HOLE * m, 3.1 * m, round).translate(0, 0, FLOOR * m), '#77736c'); // 穴の底
    put(new THREE.CircleGeometry(HOLE * m, round).translate(0, 0, (FLOOR - 0.3) * m), '#050404'); // 弦の通る穴
    // ボールエンドは、穴の軸が弦と直角（左右）の短い筒。外周の溝に弦を一周掛けて、輪の奥に沈めて留まる
    const ball = (g) => g.rotateZ(-PI / 2).translate(0, 0, SEAT * m);
    const spool = [[0.8, -1.4], [1.9, -1.4], [1.9, -0.45], [1.45, -0.2], [1.45, 0.2], [1.9, 0.45], [1.9, 1.4], [0.8, 1.4]];
    const color = ballColor(i, xs.length);
    put(ball(new THREE.LatheGeometry(spool.map(([r, h]) => new THREE.Vector2(r * m, h * m)), round)), color, 'metal');
    for (const side of [-1, 1]) put(ball(new THREE.CircleGeometry(0.8 * m, 8).rotateX(-side * PI / 2).translate(0, side * 1.39 * m, 0)), DARK);
    put(new THREE.TorusGeometry(1.65 * m, 0.22 * m, 5, detail > 2 ? 20 : 10).rotateY(PI / 2).translate(0, 0, SEAT * m), '#c9ccd2', 'metal');
    for (const h of [FLOOR - 0.5, FLOOR - 0.9, FLOOR - 1.3]) put(new THREE.TorusGeometry(0.34 * m, 0.17 * m, 4, 8).translate(0, 0, h * m), '#c9ccd2', 'metal'); // 付け根のねじり。胴の中（透視で見える）
  });
}

/** 弦ごとに回して音程を合わせるつまみの付いた弦留め */
function fineTuners(k, xs, d) {
  const [near, far] = [d - 13, d + 15];
  k.sheet([[-41, near + 1.5], [-41, near, -39.5, near], [39.5, near], [41, near, 41, near + 1.5], [41, far - 2], [41, far, 39, far], [-39, far], [-41, far, -41, far - 2]], 5, () => 5, undefined, [], 0.8);
  k.sheet([[-36, near + 14], [36, near + 14], [38, far - 1], [-38, far - 1]], 3.4, () => 9.6, undefined, [], 0.8);
  for (let i = 0; i < 7; i++) k.block(3 * k.m, 15 * k.m, (i - 3) * 10.4 * k.m, k.Y(near + 7.8), k.Z(9.6, d), k.Z(13, d)); // 弦を分ける仕切り
  k.block(62 * k.m, 13.5 * k.m, 0, k.Y(near + 7.4), k.Z(9.6, d), k.Z(9.9, d), DARK);
  for (const s of [-1, 1]) { // 両端の、柱にはまる腕
    k.sheet([[s * 40, near + 3], [s * 40, far - 5], [s * 47, far - 5, s * 49, d + 2], [s * 49, d - 6, s * 45, d - 7]], 5, () => 5, undefined, [], 0.8);
    k.post(4.4, s * 41.3, d, 0, 11, k.dim(0.2));
    k.post(7, s * 41.3, d, 10.4, 14.6);
    slotTop(k, s * 41.3, d, 14.8, 5);
  }
  for (const x of xs) {
    k.post(1.4, x, far - 3.5, 6, 15, k.dim(0.2), 10);
    knurled(k, 4.5, x, far - 3.5, 13.2, 17.4, 20, '#37322b');
    k.ball(x, near + 12, 11.4, xs.indexOf(x), xs.length);
  }
  return xs.map(() => [[near + 1, 11.6], [near + 12, 11.4]]);
}
const slotTop = (k, x, d, h, r) => slotScrew({ add: (g, hex, o) => k.add(g, hex) }, x * k.m, k.Y(d), k.Z(h, d), r * k.m, k.dim(0.06), 1.57);
/** 縁に刻みの入ったつまみ */
function knurled(k, r, x, d, h0, h1, teeth = 20, hex = k.dim(0.08)) {
  k.post(r * 0.94, x, d, h0, h1, hex, 20);
  if (!k.fine) return;
  for (let i = 0; i < teeth; i++) {
    const a = i / teeth * PI * 2;
    k.add(box(r * 0.17 * k.m, r * 0.12 * k.m, (h1 - h0 - 0.6) * k.m).translate(r * 0.94 * k.m, 0, 0).rotateZ(a).translate(x * k.m, k.Y(d), k.Z((h0 + h1) / 2, d)), hex);
  }
}

/** 2本の柱に載せる揺れる弦留め。レバーの先のバネとつまみで張りを合わせる */
function lesTrem(k, xs, d) {
  const px = 46.5; // つまみの中心
  const pd = d - 19;
  k.sheet([[-47, d - 1], [-47, d - 7, -40.7, d - 7], [-34, d - 7, -32, d - 1], [32, d - 1], [34, d - 7, 40.7, d - 7], [47, d - 7, 47, d - 1], [47, d + 5, 41, d + 8], [22, d + 17, 0, d + 17], [-22, d + 17, -41, d + 8], [-47, d + 5, -47, d - 1]], 3, () => 4);
  for (const s of [-1, 1]) {
    k.post(4.4, s * 40.7, d, 0, 7, k.dim(0.2));
    k.post(6.6, s * 40.7, d, 7, 10.4);
    slotTop(k, s * 40.7, d, 10.6, 5);
  }
  // 弦を巻く太い軸。弦の所だけ溝が切れている
  k.barAcross(6.2, 64, d + 5, 13.4, k.dim(0.28));
  const edges = [-32, ...xs.flatMap((x) => [x - 1.3, x + 1.3]), 32];
  for (let i = 0; i < edges.length; i += 2) k.barAcross(7.8, edges[i + 1] - edges[i], d + 5, 13.4, undefined, (edges[i] + edges[i + 1]) / 2, 20);
  for (const s of [-1, 1]) k.block(5 * k.m, 14 * k.m, s * 35 * k.m, k.Y(d + 6), k.Z(5, d), k.Z(18, d));
  // 軸から高い弦の側へ出るレバー。つまみの下まで太く、途中は細い
  k.hinge({ kind: 'lever', y: k.Y(d), z: k.Z(5, d), pin: [px * k.m, k.Y(pd)] });
  k.moving('rock', () => k.sheet([[-8, d + 5], [-8, d - 3, 0, d - 3], [9, d - 3, 18, d - 8], [30, d - 12, px - 7, pd - 7], [px + 5, pd - 9, px + 8, pd + 3], [px + 4, pd + 9, px - 4, pd + 8], [30, d + 2, 12, d + 11], [4, d + 14, -3, d + 13], [-8, d + 11, -8, d + 5]], 3.2, () => 21, undefined, [], 0.7));
  k.post(8, 0, d + 5, 23.6, 27.4, undefined, 24);
  k.post(3.2, 0, d + 5, 27.5, 27.7, DARK, 6); // 六角の穴
  k.post(1.9, px, pd, 0, 27, k.dim(0.2), 10);
  k.post(8.6, px, pd, 0, 2.4);
  if (k.fine) k.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(Array.from({ length: 41 }, (_, i) => V((px + 7 * Math.cos(i * PI / 5)) * k.m, k.Y(pd) + 7 * Math.sin(i * PI / 5) * k.m, k.Z(3 + i * 0.43, pd)))), 64, 1.05 * k.m, 6, false));
  else k.post(7, px, pd, 2.4, 21);
  knurled(k, 10.4, px, pd, 24, 31, 34);
  k.post(8.6, px, pd, 31, 32.2, undefined, 26);
  // アーム: つまみの下を抜けて、ネックの側へ折れる
  const arm = [k.at(px + 2, pd + 24, 29), k.at(px + 7, pd + 1, 34.5), k.at(px + 8, pd - 24, 38), k.at(px + 4, pd - 34, 39.5), k.at(px - 8, pd - 108, 44)];
  k.moving('arm', () => { k.tube(2.8, arm, undefined, 26); handle(k, arm[3], arm[4], 4.6, 30, undefined); });
  return xs.map(() => [[d + 3, 21], [d + 8, 19.6], [d + 12.4, 14]]);
}
/** 腕の先の、丸い筒の持ち手 */
function handle(k, from, to, r, long, hex) {
  const way = to.clone().sub(from).normalize();
  const g = new THREE.LatheGeometry([[0, 0], [r * 0.8, 0], [r, 1.2], [r, long - 4], [r * 0.7, long - 2.6], [r * 0.7, long - 1], [r * 0.45, long], [0, long]].map(([a, c]) => new THREE.Vector2(a * k.m, c * k.m)), k.fine ? 16 : 8);
  k.add(g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), way)).translate(to.x - way.x * 4 * k.m, to.y - way.y * 4 * k.m, to.z - way.z * 4 * k.m), hex);
}

/** 平らな腕の、短いヴァイブローラ */
function shortVibrola(k, xs, at, { arm: px = 57 }) { // arm = アームの軸の x
  const near = 26;
  // 弦を隠す前の屋根から、両脇の足が胴の端の側へ伸びる
  const roof = [[-46, near + 9], [-46, near + 1, -38, near], [-14, near - 2, 14, near - 2, 38, near], [46, near + 1, 46, near + 9], [47, near + 50], [47, near + 57, 41.5, near + 57], [36, near + 57, 36, near + 50], [36.5, near + 16], [-36.5, near + 16], [-36, near + 50], [-36, near + 57, -41.5, near + 57], [-47, near + 57, -47, near + 50]];
  k.sheet(roof, 2.4, (d) => 12 - 11 * smooth((d - near - 22) / 20), undefined, [], 0.7);
  k.folded([[near + 0.6, 1], [near + 0.6, 13]], 1.8, -38, 38);
  k.head(2.8, 1, near + 7, 14.4, false);
  for (const s of [-1, 1]) k.head(3.2, s * 41.5, near + 50, 3.4);
  // 曲げた板バネ。奥で胴に付き、巻いた先に弦の玉が掛かる
  k.hinge({ kind: 'leaf', y: k.Y(near + 26), z: k.Z(4, near + 26), pin: [px * k.m, k.Y(near + 25)] });
  k.folded([[near + 17, 13.6], [near + 20, 15.4], [near + 26, 16.4], [near + 32, 15.4], [near + 36, 12.4], [near + 37.4, 8.4], [near + 36, 4.6], [near + 31, 2.4], [near + 8, 1.6]], 1.8, -34.5, 34.5);
  k.barAcross(2.6, 86, near + 26, 11.6, k.dim(0.15));
  if (k.fine) xs.forEach((x, i) => k.ball(x, near + 18, 12.4, i, xs.length));
  // 高い弦の側の軸から立つ柱と、平らな腕
  const pd = near + 25;
  k.barAcross(3, 14, pd, 11.6, k.dim(0.1), 50.5);
  k.moving('arm', () => k.post(4.4, px, pd, 8, 23.6));
  const arm = [[px - 7, pd + 22], [px - 8, pd + 29, px - 1, pd + 29], [px + 6, pd + 29, px + 6, pd + 22], [px + 7.5, pd - 40], [px + 13, pd - 90, px + 18, pd - 152], [px + 18.5, pd - 161, px + 11.5, pd - 161], [px + 4.5, pd - 161, px + 4.5, pd - 152], [px + 2, pd - 90, px - 4.5, pd - 40]];
  const round = (x, d, r) => [[x + r, d], [x + r, d + r, x, d + r], [x - r, d + r, x - r, d], [x - r, d - r, x, d - r], [x + r, d - r, x + r, d]];
  k.moving('arm', () => k.sheet(arm, 2.2, (d) => 24 + 15 * smooth((pd - 14 - d) / 90) + 3 * smooth((pd - 128 - d) / 30), undefined, k.fine ? [round(px - 0.5, pd - 19, 2.4), round(px - 0.7, pd + 21, 2.4)] : [], 0.7));
  k.moving('arm', () => k.head(4.4, px, pd, 26.2, false));
  return xs.map(() => [[near + 1, 10.5], [near + 17, 12]]);
}

/** 横へ倒して使うヴァイブローラ。長い箱のふたに、V の模様が入る */
function sideways(k, xs) {
  const { end } = k;
  const near = 45;
  const deep = end - near;
  const [w0, w1] = [36, 34.5];
  const high = (d) => 14.5 - 7 * smooth((d - near - deep * 0.3) / (deep * 0.7));
  const wide = (d) => lerp(w0, w1, (d - near) / deep);
  // 箱: 上の面、両脇の板、手前の口
  k.sheet([[-w0, near], [w0, near], [w1, end - 0.5], [-w1, end - 0.5]], 2.4, high, undefined, [], 0.8);
  for (const s of [-1, 1]) k.sheet([[s * w0, near + 0.4], [s * wide(end - 2), end - 2], [s * (wide(end - 2) - 1.6), end - 2], [s * (w0 - 1.6), near + 0.4]], 8, (d) => high(d) - 7.6, undefined, [], 0.2);
  for (const s of [-1, 1]) for (const f of [0.75, 0.93]) k.add(sphere(k.at(s * (wide(near + deep * f) + 0.6), near + deep * f, high(near + deep * f) - 2), 0.9 * k.m, 2 * k.m, 2 * k.m, 10, 6));
  k.folded([[end - 3, high(end) + 1.2], [end, high(end)], [end + 1.4, high(end) - 3], [end + 1.4, -24]], 2, -w1, w1);
  // 黒い面と、その上の銀の線
  const top = (d) => high(d) + 2.3;
  const f = (v) => near + v * deep;
  const ink = (points) => k.sheet(points, 0.35, top, '#17171a', [], 0.05);
  ink([[-w0 + 2.4, f(0.02)], [w0 - 2.4, f(0.02)], [w1 - 2.2, f(0.985)], [-w1 + 2.2, f(0.985)]]);
  const line = (points, r = 0.75) => k.wire(r, points.flatMap(([x, v], i) => { // ふたの面に沿うよう、長い線は分ける
    const [x0, v0] = points[Math.max(0, i - 1)];
    const n = i ? Math.ceil(Math.abs(v - v0) * deep / 9) || 1 : 1;
    return Array.from({ length: n }, (_, j) => { const [a, w] = [lerp(x0, x, (j + 1) / n), lerp(v0, v, (j + 1) / n)]; return k.at(a, f(w), top(f(w)) + 0.45); });
  }), mixColor(k.dim(0), '#ffffff', 0.25));
  const closed = (points, r) => line([...points, points[0]], r);
  closed([[-25, 0.09], [25, 0.09], [23, 0.14], [0, 0.245], [-23, 0.14]]);
  line([[-w0 + 2, 0.15], [0, 0.31], [w0 - 2, 0.15]], 1);
  line([[-w0 + 2, 0.18], [0, 0.34], [w0 - 2, 0.18]], 1);
  closed([[-24, 0.32], [-13, 0.4], [-9, 0.35], [0, 0.4], [9, 0.35], [13, 0.4], [24, 0.32], [16, 0.93], [-16, 0.93]]);
  closed([[-5.5, 0.44], [5.5, 0.44], [8, 0.88], [-8, 0.88]]);
  // アーム: 箱の横から出て、駒の横の留め具で細い腕につながる
  const low = Math.min(152, end - 22);
  const x = w0 + 25;
  k.hinge({ kind: 'side', y: k.Y(low), z: k.Z(5, low), pin: [(w0 - 3) * k.m, k.Y(low)] });
  k.moving('arm', () => {
  k.tube(2.6, [k.at(w0 - 3, low, 5), k.at(w0 + 8, low, 6), k.at(x - 6, low - 9, 9), k.at(x - 3, low - 24, 13), k.at(x, 66, 21)], undefined, 26);
  k.sheet([[x - 4.5, 50], [x + 4.5, 50], [x + 4.5, 68], [x - 4.5, 68]], 7, () => 19, undefined, [], 0.9);
  k.barAcross(4, 7, 59, 23, k.dim(0.12), x + 6);
  k.tube(1.9, [k.at(x, 60, 24), k.at(x + 1, 40, 26), k.at(x + 5, -30, 35), k.at(x + 7, -52, 40), k.at(x + 14, -68, 47)], undefined, 26);
  k.add(sphere(k.at(x + 14, -68, 47), 2.3 * k.m, 2.3 * k.m, 2.3 * k.m, 10, 8));
  });
  return xs.map(() => [[near + 0.5, 11], [near + 6, 10]]);
}

/**
 * 別のテールピースを描く。返す値は、弦ごとの、駒から先の道 [[y, z, true], …]（z は front からの高さ）
 */
export function tailParts(b, kind, o) {
  const m = o.step / 10.4;
  const kit = tailKit(b, { ...o, m });
  const xs = Array.from({ length: 6 }, (_, i) => (i - 2.5) * 10.4);
  const at = o.posts ? (o.bridge - o.posts) / m : 44; // 柱で留める物の位置
  const make = { [TAIL.TRAPEZE]: trapeze, [TAIL.THROUGH]: through, [TAIL.SHORT_VIBROLA]: shortVibrola, [TAIL.V_PLATE]: vPlate, [TAIL.FINE]: fineTuners, [TAIL.LES_TREM]: lesTrem, [TAIL.SIDEWAYS]: sideways, [TAIL.FREQUENSATOR]: frequensator }[kind] || cutoutTail;
  return make(kit, xs, at, o).map((path) => path.map(([d, h]) => [kit.Y(d), kit.Z(h, d) - o.front, true]));
}
