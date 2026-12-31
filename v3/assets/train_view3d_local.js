/* =====================================================================
 *  assets/train_view3d_local.js — 電車の運転ゲームの立体の眺め、各駅停車の西行き（秋葉原 → 四ツ谷）
 * =====================================================================
 *  train_view3d.js から使う。御茶ノ水から西は快速の景色を反対向きに走り、ここでは秋葉原 → 御茶ノ水の線路と景色、西行きだけの標識を作る。
 *  座標は快速と同じ s（新宿からの m）。各駅停車は s が減る向きに走る。右 = 正 なので、西行きの運転席からは右が負になる。
 *  FROM から先は、快速の線路でなく各駅停車の線路に沿って s を測る。0 = 西行きの線路（FROM の近くは W）、E = 東行き、M = 快速の東京方面、R = 快速の新宿方面。
 *  線形・ホーム・川・道・建物の形は OpenStreetMap（© OpenStreetMap contributors, ODbL）。
 *  高さは快速の景色の立体交差に合わせた値。鉄橋・柱・壁・坑口は前面展望の映像に見た目を合わせたもので、寸法は実測ではない。
 * ===================================================================== */
const trainLocal = (() => {
  'use strict';
  const { spline, clamp, mix } = trainEast;
  const FROM = 7836;
  const AKIBA = 8377; // 秋葉原の停止位置（先頭）
  const STREET = 35;  // 高さの基準（新宿の線路の標高 m）

  // 曲がり（1/半径、10 万倍）。FROM から 20m おき
  const BEND = [189, 278, 198, 101, 4, -132, -339, -489, -468, -299, -119, -38, 5, -5, -9, 10, -14, -3, 3, 5, -5, -5, 10, -5, -8, 0, -6, -14, -5, 10, 10, 0, -10, -16, -20, -25, 0];
  const bend = (s) => { const f = (s - FROM) / 20; if (f >= BEND.length - 1) return 0; const i = Math.max(0, Math.floor(f)); return mix(BEND[i], BEND[i + 1], clamp(f - i, 0, 1)) / 1e5; };

  // 線路の横の位置
  const W = spline([[7836, 11.2], [7856, 11], [7876, 10.3], [7896, 8.8], [7916, 6.8], [7936, 4.9], [7956, 3.3], [7976, 2.1], [7996, 1], [8016, 0.5], [8036, 0.3], [8056, 0.1], [8076, 0], [8600, 0]]);
  const rawE = spline([[7836, 7.9], [7856, 7.6], [7876, 6.8], [7896, 5.2], [7916, 3.3], [7936, 1.4], [7956, -0.3], [7976, -1.7], [7996, -2.9], [8016, -3.3], [8036, -3.5], [8056, -3.8], [8096, -4], [8176, -4.1], [8336, -4.2], [8396, -4], [8436, -3.7], [8600, -3.6]]);
  const E = (s) => Math.min(rawE(s), W(s) - 3.8); // すれ違う電車が重ならない幅
  const M = spline([[7836, 0], [7856, -0.2], [7876, -1.2], [7896, -2.7], [7916, -3.8], [7936, -5.4], [7956, -6.1], [7976, -4], [7996, 2.7], [8016, 12.1], [8036, 22.8], [8056, 34.1], [8076, 46.1], [8096, 59.9], [8116, 74.1], [8136, 88.2], [8156, 102.3], [8196, 130.8], [8236, 159.8]]);
  const R = spline([[7836, 20.5], [7856, 19.5], [7876, 17.5], [7896, 15], [7916, 12.7], [7936, 10.9], [7956, 10.2], [7976, 11], [7996, 13.9], [8016, 20.4], [8036, 29.6], [8056, 40.1], [8076, 52.1], [8096, 65.8], [8116, 82.9], [8136, 101], [8156, 118.3], [8196, 147], [8236, 176]]);
  // 高さ。rise は各駅停車の線路（新宿 = 0）、RH は快速（各駅停車から見て）
  const rise = spline([[7830, -24.3], [7850, -23.9], [7880, -22.2], [7920, -20], [7960, -18], [8000, -17.2], [8700, -17.2]]);
  const RH = (s) => (s < FROM ? 0 : -24.5 - rise(s) + 0.2 * clamp((7900 - s) / 60, 0, 1));
  // 地面の標高。線路の左（北）と右（南）
  const L = spline([[7830, 7], [7900, 5.6], [7990, 4.6], [8100, 4], [8600, 4.2]]);
  const G = spline([[7830, 17.4], [7870, 14.5], [7950, 10], [8010, 6.4], [8080, 4.6], [8600, 4.2]]);
  const railAt = (s) => rise(s) + STREET;

  // 神田川の中心。御茶ノ水では左にあり、8005m の下を斜めにくぐって右へ抜ける
  const river = spline([[7830, -20], [7870, -23], [7898, -24], [7957, -19], [8093, 35], [8273, 144]]);
  const HALF = 11;
  /** 線路の面 [左, 右]。橋の上も同じ */
  const span = (s) => [Math.min(E(s), W(s)) - 2.7, W(s) + (s > 8364 ? 1.7 : 2.6)];
  const BRIDGE = [7982, 8042];  // 神田川を渡る橋
  const ARCH = [8070, 8142];    // 昌平橋の交差点をまたぐ鉄のアーチ。スパン約 72m
  const AVENUE = [8294, 8324];  // 中央通りをまたぐ橋

  const cuts = new Map();
  /** その場所の断面。[横 m, 高さ m（自分の線路の面から）, 種類（前の点からその点まで）] を左から */
  const cut = (s0) => {
    const s = Math.round(s0);
    if (cuts.has(s)) return cuts.get(s);
    const y0 = railAt(s);
    const [a, b] = span(s);
    const [l, g, rr] = [L(s) - y0, G(s) - y0, RH(s)];
    const wet = [river(s) - HALF, river(s) + HALF];
    const wy = 1.4 - y0;
    const fast = s < 8230 ? [M(s) - 2.9, R(s) + 2.9] : null;
    /** x0 から x1 までの地面。川と快速の線路をはさむ */
    const ground = (x0, x1, base) => {
      const p = [];
      const put = (z0, z1, y, kind, wall) => {
        const [c, d] = [clamp(z0, x0, x1), clamp(z1, x0, x1)];
        if (d - c < 0.5) return;
        const last = p.length ? p[p.length - 1][0] : x0;
        if (c > last + 0.1) p.push([last, base, 'wall'], [c - 0.05, base, 'road']);
        p.push([c, y, wall], [d, y, kind]);
      };
      const zones = [[...wet, wy, 'water', 'wall'], ...(fast ? [[...fast, rr, 'stone', 'wall']] : [])].sort((m, n) => m[0] - n[0]);
      zones.forEach((z) => put(...z));
      const last = p.length ? p[p.length - 1][0] : x0;
      if (x1 > last + 0.1) p.push([last + 0.05, base, 'wall'], [x1, base, 'road']);
      return p;
    };
    const out = [...ground(-200, a - 0.1, l), [a, 0, 'wall'], [b, 0, 'stone'], ...ground(b + 0.1, 200, g)];
    cuts.set(s, out);
    return out;
  };
  const terrain = (s, x) => {
    const c = cut(s);
    let i = 1;
    while (i < c.length - 1 && c[i][0] < x) i++;
    const [[a, ya], [b, yb]] = [c[i - 1], c[i]];
    return mix(ya, yb, clamp((x - a) / Math.max(0.01, b - a), 0, 1));
  };
  /** 地図の建物を置けない所か */
  const blocked = (s0, s1, x0, x1) => {
    for (const q of [Math.max(s0, FROM), (s0 + s1) / 2, s1]) {
      const [a, b] = span(q);
      if (x1 > a - 0.8 && x0 < b + 0.8) return true;
      if (x1 > river(q) - HALF && x0 < river(q) + HALF && q < 8200) return true;
      if (q < 8180 && x1 > M(q) - 3 && x0 < R(q) + 3) return true;
    }
    return false;
  };

  /** 秋葉原 → 御茶ノ水 */
  const build = (k, lo, hi) => {
    const { GROUND, FLOOR, at, box, tube, quad, wire, plant, rgb, mul, rand } = k;
    const { on, rib, each, zero, land, track, NONE, truss, stand, between } = trainEast.tools(k, lo, hi);
    land(cut);
    zero(() => {
      track(FROM, 8640, W, NONE, true);
      track(FROM, 8640, E, NONE, false, 0.006);
      for (const [x, n] of [[M, 0.012], [R, 0.018]]) {
        rib('bed', FROM, 8230, (s) => [x(s) - 1.35, RH(s) - 0.17 + n], (s) => [x(s) + 1.35, RH(s) - 0.17 + n], [1, 0.95, 0.88], { ul: 2.4 });
        for (const c of [-0.55, 0.55]) rib('steel', FROM, 8230, (s) => [x(s) + c - 0.05, RH(s)], (s) => [x(s) + c + 0.05, RH(s)], [0.84, 0.86, 0.88]);
      }

      // ---- 高架の縁。低い壁と、その上の手すり ----
      const steel = [BRIDGE, ARCH, AVENUE];
      const plain = (q) => !steel.some(([a, b]) => q >= a - 2 && q < b + 2);
      for (const side of [0, 1]) {
        const f = (q) => span(q)[side];
        for (let q = 7900; q < 8364; q += 6) {
          if (q < lo || q >= hi || !plain(q + 3)) continue;
          rib('concrete', q, q + 6, (t) => [f(t), GROUND], (t) => [f(t), 0.9], rgb('#bdb9ad'), { ul: 6, step: 6 });
          rib('flat', q, q + 6, (t) => [f(t) - 0.12, 0.9], (t) => [f(t) + 0.12, 0.9], rgb('#dbd8cd'), { step: 6 });
          for (const y of [1.25, 1.6]) rib('fine', q, q + 6, (t) => [f(t), y], (t) => [f(t), y + 0.06], rgb('#aeb5b2'), { step: 6 });
          for (const d of [0, 3]) box('fine', q + d, q + d + 0.08, f(q + d) - 0.04, f(q + d) + 0.04, 0.9, 1.66, '#aeb5b2', { skip: 'uB' });
        }
      }

      // ---- 鉄の橋。両側の桁と、床のすき間 ----
      const girder = ([a, b], color, h) => {
        for (const side of [0, 1]) {
          const f = (q) => span(q)[side];
          rib('flat', a, b, (q) => [f(q), -1.2], (q) => [f(q), h], rgb(color));
          rib('flat', a, b, (q) => [f(q) - 0.25, h], (q) => [f(q) + 0.25, h], mul(rgb(color), 1.25));
          each(a, b, 2.5, (q) => box('fine', q, q + 0.14, f(q) - 0.16, f(q) + 0.16, 0, h, mul(rgb(color), 0.85), { skip: 'uB' }));
        }
      };
      girder(BRIDGE, '#8fa3a0', 1.1);
      girder(AVENUE, '#93a6b4', 1.5);

      // ---- 昌平橋の交差点をまたぐ、緑の鉄のアーチ ----
      if (on(ARCH[0] - 10, ARCH[1] + 10)) {
        const [a, b] = ARCH;
        const g = '#86cb9b';
        const n = 12;
        const top = (i) => 0.6 + 11.6 * Math.sin(i / n * Math.PI) ** 0.8;  // 外側の弦
        const low = (i) => 0.2 + 9.2 * Math.sin(i / n * Math.PI);          // 内側の弦
        const s = (i) => mix(a, b, i / n);
        const [xl, xr] = [span(8106)[0] - 0.5, span(8106)[1] + 0.5];
        for (const x of [xl, xr]) {
          for (let i = 0; i < n; i++) {
            tube('flat', [[s(i), x, top(i)], [s(i + 1), x, top(i + 1)]], 0.42, g, 4);
            tube('flat', [[s(i), x, low(i)], [s(i + 1), x, low(i + 1)]], 0.34, g, 4);
            if (i) {
              tube('flat', [[s(i), x, low(i)], [s(i), x, top(i)]], 0.2, g, 4);
              tube('flat', [[s(i), x, 0], [s(i), x, low(i)]], 0.24, g, 4); // 床を吊る柱
            }
            const [p, q] = i < n / 2 ? [low(i), top(i + 1)] : [top(i), low(i + 1)];
            tube('fine', [[s(i), x, p], [s(i + 1), x, q]], 0.17, g, 4);
          }
          rib('flat', a, b, [x, -1.4], [x, 0.7], rgb(g));
          rib('flat', a, b, [x - 0.25, 0.7], [x + 0.25, 0.7], mul(rgb(g), 1.2));
        }
        // 頭の上で左右をつなぐ梁と筋交い
        for (let i = 3; i <= n - 3; i++) {
          tube('flat', [[s(i), xl, low(i)], [s(i), xr, low(i)]], 0.16, g, 4);
          tube('flat', [[s(i), xl, top(i)], [s(i), xr, top(i)]], 0.16, g, 4);
          if (i < n - 3) for (const [p, q] of [[xl, xr], [xr, xl]]) tube('fine', [[s(i), p, top(i)], [s(i + 1), q, top(i + 1)]], 0.09, g, 4);
        }
      }

      // ---- 架線の柱と架線 ----
      const portal = (q) => { const [a, b] = span(q); truss(q, a + 0.3, b - 0.3, [E(q), W(q)], 7, '#a3b0b7'); };
      for (const q of [7868, 7906, 7944, 7978, 8050, 8160, 8200, 8240, 8280, 8332, 8362]) if (q >= lo && q < hi) portal(q);
      [E, W].forEach((x) => each(FROM, 8600, 30, (s) => {
        const p = (i, h) => [s + i * 5, x(s + i * 5), h];
        for (let i = 0; i < 6; i++) {
          const sag = (j) => 5.35 + 0.75 * Math.pow(Math.abs(j / 3 - 1), 2);
          wire(p(i, 5.1), p(i + 1, 5.1), 0.24);
          wire(p(i, sag(i)), p(i + 1, sag(i + 1)), 0.27);
        }
      }));

      // ---- 秋葉原のホーム ----
      stand('秋葉原', 8370, 8598, (q) => W(q) + 1.66, (q) => W(q) + 7.3, { roof: [8371, 8597], y: 5, people: 1, lines: [['JB', -1], ['JB', -1]] });
      stand('秋葉原', 8370, 8598, (q) => E(q) - 7.6, (q) => E(q) - 1.62, { roof: [8371, 8597], y: 5, people: 1, lines: [['JB', 1], ['JB', 1]] });

      // ---- 川岸の草木と、地下鉄の低い橋 ----
      each(7842, 7980, 6, (q) => {
        const r = rand(q);
        plant(q, river(q) - HALF - 1.5 - r * 3, -7, 7, 6.4 + r * 3, 3, 0.84 + r * 0.16);
        plant(q + 3, Math.min(river(q) + HALF, M(q) - 3.4) + 0.4, RH(q) - 0.8, 3.6, 2.4 + r * 1.4, 1, 0.9 + r * 0.1);
      });
    });
  };

  /** 御所トンネル。西行きだけは明治の古いトンネルで、複線の幅のれんがの坑口（横に広い丸）。形は前面展望の映像に合わせ、寸法は推測。ほかの 3 本はコンクリート */
  const gosho = (k, [a, b]) => {
    const { GROUND, at, box, ribbon, quad, plant, glow, level, rgb, mul, rand, rx, rx3, rx4 } = k;
    level(0, () => {
      const brick = rgb('#a5705a');
      const OFF = 1; // 隣の線路のトンネルと重ならないように、坑口の中心を左（南）へ寄せる
      const [HALF_W, SPRING, TOP] = [3.2, 2.6, 5.7];
      /** 断面の線。足元から丸い天井を通って反対の足元まで */
      const ring = (x, w = HALF_W, t = TOP) => [[x - w, GROUND], ...Array.from({ length: 9 }, (_, i) => { const n = i / 8 * Math.PI; return [x - Math.cos(n) * w, SPRING + Math.sin(n) * (t - SPRING)]; }), [x + w, GROUND]];
      // 中。れんがの筒と灯り
      for (let i = 0; i < 10; i++) {
        const p = (n) => (q) => ring(rx4(q) + OFF)[n];
        ribbon('flat', a, b, p(i), p(i + 1), mul(brick, i % 2 ? 0.5 : 0.44), { step: 6 });
      }
      for (let q = a + 6; q < b - 4; q += 14) {
        const x = rx4(q) + OFF - HALF_W + 0.06;
        box('flat', q, q + 1, x, x + 0.04, 2.7, 2.95, [1, 0.9, 0.62], { skip: 'tu' });
        glow(q + 0.5, x + 0.15, 2.8, 0.6, [0.5, 0.42, 0.24]);
        for (let i = 1; i < 9; i++) { const [m, n] = [ring(x + HALF_W - 0.06, HALF_W - 0.05, TOP - 0.05)[i], ring(x + HALF_W - 0.06, HALF_W - 0.05, TOP - 0.05)[i + 1]]; quad('flat', q, [at(q, ...m), at(q, ...n), at(q + 0.3, ...n), at(q + 0.3, ...m)], null, mul(brick, 0.3)); }
      }
      // 四ツ谷の側の坑口
      const x4 = rx4(b) + OFF; // 坑口の中心
      const H = 8.6;
      const face = (x0, y0, x1, y1, c, layer) => quad(layer, b - 0.01, [at(b, x0, y0), at(b, x1, y1), at(b, x1, H), at(b, x0, H)], [x0 / 4, y0 / 4, x1 / 4, y1 / 4, x1 / 4, H / 4, x0 / 4, H / 4], c);
      const wall = rgb('#a39d90');
      const seam = x4 - 3.36; // ここまでがコンクリート
      let left = -44;
      [0, rx(b), rx3(b)].forEach((x) => {
        const [p, q] = [x - 1.85, x + 1.85];
        if (p > left) face(left, GROUND, p, GROUND, wall, 'concrete');
        for (const [u, v, m, n] of [[p, 4.2, x - 0.9, 5.2], [x - 0.9, 5.2, x + 0.9, 5.2], [x + 0.9, 5.2, q, 4.2]]) face(u, v, m, n, wall, 'concrete');
        quad('flat', b - 1.5, [at(b - 1.5, p, GROUND), at(b - 1.5, q, GROUND), at(b - 1.5, q, 5.3), at(b - 1.5, p, 5.3)], null, rgb('#15171b'));
        left = q;
      });
      face(left, GROUND, seam, GROUND, wall, 'concrete');
      const r = ring(x4);
      const tone = mul(brick, 0.8);
      face(seam, GROUND, x4 - HALF_W, GROUND, tone, 'grain');
      for (let i = 1; i < 9; i++) face(...r[i], ...r[i + 1], tone, 'grain');
      face(x4 + HALF_W, GROUND, x4 + 6, GROUND, tone, 'grain');
      face(x4 + 6, GROUND, 60, GROUND, wall, 'concrete');
      const o = ring(x4, HALF_W + 0.55, TOP + 0.55); // 石の縁取り
      for (let i = 0; i < 10; i++) quad('flat', b, [at(b + 0.08, ...r[i]), at(b + 0.08, ...r[i + 1]), at(b + 0.08, ...o[i + 1]), at(b + 0.08, ...o[i])], null, rgb(i % 2 ? '#8d6353' : '#80594b'));
            box('flat', b - 0.4, b + 0.5, -44, 60, H, H + 0.4, '#b9b3a6');
      // 坑口を囲む、つたと茂み
      for (let i = 0; i < 26; i++) {
        const n = i / 25 * Math.PI;
        plant(b + 0.5, x4 - Math.cos(n) * (HALF_W + 2.3 + rand(i) * 1.4), 1 + Math.sin(n) * (TOP + 0.6) + rand(i + 0.5), 2.8, 2.4, 1, 0.62 + rand(i + 0.3) * 0.2);
      }
      for (let i = 0; i < 14; i++) plant(b + 0.8 + i * 0.9, x4 + 4.2 + rand(i) * 3, GROUND, 3.4, 2 + rand(i) * 1.4, 1, 0.9);
      for (let x = x4 + 6; x < 50; x += 2.6) for (let y = 0.4; y < H; y += 2.1) plant(b + 0.4 + rand(x + y), x + rand(x * y) * 2, y - 1.6 + rand(x * 3 + y) * 2.2, 5.4, 4.6, 3, 0.56 + y * 0.025 + rand(x - y) * 0.1);
      for (let i = 0; i < 40; i++) plant(b + 2 + rand(i) * 28, x4 + 7 + rand(i + 0.5) * 20, GROUND, 4, 2 + rand(i + 0.7) * 1.8, 1, 0.8 + rand(i + 0.2) * 0.2);
      // 上の土手と木
      ribbon('flat', b - 60, b - 0.4, [-60, H + 0.2], [70, H + 0.2], rgb('#4c6a2f'), { step: 20 });
      for (let x = -46; x <= 60; x += 4.2) {
        plant(b - 2.4, x, H - 0.4, 6.5, 4 + rand(x) * 2, 1, 0.84);
        plant(b - 7 - rand(x) * 5, x + 1, H, 10, 8 + rand(x + 1) * 4, 3, 0.76 + rand(x + 2) * 0.24);
      }
    });
  };

  /** 四ツ谷。西行きの左の、傾いた高い擁壁とつた、トンネルの手前の橋の青い骨組み、東の入口の木立ち */
  const yotsuya = (k) => {
    const { GROUND, at, box, ribbon, quad, plant, tube, level, rgb, rand, rx4, EAST } = k;
    const wide = (q) => (q > 3560 ? EAST.W(q) : rx4(q));
    const [a, b] = [3463, 3722];
    const h = (q) => 9.5 * clamp((q - a) / 14, 0.25, 1);
    const foot = (q) => wide(q) + 3.7;
    level(0, () => {
      ribbon('concrete', a, b, (q) => [foot(q), GROUND], (q) => [foot(q) + 2.6 * h(q) / 9.5, h(q)], rgb('#7d796c'), { ul: 9, step: 6 });
      ribbon('flat', a, b, (q) => [foot(q) - 0.5, 0.35], (q) => [foot(q), 0.35], rgb('#a5a294'), { step: 6 });
      ribbon('flat', a, b, (q) => [foot(q) - 0.5, GROUND], (q) => [foot(q) - 0.5, 0.35], rgb('#8d8a7d'), { step: 6 });
      for (let q = a + 2; q < b; q += 4.5) { // 壁の控えの柱
        const [f, t] = [foot(q), h(q)];
        const m = 2.6 * t / 9.5;
        quad('flat', q, [at(q, f - 0.45, GROUND), at(q + 0.7, f - 0.45, GROUND), at(q + 0.7, f + m - 0.3, t), at(q, f + m - 0.3, t)], null, rgb('#8c8879'));
        quad('flat', q + 0.7, [at(q + 0.7, f - 0.45, GROUND), at(q + 0.7, f + 0.1, GROUND), at(q + 0.7, f + m + 0.1, t), at(q + 0.7, f + m - 0.3, t)], null, rgb('#625f54'));
      }
      for (let q = a, i = 0; q < b; q += 2.6, i++) { // 上から垂れるつたと、上の木
        const [f, t, r] = [foot(q), h(q), rand(q)];
        plant(q, f + 1.7, t - 2.6 - r * 2.6, 3.6, 3.6 + r * 2.4, 1, 0.66 + r * 0.16);
        if (q > 3600 || q < 3480) for (const y of [0, 2.4, 4.8]) plant(q + y / 3, f + 0.5 + y * 0.27, y - 0.4 + r, 3.6, 3.4, 1, 0.6 + rand(q + y) * 0.2); // 四ツ谷の手前は、つたが足もとまで覆う
        if (i % 2) plant(q, f + 4.4, t - 0.8, 7, 5.5 + r * 2.5, 3, 0.74 + r * 0.2);
      }
      // 橋の東の面の、青い骨組み
      const s = 3459.2;
      const blue = '#4f9cc4';
      for (const y of [6.9, 9.6]) box('flat', s - 0.3, s, -10, 34, y, y + 0.28, blue, { skip: '' });
      for (let x = -10, i = 0; x < 34; x += 2.2, i++) {
        const [p, q] = i % 2 ? [7, 9.7] : [9.7, 7];
        tube('fine', [[s, x, p], [s, x + 2.2, q]], 0.1, blue, 4);
        tube('fine', [[s, x, 7], [s, x, 9.7]], 0.07, blue, 4);
      }
    });
  };
  /** 立体交差から四ツ谷までの、左の木立ち */
  const woods = (k) => {
    const { GROUND, plant, box, rgb, rand, EAST } = k;
    // 市ケ谷を出た右。黄色い柵と、機器の箱
    for (let q = 4222; q < 4312; q += 3) {
      const x = EAST.W(q) - 2.5;
      box('fine', q, q + 0.08, x - 0.04, x + 0.04, GROUND, 0.95, '#c79a35', { skip: 'uB' });
      for (const y of [0.45, 0.88]) box('fine', q, q + 3, x - 0.03, x + 0.03, y, y + 0.07, '#c79a35', { skip: 'uB', step: 3 });
    }
    [[4304, 1.5, 2], [4299, 1.3, 1.6], [4292, 1.8, 2.3], [4283, 1.1, 1.5], [4268, 1.6, 2.1], [4246, 1.4, 1.8]].forEach(([q, w, h], i) => {
      const x = EAST.W(q) - 3.4 - rand(i) * 0.6;
      box('flat', q, q + 2 + rand(i) * 1.5, x - w, x, GROUND, h, i % 2 ? '#cfcfc6' : '#e6e6df', { skip: 'u' });
      box('flat', q - 0.05, q + 2.1, x - w - 0.08, x + 0.08, h, h + 0.12, rgb('#a9aaa4'), {});
    });
    for (let q = 3706, i = 0; q < 3872; q += 3.2, i++) {
      const x = Math.max(EAST.W(q), EAST.R(q)) + 4.4;
      const r = rand(q);
      plant(q, x + r * 1.5, -0.5, 5, 3 + r * 2, 1, 0.8 + r * 0.16);
      plant(q + 1, x + 4.5 + r * 3, -0.5, 9.5, 8 + r * 4, 3, 0.68 + r * 0.2);
      if (i % 2) plant(q, x + 12 + r * 6, -0.5, 12, 11 + r * 4, 3, 0.62 + r * 0.2);
    }
  };

  /** 千駄ケ谷。西行きのホームは左。右は使われていない島式ホームの裏の、灰色の高い板の壁。at はホームの中ほど */
  const sendagaya = (k, at0) => {
    const { GROUND, FLOOR, box, ribbon, plant, level, rgb, rand, rx3, rx4 } = k;
    const [a, b] = [at0 - 100, at0 + 100];
    const { stand } = trainEast.tools(k, a - 1, b + 1);
    level(0, () => {
      stand('千駄ケ谷', a, b, (q) => rx4(q) + 1.62, (q) => rx4(q) + 6.6, { roof: [a + 12, b - 3], gates: [['old']], people: 0.4, y: 4.7, lines: [['JB', -1], ['JB', -1]] });
      // 右の古いホーム。線路に向いた側は板の壁、上は古い屋根
      const [l, r] = [(q) => rx3(q) + 1.7, (q) => rx4(q) - 2.6];
      ribbon('panel', a - 34, b - 8, (q) => [r(q), GROUND], (q) => [r(q), 3.1], rgb('#a9a7a2'), { ul: 1.6 });
      ribbon('flat', a - 34, b - 8, (q) => [r(q) - 0.14, 3.1], (q) => [r(q) + 0.05, 3.14], rgb('#d5d4cf'));
      ribbon('flat', a, b - 8, (q) => [l(q), FLOOR], (q) => [r(q), FLOOR], rgb('#c9c5b8'));
      ribbon('concrete', a, b - 8, (q) => [l(q), FLOOR], (q) => [l(q), GROUND], rgb('#8a857b'), { ul: 3 });
      box('flat', b - 8.2, b - 8, l(b), r(b), GROUND, 3.1, '#b6b3ab', {});
      for (let q = a + 26; q < b - 12; q += 9) box('flat', q, q + 0.25, (l(q) + r(q)) / 2 - 0.12, (l(q) + r(q)) / 2 + 0.12, FLOOR, 4.7, '#8b7f74', { skip: 'tu' });
      ribbon('flat', a + 22, b - 10, (q) => [l(q) - 0.2, 4.9], (q) => [r(q) + 0.35, 4.7], rgb('#6f665d'));
      ribbon('flat', a + 22, b - 10, (q) => [l(q) - 0.2, 5.1], (q) => [r(q) + 0.35, 4.95], rgb('#7d8790'));
      ribbon('flat', a + 22, b - 10, (q) => [r(q) + 0.35, 4.65], (q) => [r(q) + 0.35, 5], rgb('#a59a8f'));
      for (let q = a - 60; q < a - 4; q += 3.4) plant(q, rx4(q) + 3.6 + rand(q) * 1.6, GROUND, 2.6, 1.6 + rand(q + 1) * 1.6, 1, 0.92); // 停車位置の先の草
    });
  };
  /** 左の首都高の壁を隠す茂みと、低いよう壁。信濃町の前後 */
  const banks = (k) => {
    const { GROUND, plant, ribbon, level, rgb, rand, rx4, road } = k;
    level(0, () => {
      for (const [a, b] of [[1880, 2284]]) {
        const x = (q) => Math.min(rx4(q) + 3.1, road(q) - 1.4);
        ribbon('concrete', a, b, (q) => [x(q), GROUND], (q) => [x(q), 1.05], rgb('#a5a196'), { ul: 6 });
        ribbon('flat', a, b, (q) => [x(q), 1.05], (q) => [x(q) + 0.4, 1.05], rgb('#c9c6bb'));
        for (let q = a, i = 0; q < b; q += 2.4, i++) {
          const r = rand(q);
          plant(q, x(q) + 0.9 + r * 0.5, 0.7, 3.6, 2.8 + r * 1.6, i % 9 ? 1 : 2, 0.82 + r * 0.16);
          if (i % 2) plant(q + 1, x(q) + 1.8 + r, 1.4, 5.6, 4.6 + r * 2.4, 3, 0.7 + r * 0.2);
        }
      }
      for (let q = 2560, i = 0; q < 2800; q += 2.8, i++) { // 信濃町の手前。柵の足もとの草木
        const r = rand(q);
        plant(q, Math.min(rx4(q) + 3.9, road(q) - 0.5) + r * 0.5, GROUND, 3, 1.5 + r * 1.9, 1, 0.84 + r * 0.16);
      }
    });
  };

  // ホームが進む向きの左にある駅。停止位置の札を、ホームの無い右に立てる
  const LEFT_DOOR = ['御茶ノ水', '水道橋', '千駄ケ谷', '代々木'];
  // 信号機の位置。区間ごとに 2〜3 基。実際の位置ではない
  const SIGNALS = [8346, 8052, 7566, 7230, 6800, 6440, 6060, 5790, 5440, 5000, 4600, 4270, 3960, 3440, 2960, 2580, 2240, 1880, 1540, 1180, 880, 540, 250];
  /** 西行きの標識と信号。線路の左に立てる */
  const signs = (k, legs) => {
    const { GROUND, tube, card, box, signal, level, rx4, EAST } = k;
    const lane = (s) => (s > 3690 ? EAST.LH(s) : 0);
    const post = (name, s, x, y, w, h) => {
      const [X, b] = [rx4(s) + x, lane(s)];
      tube('flat', [[s - 0.05, X, b + GROUND], [s - 0.05, X, b + y + h * 0.6]], 0.045, '#c9ccc9', 6);
      card(name, s, X, b + y, w, h, 1, 0, true);
    };
    level(0, () => {
      legs.forEach((leg) => {
        leg.limits.forEach(([from], i) => post(`back${from}`, -from - (i ? 0 : 34), 2.12, 1.55, 0.72, 0.84));
        [600, 400, 200, 100].forEach((m) => { if (m < leg.stop - leg.start - 60) post(`left${m}`, -leg.stop + m, m > 200 ? 2.12 : -1.9, 1.4, 0.8, 0.5); });
        const s = -leg.stop - 9;
        post('stop', s, LEFT_DOOR.includes(leg.to) ? -1.9 : 1.9, 0.55, 0.66, 0.66);
        const [x, b] = [rx4(s), lane(s)];
        box('flat', s + 2.7, s + 3, x - 0.62, x + 0.62, b, b + 0.03, '#f7f6f0', { skip: 'uB' });
      });
      const beside = (s) => { const gap = s > 3690 ? EAST.R(s) - rx4(s) : 9; return rx4(s) + (gap > 0 && gap < 4.6 ? gap / 2 : 2.3); }; // すぐ右に別の線路があれば、その間の真ん中
      SIGNALS.forEach((s) => signal(s, beside(s), lane(s) + 3.7, 'green', lane(s) + GROUND, 0, true));
    });
  };

  return { signs, gosho, yotsuya, woods, sendagaya, banks, FROM, AKIBA, bend, rise, terrain, blocked, span, river, W, E, M, R, RH, build };
})();
