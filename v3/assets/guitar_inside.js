/*
 * 楽器の3D: 胴の中（ザグリ・ネックの差し込み口・空洞）と、中に入る電装。楽器シミュレーターの組み立てモードだけで使う。組み立ては guitar_build.js
 *
 * 穴は胴の面をくり抜かず、別の面で返す。ふた（mask）の形だけ胴の奥行きを消して、中（walls）をそこへ描く（描き方は instrument_stage.js）。
 * どの形にも同じやり方で穴をあけられ、胴の面の作り方を変えずに済む。
 *
 * 寸法は mm。ネックの差し込み口（55.6 × 76 × 15.9、ベース 63.5 × 98）、ピックアップの穴の深さ（15.9〜19）、つまみの穴の深さ（38.5）、
 * ポット（直径 24、軸 6.35）は公表値。ストラト・テレキャスター・ジャズマスター・フライングV・プレシジョンベース・スティングレイの輪郭（TRACED）は、
 * 部品を外したボディの正面写真から測った（誤差 5〜10%）。それぞれ3本以上を見比べ、共通する形を採っている。
 * SG とエクスプローラーは、ピックアップのあいだに溝が見えないことだけを写真で確かめた（SG の実物は1本、ほかはキット。エクスプローラーは市販の型板とキット）。
 * リッケンバッカーは RICK_* に書いた本数の写真から。ES-335 の中央の木は、図面と写真の幅の比から。PRS など、そのほかの輪郭は部品の位置から決めている。
 */
import * as THREE from './toon/vendor/three.module.js';
import { V, PI, box, builder, darker } from './face_shapes.js';
import { topFace, toEdge, underLine, spans } from './guitar_geometry.js';
import { MM } from './guitar_rules.js';
import { METAL } from './guitar_paint.js';
import { fastener, threads } from './guitar_screws.js';
import { wiresOf, wiringOf } from './guitar_wiring.js';
import { CORNER as POCKET_CORNER, pocketPlan } from './guitar_pocket.js';

export const ROUTE_DEEP = 17;   // ピックアップの穴
const CONTROL_DEEP = 36; // つまみの穴
const WALL = 6;          // つまみの上に残す木の厚み（裏から掘る形）
const LIFT = 0.0006;     // ふたの形を、胴の面から浮かせる高さ
/** リッケンバッカーの穴。4001 は実物2本（1968・1975年）と修理中の写真、620・660 は同じ形の胴の 450 を2本、330・360 は表の板の開口を3本で確かめ、輪郭は1本から測った */
const RICK_BASS = {
  k: 0.905, // ベースの絵は、弦長に合わせて実物の 0.905 倍で描いてある
  straight: false,
  control: [[86.6, 115.6], [99.2, 111.6], [115.9, 103.6], [132.7, 87.5], [145.2, 67.4], [153.6, 45.2], [156.9, 19.1], [153.6, -3], [141, -21.1], [122.2, -25.1], [111.7, -33.2], [99.2, -45.3], [86.6, -49.3], [72, -45.3], [62.4, -23.1], [60.7, 9], [67.8, 17.1], [82.4, 19.1], [86.6, 53.3], [90.8, 93.5]],
  routes: [[[28, 206.1], [51.1, 206.1], [74.1, 202.1], [84.5, 190], [76.2, 169.9], [86.6, 151.8], [99.2, 137.7], [100, 113], [90, 106], [84, 113.6], [72, 133.7], [61.5, 157.9], [51.1, 178], [28, 180]]],
};
const RICK_SOLID = {
  reach: true, // 板の縁で切れても、ピックアップの穴とつなぐ
  // フロントに近い1つ目の丸は、450 よりネック寄りにあるピックアップへ届かせるために足した
  straight: false,
  control: [[100.6, 66.2], [124, 50.7], [137.6, 27.4], [144.2, -3.6], [143.4, -34.6], [135.6, -61.8], [124, -75.4], [100.6, -80.4], [77.3, -81.2], [65.7, -85.9], [54, -85.1], [49.4, -75.4], [50.9, -63.7], [59.8, -56], [61.8, -30.8], [63.7, 8], [69.6, 39.1], [83.2, 60.4]],
  routes: [[54, 139, 19.1], [56.7, 110.9, 16.3], [73.4, 87.6, 15.5], [92.9, 72.1, 11]].map(([x, y, r]) => Array.from({ length: 16 }, (_, i) => [x + r * Math.cos(i * PI / 8), y + r * Math.sin(i * PI / 8)])), // 丸い刃で、つなげて掘った跡
};
const BLOCK_RICK = 118 * MM; // 330・360 の中央の木の幅
const RICK_HOLLOW = { opening: [[98.1, 85.9], [116.8, 79.4], [133.1, 61.9], [144.8, 40], [150.8, 18.1], [147.1, -3.8], [137.8, -25.7], [123.8, -45.4], [107.4, -52], [91.1, -49.8], [80.3, -41.1], [77.1, -17], [75.7, 13.7], [79.4, 40], [86.4, 61.9], [91.1, 79.4]] };
/**
 * 写真から測った穴。弦の中心と駒の頂点が原点、y はネックの側が正（mm）。
 * control = つまみの穴、routes = ピックアップの穴とつながる、同じ深さの穴、straight: false = ピックアップのあいだにまっすぐな溝を掘らない（配線は穴か、斜めの溝を通る）
 */
const TRACED = {
  gt: {
    0: {
      control: [[39.3, 43.3], [45, 48.9], [76.4, 80.3], [82.1, 82.6], [87.7, 80.3], [115.8, 48.9], [119.2, 43.3], [116.9, 37.7], [116.4, 30.9], [119.2, 24.2], [136, -4.4], [138.3, -12.9], [134.9, -21.3], [127, -26.3], [119.2, -25.8], [112.4, -21.8], [81.5, 4], [45, 24.2], [38.2, 30.9]],
      routes: [
        [[-45, 160], [-42.7, 165.6], [-38.2, 169.5], [-32.6, 170.7], [32.6, 170.7], [39.3, 169], [43.8, 164.5], [45, 158.9], [43.3, 153.3], [38.2, 150.5], [6.7, 140.9], [-6.7, 140.9], [-38.2, 150.5], [-43.3, 154.4]],
        [[-45, 101.6], [-42.7, 107.2], [-38.2, 111.2], [-32.6, 112.3], [32.6, 112.3], [39.3, 110.6], [43.8, 106.1], [45, 100.5], [43.3, 94.9], [38.2, 92.1], [6.7, 82.6], [-6.7, 82.6], [-38.2, 92.1], [-43.3, 96]],
        [[-45, 52.2], [-41.6, 58.4], [-33.7, 61.8], [45, 48.9], [43.8, 30.9], [8.4, 26.4], [-14.1, 30.9], [-36.5, 41], [-43.3, 46.6]],
      ],
    },
    1: {
      straight: false,
      routes: [
        [[-7.2, 172], [-7.2, 150], [7.2, 150], [7.2, 172]],
        [[-32.5, 159.7], [34, 159.7], [36.3, 156.7], [36.3, 149.7], [33.2, 146.6], [12.3, 141.2], [-12.3, 141.2], [-31.6, 146.6], [-34.8, 149.7], [-34.8, 156.7]],
        [[-4.6, 130.9], [-1.6, 134], [2.3, 134], [5.4, 131.7], [41.8, 95.3], [42.5, 90.7], [39.4, 87.6], [34.8, 88.4], [-3.1, 125.5]],
        [[-31.6, 62.7], [-30.2, 68.1], [-24.7, 71.1], [5.4, 71.9], [10, 70.4], [29.3, 55.7], [32.5, 51.1], [31.6, 45.6], [22.4, 34], [17, 30.2], [10, 30.2], [-23.2, 40.2], [-27.8, 44.9]],
      ],
    },
    3: {
      straight: false,
      control: [[44.2, 12.5], [42, 17.6], [41.3, 23.1], [42, 28.5], [44.2, 33.7], [47.6, 38], [52, 41.4], [57.1, 43.5], [62.7, 44.3], [68.2, 43.5], [73.2, 41.4], [77.6, 38], [81.1, 33.7], [83.2, 28.5], [83.9, 23.1], [83.2, 17.6], [82, 12.5], [81.2, 5.9], [84.5, 0], [91.9, -6], [96.6, -13.9], [97.9, -23.2], [96.6, -31.1], [99.3, -37.7], [105.9, -45.6], [113.3, -49.6], [120.5, -50.9], [126.6, -56.2], [127.9, -64.1], [125.2, -72], [118.6, -76.6], [111.2, -76.6], [104.6, -72.7], [99.9, -64.8]],
      routes: [
        [[-83.9, 197.6], [-79.3, 199], [-55.3, 198.3], [-51.2, 193.7], [-50, 180.5], [-45.3, 166], [-38, 154.7], [-38, 103.9], [-63.3, 103.1], [-63.9, 121.6], [-65.3, 136.2], [-68.6, 151.4], [-72.6, 166], [-78.6, 177.8], [-83.3, 187.7]],
        [[36, 137.5], [55.9, 138.8], [56.6, 142.8], [60, 144.8], [101.9, 144.8], [106.5, 142.1], [107.9, 136.2], [105.9, 124.9], [91.3, 83.4], [88, 79.4], [82, 79.4], [36, 108.5]],
        [[36, 124.2], [86.5, 80.5], [83.9, 66.1], [80.6, 50.8], [75.3, 40.3], [36, 23.1]],
      ],
    },
    6: { straight: false },
    7: {
      straight: false,
      control: [[96, -3.7], [107, -36.8], [112, -62.6], [118, -77.3], [133, -97.5], [137, -112.2], [129, -127], [118, -128.8], [92, -119.6], [61, -103], [54, -89.2], [52, -69], [57, -46], [66, -25.8], [73, -9.2]],
      routes: [
        [[-45, 104], [-45, 134], [-31, 150], [31, 150], [45, 134], [45, 104], [41, 100], [-41, 100]],
        [[-45, 21], [-45, 56], [-41, 60], [41, 60], [45, 56], [45, 21], [41, 17], [-41, 17]],
        [[24, 111], [40, 111], [40, 58], [24, 58]],
        [[42, 34], [90, -8], [79, -15], [40, 19]],
      ],
    },
    8: { straight: false },
    16: RICK_HOLLOW,
    17: RICK_HOLLOW,
    18: RICK_SOLID,
    19: RICK_SOLID,
  },
  ba: {
    12: RICK_BASS,
    13: RICK_BASS,
    0: { control: [[94.8, 76.2], [97.9, 82.7], [104.9, 85.8], [112.3, 84], [116.2, 78.4], [117.6, 67.4], [121, 50], [121.9, 36.8], [118.9, 28.1], [112.3, 23.7], [109.2, 18.5], [109.2, 12.8], [103.6, 6.3], [97.9, 1.9], [93.5, -4.7], [90.5, -11.2], [84.8, -15.6], [78.7, -12.1], [78.2, -6], [86.1, 12.8], [97, 36.8], [100.1, 45.6], [99.2, 56.5], [95.3, 65.3]] },
    2: { control: [[57.5, -11.6], [60.8, -4.6], [78.1, 11.8], [88.4, 35.2], [93.1, 56.3], [92.6, 77.4], [82.8, 96.1], [81.4, 103.1], [84.2, 110.1], [91.2, 112.5], [98.2, 108.7], [107.6, 86.7], [116.9, 63.3], [115.5, 53.9], [107.6, 16.5], [91.2, 2.4], [79.5, -16.3], [70.1, -21.9], [63.1, -21], [58.9, -17.2]] },
  },
};
/** ジャガー・ジャズマスターのアームの部品が入る穴（駒の頂点から）。四角い穴と、ネック側の丸い溝。ジャガーの実物の写真の比を、描いてある弦留めの板の大きさに合わせた */
const vibratoHole = (bridge) => join(roundRect(0, bridge - 86 * MM, 63.6 * MM, 58 * MM, 5.3 * MM, 0, 6), roundRect(0, bridge - 56 * MM, 14.2 * MM, 18 * MM, 7.1 * MM, 0, 10));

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
/** 写真からなぞった折れ線の角を丸める。長い辺の角は 5mm まで。4点の溝は、ほかの穴につながる端なのでそのまま */
function smoothRing(ring) {
  if (ring.length < 5) return ring;
  let out = ring;
  for (let cut = 5 * MM; cut > 1 * MM; cut /= 2) {
    out = out.flatMap(([x, y], i) => {
      const [nx, ny] = out[(i + 1) % out.length];
      const long = Math.hypot(nx - x, ny - y);
      const t = Math.min(0.25, cut / (long || 1));
      return [[x + (nx - x) * t, y + (ny - y) * t], [nx - (nx - x) * t, ny - (ny - y) * t]];
    });
  }
  return out;
}
const area = (ring) => ring.reduce((sum, [x, y], i) => { const [nx, ny] = ring[(i + 1) % ring.length]; return sum + x * ny - nx * y; }, 0) / 2;
const centreOf = (ring) => ring.reduce(([sx, sy], [x, y]) => [sx + x / ring.length, sy + y / ring.length], [0, 0]);
/** 点の集まりを、半径 r の丸ごと囲む輪郭 */
function around(points, r) {
  const list = points.flatMap(([x, y]) => Array.from({ length: 32 }, (_, i) => [x + Math.cos(i / 16 * PI) * r, y + Math.sin(i / 16 * PI) * r])).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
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
/** ハムバッカーの穴。両脇の、足とバネの入る所だけ張り出す */
const legged = ({ x, y, w, h }) => join(roundRect(x, y, w - 11 * MM, h, 3 * MM), roundRect(x, y, w, h * 0.56, 3 * MM));
const leftTurn = (ring) => (area(ring) > 0 ? ring : [...ring].reverse());
/** 近すぎる点を除く。面を張るときに、つぶれた三角形を作らない */
const tidy = (ring) => ring.filter(([x, y], i) => { const [px, py] = ring.at(i - 1); return Math.hypot(x - px, y - py) > 5e-5; });
/**
 * 左回りの輪郭2つを、交わるたびに乗り換えながら1周する。on = 初めに進む輪郭、first = 初めの点の番号。
 * 外側の点から始めれば合わせた形、相手の中の点から始めれば重なった形になる。交わらなければ null
 */
function walk(rings, on, first) {
  const cross = ([px, py], [qx, qy], [ax, ay], [bx, by]) => { // 線分どうしの交わる所。p から q の割合
    const d = (qx - px) * (by - ay) - (qy - py) * (bx - ax);
    if (Math.abs(d) < 1e-15) return null;
    const t = ((ax - px) * (by - ay) - (ay - py) * (bx - ax)) / d;
    const s = ((ax - px) * (qy - py) - (ay - py) * (qx - px)) / d;
    return s >= 0 && s <= 1 && t > 0 && t <= 1 ? t : null;
  };
  const start = rings[on][first];
  let [at, next] = [start, (first + 1) % rings[on].length];
  const out = [start];
  let met = false;
  for (let guard = 0; guard < 4000; guard++) {
    const [to, other] = [rings[on][next], rings[1 - on]];
    const long = Math.hypot(to[0] - at[0], to[1] - at[1]);
    let best = null;
    other.forEach((a, i) => {
      const t = cross(at, to, a, other[(i + 1) % other.length]);
      if (t !== null && t * long > 1e-7 && (!best || t < best.t)) best = { t, next: (i + 1) % other.length };
    });
    if (best) {
      at = [at[0] + (to[0] - at[0]) * best.t, at[1] + (to[1] - at[1]) * best.t];
      on = 1 - on;
      next = best.next;
      met = true;
    } else {
      at = to;
      next = (next + 1) % rings[on].length;
      if (at === start) return met ? tidy(out) : null;
    }
    out.push(at);
  }
  return null;
}
/** 2つの輪郭を合わせた、外側の輪郭。離れていれば null、中に入っていれば大きいほう */
export function join(one, two) {
  const rings = [leftTurn(one), leftTurn(two)];
  const [a, b] = rings.map((r) => r.reduce((m, q, i) => (q[0] < r[m][0] ? i : m), 0)); // 一番左の点は、必ず外側にある
  const on = rings[0][a][0] <= rings[1][b][0] ? 0 : 1;
  const both = walk(rings, on, on ? b : a);
  if (both) return both;
  const [big, small] = Math.abs(area(one)) > Math.abs(area(two)) ? [one, two] : [two, one];
  return underLine(big, ...small[0]) ? big : null;
}
/** ring のうち、limit の中の部分 */
export function within(ring, limit) {
  const rings = [leftTurn(ring), leftTurn(limit)];
  const first = rings[0].findIndex(([x, y]) => underLine(limit, x, y));
  return first < 0 ? null : walk(rings, 0, first) || ring;
}
/** ring から hole を切り取った残り。離れていればそのまま */
function without(ring, hole, least = 0.7) {
  const rings = [leftTurn(ring), [...leftTurn(hole)].reverse()];
  const first = rings[0].findIndex(([x, y]) => !underLine(hole, x, y));
  const left = first < 0 ? null : walk(rings, 0, first);
  return left && Math.abs(area(left)) > Math.abs(area(ring)) * least ? left : ring; // 2つに分かれる形は、切らずに残す
}
/** 折れ線の辺を step 以下に割る */
const finely = (ring, step) => ring.flatMap(([x, y], i) => {
  const [nx, ny] = ring[(i + 1) % ring.length];
  const n = Math.max(1, Math.ceil(Math.hypot(nx - x, ny - y) / step));
  return Array.from({ length: n }, (_, k) => [x + (nx - x) * k / n, y + (ny - y) * k / n]);
});

/**
 * 穴の面を作る。hole = { group, through: 底が無い, ring, face(x, y): ふたの高さ, from: 壁の上の深さ, deep: 深さ, side: 1 表・-1 裏, inner: 底にあける輪郭, open(x, y): 壁を張らない所 }
 * 返り値 = { group: { mask, walls } }
 */
function carve(holes, wood) {
  const made = {};
  const bare = new THREE.Color(wood);
  const tone = (k) => bare.clone().multiplyScalar(k);
  for (const hole of holes) {
    const { group, ring, face, deep, side, inner, open, dark = 1 } = hole;
    const set = made[group] ??= { mask: builder(), walls: builder() };
    const mates = holes.filter((h) => h !== hole && h.group === group && h.side === side);
    const [cx, cy] = centreOf(ring);
    const level = hole.level ?? face(cx, cy) - side * deep; // 底の高さ
    if (!hole.inside) topFace(set.mask, hole.mouth || ring, group === 'hollow' ? 0.006 : 0.012, (x, y) => face(x, y) + side * LIFT * (group === 'hollow' ? 2 : 1), () => tone(1), 'matte');
    const cuts = !hole.inside ? [] : holes.filter((h) => h.pierce && h.ring.every(([x, y]) => underLine(ring, x, y) && toEdge(ring, x, y) > 0.5 * MM)).map((h) => h.ring); // 表から抜けてくる穴の分は、天井を開ける
    if (!hole.through) topFace(set.walls, hole.bed || ring, 0.006, () => level, (x, y) => tone((0.34 + 0.24 * Math.min(1, toEdge(ring, x, y) / 0.012)) * (deep > 0.03 ? 0.85 : 1) * dark), 'matte', null, inner ? [inner] : cuts);
    if (hole.gate) {
      const { half, edge, level: low, top } = hole.gate, g = new THREE.PlaneGeometry(half * 2, 1, 12, 1).rotateX(PI / 2), { position: at } = g.attributes;
      for (let i = 0; i < at.count; i++) at.setXYZ(i, at.getX(i), edge, at.getZ(i) > 0 ? top(at.getX(i)) : low);
      set.mask.add(g, '#ffffff', { finish: 'matte' });
    }
    const line = finely(ring, 0.0016);
    const [position, colors, index, normal] = [[], [], [], []];
    const turned = line.map(([x, y], i) => { // 辺の向き。ゆるい角では隣とならして、曲がった壁に縦の筋を出さない
      const [nx, ny] = line[(i + 1) % line.length];
      const long = Math.hypot(nx - x, ny - y) || 1;
      return [-(ny - y) / long * side, (nx - x) / long * side];
    });
    const blend = (i, j) => {
      const [[ax, ay], [bx, by]] = [turned[i], turned.at(j % line.length)];
      if (ax * bx + ay * by < 0.8) return [ax, ay, 0];
      const long = Math.hypot(ax + bx, ay + by);
      return [(ax + bx) / long, (ay + by) / long, 0];
    };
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
      const [start1, end1] = [blend(i, i - 1), blend(i, i + 1)];
      normal.push(...start1, ...end1, ...start1, ...end1);
      index.push(n, n + 1, n + 3, n, n + 3, n + 2);
    });
    for (const spots of hole.mouths || []) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(spots.flat(), 3));
      g.setIndex(spots.map((_, i) => i));
      g.computeVertexNormals();
      set.walls.add(g, '#ffffff', { vertex: () => tone(0.06) });
    }
    if (!position.length) continue;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
    g.setIndex(index);
    set.walls.add(g, '#ffffff', { vertex: (i) => colors[i] });
  }
  return Object.fromEntries(Object.entries(made).map(([name, { mask, walls }]) => [name, { mask: mask.build(), walls: walls.build(), ...(name === 'route' && holes.beyond) }]));
}

/** ring に沿った壁。top・bottom(x, y) = 上下の高さ、tone(x, y, 下端か) = 色 */
export function woodWall(b, ring, top, bottom, tone, grain = 0) {
  const [list, colors] = [[], []];
  ring.forEach(([x, y], i) => {
    const [nx, ny] = ring[(i + 1) % ring.length];
    for (const [px, py, low] of [[x, y, 0], [nx, ny, 0], [nx, ny, 1], [x, y, 0], [nx, ny, 1], [x, y, 1]]) {
      list.push(px, py, low ? bottom(px, py) : top(px, py));
      colors.push(tone(px, py, low));
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(list, 3));
  b.add(g, '#ffffff', { vertex: (i) => colors[i], finish: `inner:${grain}` });
}
/** 穴からのぞく空洞。outlines = 光の入る穴、room = 空洞の輪郭、surf(x, y) = 胴の表の高さ、level = 裏板の内側の高さ、bridge = 橋の形の木がある形だけ、ブリッジの位置 */
export function hollowRoom(b, { outlines, room, surf, level, wood, fine, bridge = null, feet, box: boxed = false, label = null, grain = 0 }) {
  const base = new THREE.Color(wood);
  // 左上から差すので、床の明るい所は穴の形のまま右下へずれ、離れるほど暗い
  const casts = outlines.map((outline) => outline.map(([x, y]) => [x + 0.005, y - 0.006]));
  const light = (x, y) => {
    const d = Math.max(...casts.map((cast) => toEdge(cast, x, y) * (underLine(cast, x, y) ? 1 : -1)));
    return d > 0 ? 0.6 + 0.4 * Math.min(1, d / 0.006) : 0.6 * Math.exp(d / 0.009);
  };
  const tone = (low, more) => (x, y) => base.clone().multiplyScalar(low + more * light(x, y));
  const seen = (x, y) => outlines.some((outline) => underLine(outline, x, y) || toEdge(outline, x, y) < fine); // 正面から見える所だけ細かく
  topFace(b, room, fine, () => level, tone(0.085, 0.46), `inner:${grain}`, [0.06, seen]);
  const [high, low] = [tone(0.07, 0.16), tone(0.07, 0.3)];
  woodWall(b, finely(room, 0.03), (x, y) => surf(x, y) - (boxed ? 0.018 : 0.004), () => level, (x, y, down) => (down ? low : high)(x, y), grain); // アコースティックは、表の板の近くまで立てると、描画の誤差で表に点線が出る
  if (bridge !== null) trestle(b, { bridge, surf, level, room, wood, feet, grain, tone: tone(0.1, 0.5) });
  if (boxed) backBraces({ room, put: (w, h, high, x, y) => { const g = new THREE.BoxGeometry(w, h, high, Math.ceil(w / (12 * MM)), Math.ceil(h / (12 * MM)), 1).translate(x, y, level + high / 2), { position } = g.attributes, shade = tone(0.12, 0.6); b.add(g, '#ffffff', { finish: `inner:${grain}`, vertex: (v) => shade(position.getX(v), position.getY(v)) }); } });
  if (label) holeLabel(b, { ...label, outline: boxed ? outlines[0] : outlines.find((outline) => outline[0][0] < 0), level, light, boxed });
}
/**
 * アコースティックの裏板の内側。つなぎ目に沿う細い板と、横に渡す4本の木。put(幅, 長さ, 高さ, x, y) で描く。
 * 上の2本は 5/16 × 5/8 インチ、下の2本は 3/4 × 3/8 インチ（マーティンのドレッドノートの呼び寸法。愛好家の掲示板 umgf.com）、つなぎ目の板は幅 3/4〜1 インチ（製作者の手引き）。4本の位置は推定
 */
function backBraces({ room, put }) {
  const ys = room.map(([, y]) => y), [low, high] = [Math.min(...ys), Math.max(...ys)], INCH = 25.4 * MM;
  put(0.875 * INCH, high - low - 4 * MM, 2.5 * MM, 0, (high + low) / 2);
  for (const [t, thick, tall] of [[0.13, 5 / 16, 5 / 8], [0.37, 5 / 16, 5 / 8], [0.62, 3 / 4, 3 / 8], [0.83, 3 / 4, 3 / 8]]) {
    const y = high - (high - low) * t, xs = [-1, 1].flatMap((s) => spans(room, 1, y + s * thick * INCH / 2)), half = Math.min(...xs.map(Math.abs));
    put(half * 2 - 24 * MM, thick * INCH, tall * INCH, 0, y);
    for (const s of [-1, 1]) put(12.2 * MM, thick * INCH, tall * INCH * 0.45, s * (half - 6 * MM), y); // 端は低く削る
  }
}
/**
 * 穴の奥、裏板に貼った紙。箱物は低音側に 70×44mm で、1961年の 6120 の写真に合わせて、文字の上を中央へ向けて横に寝かせる。
 * アコースティック（boxed）は丸い穴の真下に、ネックを上にして読める向き。向きと大きさは Yamaha の FG の写真（公式の Red Label の記事）から目で見て決めた。つなぎ目の板に重ねて貼る。
 * 頂点の色で、赤・緑に絵の位置、青に明るさを渡す（instrument_inner.js の innerLabel）。左利きは楽器ごと鏡に映すので、絵を先に裏返す
 */
function holeLabel(b, { outline, level, light, model, lefty, boxed }) {
  if (!outline) return;
  const [x, y] = [0, 1].map((n) => { const list = outline.map((q) => q[n]); return (Math.min(...list) + Math.max(...list)) / 2; });
  const g = boxed ? new THREE.PlaneGeometry(92 * MM, 57.5 * MM, 14, 9).translate(x, y, level + 2.9 * MM) : new THREE.PlaneGeometry(44 * MM, 70 * MM, 7, 10).translate(x, y, level + 0.4 * MM);
  const { position, uv } = g.attributes;
  b.add(g, '#ffffff', { finish: `label:${model}`, vertex: (i) => {
    const [px, py] = [position.getX(i), position.getY(i)], [u, v] = [uv.getX(i), uv.getY(i)];
    return new THREE.Color(...(boxed ? [lefty ? 1 - u : u, v] : [lefty ? v : 1 - v, u]), 0.24 + 0.72 * light(px, py));
  } });
}
/**
 * グレッチの空洞の中の木。表の板の裏を縦に通る2本の細い木と、その上に載る橋の形の木。足だけが裏板に届く。
 * feet = 1本の足の数。2 = トレッスル（両端）、1 = 現行のプレイヤーズエディションの ML（ブリッジの下だけで、ネック側は無い。Gretsch 公式の説明から）。
 * 長さ220mm・幅22mm・足の位置は、1960年代初めの 6120 の断層写真（Gretsch 公式のブログ）から。tone(x, y) = 色
 */
function trestle(b, { bridge, surf, level, room, wood, feet = 2, grain = 0, tone = null }) {
  const put = (w, x, from, to, top, low) => { // 表の丸みに沿わせて、短く割って並べる
    const n = Math.ceil((to - from) / ((tone ? 45 : 15) * MM));
    for (let i = 0; i < n; i++) {
      const [y0, y1] = [from + (to - from) * i / n, from + (to - from) * (i + 1) / n];
      const under = Math.min(surf(x, y0), surf(x, y1)) - 6 * MM;
      const bottom = low === null ? level : under - low;
      const g = box(w, y1 - y0, under - top - bottom, V(x, (y0 + y1) / 2, (under - top + bottom) / 2));
      const { position } = g.attributes;
      if (tone) b.add(g, '#ffffff', { finish: `inner:${grain}`, vertex: (v) => tone(position.getX(v), position.getY(v)) });
      else b.add(g, darker(wood, 0.12));
    }
  };
  for (const x of [-35 * MM, 35 * MM]) {
    const ys = [-11, 11].map((d) => spans(room, 0, x + d * MM));
    const [bottom, high] = [Math.max(...ys.map((v) => v[0])), Math.min(...ys.map((v) => v.at(-1)))]; // 胴の中に収める
    const [from, to] = [bridge - 28 * MM, Math.min(bridge + 192 * MM, high - 4 * MM)];
    if (!tone) put(10 * MM, x, bottom + 45 * MM, to, 0, 7 * MM); // 穴からは見えない
    put(22 * MM, x, from, to, 7 * MM, 15 * MM);
    for (const y of [from, to - 35 * MM].slice(0, feet)) put(22 * MM, x, y, y + 35 * MM, 15 * MM, null);
  }
}

/** 中央に木の無い空洞の、橋の形の木1本の足の数 */
export const BRIDGE_FEET = { trestle: 2, ml: 1 };

const CAN = '#b4b5b3';      // ポットの缶
const PHENOL = '#7a4526';   // 茶色の絶縁板
const TIN = '#c9cbcd';      // はんだと端子
/** 線の色。シングルは布巻きの白と黒、ハムは灰色の網の線 */
const CLOTH = ['#e8dfc0', '#1c1b1e'];
const BRAID = '#8f9192';
const JACKET = '#85898c'; // グレッチの、灰色の皮をかぶった網線（取り外した G5120 の配線と TV Jones の交換用の写真）

/*
 * TRBX の基板。ヤマハの整備書の TRBX604FM/605FM の MAIN 基板の図から測った。長さは図の画素で、バランサーの軸から音量の軸までが 376
 * PLUGS = コネクター [バランサーの軸から音量へ向かう位置, ポットを付ける面からの深さ, 幅, 面（-1 = ポットの側、1 = 裏側）]
 */
const BOARD_SPAN = 376, BOARD_AWAY = 11; // ポットの軸から基板までの距離（mm。推定）
const PLUGS = { front: [-166, 86, 40, -1], rear: [-166, 32, 40, -1], earth: [121, 36, 68, -1], change: [238, 32, 82, -1], battery: [403, 112, 64, -1], eq: [306, 176, 136, 1], treble: [153, 176, 94, 1], jack: [-154, 174, 68, 1] };
const PLUG_OF = { in0: 'front', in1: 'rear', can: 'earth', out: 'change', toB: 'eq', toM: 'eq', toT: 'treble', sleeve: 'jack' };

/** 縦に回すつまみの軸の、取り付ける面からの深さ（mm）。円盤の上だけが溝から出る */
const ROLLER_DEEP = 7;
/** 滑らせる切り替えとローラーが収まる広さ [右へのずれ, 横, 縦]（mm） */
const ROOM = { slide: [0, 14, 46], preset: [0, 32, 14], roller: [6.5, 25, 30] };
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
    /** 基板に直に付く、小さいポット。端子は基板の側を向く */
    boardPot(x, y, z, turn) {
      turned(x, y, z, [[0, -0.4], [8, -0.4], [8, -13], [7.4, -13.8], [0, -13.8]], CAN);
      turned(x, y, z, [[7.8, -0.3], [4.2, -0.2]], TIN);
      for (const dx of [-5, 0, 5]) {
        block(1.4, 4, 0.8, [dx, -8.6, -7, x, y, z], turn, TIN);
        b.add(new THREE.SphereGeometry(1.7 * MM, 8, 6).scale(0.8, 0.8, 0.8).translate(dx * MM, -(BOARD_AWAY - 0.8) * MM, -7 * MM).rotateZ(turn).translate(x, y, z), TIN, { finish: 'metal' });
      }
      b.add(new THREE.SphereGeometry(3 * MM, 10, 6).scale(1, 1, 0.45).translate(-3 * MM, 3 * MM, -13.8 * MM).rotateZ(turn).translate(x, y, z), TIN, { finish: 'metal' });
    },
    /** TRBX の基板。バランサーと音量のポットの横に立つ。turn = バランサーから音量への向き、k = 図の 1 画素の長さ（mm） */
    standing(x, y, z, turn, k) {
      const at = (along, down, off) => [along, -BOARD_AWAY - off, -down, x, y, z];
      block(638 * k, 1.6, 202 * k, at(119 * k, 101 * k, 0.8), turn, '#2f6b45', 'matte');
      for (const [along, down, wide, side] of Object.values(PLUGS)) block(wide * k, 6, 5.4, at(along * k, down * k, side > 0 ? 4.4 : -3), turn, '#e9e4d3', 'plastic');
      block(36 * k, 1.8, 26 * k, at(-19 * k, 108 * k, 2.4), turn, '#1b1b1f', 'plastic'); // 増幅の部品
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
    /** 滑らせる切り替え。耳の付いた金属の枠、茶色の底の板、2列の端子。long = 箱の長さ（mm） */
    slide(x, y, z, turn, long = 29, ears = 15) {
      block(11.6, long + ears, 0.8, [0, 0, -0.5, x, y, z], turn, CAN);
      block(12, long, 7.6, [0, 0, -4.4, x, y, z], turn, CAN);
      block(11, long - 1, 1.2, [0, 0, -8.6, x, y, z], turn, PHENOL, 'matte');
      for (const dx of [-3, 3]) for (let i = -1; i <= 1; i++) block(0.8, 2.4, 4, [dx, i * 6, -11, x, y, z], turn, TIN);
    },
    preset(x, y, z, turn) { this.slide(x, y, z, turn, 20, 10); },
    /** 縦に回すつまみの下側。円盤と、細い金属の枠に横向きで付く小さいポット（920D Custom のキットと1966年の電装の写真） */
    roller(x, y, z) {
      const across = (from, line, hex, finish = 'metal') => b.add(new THREE.LatheGeometry(line.map(([r, h]) => new THREE.Vector2(r * MM, h * MM)), fine ? 28 : 12).rotateZ(-PI / 2).translate(x + from * MM, y, z - ROLLER_DEEP * MM), hex, { finish }); // 軸は右（弦の側）へ
      across(0, [[0, -3], [12, -3], [12, 3], [0, 3]].reverse(), '#1d1d21', 'plastic');
      across(0, [[2.9, 3], [2.9, 9]].reverse(), TIN);
      block(1.2, 27, 13, [8.6, 0, -ROLLER_DEEP - 0.5, x, y, z], 0, CAN);
      across(9.2, [[0, 0], [6.5, 0], [6.5, 6.6], [5.7, 7.4], [0, 7.4]].reverse(), CAN);
      for (const dy of [-5, 0, 5]) block(0.8, 2.4, 6, [11, dy, -ROLLER_DEEP - 10, x, y, z], 0, TIN);
    },
    /** コンデンサ。ポットの背中や端子の上に載る。at = 本体の中心、long = 筒、ほかは丸い板。両端の足は線で描く */
    capacitor(at, turn, long) {
      const body = (g, hex, finish) => b.add(g.rotateZ(turn).translate(...at), hex, { finish });
      if (!long) { body(new THREE.LatheGeometry([[0, -1.5], [5.2, -1.5], [6, -0.7], [6, 0.7], [5.2, 1.5], [0, 1.5]].map(([r, h]) => new THREE.Vector2(r * MM, h * MM)), fine ? 20 : 10).rotateX(PI / 2), '#cf7f2c', 'matte'); return; }
      const tube = (line, hex, finish = 'plastic') => body(new THREE.LatheGeometry(line.map(([r, h]) => new THREE.Vector2(r * MM, h * MM)), fine ? 16 : 8).rotateZ(PI / 2), hex, finish);
      tube([[0, -9], [2.9, -9], [3.6, -8.2], [3.6, 8.2], [2.9, 9], [0, 9]], '#2a2020');
      tube([[3.7, -5.4], [3.7, -4]], '#c4552c');
      tube([[3.7, 3.2], [3.7, 4.6]], '#c4552c');
    },
    /** 電池で動く形の、部品の載った基板 */
    board(x, y, z) {
      block(34, 22, 1.6, [0, 0, 0, x, y, z], 0, '#2f6b45', 'matte');
      block(7, 6, 3, [-8, 3, -2, x, y, z], 0, '#1b1b1f', 'plastic');
      for (const [dx, dy] of [[4, -4], [10, 4], [-2, -6]]) b.add(new THREE.CylinderGeometry(2.4 * MM, 2.4 * MM, 6 * MM, 12).rotateX(PI / 2).translate(x + dx * MM, y + dy * MM, z - 3.8 * MM), '#27466e', { finish: 'plastic' });
    },
    wire(points, hex, r = 0.85) {
      const curve = new THREE.CatmullRomCurve3(points.map((p) => V(...p)), false, 'centripetal');
      b.add(new THREE.TubeGeometry(curve, points.length > 9 ? Math.ceil(curve.getLength() / (2.6 * MM)) : points.length * (fine ? 7 : 4), r * MM, fine ? 7 : 4, false), hex, { finish: hex === BRAID || hex === TIN ? 'metal' : 'matte' });
    },
    /** 差し込み口の筒と、先の曲がった接点。at = 面の中心、way = 外向き */
    jack(at, way) {
      const turn = new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), way);
      b.add(new THREE.LatheGeometry([[4.7, 0], [4.7, -9], [8.5, -9], [8.5, -11], [0, -11]].map(([r, h]) => new THREE.Vector2(r * MM, h * MM)), 16).applyQuaternion(turn).translate(at.x, at.y, at.z), TIN, { finish: 'metal' });
      for (const dx of [-4, 4]) b.add(new THREE.BoxGeometry(1 * MM, 20 * MM, 5 * MM).translate(dx * MM, -20 * MM, 0).applyQuaternion(turn).translate(at.x, at.y, at.z), TIN, { finish: 'metal' });
    },
    /** 取り付ける板を通って表へ出る軸。from = 部品の面、to = 板の表。ポットと切り替えはねじの切られた筒に座金、レバーは板 */
    neck(kind, x, y, from, to, turn) {
      const long = (to - from) / MM;
      if (long < 0.3 || ['slide', 'preset', 'roller'].includes(kind)) return; // つまみや円盤が、そのまま穴を通る
      if (kind === 'blade') { b.add(box(1.6 * MM, 5 * MM, long * MM, V(0, 0, 0)).rotateZ(turn).translate(x, y, from + long / 2 * MM), TIN, { finish: 'metal' }); return; }
      const wide = { pot: 4.7, toggle: 6, mini: 3 }[kind], n = fine ? Math.max(1, Math.round(long / 1.5)) : 1;
      const thread = Array.from({ length: n }, (_, i) => [[wide, long * i / n], [wide - 0.45, long * (i + 0.5) / n]]).flat();
      turned(x, y, from, [...thread, [wide, long]].reverse(), TIN, 'metal', fine ? 16 : 8);
      if (long > 2.4) turned(x, y, from, [[wide, 1], [wide + 3, 1], [wide + 3, 0.1]], darker(TIN, 0.12)); // 板の裏に当たる座金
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
 *   ears = ピックアップの、ネジの入る出っ張り [{ x, y, r }]、ground = 裏のツメから来るアース線の口、mount = ブリッジを留める所 { kind, top 板のネックの側の縁, posts [[x, y]…] }
 *   flow = 電流の通り道の形も返す（instrument_xray.js が光らせる）
 *   pocket = ネックの差し込み口 { half, foot, end, level, bolted, outer 胴の側面の輪郭 }（形は guitar_pocket.js）、jack = { at, way }、hollow = 中が空洞の形、gaps = f字孔の輪郭
 */
export function drawInside(b, { pre, shape, poly, surf, back, bridge, wood, pickups, ears, mount: seat, controls, covers, lids, pocket, jack, hollow, humbucker, detail, ground = null, bolts = [], gaps = [], flow = false }) {
  const roads = {}; // 電流の通り道。名前は、instrument_voice.js の FLOWS の名前と番号
  /** back = 戻りの線。電流は反対へ流れる */
  /** used = 鳴っているときだけ流れるピックアップの番号 */
  const road = (role, points, { back = false, used = null, r = 1.5, closed = false } = {}) => {
    if (!flow) return;
    const curve = new THREE.CatmullRomCurve3(points.map((p) => V(...p)), closed, 'centripetal');
    const g = new THREE.TubeGeometry(curve, points.length * 8, r * MM, 7, closed);
    g.userData = { role, back, used, long: curve.getLength() };
    roads[`${role}:${Object.keys(roads).length}`] = g;
  };
  const holes = [];
  const covered = (x, y) => covers.some((ring) => underLine(ring, x, y));
  /** 板の外の点を、いちばん近い板の縁から 1mm 内側へ移す */
  const pulled = ([x, y]) => {
    const [nx, ny, far] = covers.flatMap((line) => line.map(([bx, by], i) => {
      const [ax, ay] = line.at(i - 1), [dx, dy] = [bx - ax, by - ay];
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
      return [ax + dx * t, ay + dy * t, Math.hypot(x - ax - dx * t, y - ay - dy * t)];
    })).sort((p, q) => p[2] - q[2])[0];
    const k = 1 + 1 * MM / (far || 1);
    return [x + (nx - x) * k, y + (ny - y) * k];
  };
  const straddles = (ring) => Math.max(0, ...covers.map((line) => ring.filter(([x, y]) => underLine(line, x, y)).length)) < ring.length * 0.7 && ring.filter((q) => covered(...q)).length > ring.length * 0.8; // ピックガードと金属の板にまたがる穴（ジャガーのつまみ）
  /** 板の下に収まる部分。板の無い所（ピックガードなし）はそのまま */
  const clip = (ring) => {
    const under = covers.map((line) => [line, ring.filter(([x, y]) => underLine(line, x, y)).length]).sort((p, q) => q[1] - p[1])[0];
    if (straddles(ring)) return ring.map((q) => (covered(...q) ? q : pulled(q)));
    return (under?.[1] > ring.length / 2 && within(ring, inset(under[0], 2 * MM))) || ring;
  };
  const airy = Boolean(BRIDGE_FEET[hollow]); // 中央に木が無い
  const add = (group, ring, deep, more = {}) => { if (ring.length > 2) holes.push({ group, ring, deep, face: surf, side: 1, ...more }); };

  for (const [x, y] of bolts) { // ボルトの通る穴。差し込み口の底と、裏の面に見える
    holes.push({ group: 'pocket', ring: roundRect(x, y, 4.75 * MM, 4.75 * MM, 2.37 * MM, 0, 5), deep: 12 * MM, face: () => back, side: -1, dark: 0.3 });
  }

  // ピックアップの穴
  const spots = pickups.map((m) => ({ ...m, ring: pre === 'gt' && m.fill && m.h > 0.03 ? legged(m) : roundRect(m.x, m.y, m.w + 0.0014, m.h + 0.0014, Math.min(m.r + 0.0007, m.h / 2), m.turn || 0) }));
  const traced = TRACED[pre][shape] || {};
  const place = (ring, k = MM * (traced.k || 1)) => smoothRing(ring.map(([x, y]) => [x * k, bridge + y * k]));
  const inBody = (ring) => ring.every(([x, y]) => underLine(poly, x, y));
  let routes = []; // 同じ深さの穴。重なるものは1つの輪郭にまとめる
  const dig = (ring) => {
    let merged = ring;
    routes = routes.filter((r) => { const both = join(r, merged); if (both) merged = both; return !both; });
    routes.push(merged);
  };
  if (!hollow) {
    for (const { ring } of spots) dig(ring);
    for (const ring of (traced.routes || []).map((ring) => place(ring))) if (inBody(ring)) {
      dig(clip(ring));
      if (traced.reach) for (const m of spots) { const near = within(ring, roundRect(m.x, m.y, m.w + 7 * MM, m.h + 1 * MM, 1 * MM)); if (near && join(near, m.ring)) dig(near); }
    }
    for (const { kind, x, y } of controls) if (ROOM[kind]) { const [side, wide, tall] = ROOM[kind].map((v) => v * MM); const room = roundRect(x + side, y, wide, tall, 2 * MM); dig(room.every((q) => covered(...q)) ? room : clip(room)); } // 写真の穴では壁に当たる分
    for (const { x, y, r } of ears) dig(roundRect(x, y, r * 2, r * 2, r));
  } else if (hollow !== 'box') for (const { ring } of spots) add('route', ring, (airy ? 5 : ROUTE_DEEP) * MM, { through: airy }); // 中央に木の無い形は、表の板だけを抜く
  // 空洞へ電装を入れる、表の板の開口。写真の輪郭に、つまみが通る分を足す。ピックガードで隠れる
  const opening = hollow && traced.opening && clip(join(place(traced.opening), around(controls.map((v) => [v.x, v.y]), 14 * MM)) || place(traced.opening));
  if (opening) add('route', opening, 5 * MM, { through: true });

  // つまみとスイッチの穴。表の板の下にあるものは表から、ほかは裏から掘る
  const front = controls.filter((v) => covered(v.x, v.y));
  const rear = controls.filter((v) => !front.includes(v));
  const deeper = []; // つまみの穴の輪郭。浅い溝の底が、深い穴の中に棚になって残らないように切り取る
  let main = null; // 表の、いちばん大きいつまみの穴
  // 離れて付くもの（ジャズマスターの上の切り替えなど）は、別の穴にする
  const groups = [];
  for (const v of hollow ? [] : front) {
    const near = groups.filter((g) => g.some((q) => Math.hypot(q.x - v.x, q.y - v.y) < 62 * MM));
    near.forEach((g) => groups.splice(groups.indexOf(g), 1));
    groups.push([v, ...near.flat()]);
  }
  if (jack?.way.z > 0.5 && !jack.ring && covered(jack.at.x, jack.at.y)) { // 同じ板に付く差し込み口は、つまみの穴とつながる
    const spot = { x: jack.at.x, y: jack.at.y, kind: 'jack' };
    groups.find((g) => g.some((q) => Math.hypot(q.x - spot.x, q.y - spot.y) < 75 * MM))?.push(spot);
  }
  groups.sort((g, h) => h.filter((v) => v.kind === 'pot').length - g.filter((v) => v.kind === 'pot').length);
  groups.forEach((group, i) => {
    const drawn = !i && traced.control ? place(traced.control) : null;
    if (routes.some((r) => group.every((v) => underLine(r, v.x, v.y)))) return; // もう穴の中にある
    const fits = drawn && group.every((v) => underLine(drawn, v.x, v.y));
    let ring = fits ? drawn : around(group.flatMap((v) => (v.kind === 'blade' ? [-20, 20].map((d) => [v.x + v.dir[0] * d * MM, v.y + v.dir[1] * d * MM]) : [[v.x, v.y]])), 13.5 * MM);
    const wider = straddles(ring) ? group : [];
    ring = clip(ring);
    for (const v of wider) ring = join(ring, around([[v.x, v.y]], 12.8 * MM)) || ring; // ポットが壁に当たる分
    main ||= ring;
    deeper.push(inset(ring, 0.3 * MM));
    add('route', ring, CONTROL_DEEP * MM);
  });
  // 配線の通り道。板の下になる所だけ、表から溝を掘る
  const order = [...spots].sort((a, c) => c.y - a.y);
  const trench = (start, to, stop, wide = 13) => {
    // 柱の穴に当たる溝は、始まりを横へずらしてよける
    const clear = (q) => (seat?.posts || []).every(([px, py]) => { const [vx, vy] = [to[0] - q[0], to[1] - q[1]]; const t = Math.max(0, Math.min(1, ((px - q[0]) * vx + (py - q[1]) * vy) / (vx * vx + vy * vy || 1))); return Math.hypot(q[0] + vx * t - px, q[1] + vy * t - py) > ((seat.wide || 5.5) + wide / 2 + 1.5) * MM; });
    const from = [0, 6, -6, 12, -12, 18, -18, 24, -24].map((d) => [start[0] + d * MM, start[1]]).find((q) => clear(q) && spots.some((v) => underLine(v.ring, ...q))) || start;
    const [dx, dy] = [to[0] - from[0], to[1] - from[1]];
    const long = Math.hypot(dx, dy);
    if (long < 0.004) return;
    let end = 1;
    for (let t = 0; t <= 1; t += 0.02) if (stop && underLine(stop, from[0] + dx * t, from[1] + dy * t)) { end = Math.min(1, t + 0.002 / long); break; }
    if (![0.35, 0.5, 0.65, 0.8].every((t) => covered(from[0] + dx * t * end, from[1] + dy * t * end) || spots.some((s) => underLine(s.ring, from[0] + dx * t * end, from[1] + dy * t * end)))) return;
    const ring = roundRect(from[0] + dx * end / 2, from[1] + dy * end / 2, long * end, wide * MM, 0.0005, Math.atan2(dy, dx), 1);
    dig(ring);
    return centreOf(ring);
  };
  if (!hollow) {
    if (traced.straight !== false) order.slice(1).forEach((s, i) => !join(order[i].ring, s.ring) && trench([order[i].x * 0.5, order[i].y], [s.x * 0.5, s.y], s.ring));
    if (main && order.length) {
      const [mx, my] = centreOf(main);
      const last = order.reduce((a, s) => (Math.hypot(s.x - mx, s.y - my) < Math.hypot(a.x - mx, a.y - my) ? s : a));
      if (!routes.some((r) => main.some(([x, y]) => underLine(r, x, y)))) trench([last.x, last.y], [mx, my], main);
    }
    for (const ring of routes) add('route', deeper.reduce(without, ring), ROUTE_DEEP * MM);
  }
  // 裏の穴。ふたの形より少し内側に、ふたを受ける段を付けて掘る
  const socket = jack?.way.z > 0.5 && !(main && underLine(main, jack.at.x, jack.at.y)) ? jack.at : null; // 表の面に付く差し込み口
  const shared = !jack?.ring && socket && rear.some((v) => Math.hypot(v.x - socket.x, v.y - socket.y) < 75 * MM); // つまみの裏の穴に、差し込み口も入る
  const roof = rear.length ? Math.min(...rear.map((v) => v.z)) - WALL * MM : 0;
  const rearHole = (lid, far = 0) => {
    const ledge = inset(lid, 1 * MM);
    let inner = inset(lid, 4.4 * MM);
    if (inner.length < 4) return;
    for (const v of rear) if (v.kind === 'pot' && underLine(inner, v.x, v.y) && toEdge(inner, v.x, v.y) < 12.6 * MM) { // ポット（半径12mm）が壁に食い込む所は、ふたを受ける段を細くして広げる
      const spot = within(around([[v.x, v.y]], 12.8 * MM), inset(lid, 1.6 * MM));
      inner = spot && join(inner, spot) || inner;
    }
    const face = () => back;
    const deep = far || roof - back;
    holes.push({ group: 'rear', ring: ledge, deep: 2 * MM, face, side: -1, inner });
    holes.push({ group: 'rear', ring: inner, deep, from: 2 * MM, face, side: -1, inside: true });
  };
  if (!hollow && rear.length) {
    const used = lids.filter((lid) => rear.some((v) => underLine(lid, v.x, v.y)));
    const left = rear.filter((v) => !used.some((lid) => underLine(lid, v.x, v.y)));
    if (shared && left.length) left.push(socket);
    let rest = left.length ? around(left.map((v) => [v.x, v.y]), 21 * MM).map(([x, y]) => {
      const near = left.reduce((a, v) => (Math.hypot(v.x - x, v.y - y) < Math.hypot(a.x - x, a.y - y) ? v : a));
      for (let t = 0; t < 1; t += 0.01) { // 胴の縁に近すぎる点は、つまみのほうへ寄せる
        const [px, py] = [x + (near.x - x) * t, y + (near.y - y) * t];
        if (underLine(poly, px, py) && toEdge(poly, px, py) > 7 * MM) return [px, py];
      }
      return [near.x, near.y];
    }) : null;
    for (const lid of used) { // 重なる穴は1つの輪郭にまとめる
      const both = rest && join(lid, rest);
      if (both) rest = both; else rearHole(lid);
    }
    if (rest) rearHole(smoothRing(rest));
  }
  if (seat?.kind === 'trem' && !ground) for (const lid of lids) if (lid.spring) rearHole(lid, 16 * MM); // バネの穴。中身を描く形（SPRINGS）は、そちらの穴を使う
  // 裏から掘る形の、表に抜ける軸の穴
  if (!hollow) for (const v of rear) add('route', roundRect(v.x, v.y, 10 * MM, 10 * MM, 5 * MM, 0, 6), surf(v.x, v.y) - roof + 2 * MM, { dark: 0.3, pierce: true });
  // ブリッジを留める所
  if (seat) {
    const hole = (x, y, r, deep = 24) => add('bridge', roundRect(x * MM, y, r * 2 * MM, r * 2 * MM, r * MM, 0, r > 3 ? 6 : 3), deep * MM, { dark: 0.3 });
    if (seat.kind === 'trem') {
      add('bridge', roundRect(0, seat.top - seat.block * MM, 86 * MM, 19 * MM, 4 * MM), -back - 2 * MM, { dark: 0.12 }); // ブロックの入る穴。裏まで抜ける
      for (let i = 0; i < 6; i++) hole((i - 2.5) * 11.2, seat.pivot, 1.6);
    }
    if (seat.kind === 'tele') for (let i = 0; i < 6; i++) hole((i - 2.5) * 10.8, bridge + (i % 2 ? -5 : 3) * MM - 6 * MM, 1.7);
    if (seat.kind === 'slots') for (const side of [-1, 1]) add('bridge', roundRect(side * 26 * MM, bridge - 23 * MM, 55 * MM, 12 * MM, 6 * MM, Math.PI / 2 + side * 0.18), 26 * MM); // バネの入る2本の斜めの溝
    if (seat.kind === 'vibrato') add('bridge', vibratoHole(bridge), 26 * MM);
    for (const [x, y] of seat.posts || []) hole(x / MM, y, seat.wide || 5.5);
  }
  const socketRing = jack?.ring; // 表に付く差し込み口の穴
  if (!hollow && socket) add('route', socketRing || roundRect(socket.x, socket.y, (shared ? 12.7 : 24) * MM, (shared ? 12.7 : 24) * MM, (shared ? 6.35 : 12) * MM, 0, 9), rear.length ? surf(jack.at.x, jack.at.y) - roof + 2 * MM : 34 * MM, rear.length && !socketRing ? { dark: 0.3, pierce: true } : {});

  // 中が空洞の形。表の板を外して見せる
  if (hollow) {
    const room = inset(poly, 9 * MM);
    const level = back + 5 * MM;
    holes.push({ group: 'hollow', ring: room, deep: 0, level, face: surf, side: 1 });
    const inside = builder();
    hollowFrame(inside, { kind: hollow, room, level, surf, pickups, bridge, pocket, wood });
    holes.frame = inside.build();
    if (airy || opening) { // 穴の向こうは、胴の空洞
      const beyond = builder();
      const side = opening && within(room, [[BLOCK_RICK / 2, -1], [1, -1], [1, 1], [BLOCK_RICK / 2, 1]]); // 中央の木の右側だけが空洞
      hollowRoom(beyond, { outlines: opening ? [opening] : spots.map((v) => v.ring), room: side || room, surf, level, wood, fine: 0.0085, bridge: opening ? null : bridge, feet: BRIDGE_FEET[hollow] });
      holes.beyond = { frame: beyond.build(), through: true };
    }
  }

  /* ----- 電装 ----- */
  const before = b.part('pot');
  const t = electronics(b, detail);
  const mount = (v) => (hollow ? surf(v.x, v.y) - 5 * MM : front.includes(v) ? Math.min(v.z - 1.4 * MM, surf(v.x, v.y) - 0.4 * MM) : roof);
  const room = (v) => Math.min(1, (mount(v) - back - 5 * MM) / (31 * MM)); // 薄い胴では、裏へ突き抜けない長さに縮める
  const TURNS = [2.4, 0.5, -0.9, 1.6, 3.4];
  // ポットの向き。3本の端子が穴の中に収まり、隣の部品に当たらない角度のうち、もとの角度に近いもの
  const facing = (v, first) => {
    const rooms = hollow ? [] : holes.filter((h) => (front.includes(v) ? h.side === 1 && h.deep > 20 * MM && !['pocket', 'bridge'].includes(h.group) : h.inside)).map((h) => h.ring);
    if (!rooms.length) return first;
    const score = (turn) => [-5.6, 0, 5.6].reduce((sum, dx) => {
      const [c, s] = [Math.cos(turn), Math.sin(turn)];
      const [x, y] = [v.x + (dx * c + 18.6 * s) * MM, v.y + (dx * s - 18.6 * c) * MM];
      const gap = Math.max(0, ...rooms.map((ring) => (underLine(ring, x, y) ? toEdge(ring, x, y) : 0))); // 壁までのあき
      const near = Math.min(...controls.filter((o) => o !== v).map((o) => Math.hypot(o.x - x, o.y - y)), 1);
      return sum + Math.min(1, gap / (3.5 * MM)) - (near < 15 * MM ? 0.6 : 0);
    }, 0);
    let best = [first, score(first)];
    for (let k = 1; k <= 18; k++) for (const side of [1, -1]) {
      const turn = first + side * k * PI / 18;
      const got = score(turn);
      if (got > best[1] + 0.01) best = [turn, got];
    }
    return best[0];
  };
  const towards = (v) => { // 端子を、いちばん近い隣の部品へ向ける
    const o = controls.filter((q) => q !== v).sort((p, q) => Math.hypot(p.x - v.x, p.y - v.y) - Math.hypot(q.x - v.x, q.y - v.y))[0];
    return o ? Math.atan2(o.x - v.x, v.y - o.y) : 0;
  };
  const turns = controls.map((v, i) => (v.dir ? Math.atan2(v.dir[1], v.dir[0]) - PI / 2 : v.kind === 'pot' ? facing(v, towards(v)) : v.kind === 'toggle' ? 0 : TURNS[i % 5]));
  // TRBX は、バランサーと音量が基板に直に付く
  const rig = (() => {
    if (wiringOf(pre, shape)?.type !== 'trbx') return null;
    const names = wiringOf(pre, shape).pots.split(' '), at = controls.flatMap((v, i) => (v.kind === 'pot' ? [i] : [])), [f, v] = ['F', 'V'].map((name) => at[names.indexOf(name)]);
    if (f === undefined || v === undefined) return null;
    const [a, z] = [controls[f], controls[v]], turn = Math.atan2(z.y - a.y, z.x - a.x), k = Math.hypot(z.x - a.x, z.y - a.y) / MM / BOARD_SPAN;
    const point = (along, down, off) => [a.x + (Math.cos(turn) * along * k + Math.sin(turn) * (BOARD_AWAY + off)) * MM, a.y + (Math.sin(turn) * along * k - Math.cos(turn) * (BOARD_AWAY + off)) * MM, mount(a) - down * k * MM];
    return { f, v, a, turn, k, point, own: (i) => i === f || i === v, out: (side) => [Math.sin(turn) * side, -Math.cos(turn) * side] };
  })();
  controls.forEach((v, i) => {
    if (rig?.own(i)) { turns[i] = rig.turn; t.squash = 1; t.boardPot(v.x, v.y, mount(v), rig.turn); return; }
    const turn = turns[i];
    t.squash = v.kind === 'pot' || v.kind === 'roller' ? 1 : room(v);
    t[v.kind](v.x, v.y, mount(v), turn);
  });
  controls.forEach((v, i) => t.neck(v.kind, v.x, v.y, mount(v), v.z, turns[i])); // つまみや棒とつながって見えるように
  if (jack) t.jack(jack.at, jack.way);
  b.part('coil'); // ピックアップの、胴に沈む下の部分
  const screws = pickupScrews(b, pickups, pre, covered);
  for (const m of pickups) {
    const top = surf(m.x, m.y) + 1.5 * MM, own = screws.filter((q) => q.m === m && q.how === 'plate');
    const half = Math.min(m.w * 0.93 / 2, ...own.filter((q) => Math.abs(q.v) < m.h * 0.3).map((q) => Math.abs(q.u) - 3.6 * MM)); // シングルのコイルは、ネジとバネの間に収まる
    const slab = (w, deep, from, hex) => b.add(new THREE.ExtrudeGeometry(new THREE.Shape(roundRect(0, 0, w, m.h * 0.86, Math.min(m.r * 0.9, m.h * 0.42)).map(([x, y]) => new THREE.Vector2(x, y))), { depth: deep, bevelEnabled: false }).rotateZ(m.turn || 0).translate(m.x, m.y, top - from), hex, { finish: 'plastic' });
    slab(half * 2, 13 * MM, 13 * MM, '#1d1b1f');
    if (own.length) { // コイルを巻く下の板。ネジの所まで広い
      const [us, vs] = ['u', 'v'].map((k) => own.map((q) => q[k])), size = (list, least) => [Math.max(least / 2, ...list) + 3.6 * MM, Math.min(-least / 2, ...list) - 3.6 * MM];
      const [[r, l], [t, d]] = [size(us, m.w * 0.8), size(vs, m.h * 0.7)];
      b.add(new THREE.ExtrudeGeometry(new THREE.Shape(roundRect((r + l) / 2, (t + d) / 2, r - l, t - d, 5 * MM).map(([x, y]) => new THREE.Vector2(x, y))), { depth: 1.6 * MM, bevelEnabled: false }).rotateZ(m.turn || 0).translate(m.x, m.y, top - 13 * MM), '#2a282d', { finish: 'plastic' });
    }
  }
  for (const q of screws) hangPickup(b, q, surf(q.x, q.y), Math.max(back + 4 * MM, surf(q.x, q.y) - (hollow ? 30 : ROUTE_DEEP - 0.5) * MM));
  b.part('wire');
  /* 線。つなぎ方は guitar_wiring.js。端子から端子へ引く */
  let count = -1;
  const numbers = order.map((m, i) => { // 何番目のピックアップか。左右に分かれたコイル（プレシジョンベース）と、同じ所に重なる形（ハムの穴）は1つに数える
    const near = order[i - 1];
    const same = near && (Math.abs(near.x - m.x) > 10 * MM ? near.y - m.y < 45 * MM : near.y - m.y < MM);
    return same ? count : ++count;
  });
  const floor = back + 4 * MM; // これより下は裏の板
  const deep = (v) => mount(v) - 14 * MM;
  const potsAt = controls.filter((v) => v.kind === 'pot');
  const plank = potsAt.length ? [...centreOf(potsAt.map((v) => [v.x, v.y])), Math.max(floor, Math.min(...potsAt.map(deep)) - 3 * MM)] : null;
  const links = wiresOf(pre, shape, controls, count + 1, jack);
  if (links.some(({ from, to }) => from[0] === 'board' || to[0] === 'board')) { b.part('pot'); if (rig) { t.squash = 1; t.standing(rig.a.x, rig.a.y, mount(rig.a), rig.turn, rig.k); } else t.board(...plank); b.part('wire'); }
  let pins = 0; // 基板につないだ線の数
  const plugged = {}; // コネクターごとの、つないだ線の数
  const taken = new Map(); // 同じ所に付く線を、少しずつずらす
  /** 端子の位置と、線が出ていく向き { p: [x, y, z], out: [x, y] } */
  const terminal = ([part, lug]) => {
    const n = taken.get(`${part}:${lug}`) || 0;
    taken.set(`${part}:${lug}`, n + 1);
    if (rig && part === 'board') { // コネクターの穴。ポットへは、基板の銅の線が行く
      const plug = PLUG_OF[lug];
      if (!plug) return { p: rig.point(lug.endsWith('mix') || lug === 'inMixed' ? 40 : 330, 60, 0), out: [0, 0] };
      const [along, down, wide, side] = PLUGS[plug], step = plugged[plug] = (plugged[plug] ?? -1) + 1;
      return { p: rig.point(along + ((step * 14) % (wide - 16)) - (wide - 16) / 2, down, side > 0 ? 7 : -6), out: rig.out(side) };
    }
    if (part === 'board') return { p: [plank[0] + ((pins++ * 11) % 30 - 15) * MM, plank[1] + (lug.startsWith('in') || lug === 'can' ? 9 : -9) * MM, plank[2] - 1.4 * MM], out: [0, lug.startsWith('in') || lug === 'can' ? 1 : -1] };
    if (part === 'bridge' && ground) return { p: ground, out: [1, 0] }; // ツメにはんだで付いた線の続き。ツメからバネとブロックを通って、弦までつながる
    if (part === 'bridge') return { p: [24 * MM, bridge, surf(24 * MM, bridge) - 10 * MM], out: [1, 0] };
    if (part === 'jack') {
      const at = V(lug === 'tip' ? -4 * MM : 4 * MM, -29 * MM, 0).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), jack.way)).add(jack.at);
      return { p: at.toArray(), out: [-jack.way.x * 0.6, -jack.way.y * 0.6] };
    }
    const v = controls[part], turn = turns[part], k = v.kind === 'pot' || v.kind === 'roller' ? 1 : room(v), [c, s] = [Math.cos(turn), Math.sin(turn)];
    if (rig?.own(part)) return { p: [v.x, v.y, mount(v)].map((at, i) => at + (lug === 'can' ? [(-3 + n * 2) * c - 3 * s, (-3 + n * 2) * s + 3 * c, -14.2] : [{ in: 5, out: 0, earth: -5 }[lug] * c + (BOARD_AWAY - 1) * s, { in: 5, out: 0, earth: -5 }[lug] * s - (BOARD_AWAY - 1) * c, -7])[i] * MM), out: lug === 'can' ? rig.out(-1) : [0, 0] };
    const [dx, dy, dz, ox, oy] = v.kind === 'pot' ? (lug === 'can' ? [[-4, 4, -12.6, 0, 1], [4, 3, -12.4, 0, 1], [-3, -4, -12.4, 0, -1], [5, -3, -12.4, 0, -1], [0, 7, -12.4, 0, 1]][n % 5] : [{ in: 5.6, out: 0, earth: -5.6 }[lug], -18.8, -2.4, 0, -1])
      : v.kind === 'blade' ? [-7, { a0: 3, a1: 2, a2: 1, out: 0, b0: -1, b1: -2, b2: -3 }[lug] * 5.6, -19 * k, -1, 0]
        : v.kind === 'toggle' ? [{ a0: -3.4, a1: 0, a2: 3.4, out: 0, can: 8.6 }[lug], 0, -33 * k, 0, -1]
          : v.kind === 'mini' ? [lug === 'out' ? 3.6 : -3.6, 0, -16 * k, 0, -1]
            : v.kind === 'roller' ? (lug === 'can' ? [17, 0, -ROLLER_DEEP, 1, 0] : [11, { in: 5, out: 0, earth: -5 }[lug], -ROLLER_DEEP - 13, 1, 0])
            : v.kind === 'preset' ? [lug[0] === 'a' || lug === 'out' ? 3 : -3, { 0: 6, 1: -6 }[lug[1]] ?? 0, -13 * k, lug[0] === 'a' || lug === 'out' ? 1 : -1, 0] : [lug === 'can' ? -3 : 3, lug === 'out' ? 0 : 6, -13 * k, lug === 'can' ? -1 : 1, 0];
    return { p: [v.x + (dx * c - dy * s) * MM, v.y + (dx * s + dy * c) * MM, mount(v) + dz * MM], out: [ox * c - oy * s, ox * s + oy * c] };
  };
  const passage = burrow(hollow ? inset(poly, 9 * MM) : poly, hollow ? 8 * MM : 7 * MM, holes.filter((h) => h.group !== 'pocket' && h.group !== 'bridge').map((h) => h.ring), hollow ? gaps : []);
  const jacket = wiringOf(pre, shape)?.type === 'gretsch';
  /** 空洞を渡る線の高さ。ふだんは表の板の近く、橋の形の木の所だけ下をくぐる */
  const lane = (x, y, z) => (airy ? Math.max(floor, surf(x, y) - (Math.abs(x) < 50 * MM && y > bridge - 32 * MM ? 32 : 15) * MM) : z);
  const cans = controls.filter((v) => v.kind === 'pot');
  /** たるんだ分が、穴や空洞の外へ出たり、f字孔の下やポットの中を通ったりしないか */
  const dug = hollow ? [] : holes.filter((h) => h.group !== 'pocket'), inDug = (x, y, room) => dug.some((h) => underLine(h.ring, x, y) && toEdge(h.ring, x, y) > room);
  // 木の中はまっすぐなドリルの穴なので、たるませるのは掘った穴と空洞の中だけ
  const free = (x, y, ox, oy) => passage.cost(x, y) <= passage.cost(ox, oy) && (hollow || inDug(x, y, 2 * MM)) && cans.every((v) => { const far = Math.hypot(v.x - x, v.y - y); return far > 13 * MM || far >= Math.hypot(v.x - ox, v.y - oy); });
  /** 掘った穴の上を通る点を、底の木に沈まない高さへ直す。浅い穴と深い穴の境では、浅い方に合わせる */
  const above = ([x, y, z]) => {
    for (const [dx, dy] of [[0, 0], [2.5, 0], [-2.5, 0], [0, 2.5], [0, -2.5]]) {
      const here = dug.filter((h) => underLine(h.ring, x + dx * MM, y + dy * MM)), front = here.filter((h) => h.side === 1), rear = here.filter((h) => h.inside);
      const low = front.length && !rear.length ? surf(x, y) - Math.max(...front.map((h) => h.deep)) + 1.8 * MM : -1, high = rear.length && !front.length ? back + Math.max(...rear.map((h) => h.deep)) - 1.8 * MM : 1;
      if (low - z < 8 * MM) z = Math.max(z, low); // ずっと深い所の線は、底の下のドリルの穴を通る（レスポールの切り替えの線）
      if (z - high < 8 * MM) z = Math.min(z, high);
    }
    return [x, y, z];
  };
  const loose = (line) => {
    const made = slacken(line, free, hollow ? floor : Math.max(floor, Math.min(...line.map((p) => p[2])) - 2 * MM));
    if (hollow) return made;
    const curve = new THREE.CatmullRomCurve3(made.map((p) => V(...p)), false, 'centripetal'), n = Math.max(4, Math.round(curve.getLength() / (5 * MM)));
    const plain = curve.getSpacedPoints(n).map((p) => p.toArray()), out = plain.map(([x, y]) => !inDug(x, y, 1 * MM));
    const path = plain.map((p, i) => {
      if (!i || i === n) return p;
      let [x, y] = p;
      if (out[i] && [1, 2, 3].some((k) => !out[i - k]) && [1, 2, 3].some((k) => out[i + k] === false)) { // 穴の角をかすめるだけの所は、穴の中へ寄せる
        search: for (let r = 1; r <= 6; r++) for (let k = 0; k < 12; k++) {
          const [nx, ny] = [x + Math.cos(k * PI / 6) * r * MM, y + Math.sin(k * PI / 6) * r * MM];
          if (inDug(nx, ny, 1.2 * MM)) { [x, y] = [nx, ny]; break search; }
        }
      }
      return above([x, y, p[2]]);
    });
    if (flow) bores(path);
    return path;
  };
  /** 透視で見る、木の中を通る線のまわりの、細長いドリルの穴 */
  const bores = (line) => {
    const inWood = ([x, y, z]) => !dug.some((h) => underLine(h.ring, x, y) && (h.side === 1 ? z > surf(x, y) - h.deep : z < back + h.deep));
    const own = b.part('body');
    let run = [];
    for (const p of [...line, null]) {
      if (p && inWood(p)) { run.push(p); continue; }
      if (run.length > 2) b.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(run.map((q) => V(...q))), run.length, 3.2 * MM, 8, false), wood, { finish: 'inner:0' });
      run = [];
    }
    b.part(own);
  };
  const step = ({ p: [x, y, z], out: [ox, oy] }, d, drop) => [x + ox * d * MM, y + oy * d * MM, Math.max(floor, z - drop * MM)];
  const bundled = wiringOf(pre, shape)?.bundled ? controls.findIndex((v) => v.kind === 'toggle') : -1;
  const lidTop = back + 7 * MM; // 裏ぶたと、ふたを受ける段に当たらない高さ
  let trunk = null; // 切り替えから電装の穴の入口までの、3本のケーブルの真ん中
  /** ケーブルの1本。lug = 切り替えの端子、end = 行き先の端子 */
  const strand = (start, lug, end) => {
    if (!trunk) {
      const v = controls[bundled], from = [v.x, v.y - 8 * MM], goal = [cans.reduce((sum, q) => sum + q.x, 0) / cans.length, cans.reduce((sum, q) => sum + q.y, 0) / cans.length];
      const z = Math.max(lidTop, start.p[2] - 1 * MM), path = loose([[...from, z], ...passage(from, goal).map(([x, y]) => [x, y, z]), [...goal, z]]);
      const den = dug.find((h) => h.inside && underLine(h.ring, ...goal)); // 電装の穴。木の中のドリルの穴は1本なので、中へ入りきってから分かれる
      const cut = 1 + path.findIndex(den && underLine(den.ring, ...from) ? ([x, y]) => cans.some((q) => Math.hypot(q.x - x, q.y - y) < 26 * MM) : ([x, y]) => den && underLine(den.ring, x, y) && toEdge(den.ring, x, y) > 4 * MM);
      trunk = path.slice(0, cut < 3 ? undefined : cut);
    }
    const side = { a0: -1, out: 0, a2: 1 }[lug], last = trunk.at(-1);
    const bundle = trunk.map(([x, y, z], i) => {
      const [p, q] = [trunk[Math.max(0, i - 1)], trunk[Math.min(trunk.length - 1, i + 1)]], [dx, dy] = [q[0] - p[0], q[1] - p[1]], flat = Math.hypot(dx, dy) || 1;
      return [x - dy / flat * side * 2 * MM, y + dx / flat * side * 2 * MM, z + (side ? 0 : 1.6 * MM)];
    });
    const tail = step(end, 6, 3), low = Math.max(lidTop, Math.min(last[2], tail[2]) - 2 * MM);
    return [start.p, step(start, 3, 1), ...bundle, ...passage(last, tail).map(([x, y]) => above([x, y, low])), tail, end.p];
  };
  order.forEach((m, i) => road('pickup', roundRect(m.x, m.y, m.w * 0.9, m.h * 0.8, m.r * 0.8, m.turn || 0).map(([x, y]) => [x, y, surf(m.x, m.y) + 1 * MM]), { used: [numbers[i]], closed: true })); // コイルを回る分
  links.forEach(({ kind, from, to, role, used }, n) => {
    const back = kind === 'earth', coil = kind === 'split', hex = coil ? '#4c7a4e' : CLOTH[back ? 1 : 0], end = terminal(to), spread = ((n % 5) - 2) * 1.5 * MM;
    if (String(from[0]).startsWith('pickup')) { // ほかのピックアップの下と、溝をくぐる
      const own = numbers.indexOf(Number(from[0].slice(6))), i = numbers.lastIndexOf(Number(from[0].slice(6))), m = order[i];
      if (back && humbucker) { t.wire([step(end, 5, 2), end.p], BRAID, 0.7); return; } // 外側の網がアースで、信号と同じ線。端だけ背中へ
      const z = Math.max(floor, surf(m.x, m.y) - (ROUTE_DEEP - 2.6) * MM), off = ((back ? 3 : coil ? -3 : 0) + i * 2.4 - 2) * MM;
      const side = Math.sign(end.p[0] - m.x) || 1;
      const line = loose([[m.x + side * m.w * 0.1, m.y - m.h * 0.2 + off * 0.4, z], [m.x + side * m.w * 0.28, m.y - m.h * 0.3 + off, z],
        ...passage([m.x + side * m.w * 0.28, m.y - m.h * 0.3 + off], step(end, 6, 4)).map(([x, y]) => [x + off * 0.5, y + off * 0.5, lane(x, y, z)]), step(end, 6, 4), end.p]);
      if (own !== i) t.wire([[order[own].x, order[own].y, z], line[0]], hex); // 分かれたコイルどうし
      t.wire(line, humbucker && !coil ? (jacket ? JACKET : BRAID) : hex, coil ? 0.6 : humbucker ? 1.6 : 0.9);
      if (role) road(role, line, { back, used, r: humbucker ? 2.1 : 1.5 });
      return;
    }
    const start = terminal(from);
    if (rig && kind === 'hot' && [from, to].every(([part]) => part === 'board' || rig.own(part))) { if (role) road(role, [start.p, start.p.map((v, i) => (v + end.p[i]) / 2), end.p], { back, used, r: 1 }); return; } // 基板の銅の線
    if (kind === 'cap') { // ポットは背中の上、切り替えは横
      const v = controls[from[0]], lid = v.kind === 'pot';
      const at = lid ? [v.x, v.y, mount(v) - (humbucker ? 16 : 14) * MM] : v.kind === 'roller' ? [v.x + 20 * MM, v.y + 14 * MM, mount(v) - 12 * MM] : v.kind === 'preset' ? [v.x, v.y - 9 * MM, mount(v) - 13 * MM] : [v.x + (from[1] === 'a2' ? 14 : -14) * MM, v.y, mount(v) - 22 * room(v) * MM];
      t.capacitor(at, turns[from[0]], humbucker);
      const path = [start.p, step(start, lid ? 3 : 1, 5), at, [end.p[0] * 0.6 + at[0] * 0.4, end.p[1] * 0.6 + at[1] * 0.4, at[2]], end.p];
      t.wire(path, TIN, 0.4);
      if (role) road(role, path, { used, r: 1 });
      return;
    }
    const [a, z] = [start.p, end.p], long = Math.hypot(z[0] - a[0], z[1] - a[1]) || 1;
    if (from[0] === to[0]) { t.wire([a, step(start, 2, 6), z], hex, 0.6); if (role) road(role, [a, step(start, 2, 6), z], { back, used, r: 1.1 }); return; }
    if (bundled >= 0 && kind === 'hot' && [from[0], to[0]].includes(bundled)) { // 切り替えの3本
      const homeward = to[0] === bundled, line = strand(homeward ? end : start, homeward ? to[1] : from[1], homeward ? start : end);
      t.wire(line, CLOTH[0], 0.95);
      if (role) road(role, homeward ? [...line].reverse() : line, { back, used, r: 1.7 });
      return;
    }
    if (bundled >= 0 && from[1] === 'can' && to[1] === 'can') { // ポットの背中どうしは、向かい合う縁を短くつなぐ
      const [p, q] = [controls[from[0]], controls[to[0]]], [dx, dy] = [q.x - p.x, q.y - p.y], far = Math.hypot(dx, dy), [ux, uy] = [dx / far, dy / far];
      const at = (v, d, side, drop) => [v.x + ux * d * MM - uy * side * MM, v.y + uy * d * MM + ux * side * MM, mount(v) - drop * MM];
      const line = [at(p, 5.5, 0, 12.4), at(p, 9, 1, 14), at(p, far / MM / 2, 3, 14.5), at(q, -9, 1, 14), at(q, -5.5, 0, 12.4)];
      t.wire(line, hex);
      if (role) road(role, line, { back, used });
      return;
    }
    const low = Math.max(floor, Math.min(a[2], z[2]) - (3 + n % 3) * MM), away = Math.min(0.12 * long, 6 * MM) * (n % 2 ? 1 : -1) + spread;
    const turnsAt = passage(step(start, 4, 3), step(end, 4, 3));
    const middle = turnsAt.length ? turnsAt.map(([x, y]) => [x + spread * 0.5, y + spread * 0.5, lane(x, y, low)]) : [[(a[0] + z[0]) / 2 - (z[1] - a[1]) / long * away, (a[1] + z[1]) / 2 + (z[0] - a[0]) / long * away, low]];
    const line = loose([a, step(start, 4, 3), ...middle, step(end, 4, 3), z]);
    if (jacket && kind === 'hot') t.wire(line, JACKET, 1.3); else t.wire(line, hex);
    if (role) road(role, line, { back, used });
  });
  b.part(before);
  const drill = jack && jackDrill(jack, holes, surf, back); // 差し込み口から電装の穴まで通すドリルの穴
  const bed = pocket.lip !== undefined && joinPocket(holes, pocket, surf);
  const made = carve(holes, wood);
  if (jack?.bored) {
    made.bore = boreHole(jack, poly, wood, drill); // 胴の横から掘る、差し込み口の穴
    made.bore.mask.userData.long = drill?.long ?? 0; // 電装の穴までの長さ。0 = 届いていない
  }
  if (holes.frame) made.hollow.frame = holes.frame;
  if (flow) {
    made.flow = roads;
  }
  (made.pocket ??= {}).plan = pocketPlan(pocket, wood, bolts, bed);
  return made;
}

/** ピックアップのネジの頭の頂点を、1本ずつにまとめる。[{ x, y, z = 頭の下の高さ }] */
function screwsAt(spots) {
  const found = [];
  for (const [x, y, z] of spots) {
    const home = found.find((q) => Math.hypot(q.at[0] - x, q.at[1] - y) < 6.2 * MM);
    if (home) home.list.push([x, y, z]); else found.push({ at: [x, y], list: [[x, y, z]] });
  }
  return found.map(({ list }) => {
    const [x, y] = [0, 1].map((k) => { const v = list.map((p) => p[k]); return (Math.min(...v) + Math.max(...v)) / 2; });
    return { x, y, z: Math.min(...list.map((p) => p[2])) };
  });
}
/**
 * ネジ1本ずつの役目 how と、留めているピックアップ m（u・v = その中心からの、横と縦のずれ）
 *   leg   ハムの底板の足。枠かピックガードから、バネをはさんで吊る
 *   plate シングルの、コイルの下の板。同じくバネで吊る
 *   frame 枠を胴に留める短い木ネジ
 *   wood  胴に直に留める木ネジ。ベース・P-90・フィルタートロンは、バネを使うか確かめられていないので、ネジだけにする
 * バネは EMG と Fender の取り付け部品の説明、PRS の枠の高さ調整の穴は Guilford の枠の説明
 */
function pickupScrews(b, pickups, pre, covered) {
  const list = screwsAt(b.spotsOf('pscrew')).map((q) => {
    const near = pickups.map((m) => {
      const [c, s, dx, dy] = [Math.cos(m.turn || 0), Math.sin(m.turn || 0), q.x - m.x, q.y - m.y];
      return { m, u: dx * c + dy * s, v: dy * c - dx * s };
    }).filter(({ m, u, v }) => Math.abs(u) < m.w / 2 + 14 * MM && Math.abs(v) < m.h / 2 + 9 * MM).sort((p, q) => Math.abs(p.v) - Math.abs(q.v))[0];
    return near && { ...q, ...near, wide: near.m.h > 26 * MM, corner: near.m.h > 26 * MM && Math.abs(near.v) > near.m.h * 0.3 };
  }).filter(Boolean);
  return list.map((q) => {
    const framed = list.some((o) => o.m === q.m && o.corner), side = Math.abs(q.u) > q.m.w * 0.42;
    return { ...q, how: pre !== 'gt' ? 'wood' : q.corner ? 'frame' : !q.wide ? 'plate' : side && (framed || covered(q.x, q.y)) ? 'leg' : 'wood' };
  });
}
/** ネジの軸（ネジ山つき）と、ハムの足とバネ。level = 胴の面、low = 軸の先が届いてよい高さ */
function hangPickup(b, { m, u, v, x, y, z, how }, level, low) {
  const before = b.part('pscrew'), hex = fastener(b, TIN); // 頭と同じ色
  b.part(before);
  const under = level - 11.5 * MM; // ピックアップの底
  const hung = how === 'leg' || how === 'plate';
  const tip = hung ? Math.max(low, z - (how === 'leg' ? 31.75 : 25.4) * MM) : how === 'frame' ? z - 13 * MM : Math.min(z - 18 * MM, Math.abs(u) < m.w / 2 ? under - 9 * MM : z); // ハムは 3-48 の 1 1/4 インチ（StewMac）。ほかの長さは推定
  const line = threads(how === 'leg' ? 1.25 : how === 'frame' ? 1.2 : 1.6, (z - tip) / MM, !hung);
  b.add(new THREE.LatheGeometry(line.map(([r, h]) => new THREE.Vector2(r * MM, h * MM)), 8).rotateX(PI / 2).translate(x, y, z), hex, { finish: 'metal' });
  if (!hung) return;
  const seat = how === 'leg' ? under - 3.4 * MM : under + 1.6 * MM; // バネの下の端
  if (how === 'leg') { // 底板から下へ折り、外へ折り返した足
    const side = Math.sign(u), start = m.w * 0.93 / 2 - 1.5 * MM, long = Math.abs(u) + 4 * MM - start;
    const put = (w, h, deep, at, up) => b.add(box(w, h, deep, V(side * at, v, 0)).rotateZ(m.turn || 0).translate(m.x, m.y, up), TIN, { finish: 'metal' });
    put(long, 10 * MM, 1.2 * MM, start + long / 2, seat - 0.6 * MM);
    put(1.2 * MM, 10 * MM, 4.6 * MM, start, seat + 1.1 * MM);
  }
  const top = level + 0.4 * MM, turns = 7, wide = (how === 'leg' ? 2.1 : 2.5) * MM;
  const coil = Array.from({ length: turns * 8 + 1 }, (_, i) => V(x + Math.cos(i * PI / 4) * wide, y + Math.sin(i * PI / 4) * wide, seat + (top - seat) * i / (turns * 8)));
  b.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(coil), turns * 9, 0.38 * MM, 4, false), '#d6d8da', { finish: 'metal' });
}

/**
 * 線にたるみを持たせる。まっすぐ張ったときより長くし、同じ側へゆるく曲げて、下へも少し垂らす。両端とその向きは変えない。余らせすぎると、線どうしが絡んで見える
 * free(x, y, ox, oy) = もとの (ox, oy) の代わりに (x, y) を通ってよいか、floor = いちばん低い高さ
 */
export function slacken(line, free, floor) {
  const along = (points) => points.slice(1).reduce((sum, p, i) => sum + Math.hypot(...p.map((v, k) => v - points[i][k])), 0);
  const taut = along(line);
  if (taut < 14 * MM) return line;
  const curve = new THREE.CatmullRomCurve3(line.map((p) => V(...p)), false, 'centripetal');
  const long = curve.getLength(), n = Math.max(4, Math.round(long / (9 * MM))), waves = Math.max(1, Math.round(long / (110 * MM)));
  const base = curve.getSpacedPoints(n), want = taut + Math.max(taut * 0.02, 1.5 * MM);
  let best = line;
  for (const first of [1, -1]) for (let high = 1; high <= 8; high++) {
    const points = base.map((p, i) => {
      if (!i || i === n) return p.toArray();
      const wave = Math.sin(Math.PI * waves * i / n) * first, way = base[i + 1].clone().sub(base[i - 1]), flat = Math.hypot(way.x, way.y) || 1;
      for (let k = 1; k > 0.05; k -= 0.2) {
        const off = wave * high * k * MM, [x, y] = [p.x - way.y / flat * off, p.y + way.x / flat * off];
        if (free(x, y, p.x, p.y)) return [x, y, Math.max(Math.min(p.z, floor), p.z - Math.abs(off) * 0.45)];
      }
      return free(p.x, p.y, p.x, p.y) ? [p.x, p.y, Math.max(Math.min(p.z, floor), p.z - Math.abs(wave) * high * 0.45 * MM)] : p.toArray();
    });
    if (along(points) > along(best)) best = points;
    if (along(best) >= want) return best;
  }
  return best;
}

/** 線の通り道。(from, to) => 曲がる点 [[x, y], …]。穴の中を優先し、穴の無い所は木に開けた細い穴として通る。胴の外（空洞の形では側板）へは出ない。poly = 通ってよい範囲、wall = その縁から空ける幅、rooms = 穴の輪郭、
 * gaps = f字孔の輪郭。穴からのぞいて見えないように、まわりを避け、胴の真ん中の側を通す（1960年代初めの 6120 の断層写真と、箱の胴の配線の手引き） */
function burrow(poly, wall, rooms, gaps = []) {
  const reach = gaps.map((ring) => { const v = ring.map(([, y]) => y); return [ring, Math.min(...v), Math.max(...v), Math.sign(ring.reduce((sum, [x]) => sum + x, 0))]; });
  const exposed = (x, y) => Math.max(0, ...reach.map(([ring, low, high, side]) => {
    const away = underLine(ring, x, y) ? 0 : toEdge(ring, x, y);
    if (away < 26 * MM) return away < 14 * MM ? 40 : 8; // 斜めからのぞいても見えないように、できるだけ離す
    return y > low && y < high && x * side > 0 && !ring.some(([rx, ry]) => Math.abs(ry - y) < 6 * MM && rx * side > x * side) ? 6 : 0; // 穴より外側
  }));
  const CELL = 5 * MM, xs = poly.map(([x]) => x), ys = poly.map(([, y]) => y);
  const [x0, y0] = [Math.min(...xs), Math.min(...ys)];
  const [w, h] = [Math.ceil((Math.max(...xs) - x0) / CELL) + 1, Math.ceil((Math.max(...ys) - y0) / CELL) + 1];
  const costs = new Float32Array(w * h); // 0 = まだ調べていない
  const at = (i) => [x0 + (i % w) * CELL, y0 + Math.floor(i / w) * CELL];
  const clamp = THREE.MathUtils.clamp;
  const near = ([x, y]) => clamp(Math.round((x - x0) / CELL), 0, w - 1) + clamp(Math.round((y - y0) / CELL), 0, h - 1) * w;
  const cost = (i) => {
    if (costs[i]) return costs[i];
    const [x, y] = at(i), edge = underLine(poly, x, y) ? toEdge(poly, x, y) : 0;
    return (costs[i] = edge < wall ? 60 : exposed(x, y) || (rooms.some((ring) => underLine(ring, x, y)) ? 1 : 3));
  };
  const straight = (a, z) => { // まっすぐ引いたときの重さ
    const long = Math.hypot(z[0] - a[0], z[1] - a[1]), n = Math.max(1, Math.ceil(long / CELL));
    let sum = 0;
    for (let k = 0; k <= n; k++) sum += cost(near([a[0] + (z[0] - a[0]) * k / n, a[1] + (z[1] - a[1]) * k / n]));
    return sum / (n + 1) * long / CELL;
  };
  const route = (from, to) => {
    if (straight(from, to) <= Math.hypot(to[0] - from[0], to[1] - from[1]) / CELL * 1.05) return [];
    const [start, goal] = [near(from), near(to)];
    const best = new Float32Array(w * h).fill(Infinity), prev = new Int32Array(w * h).fill(-1), queue = [[start]];
    best[start] = 0;
    for (let d = 0; d < queue.length && best[goal] * 10 >= d; d++) for (const i of queue[d] || []) {
      if (Math.floor(best[i] * 10) < d) continue;
      const [cx, cy] = [i % w, Math.floor(i / w)];
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        if ((!dx && !dy) || cx + dx < 0 || cx + dx >= w || cy + dy < 0 || cy + dy >= h) continue;
        const j = i + dx + dy * w, sum = best[i] + Math.hypot(dx, dy) * (cost(i) + cost(j)) / 2;
        if (sum < best[j] - 1e-4) { best[j] = sum; prev[j] = i; (queue[Math.floor(sum * 10)] ||= []).push(j); }
      }
    }
    const path = [];
    for (let i = goal; i >= 0; i = prev[i]) path.unshift(i);
    const bends = []; // ます目の角を取り、まっすぐ引ける所はまとめる
    for (let k = 0; k < path.length - 1;) {
      let next = k + 1;
      for (let j = path.length - 1; j > next; j--) if (straight(at(path[k]), at(path[j])) <= (best[path[j]] - best[path[k]]) * 1.04 + 0.3) { next = j; break; }
      const [a, z] = [at(path[k]), at(path[next])], n = Math.ceil(Math.hypot(z[0] - a[0], z[1] - a[1]) / (28 * MM));
      for (let m = 1; m <= n; m++) bends.push([a[0] + (z[0] - a[0]) * m / n, a[1] + (z[1] - a[1]) * m / n]);
      k = next;
    }
    const room = 9 * MM; // 端子のすぐそばの点は、線が折り返すので抜く
    return bends.filter(([x, y]) => Math.hypot(x - from[0], y - from[1]) > room && Math.hypot(x - to[0], y - to[1]) > room);
  };
  route.cost = (x, y) => cost(near([x, y]));
  return route;
}

/** ネックの差し込み口とつながるピックアップの穴。間に壁を立てず、差し込み口の側からは縦の窓 gate を通して中を見せる。底は、深い差し込み口の分だけ抜く。返り値 = 穴の縁の y と、底の高さ */
function joinPocket(holes, { half, foot, lip, level }, surf) {
  const hole = holes.find((h) => h.group === 'route' && !h.through && underLine(h.ring, 0, lip - 4 * MM));
  if (!hole) return null;
  const edge = Math.max(...spans(hole.ring, 0, 0)); // 穴の、ネック側の縁
  const near = (x, y) => Math.abs(x) < half + 1e-6 && Math.abs(y - edge) < 1.5 * MM;
  hole.ring = hole.ring.flatMap(([x, y], i) => { // 窓の両端に点を足す
    const [nx, ny] = hole.ring[(i + 1) % hole.ring.length];
    const ts = [-half, half].map((v) => (v - x) / (nx - x)).filter((t) => t > 1e-4 && t < 1 - 1e-4 && near(x + (nx - x) * t, y + (ny - y) * t)).sort((p, q) => p - q);
    return [[x, y], ...ts.map((t) => [x + (nx - x) * t, y + (ny - y) * t])];
  });
  hole.open = near;
  hole.bed = without(hole.ring, roundRect(0, (foot + edge) / 2 + 10 * MM, half * 2, edge - foot + 20 * MM, POCKET_CORNER, 0, 6), 0.2);
  hole.gate = { half, edge, level, top: (x) => surf(x, edge) + LIFT };
  return { edge, level: surf(...centreOf(hole.ring)) - hole.deep }; // carve が描く底の高さと同じ
}

/**
 * 差し込み口から電装の穴までの、ドリルの穴。通った先の穴（と、表に付く差し込み口の穴）の壁に、口 mouths を足す。carve が描く
 * 向きは差し込み口の軸のまま。その先に電装の穴が無い形は、いちばん近い所へ斜めに通す。返り値 { way 進む向き, long 口までの長さ }。もとから同じ穴の中なら null
 */
function jackDrill({ at, way, bored }, holes, surf, back) {
  const own = bored ? null : holes.find((h) => h.group === 'route' && underLine(h.ring, at.x, at.y));
  const rooms = holes.filter((h) => h !== own && (h.inside && h.deep > 25 * MM || h.group === 'route' && h.deep > 25 * MM || h.group === 'hollow'));
  if (!rooms.length || rooms.some((h) => underLine(h.ring, at.x, at.y)) || !bored && !own) return null;
  /** (x, y) から (dx, dy) へ進んで、輪郭に当たるまでの長さ */
  const reach = (ring, x, y, dx, dy) => Math.min(Infinity, ...ring.map(([ax, ay], i) => {
    const [bx, by] = ring[(i + 1) % ring.length], [ex, ey] = [bx - ax, by - ay], d = dx * ey - dy * ex;
    if (Math.abs(d) < 1e-12) return Infinity;
    const t = ((ax - x) * ey - (ay - y) * ex) / d, s = ((ax - x) * dy - (ay - y) * dx) / d;
    return t > 0 && s >= 0 && s <= 1 ? t : Infinity;
  }));
  const r = (bored ? 11.8 : 6) * MM; // 横の穴は 15/16 インチ（StewMac のレスポール用の刃）。表の差し込み口から先の細い穴は推定
  let to = [-way.x, -way.y], room = bored && rooms.map((h) => [h, reach(h.ring, at.x, at.y, ...to)]).sort((p, q) => p[1] - q[1])[0];
  if (!room || room[1] > 90 * MM) { // 軸の先に無い
    const near = rooms.flatMap((h) => h.ring.map(([x, y]) => [h, Math.hypot(x - at.x, y - at.y), x, y])).sort((p, q) => p[1] - q[1])[0], [cx, cy] = centreOf(near[0].ring);
    const aim = [near[2] + (cx - near[2]) * 0.12 - at.x, near[3] + (cy - near[3]) * 0.12 - at.y], l = Math.hypot(...aim);
    to = aim.map((v) => v / l);
    room = [near[0], reach(near[0].ring, at.x, at.y, ...to)];
  }
  if (!Number.isFinite(room[1])) return null;
  const level = bored ? at.z : surf(at.x, at.y) - Math.min(own.deep, room[0].deep) * 0.6;
  const mouth = (hole, sign) => { // 壁に沿わせた口。縦の帯を並べ、角をまたぐ所（奥行きが急に変わる所）はつながない。sign = 1 なら奥の穴へ出る側、-1 なら差し込み口の側
    const top = surf(at.x, at.y), low = (hole.side === 1 && hole.group !== 'hollow' ? top - hole.deep : back) + 0.6 * MM, high = (hole.side === 1 ? top : back + hole.deep) - 0.6 * MM;
    const lines = Array.from({ length: 41 }, (_, i) => {
      const s = -r * Math.cos(i / 40 * PI), [x, y] = [at.x - to[1] * s, at.y + to[0] * s], tall = Math.sqrt(Math.max(0, r * r - s * s));
      const long = reach(hole.ring, x, y, ...to);
      if (!Number.isFinite(long) || Math.abs(long - (sign > 0 ? room[1] : reach(hole.ring, at.x, at.y, ...to))) > r * 2) return null;
      const far = long + sign * 0.4 * MM; // 壁から少しだけ浮かせる
      return { far, ends: [-tall, tall].map((z) => [x + to[0] * far, y + to[1] * far, Math.max(low, Math.min(high, level + z))]) };
    });
    (hole.mouths ??= []).push(lines.slice(1).flatMap((q, i) => {
      const p = lines[i];
      return p && q && Math.abs(p.far - q.far) < 2.5 * MM ? [p.ends[0], q.ends[0], q.ends[1], p.ends[0], q.ends[1], p.ends[1]] : [];
    }));
  };
  mouth(room[0], 1);
  if (own) mouth(own, -1);
  const near = [-1, -0.5, 0, 0.5, 1].map((k) => reach(room[0].ring, at.x - to[1] * r * k, at.y + to[0] * r * k, ...to)).filter((l) => l > room[1] - r * 2);
  return { way: to, long: Math.min(...near, room[1]) - 0.5 * MM }; // 斜めの壁では、いちばん手前に当たる所まで
}

/** 胴の横から掘る穴。drill があれば、その長さまで通して奥を暗くする。mask = 穴の口（曲がった側面に沿わせ、少し外に浮かせた円）、walls = 壁と底 */
function boreHole({ at, way }, poly, wood, drill) {
  const straight = drill && drill.way[0] * -way.x + drill.way[1] * -way.y > 0.99, [R, DEEP, STEPS] = [11.8 * MM, straight ? drill.long : 26 * MM, 48];
  /** 穴の中心から輪郭に沿って s 離れた所の、側面の出っ張り */
  const bulge = (s) => {
    const hits = poly.map(([ax, ay], i) => {
      const [bx, by] = poly[(i + 1) % poly.length];
      const [p, q] = [[ax, ay], [bx, by]].map(([x, y]) => [-(x - at.x) * way.y + (y - at.y) * way.x, (x - at.x) * way.x + (y - at.y) * way.y]);
      if ((p[0] - s) * (q[0] - s) > 0 || p[0] === q[0]) return null;
      return p[1] + (q[1] - p[1]) * (s - p[0]) / (q[0] - p[0]);
    }).filter((d) => d !== null && Math.abs(d) < 0.02);
    return hits.length ? Math.max(...hits) : 0;
  };
  const middle = bulge(0);
  const spot = (r, k, deep, lift) => {
    const a = k / STEPS * PI * 2;
    const [s, z] = [Math.cos(a) * r, Math.sin(a) * r];
    const out = deep ? -deep : bulge(s) - middle + lift;
    return [at.x - way.y * s + way.x * out, at.y + way.x * s + way.y * out, at.z + z];
  };
  const sheet = (rows, tones, lift) => { // rows = [半径, 深さ] の輪を順につなぐ
    const [position, colors, index] = [[], [], []];
    rows.forEach(([r, deep], n) => { for (let k = 0; k <= STEPS; k++) { position.push(...spot(r, k, deep, lift)); colors.push(new THREE.Color(wood).multiplyScalar(tones[n])); } });
    for (let n = 0; n < rows.length - 1; n++) for (let k = 0; k < STEPS; k++) { const a = n * (STEPS + 1) + k; const c = a + STEPS + 1; index.push(a, c, a + 1, a + 1, c, c + 1); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
    g.setIndex(index);
    g.computeVertexNormals();
    const b = builder();
    b.add(g, '#ffffff', { vertex: (i) => colors[i], finish: 'matte' });
    return b.build();
  };
  return { mask: sheet([[R, 0], [R * 0.75, 0], [R * 0.5, 0], [R * 0.25, 0], [0, 0]], [1, 1, 1, 1, 1], 2 * MM), walls: sheet([[R, 0], [R, Math.min(6 * MM, DEEP * 0.5)], [R, DEEP], [R, DEEP], ...(drill && !straight ? [[R * 0.62, DEEP - 0.1 * MM], [R * 0.6, DEEP - 0.1 * MM]] : []), [0, DEEP]], drill ? (straight ? [0.85, 0.6, 0.34, 0.06, 0.04] : [0.85, 0.6, 0.4, 0.3, 0.36, 0.06, 0.04]) : [0.85, 0.6, 0.4, 0.3, 0.42], 0.1 * MM) }; // 壁は胴の面から出さない。横から見たときに縁がはみ出る
}

/** 空洞の中の木。kind = 'block'（ES-335 の中央の太い木）か 'trestle'・'ml'（グレッチの2本の橋。BRIDGE_FEET）か 'box'（アコースティック。中央に木は無い）か 'rick'（リッケンバッカーの、下の端につながる塊） */
function hollowFrame(b, { kind, room, level, surf, pickups, bridge, pocket, wood }) {
  const block = darker(wood, 0.12);
  const put = (w, h, x, y, top, low = level, hex = block) => {
    b.add(box(w, h, top - low, V(x, y, (top + low) / 2)), hex);
  };
  const ys = room.map(([, y]) => y);
  const [bottom, high] = [Math.min(...ys), Math.min(Math.max(...ys), pocket.end)];
  const top = (y) => surf(0, y) - 5 * MM;
  if (BRIDGE_FEET[kind]) {
    trestle(b, { bridge, surf, level, room, wood, feet: BRIDGE_FEET[kind] });
  } else if (kind === 'box') {
    backBraces({ room, put: (w, h, high, x, y) => put(w, h, x, y, level + high) });
    put(80 * MM, 18 * MM, 0, bottom + 9 * MM, top(bottom + 9 * MM) - 1 * MM); // 下の端の木。寸法は推定
  } else {
    const xs = room.map(([x]) => x);
    const wide = kind === 'rick' ? BLOCK_RICK : (Math.max(...xs) - Math.min(...xs) + 18 * MM) * 0.25; // ES-335 は胴の幅の4分の1（図面の比。実物は幅 411mm に約 100mm）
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
