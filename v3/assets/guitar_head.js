/* 楽器の3D: ヘッド。組み立ては guitar_build.js */
import * as THREE from './toon/vendor/three.module.js';
import { V, lerp, sphere, PI, box, rod, darker, cylinder } from './face_shapes.js';
import { flatMesh, topFace, toEdge, finer, strokes, circle, blend, spans, smooth, smoothNormals } from './guitar_geometry.js';
import { BIND_FINISHES } from './guitar_binding.js';
import { HEAD_LOGOS } from './guitar_head_data.js';
import { roundNeck } from './guitar_neck.js';
import { burstMix, METALS } from './guitar_paint.js';
import { BOARD_DEEP, GRAIN_MESH, HEAD_FACE, HEAD_THICK, HEAD_BIND, HEAD_RISE, HEAD_BLEND, HEAD_EASE } from './guitar_rules.js';
import { slotScrew, bridgeTools } from './guitar_screws.js';
import { curveShape } from './guitar_shapes.js';
import { drawTuners } from './instrument_hardware.js';

/*
 * ----- ギターとベースの胴の形 -----
 * 原点が胴の中心、+y がネックの側、-x が低い弦の側。pts = 輪郭（sharp なら角を残す）。
 * softEdge はリアルで表裏の縁を大きく丸める形の [外へ広がる幅, 高さ]（胴のフチを付けると普通の面取り）
 * gentleEdge は、体に合わせた削りのある形で縁の丸みだけを小さくする [内側へ入る幅, 高さ]
 * edge はリアルの縁の丸み [外へ広がる幅, 高さ]（側面をほぼ垂直にする形だけ）、depth と chamfer はアコースティックの厚みと面取り、thickness は胴の前から後ろまで（無ければ THICKNESS）、arch 表面のふくらみ、binding 縁取り [色, 内側の大きさ]、holes 左右の穴、pickups [種類, y, x]、
 * screws ネジ（SCREW_Z を参照）、bridge 弦を支える位置の y、neck 付け根の y、length ネックの長さ、knobs つまみ [x, y]、plate 大きいピックガード、guard1 小さいピックガード
 */
const F_PLATE = [[-0.11, 0.09], [0.06, 0.1], [0.07, -0.01], [0.13, -0.07], [0.1, -0.14], [0.0, -0.13], [-0.08, -0.06], [-0.11, 0.0]];
/*
 * ----- ヘッドの形 -----
 * d = 輪郭（付け根の中央が原点。絵と同じ向きで 1000 が 1）、pegs = 糸巻き [横の位置, 最初の高さ, 間隔]、post = 弦を巻く軸の横の位置
 */
export const HEADS = {
  six: { oneSide: true, pegs: [0.046, 0.034, 0.0205], post: 0.022,
    d: 'M -26 0 C -28 -20 -35 -30 -35 -52 L -35 -146 C -35 -168 -18 -180 4 -178 C 30 -176 46 -162 42 -144 C 38 -126 16 -128 14 -106 C 12 -82 36 -62 32 -36 C 30 -20 26 -12 26 0 Z' },
  three: { pegs: [0.056, 0.048, 0.035], post: 0.027,
    d: 'M -26 0 C -30 -22 -45 -34 -45 -68 L -45 -128 C -45 -146 -32 -150 -20 -148 C -10 -147 -8 -156 0 -156 C 8 -156 10 -147 20 -148 C 32 -150 45 -146 45 -128 L 45 -68 C 45 -34 30 -22 26 0 Z' },
  square: { pegs: [0.056, 0.048, 0.035], post: 0.027,
    d: 'M -26 0 C -34 -8 -44 -14 -44 -30 L -46 -134 C -46 -146 -40 -150 -28 -150 L 28 -150 C 40 -150 46 -146 46 -134 L 44 -30 C 44 -14 34 -8 26 0 Z' },
  point: { oneSide: true, pegs: [0.046, 0.034, 0.0205], post: 0.022,
    d: 'M -26 0 C -32 -20 -35 -40 -35 -60 L -35 -158 C -35 -178 -22 -182 -10 -170 C 14 -146 40 -116 40 -90 C 40 -62 26 -44 26 0 Z' },
  bassFour: { oneSide: true, pegs: [0.062, 0.056, 0.038], post: 0.03,
    d: 'M -32 0 C -34 -24 -46 -38 -46 -66 L -46 -184 C -46 -210 -24 -224 6 -220 C 42 -216 60 -196 52 -176 C 44 -158 20 -164 18 -136 C 16 -106 46 -78 40 -44 C 36 -22 32 -12 32 0 Z' },
  bassTwo: { pegs: [0.066, 0.066, 0.05], post: 0.032,
    d: 'M -32 0 C -36 -26 -52 -40 -52 -78 L -53 -166 C -53 -186 -40 -190 -26 -187 C -12 -186 -10 -196 0 -196 C 10 -196 12 -186 26 -187 C 40 -190 53 -186 53 -166 L 52 -78 C 52 -40 36 -26 32 0 Z' },
  bassPoint: { pegs: [0.064, 0.072, 0.056], post: 0.031,
    d: 'M -32 0 C -40 -40 -54 -100 -54 -184 C -54 -196 -44 -196 -34 -188 C -20 -178 -8 -186 0 -202 C 8 -186 20 -178 34 -188 C 44 -196 54 -196 54 -184 C 54 -100 40 -40 32 0 Z' },
};
export const GUITAR_HEADS = ['six', 'six', 'three', 'six', 'six', 'three', 'three', 'three', 'point', 'three', 'square', 'three', 'three', 'six', 'six', 'six', 'three', 'three', 'three', 'three', 'three', 'three', 'three'];
export const BASS_HEADS = ['bassFour', 'bassFour', 'bassFour', 'bassTwo', 'bassTwo', 'bassPoint', 'bassTwo', 'bassTwo'];
/*
 * ----- 曲線の形ごとのヘッド -----
 * 胴の curves に head があれば、上の HEADS の代わりに使う。座標は 1 = 1mm、原点はナットの中央の上端、上（y が小さい方）がヘッドの先。
 *   head      輪郭の d
 *   pegs      糸巻きの軸 [[x, y]…]
 *   buttons   つまみ。d の文字列か、四角 [左, 上, 幅, 高さ] か、楕円 [中心x, 中心y, 横の半径, 縦の半径, 傾き]。軸とは細い棒でつなぐ
 *   tuner     リアルの糸巻き。種類は instrument_hardware.js。buttons はコレクション（デフォルメ）だけが使う
 *   buttonColor つまみの色。無ければ金具の色
 *   oneSide   糸巻きが片側に並ぶ
 *   nut       ナット [左, 上, 幅, 高さ]
 *   nutColor  ナットの色。無ければ白
 *   boardLip  true なら、ナットの先にも指板が少し残る（フェンダーとミュージックマン）
 *   bushing   軸の根元の丸い座金の半径。あれば軸を立体にする
 *   rod       ナットの上の板 { edge: 上から下への右半分の縁, color, rim: 白い縁の幅, screws, screwColor }。左右対称
 *   ramp      rod が無くても、ナットの先を坂にする
 *   nameplates 面に載せる板 [{ d, color: 'metal' は金具、'sparkle' はゴールドラメ, screws }]
 *   badges    面に付ける名前や印 [{ lines: 線の点の並び, width: 線の太さ, color, logo: メーカーのロゴか }]
 *   headColor 'body' なら胴と同じ色、無ければ選んだ色
 * 胴の curves の frets（フレットの数）と marks = { shape: 'dot' | 'block' | 'trapezoid', at: [3, 5, …], color }  は、もとのインレイの形と位置
 */
/** ネックスルーとセットネックの、ナットの先の丸い下り坂の高さ。y = ナットからの距離。形は stringed の ramp と同じ */
export function nutSlope(y, flat = 0) { // flat = 坂をその長さで終わらせる（ナットの先の板も坂の面も無いヘッド）
  const t = Math.min(1, (Math.sqrt(0.000144 + 0.072 * Math.max(0, y)) - 0.012) / 0.036);
  return (0.015 - BOARD_DEEP - 0.0022) * (1 - t) ** 2 * (flat ? 1 - smooth(y / flat) : 1);
}
/** 縦だけに曲がる面の法線をなめらかにする。face(y) = 高さ。面ごとの法線だと横じまに見える */
function alongSlope(g, face) {
  const { position, normal } = g.attributes;
  for (let i = 0; i < position.count; i++) {
    const y = position.getY(i);
    const n = V(0, (face(y - 0.0006) - face(y + 0.0006)) / 0.0012, 1).normalize();
    normal.setXYZ(i, n.x, n.y, n.z);
  }
  return g;
}
/** ナットの先の坂を、ヘッドの輪郭の幅いっぱいに広げた面と、その横の壁。poly = 輪郭（ナットが高さ 0） */
function nutRamp(poly, { top, front }) {
  const edge = (y, pick) => pick(...poly.flatMap(([x, py], i) => { // 高さ y での輪郭の端
    const [nx, ny] = poly[(i + 1) % poly.length];
    return py !== ny && (py - y) * (ny - y) <= 0 ? [lerp(x, nx, (y - py) / (ny - py))] : [];
  }));
  const rows = Array.from({ length: 25 }, (_, i) => {
    const y = 0.034 * (i / 24) ** 1.6; // 急なナットの側ほど細かく
    const z = front + 0.0025 + nutSlope(y);
    const [l, r] = [edge(Math.max(y, 1e-5), Math.min) - 0.0001, edge(Math.max(y, 1e-5), Math.max) + 0.0001];
    return [[l, top + y, front - 0.002], [l, top + y, z], [r, top + y, z], [r, top + y, front - 0.002]];
  });
  const strips = (columns) => flatMesh(rows.slice(1).flatMap((far, i) => columns.flatMap((n) => { const near = rows[i]; return [...near[n], ...near[n + 1], ...far[n + 1], ...near[n], ...far[n + 1], ...far[n]]; })));
  return [alongSlope(strips([1]), (y) => nutSlope(y - top)), smoothNormals(strips([0, 2]))];
}
/** ナットの上の板。face(y) = ヘッドの面の高さ。ナットの手前の坂に沿わせる */
function rodCover(b, { edge, color, rim = 0, smooth: dense, screws, screwColor }, { k, at, face, metal, detail }) {
  const cuts = dense ? 1 : 4; // smooth = 輪郭の点がもともと細かい
  if (dense && detail < 3) edge = edge.filter((_, i) => i % 2 === 0);
  const fine = edge.slice(1).flatMap((p, i) => Array.from({ length: cuts }, (_, j) => [0, 1].map((n) => lerp(edge[i][n], p[n], j / cuts)))).concat([edge.at(-1)]);
  const THICK = 0.0016;
  const inner = fine.map(([x, y], i) => { // 縁の幅だけ内側へ寄せる
    const [a, z] = [fine[Math.max(0, i - 1)], fine[Math.min(fine.length - 1, i + 1)]];
    const l = Math.hypot(z[0] - a[0], z[1] - a[1]);
    return [Math.max(0, x - (z[1] - a[1]) / l * rim), Math.min(0, y + (z[0] - a[0]) / l * rim)];
  });
  if (rim && fine[0][0] === 0) inner[0] = [0, fine[0][1] + rim * 1.8]; // とがった先
  const point = (s, [x, y], deep = 0) => { const [px, py] = at(s * x, y); return [px, py, face(py) + THICK - deep]; };
  const quads = (rows) => flatMesh(rows.flatMap(([p, q, r, t]) => [...p, ...q, ...r, ...p, ...r, ...t]));
  const pairs = fine.slice(1).map((_, i) => [i, i + 1]);
  const both = (make) => [-1, 1].flatMap((s) => pairs.map(([i, j]) => { const q = make(s, i, j); return s > 0 ? q : q.reverse(); }));
  const bent = (g) => alongSlope(g, face);
  b.add(bent(quads(pairs.map(([i, j]) => [point(-1, inner[i]), point(-1, inner[j]), point(1, inner[j]), point(1, inner[i])]))), color, { finish: 'plastic' });
  if (rim) b.add(bent(quads(both((s, i, j) => [point(s, inner[i]), point(s, inner[j]), point(s, fine[j]), point(s, fine[i])]))), '#f4f2ee', { finish: 'plastic' });
  b.add(quads(both((s, i, j) => [point(s, fine[i]), point(s, fine[j]), point(s, fine[j], THICK + 0.001), point(s, fine[i], THICK + 0.001)])), rim ? '#f4f2ee' : color, { finish: 'plastic' });
  if (detail > 1) for (const [x, y] of screws) {
    const [px, py] = at(x, y);
    const z = face(py) + THICK;
    b.add(sphere(V(px, py, z), 1.9 * k, 1.9 * k, 0.0011, 10, 6), screwColor || metal);
    for (const turn of [0, PI / 2]) b.add(box(2 * k, 0.45 * k, 0.0004, V()).rotateZ(turn + 0.4).translate(px, py, z + 0.0011), '#2a2418');
  }
}
/** 頂点の色で描くヘッドの表（サンバーストと、材質が描かないときの木目）。どちらも無ければ null。返り値は (b, 輪郭, 高さ) で面を足す関数 */
export function headPainter({ bursts, hex, grain, draw, pale, finish, detail }) {
  if (!bursts && !grain) return null;
  const stops = (bursts ? bursts.map(([, c]) => c) : [hex, hex]).map((c) => new THREE.Color(c));
  const tone = new THREE.Color();
  const mesh = grain ? GRAIN_MESH[detail > 1 ? 1 : 0][grain] : detail > 2 ? 0.0075 : detail > 1 ? 0.005 : 0.01;
  const paint = (b, poly, height) => topFace(b, poly, mesh, height, (x, y) => {
    burstMix(tone, bursts || [[0, hex], [1, hex]], stops, toEdge(poly, x, y) / 0.045);
    return draw(tone, x, y, grain, pale).clone();
  }, finish);
  paint.burst = Boolean(bursts);
  return paint;
}
/** ナットの幅をネックの幅に合わせて、部品を置く */
export function curveHead(b, c, { top, front, width, face, color, edgeColor, paint, metal, detail, finish, neck, real, bass, nutTop = 0.022, slots, skinOf, neckJoin, slope = nutSlope }) { // face は表だけを塗るときの色（ほかは color）。neck はボルトオンのネック（リアル）。ヘッドは一段後ろにずれた平らな板になる。real だけなら、ネックの裏と同じ高さの裏にする
  const thin = Boolean(neck);
  const k = width / c.nut[2]; // 1mm の大きさ
  const sy = c.headScaleY || 1;
  const at = (x, y) => [x * k, top - y * k * sy];
  const headShape = curveShape(c.head, k * 1000);
  const from = b.size();
  const [bevel, tall] = ((thin || real) && c.headEdge) || [0.002, 0.003]; // 縁の丸み [幅, 高さ]。板の厚みは変えない
  const sleek = (g) => (real ? smoothNormals(g, true) : g); // 横の曲面の角を消す
  const solid = (shape, depth, z, hex, o) => b.add(sleek(new THREE.ExtrudeGeometry(shape, { depth: depth + (0.003 - tall) * 2, bevelEnabled: true, bevelSize: bevel, bevelThickness: tall, bevelOffset: thin || real ? -bevel - (tall < 0.003 ? 0.0003 : 0) : 0, bevelSegments: detail, curveSegments: detail > 1 ? 14 : 5 })).scale(1, sy, 1).translate(0, top, z - 0.003 + tall), hex, o);
  const plain = paint?.burst && !face ? edgeColor : color; // 表に貼る色のほか
  const veneer = (shape, sy, z) => b.add(new THREE.ExtrudeGeometry(shape, { depth: 0.0012, bevelEnabled: false, curveSegments: detail > 1 ? 14 : 5 }).scale(1, sy, 1).translate(0, top, z), face.edge, { finish: face.finish }); // 縁まで届く薄い板
  const join = (thin || neckJoin) && headJoin(headShape.getPoints(14).map((v) => [v.x, v.y * sy]));
  if (thin) {
    solid(join.plate(sy), HEAD_THICK - 0.006, front + HEAD_FACE + 0.003 - HEAD_THICK, plain, { finish });
    if (face) veneer(join.plate(sy), sy, front + HEAD_FACE - 0.0009);
    const [wood, rear, nose] = neckToHead({ join, top, front, wide: neck.wide, shaft: neck.shaft, detail });
    b.add(wood, neck.color, { finish: neck.finish });
    b.add(rear, plain, { finish: finish || 'wood' });
    b.add(nose, face ? face.edge : plain, { finish: (face ? face.finish : finish) || 'wood' });
  } else solid(neckJoin ? join.plate(sy) : headShape, real ? 0.012 : 0.022, front - (real ? 0.013 : 0.023), plain, { finish });
  if (face && !thin) veneer(headShape, sy, front + 0.0012);
  if (paint) paint(b, headShape.getPoints(detail > 1 ? 18 : 8).map((v) => [v.x, v.y * sy + top]), (x, y) => (thin ? join.face(y - top, front) + 0.0006 : front + 0.0026 + (real ? slope(y - top) : 0)));
  const surfaceAt = (y) => (thin ? join.face(y - top, front) : front + 0.0026 + (real ? slope(y - top) : 0)); // 高さ y の表の面
  const knob = c.buttonColor || metal;
  const radius = c.stemRadius || 0.0022;
  const gear = c.gear && real && !thin && detail > 2; // 糸巻きの箱と棒を、ヘッドの裏の面の上に出す
  const level = gear ? front - 0.0198 : thin ? front + HEAD_FACE - HEAD_THICK - 0.0035 : front - (real ? Math.min(0.012, 0.015 - radius) : 0.012); // つまみと棒の高さ。薄い板のヘッドでは裏の面より後ろ
  /* つまみ。thick = 厚み */
  const button = (shape) => {
    const thick = bass ? 0.003 : 0.007; // ベースは板のように薄い
    const bevel = thick * 0.3;
    b.add(new THREE.ExtrudeGeometry(shape, { depth: thick - bevel * 2, bevelEnabled: true, bevelSize: Math.min(0.002, bevel), bevelThickness: bevel, bevelOffset: -Math.min(0.002, bevel), bevelSegments: detail, curveSegments: detail > 1 ? 10 : 5 }).scale(1, sy, 1).translate(0, top, level - thick / 2 + bevel), knob);
  };
  /* つまみから近い軸へ細い棒を渡し、薄い板のヘッドでは裏の糸巻きの箱を棒の向きに合わせて置く */
  const stem = (x, y) => {
    const [px, py] = c.pegs.reduce((best, p) => (Math.hypot(p[0] - x, p[1] - y) < Math.hypot(best[0] - x, best[1] - y) ? p : best));
    const [from, to] = [at(x, y), at(px, py)];
    b.add(rod(V(...from, level), V(...to, level), radius, c.stemRadius ? 8 : 4), metal);
    if (gear) { // 裏の箱。棒の根元が丸く、下へ細くなる
      const shape = new THREE.Shape().moveTo(-0.0095, 0.004).quadraticCurveTo(-0.0095, 0.0075, -0.006, 0.0075).lineTo(0.006, 0.0075).quadraticCurveTo(0.0095, 0.0075, 0.0095, 0.004).quadraticCurveTo(0.009, -0.009, 0, -0.0175).quadraticCurveTo(-0.009, -0.009, -0.0095, 0.004);
      b.add(new THREE.ExtrudeGeometry(shape, { depth: 0.0052, bevelEnabled: true, bevelSize: 0.0008, bevelThickness: 0.0008, bevelOffset: -0.0008, bevelSegments: 1, curveSegments: 6 }).translate(to[0], to[1], level - 0.0022), metal);
      b.add(new THREE.CylinderGeometry(0.0036, 0.0036, 0.001, 14).rotateX(PI / 2).translate(to[0], to[1] - 0.0065, level - 0.0034), darker(metal, 0.75));
    }
    if (thin && detail > 1) b.add(box(0.012, 0.014, 0.007, V()).rotateZ(Math.atan2(to[1] - from[1], to[0] - from[0])).translate(...to, level), metal);
  };
  const tuned = real && c.tuner; // 実物の形の糸巻き
  const byString = tuned ? stringOrder(c.pegs.map(([x, y]) => at(x, y)), c.oneSide, c.sides) : []; // 低い弦から順の糸巻き
  b.part('peg');
  if (tuned) drawTuners(b, c.tuner, {
    pegs: c.pegs.map(([x, y]) => at(x, y)), outline: headShape.getPoints(14).map((v) => [v.x, v.y * sy + top]), oneSide: c.oneSide, sides: c.sides, k,
    back: thin ? front + HEAD_FACE - HEAD_THICK : front - 0.016, face: surfaceAt, string: front + 0.008, gauge: bass ? 1.9 : 0.7, metal, detail, coil: (x, y) => skinOf(byString.findIndex((q) => q[0] === x && q[1] === y)).hex,
  });
  for (const peg of tuned ? [] : c.buttons || []) {
    if (typeof peg === 'string') {
      button(curveShape(peg, k * 1000));
      const n = peg.match(/-?[\d.]+/g).map(Number);
      if (bass) { stem((n[0] + n.at(-2)) / 2, (n[1] + n.at(-1)) / 2); continue; } // 板より太い棒が裏に出ないように、付け根で止める
      const mean = (odd) => { const v = n.filter((_, i) => i % 2 === odd); return (Math.min(...v) + Math.max(...v)) / 2; };
      stem(mean(0), mean(1));
    } else {
      const [x, y, rx, ry, turn] = peg;
      button(new THREE.Shape().absellipse(x * k, -y * k, rx * k, ry * k, 0, PI * 2, false, -turn * PI / 180));
      stem(x, y);
    }
  }
  b.part('neck');
  if (c.cover) b.add(new THREE.ShapeGeometry(curveShape(c.cover, k * 1000), 10).translate(0, top, front + 0.0045), '#c3c7c6');
  const cover = real || !c.plate ? c.rod : null; // 両方あるときは、リアルだけ実物の形のカバーにする
  if (c.plate && !cover) { // ナットの上の小さな板。白い細い縁
    const shape = curveShape(c.plate, k * 1000);
    b.add(new THREE.ShapeGeometry(shape, 6).translate(0, top, front + 0.0045), '#f4f2ee');
    b.add(new THREE.ShapeGeometry(shape, 6).scale(0.78, 0.9, 1).translate(0, top + 0.026 * k / 0.0012 * 0.1, front + 0.005), '#1a1a1d');
  }
  if (real && !thin && (cover || c.ramp)) {
    const [slope, walls] = nutRamp(headShape.getPoints(14).map((v) => [v.x, v.y * sy]), { top, front });
    b.add(slope, face ? face.edge : plain, { finish: (face ? face.finish : finish) || 'wood' });
    b.add(walls, plain, { finish: finish || 'wood' });
  }
  for (const { d, color: hue, screws } of c.nameplates || (c.nameplate ? [c.nameplate] : [])) { // 面に載せる名前の板（文字は描かない）
    const flatPlate = new THREE.ExtrudeGeometry(curveShape(d, k * 1000), { depth: 0.0018, bevelEnabled: false, curveSegments: detail > 1 ? 12 : 5 }).translate(0, top, 0);
    const plate = detail > 2 ? finer(flatPlate, 0.007) : flatPlate; // ナットの手前の反りに沿わせる
    const v = plate.attributes.position;
    for (let i = 0; i < v.count; i++) v.setZ(i, v.getZ(i) + surfaceAt(detail > 2 ? v.getY(i) : Math.max(v.getY(i), top + 0.012)));
    const sparkle = hue === 'sparkle'; // ゴールドラメ。色も質感もバインディングのラメと同じ
    b.add(plate, sparkle ? FaceParts.BIND_COLORS[7] : hue === 'metal' ? metal : hue, { finish: sparkle ? (real ? BIND_FINISHES[7] : 'plastic') : hue === 'metal' ? 'metal' : 'plastic' });
    if (detail > 1) for (const [x, y] of screws) slotScrew(b, ...at(x, y), surfaceAt(at(x, y)[1]) + 0.0022, 0.0021, metal, x);
  }
  if (cover) rodCover(b, cover, { k, at, face: surfaceAt, metal, detail });
  for (const badge of c.badges || []) if (!badge.logo || HEAD_LOGOS) b.add(strokes(badge.lines.map((line) => line.map(([x, y]) => at(x, y))), badge.width * k, (y) => surfaceAt(y) + 0.0007), badge.color || '#f4f2ee', { finish: 'plastic' });
  b.part('peg');
  if (tuned) { /* 軸は糸巻きと一緒に描いた */ } else if (c.bushing) for (const [x, y] of c.pegs) {
    const round = detail > 1 ? 20 : 8;
    const post = (r1, r2, from, to) => b.add(cylinder(r2 * k, r1 * k, to - from, V(), round).rotateX(PI / 2).translate(...at(x, y), front + (from + to) / 2), metal);
    post(c.bushing, c.bushing * 0.8, 0.002, 0.0042);
    post(3.4, 2.9, 0.0042, 0.0115);
  } else if (thin) for (const [x, y] of c.pegs) { // 弦を巻く軸
    b.add(rod(V(...at(x, y), front), V(...at(x, y), front + 0.012), 0.0032, 8), metal);
  } else for (const [x, y] of c.pegs) b.add(circle(0.0045, ...at(x, y), front + 0.005, 8), metal);
  b.part('neck');
  const [x, y, w, h] = c.nut;
  if (slots) {
    slottedNut(b, { top, front, width, deep: h * k, color: c.nutColor || '#f4efe2', ...slots });
    if (thin && c.boardLip) boardLip(b, { join, top, front, width, mm: k, ...slots });
    return;
  }
  b.add(box(w * k, h * k, nutTop - 0.012, V(x * k + w * k / 2, top - (y + h / 2) * k, front + (nutTop + 0.012) / 2)), c.nutColor || '#f4efe2');
}
const NUT_PAST = 0.0003; // ナットが指板の端より先へ出る長さ。端の面と同じ位置だと、角度によってちらつく
/** 弦の溝を切ったナット。lows = 弦ごとの下の面（溝の底）、xs・gauges = 弦の位置と太さ。溝の深さは弦の太さの半分ほど。指板の下まで通して、指板の端を隠す */
function slottedNut(b, { top, front, width, deep, lows, xs, gauges, color }) {
  const half = width / 2 - 0.00015; // 指板の横の面と重ねない
  const high = (i) => lows[i] + gauges[i] * 0.6;
  const line = [[-half, 0.015 - BOARD_DEEP], [half, 0.015 - BOARD_DEEP], [half, high(xs.length - 1) - 0.0005], [half - 0.0006, high(xs.length - 1)]];
  for (let i = xs.length - 1; i >= 0; i--) {
    const r = gauges[i] / 2 + 0.00012;
    const low = lows[i];
    line.push([xs[i] + r, high(i)], [xs[i] + r * 0.8, low + r * 0.35], [xs[i], low - 0.0001], [xs[i] - r * 0.8, low + r * 0.35], [xs[i] - r, high(i)]);
  }
  line.push([-half + 0.0006, high(0)], [-half, high(0) - 0.0005]);
  // 断面を x と高さで描き、弦の向きへ伸ばす
  const g = new THREE.ExtrudeGeometry(new THREE.Shape(line.map(([x, z]) => new THREE.Vector2(x, z))), { depth: deep, bevelEnabled: false });
  b.add(g.rotateX(PI / 2).translate(0, top + NUT_PAST, front), color);
}
/** ナットの先に残る指板。少し平らに続いてから、ヘッドの面へ丸く下りる */
function boardLip(b, { join, top, front, width, mm, board, boardFinish }) {
  const flat = 2 * mm;
  let end = Math.min(8.5 * mm, join.flat);
  const span = (y) => { const [l, r] = join.sides(y); return r - l; };
  while (end > 5 * mm && span(end) > width * 1.05) end -= 0.0005; // ヘッドが横へ広がる手前まで
  const rows = Array.from({ length: 11 }, (_, i) => {
    const y = i ? flat + (end - flat) * (i - 1) / 9 : 0;
    const face = join.face(y, front);
    const [l, r] = join.sides(y);
    return { y, l, r, face, z: Math.max(face, lerp(front + 0.015, join.face(end, front), smooth((y - flat) / (end - flat)))) + 0.0001 };
  });
  const quads = (make) => flatMesh(rows.slice(1).flatMap((far, i) => { const [p, q, r, t] = make(rows[i], far); return [...p, ...q, ...r, ...p, ...r, ...t]; }));
  const height = (y) => { const i = Math.max(1, rows.findIndex((v) => v.y >= y - top) % rows.length); if (y - top >= end) return join.face(y - top, front); const [a, z] = [rows[i - 1], rows[i]]; return a.z + (z.z - a.z) * (y - top - a.y) / (z.y - a.y); }; // 面の向きを決めるための高さ
  b.add(alongSlope(quads((a, z) => [[a.l, top + a.y, a.z], [a.r, top + a.y, a.z], [z.r, top + z.y, z.z], [z.l, top + z.y, z.z]]), height), board, { finish: boardFinish });
  for (const s of ['l', 'r']) b.add(quads((a, z) => {
    const wall = [[a[s], top + a.y, a.face - 0.0005], [a[s], top + a.y, a.z], [z[s], top + z.y, z.z], [z[s], top + z.y, z.face - 0.0005]];
    return s === 'l' ? wall.reverse() : wall;
  }), board, { finish: boardFinish });
}
/**
 * ヘッドのバインディング。表の縁に沿う細い線と、その外側の横の面。poly = 輪郭（ナットが高さ 0）、height(y) = 表の面の高さ、
 * out = 面取りで輪郭より外へ出る幅、
 * wide = 内側へ入る幅、flat = 表の線だけ（重ねる内側の帯）
 */
export function headBinding(poly, { top, height, out, wide = HEAD_BIND, flat = false }) {
  const points = poly.filter(([x, y], i) => { const [px, py] = poly.at(i - 1); return Math.hypot(x - px, y - py) > 1e-4; });
  const turn = THREE.ShapeUtils.area(points.map(([x, y]) => new THREE.Vector2(x, y))) > 0 ? 1 : -1;
  const normals = points.map(([x, y], i) => { const [cx, cy] = points[(i + 1) % points.length]; const l = Math.hypot(cx - x, cy - y); return [(cy - y) / l * turn, -(cx - x) / l * turn]; }); // 辺の外向き
  const list = [];
  const normal = [];
  const quad = (corners, tilts) => { for (const i of turn > 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]) { list.push(...corners[i]); normal.push(...tilts[i]); } };
  const n = points.length;
  /** 表の面の傾き */
  const face = (y) => { const d = (height(Math.max(0, y) + 0.0005) - height(Math.max(0, y))) / 0.0005; const l = Math.hypot(d, 1); return [0, -d / l, 1 / l]; };
  const rows = points.map(([x, y], i) => {
    // ナットの両端では、横の辺の向きだけで内側へ入れる
    const atNut = (q) => q[1] < 1e-4;
    const [a, b] = atNut([x, y]) ? (atNut(points[(i + 1) % n]) ? [normals.at(i - 1), normals.at(i - 1)] : [normals[i], normals[i]]) : [normals.at(i - 1), normals[i]];
    const m = [a[0] + b[0], a[1] + b[1]];
    const k = 2 / Math.max(0.5, m[0] ** 2 + m[1] ** 2); // とがった先でも伸ばしすぎない
    const at = (d, z) => [x + m[0] * k * d, top + y + m[1] * k * d, z];
    const z = height(Math.max(0, y));
    return { y, up: face(y), inner: at(-wide, z), outer: at(out + 0.0002, z), under: at(out + 0.0002, z - 0.0034) };
  });
  rows.forEach((a, i) => {
    const j = (i + 1) % n;
    const b = rows[j];
    if (a.y < 1e-4 && b.y < 1e-4) return; // ナットの辺
    const [from, to] = [[...blend(normals, i, (i + n - 1) % n), 0], [...blend(normals, i, j), 0]];
    quad([a.inner, a.outer, b.outer, b.inner], [a.up, a.up, b.up, b.up]);
    if (!flat) quad([a.outer, a.under, b.under, b.outer], [from, from, to, to]);
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(list, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  return g;
}
/**
 * ボルトオンのヘッドの付け根。ヘッドの輪郭（ナットが高さ 0）から、ネックとつなぐ区間の終わり（end）を決める。
 * face(y) = 表の面の高さ、sides(y) = 輪郭の左右、plate = その先の平らな板の輪郭
 */
export function headJoin(poly) {
  const sides = (y) => { const at = spans(poly, 1, Math.max(y, 1e-5)); return [at[0], at.at(-1)]; };
  let end = 0.01;
  const steep = (y) => sides(y).some((x, i) => Math.abs(x - sides(y - 0.001)[i]) > 0.0013); // 輪郭が横へ張り出す所の手前まで
  while (end < HEAD_RISE && !steep(end + 0.001)) end += 0.001;
  const flat = end - 0.003; // 板と重ねる所は平らにする
  return {
    end, flat, sides,
    face: (y, front) => front + HEAD_FACE + (0.015 - BOARD_DEEP - HEAD_FACE) * Math.max(0, 1 - Math.max(0, y) / flat) ** 2,
    plate: (sy) => {
      const cut = [];
      poly.forEach(([x, y], i) => {
        const [px, py] = poly.at(i - 1);
        if ((y > flat) !== (py > flat)) cut.push([px + (x - px) * (flat - py) / (y - py), flat]);
        if (y > flat) cut.push([x, y]);
      });
      return new THREE.Shape(cut.map(([x, y]) => new THREE.Vector2(x, y / sy)));
    },
  };
}
/**
 * ネックスルーとセットネックの、ネックからヘッドへのつなぎ。[ナットまで（木の色）, その先の横と裏, その先の表] を返す
 * ヘッドは lift だけ上げた後の高さで作る（stringed がヘッドを上げてから足す）
 */
export function neckToTilted(poly, { top, front, wide, shaft, lift, faceLift, detail, slope }) {
  const join = headJoin(poly);
  const face = (y) => { const s = slope(y); return front + 0.0024 + s + faceLift * (1 - s / slope(0)); };
  return neckToHead({ join: { ...join, face }, top, front, wide, shaft, detail, ease: HEAD_BLEND, rear: front - 0.016 + lift, chamfer: [0.0002, 0.0002] });
}
/**
 * ボルトオンのネックからヘッドへのつなぎ。丸い断面から角のある平らな断面へ変えながら、裏は S 字に、
 * 表はナットの先からえぐるように、一段後ろへ下げる。[ナットまで（木の色）, その先（ヘッドの色）] を返す
 */
function neckToHead({ join, top, front, wide, shaft, detail, ease = HEAD_EASE, rear = front + HEAD_FACE - HEAD_THICK, chamfer = [0.002, 0.003] }) { // chamfer = 表の縁の面取り [幅, 高さ]
  const high = front + 0.015 - BOARD_DEEP; // ネックの木の上の面
  const HALF = detail > 2 ? 8 : 6;
  const start = detail > 2 ? 10 : 5; // ナットの手前を割る数
  const before = Array.from({ length: start + 1 }, (_, i) => lerp(-ease, 0, i / start));
  const fine = detail > 2 ? 10 : 8;
  const after = Array.from({ length: fine }, (_, i) => join.flat * (i / (fine - 1)) ** 1.3);
  const rows = [...before, ...after, join.end];
  const backs = [];
  const fronts = [];
  for (const y of rows) {
    const q = smooth((y + ease) / (join.flat + ease));
    const [left, right] = y <= 0 ? [-wide(top + y) / 2, wide(top + y) / 2] : join.sides(y);
    const mid = (left + right) / 2;
    const half = (right - left) / 2;
    const face = y <= 0 ? high : Math.min(high, join.face(y, front));
    const deep = lerp(shaft(top + Math.min(0, y)), high - rear, q);
    const low = high - deep;
    const lip = Math.max(0, y / join.flat) ** 0.5; // 表の縁の面取り。ナットの所では無い
    const soft = [Math.min(1, lip) * chamfer[0], Math.min(1, lip) * chamfer[1]];
    const square = [[half, face - soft[1]], [half, (face + low) / 2], [half, low + 0.003], [half - 0.0006, low + 0.0009], [half - 0.002, low], [half / 2, low], [0, low]];
    const ring = [];
    for (let i = 0; i <= HALF * 2; i++) {
      const t = (i > HALF ? HALF * 2 - i : i) * 6 / HALF;
      const [p0, p1] = [square[Math.floor(t)], square[Math.ceil(t)]];
      const [sx, sz] = [lerp(p0[0], p1[0], t % 1), lerp(p0[1], p1[1], t % 1)];
      const a = (i / (HALF * 2)) * PI;
      const c = Math.cos(a);
      const s = i > HALF ? -1 : 1;
      const round = [half * Math.sign(c) * Math.abs(c) ** 0.8, high - deep * Math.sin(a) ** 0.6];
      ring.push([mid + (i === HALF ? 0 : lerp(round[0], s * sx, q)), top + y, i % (HALF * 2) ? lerp(round[1], sz, q) : face - soft[1]]);
    }
    backs.push(ring);
    fronts.push([[left, soft[1]], [left + soft[0] * 0.3, soft[1] * 0.3], [left + soft[0], 0], [right - soft[0], 0], [right - soft[0] * 0.3, soft[1] * 0.3], [right, soft[1]]].map(([x, d]) => [x, top + y, face - d]));
  }
  const nut = before.length - 1;
  const list = [...backs.flat(2), ...fronts.flat(2)];
  const parts = [[], [], []]; // ネック、ヘッドの横と裏、ヘッドの表
  const strip = (part, base, n, k) => { for (let i = 0; i < n - 1; i++) { const a = base + k * n + i; parts[part].push(a, a + n + 1, a + n, a, a + 1, a + n + 1); } };
  for (let k = 0; k < rows.length - 1; k++) {
    strip(k < nut ? 0 : 1, 0, HALF * 2 + 1, k);
    if (k >= nut) strip(2, backs.length * (HALF * 2 + 1), 6, k);
  }
  // 面の向きは全体で計算してから、色で3つに分ける（境目に筋を出さない）
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(list, 3));
  g.setIndex(parts.flat());
  g.computeVertexNormals();
  return parts.map((index) => g.clone().setIndex(index));
}
/** 糸巻きの軸を、低い弦から順に並べる。given = もう順に並んでいる形 */
function stringOrder(posts, oneSide, given) {
  if (given) return posts;
  const near = (a, z) => a[1] - z[1];
  if (oneSide) return [...posts].sort(near);
  const left = posts.filter(([x]) => x < 0).sort(near);
  const right = posts.filter(([x]) => x >= 0).sort((a, z) => near(z, a));
  return [...left, ...(left.length ? right : right.reverse())];
}
/**
 * ナット（xs の位置）から各糸巻きの軸（[横, 高さ]）へ弦を張る。片側の形は近い軸から順に、
 * 左右に分かれる形は、外の弦ほどナットに近い軸へ
 */
export function headStrings(b, posts, { top, front, xs, oneSide, heights, radii, five, skinOf }) {
  const guides = five ? stringGuides(b, five, posts, { top, front, xs, heights, radii }) : [];
  stringOrder(posts, oneSide, five).slice(0, xs.length).forEach(([x, y], i) => {
    const path = [V(xs[i], top, front + (heights?.[i] ?? 0.024)), ...(guides[i] ? [guides[i]] : []), V(five ? x - five.sides[i] * five.wrap : x, y, front + 0.008)];
    for (let n = 1; n < path.length; n++) b.add(rod(path[n - 1], path[n], radii?.[i] ?? 0.0012, radii ? 6 : 4, Boolean(radii)), skinOf(i).hex, { finish: skinOf(i).finish });
  });
}
/** ストリングガイドの断面 [半径, 高さ]（mm、皿の下の面が 0）。角で線を分ける。screw = 中央のネジの [半径, 頭の高さ] */
const GUIDES = {
  // フェンダー: 薄い円盤の上に一段高い輪。中央は皿の形にくぼむ
  step: { screw: [3, 2.2], post: (foot) => [[3.5, foot], [3.5, 0]],
    disc: [[[3.5, 0], [7.9, 0]], [[7.9, 0], [8.25, 0.35], [8.25, 1.05], [7.9, 1.4]], [[7.9, 1.4], [5.9, 1.4]], [[5.9, 1.4], [5.4, 2.5]], [[5.4, 2.5], [4, 2.5]], [[4, 2.5], [2.8, 1.7]]] },
  // ミュージックマン: 縁を大きく丸めた厚い皿と、くびれた筒
  round: { screw: [3.3, 2], post: (foot) => [[5, foot], [5, foot + 3.8], [3.4, foot + 4.8], [3.1, -1], [4.4, 0]],
    disc: [[[4.4, 0], [7.2, 0]], [[7.2, 0], [7.9, 0.5], [8.1, 1.2], [7.8, 1.9], [7, 2.4], [6, 2.55]], [[6, 2.55], [4, 2.55]], [[4, 2.55], [3.6, 1.6]]] },
};
/**
 * 弦を上から押さえる丸い金具（ストリングガイド）。両脇の2本の弦が、皿の下を通って軸に当たらない位置で折れる
 * five = { sides, wrap 弦を巻く軸の半径, guides 中心 [[x, y]…], k 1mm の大きさ, metal, detail }。返すのは弦ごとの折れる点
 */
function stringGuides(b, { sides, wrap, guides, guide, k, metal, detail }, posts, { top, front, xs, heights, radii }) {
  const bends = [];
  for (const [cx, cy] of guides) {
    const pass = posts.map(([x, y], i) => { // その高さでの弦の位置
      if (y <= cy) return null;
      const t = (cy - top) / (y - top);
      return { i, r: radii?.[i] ?? 0.0012, x: lerp(xs[i], x - sides[i] * wrap, t), z: lerp(front + (heights?.[i] ?? 0.024), front + 0.008, t) };
    }).filter(Boolean);
    const pair = [-1, 1].map((s) => pass.filter((q) => (q.x - cx) * s > 0).sort((p, q) => Math.abs(p.x - cx) - Math.abs(q.x - cx))[0]);
    const under = Math.min(...pair.map((q) => q.z + q.r)) - 0.0006; // 皿の下の面。弦を少し押し下げる
    pair.forEach((q, n) => { bends[q.i] = V(cx + (n ? 1 : -1) * Math.max(Math.abs(q.x - cx), 3.4 * k + q.r), cy, under - q.r); });
    const tone = metal === METALS[0] ? '#cbc8c2' : metal; // 素のニッケル。クロームより少し黄色い
    const turned = (lines, from) => { for (const line of lines) b.add(new THREE.LatheGeometry(line.map(([r, z]) => new THREE.Vector2(r * k, z * k)), detail > 2 ? 24 : 10).rotateX(PI / 2).translate(cx, cy, from), tone, { finish: 'metal' }); };
    const foot = (front + 0.001 - under) / k;
    const [screw, high] = GUIDES[guide].screw;
    turned([...GUIDES[guide].disc, [[screw, high - 0.35], [screw * 0.6, high - 0.05], [0, high]]], under);
    turned([GUIDES[guide].post(foot)], under);
    if (detail > 2) for (const turn of [0.6, 0.6 + PI / 2]) b.add(box(screw * 1.15 * k, 0.75 * k, 0.0003, V()).rotateZ(turn).translate(cx, cy, under + (high + 0.05) * k), '#2c2b2d', { finish: 'metal' }); // プラスの溝
  }
  return bends;
}
/** ヘッドの代わりに、ナットの先で弦を挟む金具（HLX-500）。先に持ち手の輪が付く */
export function headClamp(b, { top, front, width, unit, board, wood, finish, xs, metal, detail, high, gauges, skinOf }) {
  const u = unit || 0.00109;
  const t = bridgeTools(b, metal);
  const f = front;
  const at = (y) => top + y * u;
  b.add(box(width, 24 * u, BOARD_DEEP, V(0, at(12), f + 0.015 - BOARD_DEEP / 2)), board); // 金具の下まで続く指板
  b.add(roundNeck(() => width, top - 0.001, at(24), f + 0.015 - BOARD_DEEP, 0.0165, 12, 1), wood, { finish });
  b.add(box(width - 0.0006, 0.0028, 0.0032, V(0, top + 0.0009, f + high - 0.0016)), '#d8dade', { finish: 'metal' }); // 弦が乗るフレット
  b.add(box(width - 0.0006, 3.4 * u, high - 0.0128, V(0, at(6.7), f + (high + 0.0128) / 2 - 0.0004)), '#efe9da');
  t.block(50 * u, 16 * u, 0, at(31), f - 0.0045, f + 0.0225);
  for (const x of xs) for (const dy of [27, 35]) { // 弦を締めるネジ
    t.stud(0.0026, x, at(dy), f + 0.0222, f + 0.0231, t.dim(0.35), 12);
    t.dot(0.0014, x, at(dy), f + 0.0233, '#08080a');
  }
  const loop = new THREE.Shape([[-25, 37], [25, 37], [25, 47.5], [23.5, 49.5], [-23.5, 49.5], [-25, 47.5]].map(([x, y]) => new THREE.Vector2(x * u, at(y))));
  loop.holes.push(new THREE.Path([[-21.5, 39], [21.5, 39], [21.5, 46], [-21.5, 46]].map(([x, y]) => new THREE.Vector2(x * u, at(y)))));
  t.add(new THREE.ExtrudeGeometry(loop, { depth: 0.011, bevelEnabled: true, bevelSize: 0.0006, bevelThickness: 0.0006, bevelOffset: -0.0006, bevelSegments: 2 }).translate(0, 0, f + 0.0035));
  b.part('string');
  xs.forEach((x, i) => {
    const r = (gauges?.[i] ?? 0.0017) / 2;
    b.add(rod(V(x, top, f + high + r), V(x, at(24), f + 0.0163 + r), r, 6, true), skinOf(i).hex, { finish: skinOf(i).finish });
  });
}
