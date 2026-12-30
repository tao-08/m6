/* =====================================================================
 *  assets/train_view3d_city.js — 電車の運転ゲームの街並み
 * =====================================================================
 *  地図の建物と緑地（train_view3d_city_data.js）を、線路の左右に立てる。train_view3d.js から使う。
 *  trainCity.build(k, from, to, taken) … from〜to m の建物と木。k は道具一式、taken は手で作った建物の [s0, s1, x0, x1]。
 *  線路から 100m までの建物は、1 階・屋上・ベランダ・非常階段まで作る。遠いものは窓の絵を貼った箱だけ。
 * ===================================================================== */
const trainCity = (() => {
  'use strict';
  const NEAR = 100;
  // 見た目: [絵, 絵 1 枚の横 m, 縦 m]
  const LOOKS = [['office', 12, 14], ['balcony', 14, 12.4], ['glass', 12, 16], ['board', 8, 12.8], ['brick', 8, 12.8], ['board', 8, 12.8], ['tile', 8, 12.8]];
  const FAR_LOOK = [0, 1, 2, 0, 1, 0, 0];
  const parsed = {};
  const rows = (key) => (parsed[key] ??= trainCityData[key].split(';').map((r) => r.split(' ').map(Number)));
  /** 西行き（BACK）は、御茶ノ水から先と代々木の手前から新宿までを、各駅停車の線路に沿う表に替える */
  const table = (k, near, akiba, yoyogi) => (k.BACK ? [...rows(yoyogi), ...rows(near).filter(([s]) => s >= trainYoyogi.TO && s < trainLocal.FROM), ...rows(akiba)] : rows(near));

  /** 建物を置かない所。[s0, s1, x0, x1] は建物が占める範囲 */
  const blocked = (k, s0, s1, x0, x1, taken) => {
    const { EAST, rx4, road, HIGHWAY, TUNNELS } = k;
    const s = (s0 + s1) / 2;
    if (k.BACK && s < trainYoyogi.TO) return trainYoyogi.blocked(s0, s1, x0, x1);
    if (k.BACK && s1 > trainLocal.FROM) return trainLocal.blocked(s0, s1, x0, x1) || taken.some(([a, b, c, d]) => s1 > a && s0 < b && x1 > c && x0 < d);
    if (s < -60) { // 中野 → 新宿
      for (const q of [s0, s, s1]) { const [l, r] = trainNakano.span(q); if (x1 > l - 0.5 && x0 < r + 0.5) return true; }
      return taken.some(([a, b, c, d]) => s1 > a && s0 < b && x1 > c && x0 < d);
    }
    if (s1 > trainTokyo.FROM) { // 御茶ノ水から先は、線路の並びの幅だけを空ける
      for (const q of [Math.max(s0, trainTokyo.FROM), s, s1]) { const [l, r] = trainTokyo.span(q); if (x1 > l - 0.5 && x0 < r + 0.5) return true; }
      if (s0 < 8076 && x1 > EAST.far(s) - 2 && x0 < Math.max(EAST.near(s), -12) + 2) return true; // 神田川
      if (s1 > 9388 && s0 < 9434 && x1 > -150 && x0 < 120) return true; // 日本橋川
      return taken.some(([a, b, c, d]) => s1 > a && s0 < b && x1 > c && x0 < d);
    }
    // 線路の並びと、そのすぐ脇
    const left = s < EAST.FROM ? -9 : Math.min(-3, EAST.W(s), EAST.E(s)) - 7;
    const right = s < EAST.FROM ? rx4(s) + 9 : Math.max(EAST.R(s), EAST.W(s), EAST.E(s)) + 7;
    if (x1 > left && x0 < right) return true;
    if (s < 960 && x1 > -30 && x0 < rx4(s) + 30) return true; // 手で作り込んだ景色
    // 首都高と、その先に並べた建物
    if (s1 > 1215 && s0 < 2750 && x1 > 0 && x0 < rx4(s) + 42) return true;
    if (s1 > HIGHWAY[0] && s0 < HIGHWAY[1] && x1 > Math.min(road(s0), road(s1)) - 3 && x0 < Math.max(road(s0), road(s1)) + 14) return true;
    // 線路ぎわの木の斜面と高いよう壁
    if (s > 960 && s < EAST.FROM && x1 > -24 && x0 < rx4(s) + 22) return true;
    if (s >= EAST.FROM && EAST.water(s) && x1 > EAST.far(s) - 4 && x0 < EAST.near(s) + 4) return true; // 濠と川
    if (TUNNELS.some(([a, b]) => s1 > a - 25 && s0 < b + 10 && x1 > -48 && x0 < 55)) return true;
    return taken.some(([a, b, c, d]) => s1 > a && s0 < b && x1 > c && x0 < d);
  };

  /**
   * 近い建物の作り込み。put([x, z], y) は建物の中の点を画面の座標にする。faces は見える面 { a, b, len, nx, ns, side }。
   * cx, cs, w, l は屋上の中心と大きさ。base は角の柱の下端
   */
  const detail = (k, { put, faces, at: s, h, look, color, n, cx, cs, w, l, base }) => {
    const { LITE, quad, rgb, mul, rand } = k;
    const shade = (c, nx, ns) => (LITE ? mul(c, 0.87 + nx * 0.09 - ns * 0.05) : c);
    const face = (lay, a, b, y0, y1, c) => quad(lay, s, [put(a, y0), put(b, y0), put(b, y1), put(a, y1)], null, c);
    /** 屋上の箱。見える 2 面と上 */
    const block = (lay, x, z, bw, bl, y0, y1, c) => {
      const q = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => [x + i * bw / 2, z + j * bl / 2]);
      if (k.BACK) face(lay, q[2], q[3], y0, y1, shade(c, 0, 1)); else face(lay, q[0], q[1], y0, y1, shade(c, 0, -1));
      if (cx > 0) face(lay, q[3], q[0], y0, y1, shade(c, -1, 0)); else face(lay, q[1], q[2], y0, y1, shade(c, 1, 0));
      quad(lay, s, q.map((p) => put(p, y1)), null, mul(c, 1.06));
    };
    /** 面に沿った点。t は 0〜1、out は面から外へ m */
    const along = (f, t, out) => [f.a[0] + (f.b[0] - f.a[0]) * t + f.nx * out, f.a[1] + (f.b[1] - f.a[1]) * t + f.ns * out];
    const r = rand(n * 1.7);
    const ground = rgb(['#4c565e', '#6b5d50', '#7d8489', '#5a6b66', '#c9c3b6'][Math.floor(r * 5)]);
    const trim = mul(color, 0.86);
    const dist = Math.abs(cx) - w / 2; // 線路からの近さ
    faces.filter((f) => f.len > 2.5).forEach((f) => {
      face('flat', along(f, 0, 0.06), along(f, 1, 0.06), base, 3.4, shade(ground, f.nx, f.ns)); // 1 階
      if (f.main !== false && f.len > 6 && dist < 45) { // 1 階の窓と出入口
        const n1 = Math.floor((f.len - 1) / 3.4);
        for (let i = 0; i < n1; i++) {
          const [t0, door] = [(0.5 + (f.len - 1) * (i + 0.16) / n1) / f.len, (i + n) % 5 === 2];
          face('fine', along(f, t0, 0.1), along(f, t0 + (door ? 1.2 : 2.1) / f.len, 0.1), door ? 0 : 0.8, 2.6, shade(rgb(door ? '#aab2b5' : '#33424d'), f.nx, f.ns));
        }
      }
      face('flat', along(f, 0, 0.3), along(f, 1, 0.3), 3.4, 3.75, shade(trim, f.nx, f.ns)); // 1 階の上のひさし
      face('flat', along(f, 0, 0.05), along(f, 1, 0.05), h, h + 0.9, shade(trim, f.nx, f.ns)); // 屋上の手すり壁
      face('flat', along(f, 0, 0.18), along(f, Math.min(0.5, 0.6 / f.len), 0.18), base, h, shade(mul(color, 0.94), f.nx, f.ns)); // 角の柱
    });
    // 塔屋と室外機
    if (h > 8) block('flat', cx + (rand(n + 0.3) - 0.5) * w * 0.4, cs + (rand(n + 0.5) - 0.5) * l * 0.4, Math.min(4, w * 0.4), Math.min(4, l * 0.4), h, h + 2.6 + r, rgb('#c3c6c5'));
    for (let i = 0; i < 2; i++) block('fine', cx + (rand(n + i * 3.1) - 0.5) * w * 0.7, cs + (rand(n + i * 5.7) - 0.5) * l * 0.7, 1.6, 1.1, h, h + 0.9, rgb('#dadcda'));
    const front = faces.filter((f) => f.main !== false).sort((a, b) => (b.side - a.side) || (b.len - a.len))[0]; // 線路に向いた、いちばん長い面
    if (!front) return;
    if (look !== 1 && look !== 4 && look !== 6 && h < 60) { // 階ごとの床の出っ張り。壁に奥行きを出す
      for (let y = 6.9; y < h - 1; y += look === 2 ? 6.4 : 3.3) {
        face('fine', along(front, 0, 0.35), along(front, 1, 0.35), y, y + 0.28, shade(trim, front.nx, front.ns));
        quad('fine', s, [put(along(front, 0, 0), y), put(along(front, 1, 0), y), put(along(front, 1, 0.35), y), put(along(front, 0, 0.35), y)], null, mul(color, 0.55));
      }
    }
    if (h > 11 && r > 0.72) { // 屋上の看板の枠（文字は入れない）
      face('flat', along(front, 0.15, -0.3), along(front, 0.85, -0.3), h + 1.6, h + 3.8, rgb(['#e9ebe8', '#3f6d8f', '#a8483c', '#e0b64a'][n % 4]));
      for (const t of [0.2, 0.8]) face('fine', along(front, t, -0.3), along(front, t + 0.3 / front.len, -0.3), h + 0.9, h + 1.6, rgb('#70767a'));
    }
    if ((look === 1 || look === 4 || look === 6) && h < 48) { // ベランダの出っ張り
      for (let y = 3.9; y < h - 2; y += 3.1) {
        face('fine', along(front, 0.06, 0.85), along(front, 0.94, 0.85), y, y + 1, shade(rgb('#e4e3dd'), front.nx, front.ns));
        quad('fine', s, [put(along(front, 0.06, 0), y), put(along(front, 0.94, 0), y), put(along(front, 0.94, 0.85), y), put(along(front, 0.06, 0.85), y)], null, rgb('#b9b8b2'));
      }
    } else if (r < 0.22 && h < 36 && front.len > 8) { // 非常階段。線路に向いた面だけ
      if (!front.side) return;
      const [ta, tb] = [1 - 3.6 / front.len, 1 - 0.3 / front.len];
      for (let y = 3.4, i = 0; y < h - 2; y += 3.1, i++) {
        const [a, b] = i % 2 ? [tb, ta] : [ta, tb];
        quad('fine', s, [put(along(front, a, 1), y), put(along(front, b, 1), y + 3.1), put(along(front, b, 1), y + 3.45), put(along(front, a, 1), y + 0.35)], null, rgb('#6e767c'));
        face('fine', along(front, ta, 1.05), along(front, tb, 1.05), y, y + 0.14, rgb('#8a9298'));
        quad('fine', s, [put(along(front, ta, 0), y), put(along(front, tb, 0), y), put(along(front, tb, 1.05), y), put(along(front, ta, 1.05), y)], null, rgb('#7d858b')); // 踊り場
      }
    }
  };

  /** 手前の線路のどこかから、面の表が見えるか。p → q は面の下の辺（画面の座標、上から見て左回り） */
  const faced = (k, s, p, q) => {
    const [nx, nz] = [p[2] - q[2], q[0] - p[0]];
    for (let d = 60; d <= 660; d += 100) {
      const [X, Z] = k.center(s - d * k.D);
      if ((X - p[0]) * nx + (Z - p[2]) * nz > 0.12 * d * Math.hypot(nx, nz)) return true;
    }
    return false;
  };

  /** 外濠の向こう岸。外堀通り沿いの中層のビルを切れ目なく並べる（地図の建物は低い所が抜けるので手で足す） */
  const moat = (k, from, to, taken) => {
    const { EAST, box, level, terrain, rgb, rand } = k;
    for (let s = 4440, i = 0; s < 5580; i++) {
      const len = 16 + rand(i + 7.1) * 16;
      const q = s + len / 2;
      if (s >= from && s < to && EAST.water(q)) {
        const x1 = EAST.far(q) - 24 - rand(i + 2.3) * 5;
        const x0 = x1 - 14;
        const h = 20 + rand(i + 4.7) * 20;
        const look = ['office', 'balcony', 'office', 'glass'][i % 4];
        const color = look === 'glass' ? '#9fbdd6' : EAST.TONES[[0, 1, 2, 3, 4, 7][Math.floor(rand(i + 9.9) * 6)]];
        level(terrain(q, (x0 + x1) / 2), () => box(look, s, s + len - 2, x0, x1, -6, h, color, { u: 12, v: 13, step: 400, skip: 'ulB', topColor: '#a7a9a7' }));
        taken.push([s, s + len, x0, x1]);
      }
      s += len;
    }
  };
  /** 前面展望の映像で、線路ぎわまで建物が続く所。[s0, s1, 左 -1 / 右 1, 低いほうの高さ, 高いほうの高さ] */
  const STREETS = [
    [-4230, -3445, -1, 8, 15], [-2800, -2560, -1, 12, 24], [-2510, -905, -1, 8, 17], [-3800, -3370, 1, 6, 10], [-2510, -1010, 1, 7, 14],
    [380, 800, -1, 14, 26], [1780, 1850, -1, 10, 18], [1390, 1565, -1, 9, 15], [5790, 6480, -1, 16, 32], [5880, 6460, 1, 16, 32], [8420, 8700, 1, 18, 30], [9060, 9330, 1, 20, 34],
  ];
  /** 地図の建物が抜けている所を、線路に近いほうから 3 列まで埋める行。形は houses と同じ。built は建てた建物の [s0, s1, x0, x1] */
  const gaps = (k, from, to, taken, built) => {
    const { rand } = k;
    const out = [];
    const near = built.filter(([, , x0, x1]) => Math.min(Math.abs(x0), Math.abs(x1)) < 90);
    const hit = (s0, s1, x0, x1) => near.some(([a, b, c, d]) => s1 > a && s0 < b && x1 > c && x0 < d) || blocked(k, s0, s1, x0, x1, taken);
    STREETS.forEach(([a, b, side, low, high], j) => {
      for (let row = 0; row < 3; row++) {
        for (let s = Math.max(a, from), i = 0; s < Math.min(b, to) - 8; i++) {
          const r = (q) => rand(s * 0.37 + j * 13 + row * 5.1 + q);
          const len = 9 + Math.floor(r(0.1) * 8);
          const wide = 9 + Math.floor(r(0.2) * 5);
          let found = false;
          for (let d = 5 + row * 17; d < 22 + row * 17; d += 1.5) { // 線路の並びのすぐ外から、空いている所を探す
            const [x0, x1] = side < 0 ? [-d - wide, -d] : [d, d + wide];
            if (hit(s, s + len, x0, x1)) continue;
            const look = [0, 1, 4, 5, 6, 1, 3][Math.floor(r(0.3) * 7)];
            const tone = look === 4 ? [9, 15, 13][Math.floor(r(0.5) * 3)] : [0, 1, 2, 3, 4, 6, 7][Math.floor(r(0.5) * 7)];
            out.push([s + len / 2, (x0 + x1) / 2, wide, len - 1, 0, Math.round(low + (high - low) * r(0.4) + row * 2), look, tone]);
            near.push([s, s + len, x0, x1]);
            found = true;
            break;
          }
          s += found ? len : 4;
        }
      }
    });
    return out;
  };
  /** 地図に形がない大きな緑（新宿御苑、信濃町の先の線路ぎわ）の高い木。[s0, s1, x, 高さ] */
  const WOODS = [[1560, 1840, -26, 15], [1560, 1840, -40, 17], [3440, 3700, -34, 15]];
  /** 快速から見える線路ぎわの木（代々木の先の左、千駄ヶ谷の先の左、御所トンネルの手前の右、四ツ谷の先の左）。形は WOODS と同じ */
  const GREENS = [[600, 745, -14.5, 4], [1770, 1860, -9, 6], [2790, 3000, 27, 7], [2790, 3000, 39, 11], [3700, 3735, -13, 7], [3700, 3735, -24, 11]];

  const build = (k, from, to, taken) => {
    const [houses, trees] = [table(k, 'B', 'A', 'Y'), table(k, 'T', 'G', 'Z')];
    const { THREE, LITE, at, quad, plant, level, terrain, rise, rgb, mul, rand, EAST } = k;
    const tones = EAST.TONES.map(rgb);
    // 地図の建物で手書きの形（東側）がある所には、重ねて建てない
    const drawn = EAST.HOUSES.split(';').map((row) => {
      const [s, , , , ...p] = row.split(' ').map(Number);
      const xs = p.filter((_, i) => !(i % 2)).map((v) => v / 2);
      const zs = p.filter((_, i) => i % 2).map((v) => v / 2);
      return [s + Math.min(...zs), s + Math.max(...zs), Math.min(...xs), Math.max(...xs)];
    });

    moat(k, from, to, taken);
    const built = [];
    const house = ([s, x, w, l, deg, h, look, tone, ...shape], n) => {
      if (s < from || s >= to) return;
      const [cos, sin] = [Math.cos(deg * Math.PI / 180), Math.sin(deg * Math.PI / 180)];
      // 底の 4 隅 [x, s]。上から見て左回り
      const P = shape.length
        ? Array.from({ length: shape.length / 2 }, (_, i) => [x + shape[i * 2] / 2, s + shape[i * 2 + 1] / 2])
        : [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => [x + (i * w * cos + j * l * sin) / 2, s + (-i * w * sin + j * l * cos) / 2]);
      const xs = P.map((p) => p[0]);
      const ss = P.map((p) => p[1]);
      const [x0, x1, s0, s1] = [Math.min(...xs), Math.max(...xs), Math.min(...ss), Math.max(...ss)];
      if (blocked(k, s0, s1, x0, x1, taken)) return;
      if (s >= EAST.FROM - 20 && s < (k.BACK ? trainLocal.FROM : trainTokyo.FROM) && drawn.some(([a, b, c, d]) => s > a - 2 && s < b + 2 && x > c - 2 && x < d + 2)) return;
      built.push([s0, s1, x0, x1]);
      const dist = x < 0 ? -x1 : x0;
      const near = dist < (s < (k.BACK ? trainLocal.FROM : trainTokyo.FROM) && s > 0 ? NEAR : 42); // 御茶ノ水から先と新宿より手前は建物が多いので、作り込むのは線路ぎわだけ
      const [layer, u, v] = LOOKS[near ? look : FAR_LOOK[look]];
      const color = tones[tone];
      const r = rand(n * 1.7);
      level(terrain(s, x), () => {
        const base = rise(s);
        /** 建物の中の点。y は足元の地面から */
        const put = ([px, ps], y) => at(ps, px, y - rise(ps) + base);
        const face = (lay, a, b, y0, y1, c, uv) => quad(lay, s, [put(a, y0), put(b, y0), put(b, y1), put(a, y1)], uv || null, c);
        const shade = (c, nx, ns) => (LITE ? mul(c, 0.87 + nx * 0.09 - ns * 0.05) : c);
        const seen = [];
        for (let i = 0; i < P.length; i++) {
          const [a, b] = [P[i], P[(i + 1) % P.length]];
          const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
          const [nx, ns] = [(b[1] - a[1]) / len, -(b[0] - a[0]) / len];
          // 運転席から見えるのは、手前（来る電車の側）と線路の側の面。線路が曲がる所では、遠くからほかの面も見える
          const main = ns * k.D < -0.1 || nx * x < -0.1 * Math.abs(x);
          if (!main && !faced(k, s, at(a[1], a[0], 0), at(b[1], b[0], 0))) continue;
          const side = Math.abs(nx) > Math.abs(ns);
          seen.push({ a, b, len, nx, ns, side, main });
          face(layer, a, b, -5, h, shade(color, nx, ns), [0, -5 / v, len / u, -5 / v, len / u, h / v, 0, h / v]);
        }
        // 屋根は三角に分ける（L 字の建物もある）
        const roof = rgb(['#9a9d9b', '#8b8f8d', '#a9a8a0'][n % 3]);
        THREE.ShapeUtils.triangulateShape(P.map((p) => new THREE.Vector2(...p)), []).forEach(([a, b, c]) => quad('flat', s, [a, b, c, c].map((i) => put(P[i], h)), null, roof));
        if (!near) return;

        detail(k, { put, faces: seen, at: s, h, look, color, n, cx: x, cs: s, w, l, base: -1 });
      });
    };
    houses.forEach(house);
    if (!k.BACK) gaps(k, from, to, taken, [...built, ...drawn]).forEach((row, i) => house(row, 9000 + i));

    const wood = (list) => list.forEach(([a, b, x, h], n) => {
      for (let s = a; s < b; s += 8) {
        if (s < from || s >= to) continue;
        const [q, X] = [s + rand(s + n) * 4, x - rand(s + n + 0.5) * 8];
        plant(q, X, -1, h * 0.9, h * (0.75 + rand(s + n + 0.2) * 0.5), 3, 0.76 + rand(s + n + 0.4) * 0.22);
      }
    });
    wood(WOODS);
    if (!k.BACK) wood(GREENS);

    // 公園・林の木。東の濠と川の上には生やさない
    trees.forEach(([s, x], n) => {
      if (s < from || s >= to) return;
      const h = 5 + rand(n + 0.2) * 5;
      if (blocked(k, s - 3, s + 3, x - 3, x + 3, taken)) return;
      plant(s, x, -0.6, h * 1.1, h, rand(n + 0.8) < 0.8 ? 3 : 1, 0.78 + rand(n + 0.4) * 0.24);
    });
  };

  return { build, detail, faced, NEAR };
})();
