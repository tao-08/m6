/*
 * 楽器の3D: 胴の中（ザグリ・ネックの差し込み口・空洞）と、中に入る電装。楽器シミュレーターの組み立てモードだけで使う。組み立ては guitar_build.js
 *
 * 穴は胴の面をくり抜かず、別の面で返す。ふた（mask）の形だけ胴の奥行きを消して、中（walls）をそこへ描く（描き方は instrument_making.js）。
 * どの形にも同じやり方で穴をあけられ、胴の面の作り方を変えずに済む。
 *
 * 寸法は mm。ネックの差し込み口（55.6 × 76 × 15.9、ベース 63.5 × 98）、ピックアップの穴の深さ（15.9〜19）、つまみの穴の深さ（38.5）、
 * ポット（直径 24、軸 6.35）は公表値。ストラトのつまみの穴の輪郭は、塗装前のボディの正面写真から測った（誤差 5〜10%）。そのほかの輪郭は部品の位置から決めている。
 */
import * as THREE from './toon/vendor/three.module.js';
import { V, PI, box, builder, darker } from './face_shapes.js';
import { topFace, toEdge, underLine } from './guitar_geometry.js';
import { MM } from './guitar_rules.js';
import { METAL } from './guitar_paint.js';

const ROUTE_DEEP = 17;   // ピックアップの穴
const CONTROL_DEEP = 36; // つまみの穴
const WALL = 6;          // つまみの上に残す木の厚み（裏から掘る形）
const LIFT = 0.0006;     // ふたの形を、胴の面から浮かせる高さ
/** ストラトのつまみの穴。弦の中心と駒の頂点が原点、y はネックの側が正 */
const STRAT_CONTROL = [[39, 42], [60, 63], [79, 81], [90, 83], [100, 71], [117, 51], [118, 38], [103, 25], [120, 8], [138, -10], [137, -18], [128, -21], [113, -20], [86, -2], [62, 16], [44, 31]];
/** つまみの穴の輪郭が写真で決まっている形 */
const TRACED = { gt: { 0: STRAT_CONTROL }, ba: {} };

/** 角の丸い四角の輪郭 */
export function roundRect(x, y, w, h, r, turn = 0, steps = 5) {
  const [hw, hh] = [w / 2, h / 2];
  const k = Math.min(r, hw - 1e-5, hh - 1e-5);
  const [c, s] = [Math.cos(turn), Math.sin(turn)];
  return [[1, 1, 0], [-1, 1, 1], [-1, -1, 2], [1, -1, 3]].flatMap(([sx, sy, q]) => Array.from({ length: steps + 1 }, (_, i) => {
    const a = (q + i / steps) * PI / 2;
    const [px, py] = [sx * (hw - k) + Math.cos(a) * k, sy * (hh - k) + Math.sin(a) * k];
    return [x + px * c - py * s, y + px * s + py * c];
  }));
}
const area = (ring) => ring.reduce((sum, [x, y], i) => { const [nx, ny] = ring[(i + 1) % ring.length]; return sum + x * ny - nx * y; }, 0) / 2;
const centreOf = (ring) => ring.reduce(([sx, sy], [x, y]) => [sx + x / ring.length, sy + y / ring.length], [0, 0]);
/** 点の集まりを、半径 r の丸ごと囲む輪郭 */
function around(points, r) {
  const list = points.flatMap(([x, y]) => Array.from({ length: 16 }, (_, i) => [x + Math.cos(i / 8 * PI) * r, y + Math.sin(i / 8 * PI) * r])).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const half = (from) => {
    const out = [];
    for (const p of from) {
      while (out.length > 1) {
        const [a, b] = out.slice(-2);
        if ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]) > 0) break;
        out.pop();
      }
      out.push(p);
    }
    return out.slice(0, -1);
  };
  return [...half(list), ...half([...list].reverse())];
}
/** 輪郭を内側へ寄せる。寄せて近づきすぎた点は捨てる */
export function inset(ring, d) {
  const turn = area(ring) > 0 ? 1 : -1;
  const clean = ring.filter(([x, y], i) => { const [px, py] = ring.at(i - 1); return Math.hypot(x - px, y - py) > 1e-6; });
  const moved = clean.map(([x, y], i) => {
    const [[ax, ay], [bx, by]] = [clean.at(i - 1), clean[(i + 1) % clean.length]];
    const l = Math.hypot(bx - ax, by - ay) || 1;
    return [x - (by - ay) / l * d * turn, y + (bx - ax) / l * d * turn];
  });
  return moved.filter(([x, y]) => underLine(clean, x, y) && toEdge(clean, x, y) > d * 0.93);
}
/** 折れ線の辺を step 以下に割る */
const finely = (ring, step) => ring.flatMap(([x, y], i) => {
  const [nx, ny] = ring[(i + 1) % ring.length];
  const n = Math.max(1, Math.ceil(Math.hypot(nx - x, ny - y) / step));
  return Array.from({ length: n }, (_, k) => [x + (nx - x) * k / n, y + (ny - y) * k / n]);
});

/**
 * 穴の面を作る。hole = { group, ring, face(x, y): ふたの高さ, from: 壁の上の深さ, deep: 深さ, side: 1 表・-1 裏, inner: 底にあける輪郭, open(x, y): 壁を張らない所 }
 * 返り値 = { group: { mask, walls } }
 */
function carve(holes, wood) {
  const made = {};
  const bare = new THREE.Color(wood);
  const tone = (k) => bare.clone().multiplyScalar(k);
  for (const hole of holes) {
    const { group, ring, face, deep, side, inner, open } = hole;
    const set = made[group] ??= { mask: builder(), walls: builder() };
    const mates = holes.filter((h) => h !== hole && h.group === group && h.side === side);
    const [cx, cy] = centreOf(ring);
    const level = hole.level ?? face(cx, cy) - side * deep; // 底の高さ
    if (!hole.inside) topFace(set.mask, hole.mouth || ring, group === 'hollow' ? 0.006 : 0.012, (x, y) => face(x, y) + side * LIFT * (group === 'hollow' ? 2 : 1), () => tone(1), 'matte');
    topFace(set.walls, ring, 0.006, () => level, (x, y) => tone((0.34 + 0.24 * Math.min(1, toEdge(ring, x, y) / 0.012)) * (deep > 0.03 ? 0.85 : 1)), 'matte', null, inner ? [inner] : []);
    const line = finely(ring, 0.0016);
    const [position, colors, index] = [[], [], []];
    line.forEach(([x, y], i) => {
      const [nx, ny] = line[(i + 1) % line.length];
      const [mx, my] = [(x + nx) / 2, (y + ny) / 2];
      if (open?.(mx, my)) return;
      let from = hole.from ?? 0;
      for (const mate of mates) if (mate.inner !== ring && underLine(mate.ring, mx, my) && toEdge(mate.ring, mx, my) > 0.0002) from = Math.max(from, mate.deep);
      const start = (px, py) => face(px, py) - side * from;
      if (side * (start(mx, my) - level) < 0.0004) return;
      const n = position.length / 3;
      const light = (z) => { const t = Math.max(0, side * (face(mx, my) - z)); return Math.max(0.36, 0.9 - t / 0.02 * 0.5); };
      for (const [px, py, z] of [[x, y, start(x, y)], [nx, ny, start(nx, ny)], [x, y, level], [nx, ny, level]]) {
        position.push(px, py, z);
        colors.push(tone(light(z)));
      }
      index.push(n, n + 1, n + 3, n, n + 3, n + 2);
    });
    if (!position.length) continue;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
    g.setIndex(index);
    g.computeVertexNormals();
    set.walls.add(g, '#ffffff', { vertex: (i) => colors[i] });
  }
  return Object.fromEntries(Object.entries(made).map(([name, { mask, walls }]) => [name, { mask: mask.build(), walls: walls.build() }]));
}

const CAN = '#b4b5b3';      // ポットの缶
const PHENOL = '#7a4526';   // 茶色の絶縁板
const TIN = '#c9cbcd';      // はんだと端子
/** 線の色。シングルは布巻きの白と黒、ハムは灰色の網の線 */
const CLOTH = ['#e8dfc0', '#1c1b1e'];
const BRAID = '#8f9192';

/** 電装を描く道具。z の向き side = 1 なら表の面から下へ、-1 なら裏の穴の底から裏へ下がる */
function electronics(b, detail) {
  const fine = detail > 2;
  const turned = (x, y, z, line, hex, finish = 'metal', sides = fine ? 24 : 12) => b.add(new THREE.LatheGeometry(line.map(([r, h]) => new THREE.Vector2(r * MM, h * MM)), sides).rotateX(PI / 2).translate(x, y, z), hex, { finish });
  const block = (w, h, d, at, turn, hex, finish = 'metal') => b.add(new THREE.BoxGeometry(w * MM, h * MM, d * MM * tools.squash).translate(at[0] * MM, at[1] * MM, at[2] * MM * tools.squash).rotateZ(turn).translate(at[3], at[4], at[5]), hex, { finish });
  const tools = {
    squash: 1, // 深さの割合
    /** ポット。z = 取り付ける面 */
    pot(x, y, z, turn) {
      turned(x, y, z, [[0, -0.4], [11.6, -0.4], [11.6, -2]], PHENOL, 'matte');
      turned(x, y, z, [[12, -1.6], [12, -11], [11.2, -12]], CAN);
      turned(x, y, z, [[11.2, -12], [0, -12]], darker(CAN, 0.06));
      turned(x, y, z, [[11, -0.3], [4.8, -0.2]], TIN);
      block(17, 7, 1.4, [0, -14, -1.6, x, y, z], turn, PHENOL, 'matte');
      for (const dx of [-5.6, 0, 5.6]) {
        block(3, 5, 0.8, [dx, -18, -1.2, x, y, z], turn, TIN);
        b.add(new THREE.SphereGeometry(1.7 * MM, 8, 6).translate(dx * MM, -18.6 * MM, -1.8 * MM).rotateZ(turn).translate(x, y, z), TIN, { finish: 'metal' });
      }
      b.add(new THREE.SphereGeometry(3 * MM, 10, 6).scale(1, 1, 0.45).translate(-4 * MM, 4 * MM, -12 * MM).rotateZ(turn).translate(x, y, z), TIN, { finish: 'metal' }); // 缶にのせたはんだ
    },
    /** レバーの切り替え。長い板の下に、茶色の接点の板 */
    blade(x, y, z, turn) {
      block(13, 54, 1.2, [0, 0, -0.8, x, y, z], turn, '#8f9294');
      block(9, 34, 13, [1, 0, -7.6, x, y, z], turn, '#a7a394');
      block(1.8, 46, 22, [-4.6, 0, -12.4, x, y, z], turn, PHENOL, 'matte');
      for (let i = -3; i <= 3; i++) block(2.6, 2.2, 3.4, [-6.2, i * 5.6, -17 + (i % 2) * 2, x, y, z], turn, TIN);
      block(1.6, 1.6, 24, [6, -4, -10, x, y, z], turn, '#8d8f90');
    },
    /** 棒を倒す切り替え。枠の中に、薄い板の接点が並ぶ */
    toggle(x, y, z, turn) {
      turned(x, y, z, [[6, 0], [6, -5]], CAN);
      block(19, 12, 1.4, [0, 0, -5, x, y, z], turn, CAN);
      for (const dx of [-8.6, 8.6]) block(1.4, 11, 25, [dx, 0, -17.6, x, y, z], turn, CAN);
      for (const dx of [-3.4, 0, 3.4]) block(0.8, 7, 27, [dx, 0, -20, x, y, z], turn, '#c6a45a');
      block(17, 9, 5, [0, 0, -27, x, y, z], turn, PHENOL, 'matte');
    },
    mini(x, y, z, turn) {
      block(12.6, 12.6, 11, [0, 0, -7, x, y, z], turn, '#24395e', 'plastic');
      block(13.2, 13.2, 1.6, [0, 0, -1.4, x, y, z], turn, CAN);
      for (const dx of [-3.6, 3.6]) for (const dy of [-4.2, 0, 4.2]) block(1.8, 0.8, 4, [dx, dy, -14, x, y, z], turn, TIN);
    },
    slide(x, y, z, turn) {
      block(12, 28, 9, [0, 0, -5.4, x, y, z], turn, CAN);
      for (let i = -1; i <= 1; i++) block(2, 1.4, 4, [3, i * 6, -11.4, x, y, z], turn, TIN);
    },
    /** コンデンサー。long = 円筒、ほかは丸い板 */
    capacitor([ax, ay, az], [bx, by, bz], long) {
      const at = V((ax + bx) / 2, (ay + by) / 2, (az + bz) / 2);
      const way = V(bx - ax, by - ay, bz - az).normalize();
      const turn = new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), way);
      const body = (line, hex, finish = 'plastic') => b.add(new THREE.LatheGeometry(line.map(([r, h]) => new THREE.Vector2(r * MM, h * MM)), fine ? 16 : 8).applyQuaternion(turn).translate(at.x, at.y, at.z), hex, { finish });
      if (long) {
        body([[0, -11], [3.6, -11], [4.4, -10.2], [4.4, 10.2], [3.6, 11], [0, 11]], '#2a2020');
        body([[4.5, -6.6], [4.5, -5]], '#c4552c');
        body([[4.5, 4], [4.5, 5.6]], '#c4552c');
      } else {
        body([[0, -8], [3.7, -8], [3.7, 8], [0, 8]], '#d9bd86', 'matte');
      }
      this.wire([[ax, ay, az], at.toArray(), [bx, by, bz]], TIN, 0.4);
    },
    wire(points, hex, r = 0.85) {
      const curve = new THREE.CatmullRomCurve3(points.map((p) => V(...p)), false, 'centripetal');
      b.add(new THREE.TubeGeometry(curve, points.length * (fine ? 7 : 4), r * MM, fine ? 7 : 4, false), hex, { finish: hex === BRAID || hex === TIN ? 'metal' : 'matte' });
    },
    /** 差し込み口の筒と、先の曲がった接点。at = 面の中心、way = 外向き */
    jack(at, way) {
      const turn = new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), way);
      b.add(new THREE.LatheGeometry([[4.7, 0], [4.7, -9], [8.5, -9], [8.5, -11], [0, -11]].map(([r, h]) => new THREE.Vector2(r * MM, h * MM)), 16).applyQuaternion(turn).translate(at.x, at.y, at.z), TIN, { finish: 'metal' });
      for (const dx of [-4, 4]) b.add(new THREE.BoxGeometry(1 * MM, 20 * MM, 5 * MM).translate(dx * MM, -20 * MM, 0).applyQuaternion(turn).translate(at.x, at.y, at.z), TIN, { finish: 'metal' });
    },
  };
  return tools;
}

/**
 * 軸。ノブを付ける前に見える、ナットと、すり割りの入った棒。z = 取り付ける面。tall = 面から出る長さ（mm）
 */
export function bareShaft(b, { x, y, z, detail, turn = 0, solid = false }) {
  const sides = detail > 2 ? 20 : 10;
  const turned = (line, hex, n = sides) => b.add(new THREE.LatheGeometry(line.map(([r, h]) => new THREE.Vector2(r * MM, h * MM)), n).rotateX(PI / 2).rotateZ(turn).translate(x, y, z), hex, { finish: 'metal' });
  turned([[8, -0.4], [8, 0.5], [7.6, 0.7], [0, 0.7]], '#c3c5c8'); // 座金
  const nut = new THREE.Shape(Array.from({ length: 6 }, (_, i) => new THREE.Vector2(Math.cos(i * PI / 3) * 6.6 * MM, Math.sin(i * PI / 3) * 6.6 * MM)));
  b.add(new THREE.ExtrudeGeometry(nut, { depth: 2 * MM, bevelEnabled: true, bevelSize: 0.3 * MM, bevelThickness: 0.3 * MM, bevelOffset: -0.3 * MM, bevelSegments: 1 }).rotateZ(turn + 0.3).translate(x, y, z + 0.7 * MM), '#d2d4d7', { finish: 'metal' });
  turned([[4.7, 2.8], [4.7, 5.4], [4.2, 5.8], [0, 5.8]], METAL); // ねじの切られた筒
  if (solid) { turned([[3.15, 5.4], [3.15, 13.4], [2.8, 13.8], [0, 13.8]], '#cfd1d4'); return; }
  // すり割りの両側。上は山形の刻み
  for (const s of [0, 1]) {
    const shape = new THREE.Shape().absarc(0, 0, 3.1 * MM, 0.16, PI - 0.16);
    b.add(new THREE.ExtrudeGeometry(shape, { depth: 8.4 * MM, bevelEnabled: false, curveSegments: detail > 2 ? 10 : 5 }).rotateZ(turn + s * PI).translate(x, y, z + 5.4 * MM), METAL, { finish: 'metal' });
  }
}

/**
 * 胴の中を描く。電装は b に足し（部品の名前は pot・wire・coil）、穴の面を返す。
 *   surf(x, y) = 表の面の高さ、back = 裏の面の高さ、bridge = 駒の頂点の高さ、wood = 掘った面の木の色
 *   pickups = [{ x, y, w, h, r, turn }]、controls = [{ x, y, z, kind, dir }]（z = 取り付ける面）、covers = 表をおおう板の輪郭、lids = 裏のふたの輪郭
 *   pocket = ネックの差し込み口 { half, foot, end, level, bolted }、jack = { at, way }、hollow = 中が空洞の形
 */
export function drawInside(b, { pre, shape, poly, surf, back, bridge, wood, pickups, controls, covers, lids, pocket, jack, hollow, humbucker, detail }) {
  const holes = [];
  const covered = (x, y) => covers.some((ring) => underLine(ring, x, y));
  const add = (group, ring, deep, more = {}) => { if (ring.length > 2) holes.push({ group, ring, deep, face: surf, side: 1, ...more }); };

  // ネックの差し込み口。胴の縁まで抜ける
  const reach = pocket.end + (pocket.past || 0);
  add('pocket', roundRect(0, (pocket.foot + reach) / 2, pocket.half * 2, reach - pocket.foot, pocket.bolted ? 0.004 : 0.003), 0, { level: pocket.level, mouth: roundRect(0, (pocket.foot + reach + 0.004) / 2, pocket.half * 2, reach + 0.004 - pocket.foot, 0.003), open: (x, y) => y > pocket.end - 0.001 });

  // ピックアップの穴
  const spots = pickups.map((m) => ({ ...m, ring: roundRect(m.x, m.y, m.w + 0.0014, m.h + 0.0014, Math.min(m.r + 0.0007, m.h / 2), m.turn || 0) }));
  for (const { ring } of spots) add('route', ring, ROUTE_DEEP * MM);

  // つまみとスイッチの穴。表の板の下にあるものは表から、ほかは裏から掘る
  const front = controls.filter((v) => covered(v.x, v.y));
  const rear = controls.filter((v) => !front.includes(v));
  let main = null; // 表の、いちばん大きいつまみの穴
  // 離れて付くもの（ジャズマスターの上の切り替えなど）は、別の穴にする
  const groups = [];
  for (const v of hollow ? [] : front) {
    const near = groups.filter((g) => g.some((q) => Math.hypot(q.x - v.x, q.y - v.y) < 62 * MM));
    near.forEach((g) => groups.splice(groups.indexOf(g), 1));
    groups.push([v, ...near.flat()]);
  }
  groups.sort((g, h) => h.filter((v) => v.kind === 'pot').length - g.filter((v) => v.kind === 'pot').length);
  groups.forEach((group, i) => {
    const traced = i ? null : TRACED[pre][shape];
    let ring = traced ? traced.map(([x, y]) => [x * MM, bridge + y * MM]) : around(group.flatMap((v) => (v.kind === 'blade' ? [-20, 20].map((d) => [v.x + v.dir[0] * d * MM, v.y + v.dir[1] * d * MM]) : [[v.x, v.y]])), 13.5 * MM);
    // 板から出る点は、いちばん近いつまみのほうへ寄せる
    ring = finely(ring, 0.004).map(([x, y]) => {
      const near = group.reduce((a, v) => (Math.hypot(v.x - x, v.y - y) < Math.hypot(a.x - x, a.y - y) ? v : a));
      for (let t = 0; t < 1; t += 0.05) {
        const [px, py] = [x + (near.x - x) * t, y + (near.y - y) * t];
        if (covers.some((line) => underLine(line, px, py) && toEdge(line, px, py) > 2.5 * MM)) return [px, py];
      }
      return [near.x, near.y];
    });
    main ||= ring;
    add('route', ring, CONTROL_DEEP * MM);
  });
  // 配線の通り道。板の下になる所だけ、表から溝を掘る
  const order = [...spots].sort((a, c) => c.y - a.y);
  const trench = (from, to, stop, wide = 13) => {
    const [dx, dy] = [to[0] - from[0], to[1] - from[1]];
    const long = Math.hypot(dx, dy);
    if (long < 0.004) return;
    let end = 1;
    for (let t = 0; t <= 1; t += 0.02) if (stop && underLine(stop, from[0] + dx * t, from[1] + dy * t)) { end = Math.min(1, t + 0.002 / long); break; }
    if (![0.35, 0.5, 0.65, 0.8].every((t) => covered(from[0] + dx * t * end, from[1] + dy * t * end) || spots.some((s) => underLine(s.ring, from[0] + dx * t * end, from[1] + dy * t * end)))) return;
    add('route', roundRect(from[0] + dx * end / 2, from[1] + dy * end / 2, long * end, wide * MM, 0.0005, Math.atan2(dy, dx), 1), ROUTE_DEEP * MM);
  };
  if (!hollow) {
    order.slice(1).forEach((s, i) => trench([order[i].x * 0.5, order[i].y], [s.x * 0.5, s.y], s.ring));
    if (main && order.length) {
      const [mx, my] = centreOf(main);
      const last = order.reduce((a, s) => (Math.hypot(s.x - mx, s.y - my) < Math.hypot(a.x - mx, a.y - my) ? s : a));
      trench([last.x, last.y], [mx, my], main);
    }
  }
  // 裏の穴。ふたの形より少し内側に、ふたを受ける段を付けて掘る
  const roof = rear.length ? Math.min(...rear.map((v) => v.z)) - WALL * MM : 0;
  const rearHole = (lid) => {
    const [ledge, inner] = [inset(lid, 1 * MM), inset(lid, 4.4 * MM)];
    if (inner.length < 4) return;
    const face = () => back;
    const deep = roof - back;
    holes.push({ group: 'rear', ring: ledge, deep: 2 * MM, face, side: -1, inner });
    holes.push({ group: 'rear', ring: inner, deep, from: 2 * MM, face, side: -1, inside: true });
  };
  if (!hollow && rear.length) {
    const used = lids.filter((lid) => rear.some((v) => underLine(lid, v.x, v.y)));
    used.forEach(rearHole);
    const left = rear.filter((v) => !used.some((lid) => underLine(lid, v.x, v.y)));
    if (left.length) rearHole(around(left.map((v) => [v.x, v.y]), 21 * MM).map(([x, y]) => {
      const near = left.reduce((a, v) => (Math.hypot(v.x - x, v.y - y) < Math.hypot(a.x - x, a.y - y) ? v : a));
      for (let t = 0; t < 1; t += 0.05) { // 胴の縁に近すぎる点は、つまみのほうへ寄せる
        const [px, py] = [x + (near.x - x) * t, y + (near.y - y) * t];
        if (underLine(poly, px, py) && toEdge(poly, px, py) > 7 * MM) return [px, py];
      }
      return [near.x, near.y];
    }));
  }
  // 表に付く差し込み口の穴
  if (!hollow && jack?.way.z > 0.5 && !(main && underLine(main, jack.at.x, jack.at.y))) add('route', jack.ring || roundRect(jack.at.x, jack.at.y, 24 * MM, 24 * MM, 12 * MM), 34 * MM);

  // 中が空洞の形。表の板を外して見せる
  if (hollow) {
    const room = inset(poly, 9 * MM);
    const level = back + 5 * MM;
    holes.push({ group: 'hollow', ring: room, deep: 0, level, face: surf, side: 1 });
    const inside = builder();
    hollowFrame(inside, { kind: hollow, room, level, surf, pickups, bridge, pocket, wood });
    holes.frame = inside.build();
  }

  /* ----- 電装 ----- */
  const before = b.part('pot');
  const t = electronics(b, detail);
  const mount = (v) => (hollow ? surf(v.x, v.y) - 5 * MM : front.includes(v) ? Math.min(v.z - 1.4 * MM, surf(v.x, v.y) - 0.4 * MM) : roof);
  const room = (v) => Math.min(1, (mount(v) - back - 5 * MM) / (31 * MM)); // 薄い胴では、裏へ突き抜けない長さに縮める
  controls.forEach((v, i) => {
    const turn = v.dir ? Math.atan2(v.dir[1], v.dir[0]) - PI / 2 : [2.4, 0.5, -0.9, 1.6, 3.4][i % 5];
    t.squash = v.kind === 'pot' ? 1 : room(v);
    t[v.kind](v.x, v.y, mount(v), turn);
  });
  if (jack) t.jack(jack.at, jack.way);
  b.part('coil'); // ピックアップの、胴に沈む下の部分
  for (const m of pickups) {
    const top = surf(m.x, m.y) + 1.5 * MM;
    b.add(new THREE.ExtrudeGeometry(new THREE.Shape(roundRect(0, 0, m.w * 0.93, m.h * 0.86, m.r * 0.9).map(([x, y]) => new THREE.Vector2(x, y))), { depth: 13 * MM, bevelEnabled: false }).rotateZ(m.turn || 0).translate(m.x, m.y, top - 13 * MM), '#1d1b1f', { finish: 'plastic' });
  }
  b.part('wire');
  const pots = controls.filter((v) => v.kind === 'pot');
  const switches = controls.filter((v) => v.kind !== 'pot');
  const hub = switches.find((v) => v.kind === 'blade' || v.kind === 'toggle') || pots[0];
  const low = (v, d = 14) => mount(v) - d * MM;
  if (hub) {
    const centre = main ? centreOf(main) : centreOf(pots.length ? pots.map((v) => [v.x, v.y]) : [[hub.x, hub.y]]);
    order.forEach((m, i) => { // ピックアップから切り替え（無ければ最初のポット）へ
      const z = surf(m.x, m.y) - (ROUTE_DEEP - 2.6) * MM;
      const side = Math.sign(centre[0] - m.x) || 1;
      const out = [m.x + side * m.w * 0.28, m.y - m.h * 0.3];
      const gate = main ? (() => { const g = holes.filter((h) => h.group === 'route' && h.ring.length === 8).at(-1); return g ? centreOf(g.ring) : null; })() : null;
      const mids = order.slice(i + 1).map((s, k) => [s.x * 0.3 + (i - 1 + k) * 1.6 * MM, s.y + s.h * 0.1, z - k * 0.4 * MM]); // ほかのピックアップの下をくぐる
      const colors = humbucker ? [BRAID] : CLOTH;
      colors.forEach((hex, k) => {
        const off = (k * 3 + i * 2.4 - 2) * MM;
        t.wire([[m.x + side * m.w * 0.1, m.y - m.h * 0.2 + off * 0.4, z], [out[0], out[1] + off, z], ...mids, ...(gate ? [[gate[0] + off, gate[1] + off, z]] : []), [(centre[0] + hub.x) / 2 + off, (centre[1] + hub.y) / 2 + off, low(hub, 18)], [hub.x - side * 6 * MM + off, hub.y + (i - 1) * 6 * MM, low(hub, 15)]], hex, humbucker ? 1.6 : 0.9);
      });
    });
    const chain = [...(pots.includes(hub) ? [] : [hub]), ...pots];
    chain.slice(1).forEach((v, i) => {
      const a = chain[i];
      const bow = [(a.y - v.y) * 0.22, (v.x - a.x) * 0.22];
      for (const [k, hex] of CLOTH.entries()) t.wire([[a.x + k * 5 * MM, a.y - 5 * MM, low(a, 12)], [(a.x + v.x) / 2 + bow[0] * (k ? -1 : 1), (a.y + v.y) / 2 + bow[1] * (k ? -1 : 1), Math.min(low(a, 17), low(v, 17))], [v.x - 4 * MM + k * 6 * MM, v.y + 6 * MM, low(v, 12)]], hex);
    });
    for (let i = 0; i + 1 < pots.length && i < 3; i += pots.length > 3 ? 2 : 1) { // 隣り合うポットのあいだのコンデンサー
      const [a, v] = [pots[i], pots[i + 1]];
      const [dx, dy] = [v.x - a.x, v.y - a.y];
      const l = Math.hypot(dx, dy) || 1;
      const past = [-dy / l * 9 * MM, dx / l * 9 * MM];
      t.capacitor([a.x + dx * 0.2 + past[0], a.y + dy * 0.2 + past[1], low(a, 15.5)], [a.x + dx * 0.8 + past[0], a.y + dy * 0.8 + past[1], low(v, 15.5)], humbucker);
      if (pots.length <= 3) break;
    }
    if (jack) {
      const last = pots.at(-1) || hub;
      const root = jack.at.clone().addScaledVector(jack.way, -24 * MM);
      for (const [k, hex] of CLOTH.entries()) t.wire([[last.x + (k * 6 - 3) * MM, last.y - 6 * MM, low(last, 12)], [(last.x * 2 + root.x) / 3 + k * 4 * MM, (last.y * 2 + root.y) / 3, low(last, 20)], [root.x + (k * 7 - 3.5) * MM, root.y, root.z]], hex);
    }
  }
  b.part(before);
  const made = carve(holes, wood);
  if (holes.frame) made.hollow.frame = holes.frame;
  return made;
}

/** 空洞の中の木。kind = 'block'（ES-335 の中央の太い木）か 'trestle'（グレッチの2本の橋）か 'rick'（リッケンバッカーの、下の端につながる塊） */
function hollowFrame(b, { kind, room, level, surf, pickups, bridge, pocket, wood }) {
  const block = darker(wood, 0.12);
  const put = (w, h, x, y, top, low = level, hex = block) => {
    b.add(box(w, h, top - low, V(x, y, (top + low) / 2)), hex);
  };
  const ys = room.map(([, y]) => y);
  const [bottom, high] = [Math.min(...ys), Math.min(Math.max(...ys), pocket.end)];
  const top = (y) => surf(0, y) - 5 * MM;
  if (kind === 'trestle') {
    for (const x of [-33, 33]) put(11 * MM, 220 * MM, x * MM, bridge + 60 * MM, top(bridge) - 1 * MM, top(bridge) - 14 * MM);
    for (const y of [150, 60, -30]) for (const x of [-33, 33]) put(11 * MM, 24 * MM, x * MM, bridge + y * MM, top(bridge) - 14 * MM); // 裏板まで届く足
  } else {
    const wide = (kind === 'rick' ? 118 : 100) * MM;
    // 中央の木。ピックアップの所は切り欠く
    const cuts = [...pickups].sort((a, c) => a.y - c.y).map((m) => [m.y - m.h / 2 - 2 * MM, m.y + m.h / 2 + 2 * MM]);
    let from = bottom;
    for (const [lo, hi] of [...cuts, [high, high]]) {
      const n = Math.max(1, Math.round((lo - from) / (12 * MM))); // 表の丸みに沿わせる
      for (let i = 0; lo > from && i < n; i++) { const y = from + (lo - from) * (i + 0.5) / n; put(wide, (lo - from) / n + 1e-5, 0, y, top(y) - 1 * MM); }
      if (hi > lo) put(wide, hi - lo, 0, (lo + hi) / 2, top((lo + hi) / 2) - 20 * MM);
      from = Math.max(from, hi);
    }
  }
  if (pocket.end - pocket.foot > 0) put(66 * MM, 52 * MM, 0, high - 24 * MM, top(high - 24 * MM) - 1 * MM); // ネックを受ける木
  // 縁の内側に並ぶ、細かい刻みの板（上と下）
  const line = finely(room, 0.006);
  line.forEach(([x, y], i) => {
    const [nx, ny] = line[(i + 1) % line.length];
    const a = Math.atan2(ny - y, nx - x);
    const l = Math.hypot(nx - x, ny - y);
    for (const z of [level + 4 * MM, surf(x, y) - 7 * MM]) b.add(new THREE.BoxGeometry(l * 0.78, 4 * MM, 7 * MM).rotateZ(a).translate((x + nx) / 2, (y + ny) / 2, z), darker(wood, 0.04));
  });
}
