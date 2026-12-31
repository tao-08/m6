/* 楽器の3D: ネックとフレット。組み立ては guitar_build.js */
import * as THREE from './toon/vendor/three.module.js';
import { FaceParts, PI, lerp, V } from './face_shapes.js';
import { smooth, spans, edge } from './guitar_geometry.js';
import { LP_BACKS, COLORS, MAPLE, BURSTS, STAINS } from './guitar_paint.js';
import { LES_PAUL, NECK_BODY, HEAD_BACK, HEAD_JOIN } from './guitar_rules.js';

/** ネックの色。レスポール（リアル）は胴の裏も同じ色で、標準は胴の色に合わせる */
export function neckColor(p, bass) {
  const pre = bass ? 'ba' : 'gt';
  const standard = p.real && !bass && p.gtShape === LES_PAUL ? LP_BACKS[p.gtColor] || COLORS[p.gtColor] : MAPLE;
  return chosenNeckColor(p, pre) || standard;
}
/** 自分で選んだネックの色。「ボディと同じ」は胴の縁の色（サンバーストは縁、表だけの柄は裏の色） */
export function chosenNeckColor(p, pre) {
  const wood = p[`${pre}Wood`];
  if (wood !== NECK_BODY && !(wood >= FaceParts.NECK_PICK && wood < FaceParts.NECK_WOOD_PICK)) return FaceParts.NECK_COLORS[wood];
  const color = wood === NECK_BODY ? p[`${pre}Color`] : wood - FaceParts.NECK_PICK; // 胴と同じか、胴の色から選んだ色
  return BURSTS[color]?.[0][1] ?? STAINS[color] ?? FaceParts.INSTRUMENT_COLORS[color];
}
/**
 * ネックとヘッドの裏を通る、2本の濃い木の筋（貼り合わせのネック）。ネックは roundNeck の断面に沿わせる
 * from = 下の端の高さ、rear = ヘッドの裏の高さ、at = 中央からの幅、square = 断面の角ばり、outline = ヘッドの輪郭、finish = 質感
 */
export function neckLines(b, { back, top, from, outline: head, at, finish }) { // back(x, y) = ネックとヘッドの裏の面の高さ
  const half = 0.0026;
  const list = [];
  const strip = (grid) => { // 裏向きの面
    for (let k = 1; k < grid.length; k++) for (let i = 1; i < grid[k].length; i++) {
      const [a, c, d, e] = [grid[k - 1][i - 1], grid[k - 1][i], grid[k][i], grid[k][i - 1]];
      list.push(...a, ...d, ...c, ...a, ...e, ...d);
    }
  };
  for (const s of [-1, 1]) {
    const xs = Array.from({ length: 6 }, (_, i) => s * at + lerp(-half, half, i / 5));
    const join = top - HEAD_JOIN;
    const ys = [...Array.from({ length: 25 }, (_, i) => lerp(from, join, i / 24)), ...Array.from({ length: 10 }, (_, i) => lerp(join, top, (i + 1) / 10))];
    const out = (y) => 0.0004 + 0.0004 * smooth((y - join + 0.02) / 0.02); // 断面が変わる所は、木に埋もれないように少し浮かせる
    strip(ys.map((y) => xs.map((x) => [x, y, back(x, y) - out(y)])));
    const ends = xs.map((x) => Math.max(...spans(head, 0, x)));
    strip(Array.from({ length: 13 }, (_, k) => xs.map((x, i) => [x, top + lerp(0, ends[i] - 0.0006, k / 12), back(x, top + lerp(0, ends[i] - 0.0006, k / 12)) - (k < 5 ? 0.0008 : 0.0003)])));
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(list, 3));
  g.computeVertexNormals();
  b.add(g, '#b9733a', { finish });
}
const [ROUND_X, ROUND_Z] = [0.8, 0.6]; // ネックの断面の丸み。横は cos、深さは sin のべき乗
/** 断面を sides に割った i 番目の点の角度。面の向きが同じだけ変わる所で割って、映り込みを筋にしない */
export function roundAngle(i, sides) {
  const turn = Math.min(i, sides - i) / sides * PI;
  if (turn < 1e-6 || turn > PI / 2 - 1e-6) return turn;
  let [low, high] = [0, PI / 2];
  for (let n = 0; n < 24; n++) { const a = (low + high) / 2; if (Math.atan2(Math.sin(a) ** (2 - ROUND_Z), 0.62 * Math.cos(a) ** (2 - ROUND_X)) < turn) low = a; else high = a; }
  return high;
}
/** ネックの丸い断面の、sides に割った i 番目の点 [横 -1〜1, 深さ 0〜1]。square = 角ばる割合 */
export function roundAt(i, sides, square = 0) {
  const a = roundAngle(i, sides);
  const c = i * 2 === sides ? 0 : Math.cos(a) ** lerp(ROUND_X, 0.02, square);
  return [i * 2 > sides ? -c : c, i % sides ? Math.sin(a) ** lerp(ROUND_Z, 0.02, square) : 0]; // 端はちょうど 0 にする。角ばった断面で側面が空かないように
}
/** その点の断面の中での向き [横, 奥]。half = 半分の幅、deep = 深さ */
export function roundNormal(i, sides, half, deep) {
  const a = roundAngle(i, sides);
  const x = i * 2 === sides ? 0 : ROUND_Z * deep * Math.cos(a) ** (2 - ROUND_X);
  const z = ROUND_X * half * Math.sin(a) ** (2 - ROUND_Z);
  const l = Math.hypot(x, z);
  return [(i * 2 > sides ? -x : x) / l, -z / l];
}
/** 横の位置 x（-1〜1）での、丸い断面の深さ（0〜1）。roundAt と同じ折れ線 */
export function depthAt(x, sides = 16) {
  for (let i = 1; i <= sides / 2; i++) { const [[c0, d0], [c1, d1]] = [roundAt(i - 1, sides), roundAt(i, sides)]; if (Math.abs(x) >= c1) return lerp(d1, d0, Math.min(1, (Math.abs(x) - c1) / (c0 - c1))); }
  return 1;
}
/** リアルのネックの裏。指板の下を、丸みのある D 形の断面でつなぐ。wide(y) = 幅、top と low = 両端の高さ、z = 指板の下の面 */
export function roundNeck(wide, low, high, z, deep, sides = 12, steps = 1, square = () => 0, open = false) { // open = 両端と上の面を作らない（前後のネックと指板に隠れる所）。'end' は先の端だけ残す。deep は厚み。高さで変えるときは関数と分割数を渡す。square は断面の角ばり 0〜1
  const depth = (y) => (typeof deep === 'function' ? deep(y) : deep);
  const ring = (y) => Array.from({ length: sides + 1 }, (_, i) => {
    const [c, d] = roundAt(i, sides, square(y));
    return [c * wide(y) / 2, y, z - depth(y) * d];
  });
  const rows = Array.isArray(steps) ? steps : Array.from({ length: steps + 1 }, (_, i) => lerp(low, high, i / steps)); // 輪を置く高さの並びを渡すと、細かさを場所で変えられる
  steps = rows.length - 1;
  const rings = rows.map(ring);
  const list = rings.flat(2); // 裏の面は頂点を共有して、なめらかに光らせる
  const index = [];
  const n = sides + 1;
  for (let k = 0; k < steps; k++) for (let i = 0; i < sides; i++) {
    const [a, c] = [k * n + i, (k + 1) * n + i];
    index.push(a, c + 1, c, a, a + 1, c + 1);
  }
  const flat = (...points) => { for (const p of points) { index.push(list.length / 3); list.push(...p); } }; // 端と表は角を残す
  for (let k = 0; !open && k < steps; k++) {
    const [a, c] = [rings[k], rings[k + 1]];
    flat(a[0], c[0], c[sides]);
    flat(a[0], c[sides], a[sides]);
  }
  for (const r of open === true ? [] : open === 'end' ? [rings[steps]] : [rings[0], rings[steps]]) for (let i = 1; i < sides; i++) flat(r[0], r[i], r[i + 1]);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(list, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  const normal = g.attributes.normal; // 丸い所は、折れ線からでなく式から向きを決める
  rows.forEach((y, k) => {
    const q = square(y);
    if (q >= 1) return;
    const [before, after] = [ring(y - 0.0005), ring(y + 0.0005)];
    for (let i = 0; i <= sides; i++) {
      const [x, back] = roundNormal(i, sides, wide(y) / 2, depth(y));
      const v = V(x, -(x * (after[i][0] - before[i][0]) + back * (after[i][2] - before[i][2])) / 0.001, back).normalize();
      v.lerp(V().fromBufferAttribute(normal, k * n + i), q).normalize();
      normal.setXYZ(k * n + i, v.x, v.y, v.z);
    }
  });
  return g;
}
/**
 * スルーネックの付け根。胴から伸びる舌の先の縁から、ネックの裏へすくうようにつながる面
 * tip = 舌の先の線（tongueTip）、back = 舌の裏の縁の高さ（場所で変わるときは y の関数）、run = 薄くなりきるまでの長さ、high = ネックの木の上の面。join でその先の roundNeck と重なる
 */
export function neckScoop({ wide, tip, back, run, join, high, deep, sides, steps }) {
  const half = sides / 2;
  const wall = Math.round(half * 0.4); // 断面の片側のうち、舌の脇に当てる数
  const [corner, top] = [tip[0], tip.at(-1)];
  const end = top.y + run;
  const backAt = typeof back === 'function' ? back : () => back;
  const start = (i) => { // 舌の側の点
    if (i <= wall) return [corner.x, corner.y, lerp(high, backAt(corner.y), i / wall)];
    const t = (i - wall) / (half - wall) * (tip.length - 1);
    const [a, c] = [tip[Math.floor(t)], tip[Math.ceil(t)]];
    const y = lerp(a.y, c.y, t % 1);
    return [lerp(a.x, c.x, t % 1), y, backAt(y)];
  };
  const ring = (y) => Array.from({ length: sides + 1 }, (_, i) => { const [c, d] = roundAt(i, sides); return [c * wide(y) / 2, y, high - deep(y) * d]; });
  const last = ring(join).map((v, i, all) => (i % 2 ? v.map((_, k) => (all[i - 1][k] + all[i + 1][k]) / 2) : v)); // 半分の数で割った roundNeck の輪にそろえる
  const rows = [
    ...Array.from({ length: steps + 1 }, (_, k) => {
      const u = (k / steps) ** 1.4;
      return Array.from({ length: sides + 1 }, (_, i) => {
        const [x0, y0, z0] = start(Math.min(i, sides - i));
        const over = smooth(Math.min(i, sides - i) / half / 0.7 - 0.1);
        const y = lerp(y0, end, u);
        const [c, d] = roundAt(i, sides);
        const left = lerp(1 - smooth(u), (1 - u) ** 2.6, over); // 舌の形が残る割合。脇は平らに始め、中央ほど先の縁から深くすくう
        return [lerp(c * wide(y) / 2, i > half ? -x0 : i === half ? 0 : x0, left), y, lerp(high - deep(y) * d, z0, left)];
      });
    }),
    last,
  ];
  const n = sides + 1;
  const index = [];
  for (let k = 0; k + 1 < rows.length; k++) for (let i = 0; i < sides; i++) {
    const [a, c] = [k * n + i, (k + 1) * n + i];
    index.push(a, c + 1, c, a, a + 1, c + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(rows.flat(2), 3));
  g.setIndex(index);
  g.computeVertexNormals();
  for (let i = 0; i < wall; i++) for (const [at, x] of [[i, 1], [sides - i, -1]]) g.attributes.normal.setXYZ(at, x, 0, 0); // 舌の脇の平らな面から続ける
  for (const [k, y] of [[steps, end], [steps + 1, join]]) for (let i = 0; i <= sides; i++) { // ネックと重なる輪は、ネックの裏と同じ向きに光らせる
    const [x, z] = roundNormal(i, sides, wide(y) / 2, deep(y));
    g.attributes.normal.setXYZ(k * n + i, x, 0, z);
  }
  return g;
}
/*
 * 写真で寸法を測っていない形の、実物の寸法（mm）。[胴の幅, 弦長, フレット数, ナットの幅, ネックの付け根の幅, 駒の所の弦の幅]
 * 胴の幅と絵の幅の比で、ほかの寸法を絵の単位に直す。番号は gtShape・baShape
 */
const REAL_SIZES = {
  gt: {
    3: [355, 648, 21, 42, 56, 56], 5: [406, 628, 22, 43, 57, 52], 6: [330, 628, 22, 43, 57, 52],
    7: [410, 628, 22, 43, 57, 52], 8: [380, 628, 22, 43, 57, 52], 9: [330, 635, 22, 43, 57, 52], 10: [397, 645, 20, 43, 55, 56], 11: [350, 628, 22, 43, 57, 52],
  },
  ba: { 0: [330, 864, 20, 41, 63, 57], 1: [345, 864, 20, 38, 63, 57], 2: [330, 864, 21, 41, 63, 57], 6: [330, 864, 24, 40, 64, 54], 7: [320, 864, 21, 38, 62, 54] },
};
/** リアルのネックの寸法。string = 弦長、neck = [ナット, 付け根]、spread = 駒の弦の幅（どれも絵の単位） */
export function realNeck(pre, shapeIndex, body) {
  if (body.curves?.real) return body.curves.real;
  const size = body.curves?.size || REAL_SIZES[pre][shapeIndex];
  if (!size || !body.curves) return null;
  const [wide, scale, frets, nut, end, spread] = size;
  const xs = edge(body).map(([x]) => x);
  const k = (Math.max(...xs) - Math.min(...xs)) / wide / (body.curves.scale / 1000); // 1mm が絵でいくつか
  return { string: scale * k, frets, neck: [nut * k, end * k], spread: spread * k, past: body.curves.past };
}
/*
 * ----- 弦の高さと太さ（寄って見るとき = 楽器シミュレーターとギャラリーの大きい表示） -----
 * 高さは胴の面（front）から測る。弦はナットから駒までまっすぐ張り、ナットと最後のフレットの所の高さから駒の高さを決める
 */
export const FRET_TOP = 0.0167; // フレットの頭。指板の面（0.015）から約1.6mm
/**
 * 指板の胴の側の端の輪郭。[x, y, 外向きの x, y] を、左の辺から端をまわって右の辺へ並べる
 * half = 端の幅の半分、sag = 真ん中が胴の側へ張り出す量、corner = 角の丸みの半径
 */
export function boardEnd({ half, foot, sag, corner, fine }) {
  const at = (x) => foot - sag * Math.max(0, 1 - (x / half) ** 2);
  const inner = half - corner;
  const base = at(inner);
  const turn = Array.from({ length: fine + 1 }, (_, i) => { const a = PI / 2 * i / fine; return [Math.cos(a), Math.sin(a)]; });
  const edge = sag ? Array.from({ length: 7 }, (_, i) => inner * (i / 4 - 0.75)).map((x) => { const l = Math.hypot(1, 2 * sag * x / half ** 2); return [x, at(x), 2 * sag * x / half ** 2 / l, -1 / l]; }) : [];
  return [
    ...turn.map(([c, s]) => [-inner - corner * c, base + corner * (1 - s), -c, -s]),
    ...edge,
    ...turn.reverse().map(([c, s]) => [inner + corner * c, base + corner * (1 - s), c, -s]),
  ];
}
/**
 * 指板。上の縁を roll の半径で丸める。end = boardEnd の輪郭、[half, top] = ナットの側の幅の半分と高さ、z0〜z1 = 厚み
 * [縁（側面から inset だけ内側まで）, その内側の上の面, ナットの側の端の面] を返す。inset は縁の飾りの幅
 */
export function boardPlate({ end, half, top, z0, z1, roll, inset = roll, fine }) {
  const line = [[-half, top, -1, 0], ...end, [half, top, 1, 0]];
  const rings = [[0, z0, 0], ...Array.from({ length: fine + 1 }, (_, i) => { const a = PI / 2 * i / fine; return [roll * (1 - Math.cos(a)), z1 - roll * (1 - Math.sin(a)), a]; })];
  if (inset > roll) rings.push([inset, z1, PI / 2]);
  const foot = Math.min(...end.map((v) => v[1]));
  const at = ([x, y, nx, ny], [d, z], i) => {
    const [px, py] = [x - nx * d, y - ny * d];
    if (inset <= roll || d < inset || i === 0 || i === line.length - 1) return [px, py, z];
    const most = -end[0][0] - inset; // 縁の飾りの内側の角は丸めない。角の丸みより深く入ると、線が交差して指板の木が縁からはみ出す
    return [Math.max(-most, Math.min(most, px)), Math.max(foot + inset, py), z];
  };
  const [position, normal] = [[], []];
  rings.slice(1).forEach((up, k) => {
    const low = rings[k];
    line.slice(1).forEach((q, i) => {
      const p = line[i];
      for (const [v, r, k] of [[p, low, i], [q, low, i + 1], [q, up, i + 1], [p, low, i], [q, up, i + 1], [p, up, i]]) {
        position.push(...at(v, r, k));
        normal.push(v[2] * Math.cos(r[2]), v[3] * Math.cos(r[2]), Math.sin(r[2]));
      }
    });
  });
  const rim = new THREE.BufferGeometry();
  rim.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  rim.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  const edge = rings.map(([d, z]) => [half - d, z]);
  const tip = new THREE.ShapeGeometry(new THREE.Shape([...edge, ...edge.map(([x, z]) => [-x, z]).reverse()].map(([x, z]) => new THREE.Vector2(-x, z)))).rotateX(PI / 2).rotateZ(PI).translate(0, top, 0);
  return [rim, new THREE.ShapeGeometry(new THREE.Shape(line.map((v, i) => new THREE.Vector2(...at(v, [inset, 0], i))).filter((v, i, all) => !i || v.distanceTo(all[i - 1]) > 1e-7))).translate(0, 0, z1), tip];
}
/** フレット。断面は丸い山で、両端は上ほど内側へ斜めに削ってある。原点は指板の面 */
export function fretWire(wide, detail) {
  const STEPS = detail > 2 ? 6 : 2;
  const [half, high, slant] = [0.0015, FRET_TOP - 0.015, 0.6]; // 幅の半分・高さ・端の削り（高さに対する割合）
  const rows = Array.from({ length: STEPS + 1 }, (_, i) => {
    const a = PI * i / STEPS;
    const z = high * Math.sin(a) ** 0.8;
    return { x: wide / 2 - z * slant, y: -half * Math.cos(a), z, n: V(0, -Math.cos(a), Math.sin(a) * 0.7).normalize().toArray() };
  });
  const [position, normal] = [[], []];
  const put = (list, normals) => { position.push(...list.flat()); normal.push(...normals.flat()); };
  rows.slice(1).forEach((q, i) => {
    const o = rows[i];
    put([[-o.x, o.y, o.z], [o.x, o.y, o.z], [q.x, q.y, q.z], [-o.x, o.y, o.z], [q.x, q.y, q.z], [-q.x, q.y, q.z]], [o.n, o.n, q.n, o.n, q.n, q.n]);
    if (!i) return;
    const first = rows[0];
    const l = Math.hypot(1, slant);
    for (const s of [-1, 1]) {
      const corner = [first, o, q].map((v) => [v.x * s, v.y, v.z]);
      put(s > 0 ? [corner[0], corner[2], corner[1]] : corner, Array(3).fill([s / l, 0, slant / l]));
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  return g;
}
/*
 * 弦高（mm）。12フレットの頭から弦の下の面まで。[一番太い弦, 一番細い弦, ナットの所の太い弦, 細い弦]
 * 楽器店や調整の案内が弾きやすいとすすめる範囲の中ほど: エレキ 1.5〜2.0・1.2〜1.6、ベース 2.0〜2.5・1.5〜2.0、アコギ 2.3〜2.5・1.6〜2.0。ナットの所は推測
 */
export const ACTIONS = { electric: [1.8, 1.4, 0.6, 0.4], bass: [2.3, 1.8, 0.6, 0.5], acoustic: [2.4, 1.9, 0.6, 0.4] };
/** 寄って見るとき、ネック・ヘッド・弦を胴へ沈める量。フェンダーとミュージックマンは、指板の面が胴から BOARD_RISE になるまで沈める（厚み 25.4mm のネックを、深さ 15.9mm の溝へ入れた高さ） */
export const NECK_SINK = 0.002;
const BOARD_RISE = 9.5; // mm
const DEEP_POCKET = { gt: [0, 1, 3, 14, 15], ba: [0, 1, 2, 8, 9, 10] };
/**
 * ギブソン系の、指板の面が胴の表から出る高さ（mm。胴の側の端で測る）。並びは gtShape。指板の厚みは 1/4 インチ（6.35）
 * SG・V・スペシャルのダブルカッタウェイは、図面で指板の裏が胴の表と同じ高さ。エクスプローラーも同じとした（図面では未確認）
 * スペシャルのシングルカッタウェイは、胴の縁で同じ高さになり、端では浮く（横からの写真で測った角度 1.5 度と合わせた）
 * レスポールは、図面3枚で指板の裏が胴の中央のふくらみとほぼ同じ高さ。値は胴の中央の一番高い所から測り、指板の端の所は約2mm 低い
 * ES-335 も同じ測り方で同じ値（横からの公式写真で、付け根の指板の面が胴の縁と並ぶ）
 * PRS は、Custom 24 の図面で指板の裏が胴の表と同じ高さ
 * グレッチは、ナッシュビルの実物を横から撮った写真4枚で、指板の裏が端の所で胴の縁より約16mm 高い。ほかの2つも、ふくらみから同じ高さとした（推測）
 */
const BOARD_RISES = { 2: 4.5, 5: 4.5, 6: 6.35, 7: 6.35, 8: 6.35, 9: 6.35, 12: 5.4, 21: 8.6, 22: 6.35, 23: 5.4, 24: 5.4 };
/** 指板の面が胴から出る高さ（mm）。決めていない形は null */
export const boardRise = (pre, shape) => (DEEP_POCKET[pre].includes(shape) ? BOARD_RISE : (pre === 'gt' && BOARD_RISES[shape]) || null);
export const SADDLE_TOP = 0.023; // ブリッジの駒の上（下の detailedBridge の高さ）
export const SADDLE_MIN = 0.019; // これより下げると駒が胴に埋まる
/** 弦の太さ。一番太い弦を1として、細いほうへ */
export const GAUGES = { 6: [1, 0.8, 0.62, 0.46, 0.37, 0.31], 4: [1, 0.81, 0.62, 0.43], 5: [1, 0.81, 0.65, 0.5, 0.35] };
