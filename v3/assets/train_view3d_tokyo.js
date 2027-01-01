/* =====================================================================
 *  assets/train_view3d_tokyo.js — 電車の運転ゲームの立体の眺め、御茶ノ水 → 東京
 * =====================================================================
 *  train_view3d.js から使う。作り方は train_view3d_east.js と同じで、道具も trainEast.tools を使う。
 *  trainTokyo.bend / rise / cut / terrain / R … 線路の曲がり・高さ・断面・まわりの地面・となりの線路の位置。
 *  trainTokyo.span(s) … 線路が占める横の範囲 [左, 右]。地図の建物はここを避ける。
 *  trainTokyo.build(k, lo, hi) … lo〜hi m の景色を作る。
 *  線形・ホーム・建物の形は OpenStreetMap（© OpenStreetMap contributors, ODbL）、地面の標高は国土地理院の標高データから起こした。
 *  線路の高さと景色の作りは、実際の前面展望から目で測ったもの。
 *  線路の並び: 自分（快速の東京方面）= 0、R = 快速の新宿方面（右）。
 *  左は、神田の手前で寄ってくる 京浜東北線の南行き K1・山手線 Y1, Y2・京浜東北線の北行き K2・上野東京ライン U1, U2・新幹線 S1, S2。
 *  東京の手前で自分は右の 1 番線へ渡る。左の 2 番線が T2。
 * ===================================================================== */
const trainTokyo = (() => {
  'use strict';
  const { spline, clamp, mix, near, far } = trainEast;
  const FROM = 7950;
  const TRACK_END = 10296; // 車止め
  const STREET = 35;       // 高さの基準（新宿の線路の標高 m）

  // 曲がり（1/半径、10 万倍）。8240m から 20m おき
  const BEND = [52, 90, 77, 59, 231, 226, 257, 388, 323, 182, 330, 323, 346, 429, 278, 300, 335, 369, 122, 9, -2, 100, 204, 251, 191, 205, 192, 262, 207, 73, 88, -63, -131, -42, -122, -85, 0, -88, -175, -10, 47, 37, 95, 75, 15, 24, 72, -15, -15, -6, 72, -18, -54, -7, 24, 29, 33, 16, 8, 19, -22, -77, -112, -61, 0, 0, 1, 35, 25, 4, 38, 24, 0, 0, 0, 0, -19, -70, -28, 82, 286, 156, 7, -1, 179, 172, 13, -54, -16, 46, -59, -124, -125, -251, -226, -23, -141, -78, -46, -120, -194, -160, 0];
  const bend = (s) => { const f = (s - 8240) / 20; if (f >= BEND.length - 1) return 0; const i = Math.floor(f); return mix(BEND[i], BEND[i + 1], f - i) / 1e5; };

  // ほかの線路の横の位置
  const R = spline([[7980, 14.5], [8000, 10.5], [8020, 7.8], [8040, 6.2], [8060, 5.4], [8120, 4.9], [8140, 6.8], [8180, 11.7], [8200, 13.3], [8220, 14.1], [8240, 13.5], [8260, 12.4], [8300, 9.0], [8330, 6.8], [8360, 5.6], [8390, 5.1], [8420, 4.0], [8510, 4.2], [8570, 4.1], [8630, 3.5], [8660, 3.9], [8690, 3.9], [8720, 3.4], [8750, 4.9], [8780, 5.9], [8810, 8.3], [8840, 9.6], [8870, 10.3], [8960, 10.6], [8990, 9.9], [9020, 8.4], [9080, 4.4], [9110, 4.1], [9170, 4.3], [9200, 3.9], [9290, 3.7], [9320, 4.1], [9470, 3.9], [9800, 3.9], [9860, 4.3], [9920, 3.7], [9950, 2.1], [9980, 0.1]]);
  const T2 = spline([[9900, -0.0], [9930, -0.1], [9960, -1.9], [9990, -4.3], [10050, -10.1], [10110, -14.7], [10170, -14.3], [10260, -11.5]]);
  const K1 = spline([[8620, -34.8], [8680, -18.2], [8710, -11.8], [8740, -7.5], [8770, -4.8], [8800, -3.7], [8830, -4.4], [8890, -4.1], [8920, -4.3], [9010, -3.5], [9070, -4.2], [9160, -3.7], [9220, -4.5], [9250, -4.3], [9370, -4.7], [9460, -7.3], [9490, -7.6], [9580, -6.7], [9640, -6.7], [9700, -4.5], [9730, -3.7], [9790, -4.3], [9850, -3.1], [9910, -4.5], [9940, -5.6], [10000, -9.8], [10090, -15.2], [10120, -16.7], [10150, -16.9], [10180, -16.4], [10210, -15.3], [10240, -13.3], [10270, -11.9]]);
  const K2 = spline([[8620, -47.3], [8680, -30.4], [8710, -23.8], [8740, -20.2], [8770, -19.5], [8800, -21.4], [8830, -24.5], [8860, -28.5], [8890, -30.0], [8920, -30.0], [8950, -28.2], [8980, -25.5], [9010, -22.3], [9040, -19.6], [9070, -17.4], [9160, -15.6], [9220, -16.4], [9280, -16.8], [9340, -16.6], [9370, -17.1], [9460, -20.1], [9490, -20.5], [9610, -19.4], [9640, -19.5], [9730, -14.6], [9820, -15.1], [9850, -15.7], [9910, -20.9], [9940, -24.0], [10060, -43.8], [10090, -47.6], [10120, -49.5], [10150, -49.8], [10180, -49.4], [10210, -48.3], [10240, -46.5], [10270, -43.2]]);
  const Y1 = spline([[8620, -39.0], [8650, -30.5], [8680, -21.2], [8710, -15.4], [8740, -11.1], [8770, -8.6], [8800, -8.4], [8830, -10.1], [8860, -12.6], [8890, -14.3], [8980, -14.2], [9010, -13.2], [9040, -11.0], [9070, -9.5], [9100, -8.5], [9160, -7.7], [9190, -8.2], [9250, -8.3], [9280, -8.8], [9310, -8.9], [9340, -8.6], [9370, -8.9], [9460, -11.5], [9490, -11.7], [9580, -10.9], [9640, -11.0], [9700, -8.1], [9730, -7.1], [9850, -7.8], [9880, -10.1], [9910, -10.9], [9940, -12.6], [10030, -20.7], [10090, -27.4], [10120, -30.0], [10150, -30.3], [10180, -30.0], [10210, -29.0], [10240, -27.0], [10270, -23.9]]);
  const Y2 = spline([[8620, -42.9], [8680, -25.9], [8710, -19.6], [8740, -15.6], [8770, -13.7], [8800, -12.6], [8860, -16.9], [8890, -18.3], [8920, -18.9], [8980, -18.1], [9010, -17.2], [9070, -13.6], [9100, -12.5], [9160, -11.9], [9190, -12.2], [9220, -12.1], [9280, -12.8], [9370, -12.9], [9460, -16.2], [9490, -16.6], [9610, -15.5], [9640, -15.6], [9730, -11.2], [9850, -11.7], [9910, -16.1], [9940, -17.7], [10090, -32.3], [10120, -34.4], [10150, -34.8], [10180, -34.4], [10210, -33.3], [10240, -31.5], [10270, -28.1]]);
  const U1 = spline([[8620, -51.4], [8680, -34.8], [8710, -28.4], [8740, -24.5], [8770, -23.4], [8800, -24.9], [8830, -28.0], [8860, -31.5], [8890, -33.2], [8920, -33.3], [8950, -31.7], [8980, -29.7], [9010, -26.8], [9040, -23.3], [9070, -20.7], [9100, -19.6], [9160, -19.9], [9190, -20.7], [9280, -21.7], [9370, -21.4], [9430, -23.2], [9460, -24.4], [9490, -25.2], [9610, -25.2], [9640, -24.9], [9670, -23.8], [9700, -22.1], [9730, -21.6], [9820, -21.7], [9850, -22.3], [9910, -27.5], [9940, -29.1], [9970, -32.7], [10060, -47.6], [10090, -51.4], [10120, -53.5], [10150, -53.9], [10180, -53.6], [10210, -52.7], [10240, -51.1], [10270, -48.3]]);
  const U2 = spline([[8620, -55.2], [8680, -39.5], [8710, -32.5], [8740, -28.5], [8770, -27.4], [8800, -28.9], [8830, -32.0], [8860, -35.8], [8890, -37.5], [8920, -37.5], [8950, -36.0], [9010, -30.8], [9040, -27.3], [9070, -24.6], [9100, -23.2], [9160, -24.0], [9190, -25.0], [9250, -25.1], [9280, -25.5], [9340, -25.5], [9400, -26.0], [9430, -26.8], [9460, -28.3], [9490, -29.1], [9550, -29.1], [9580, -29.4], [9640, -28.9], [9700, -26.6], [9730, -25.9], [9790, -25.8], [9820, -25.2], [9850, -26.1], [9910, -33.4], [9940, -41.9], [9970, -52.5], [10030, -71.9], [10060, -78.6], [10090, -83.6], [10120, -86.4], [10150, -87.7], [10180, -87.7], [10210, -86.4], [10240, -84.6], [10270, -81.6]]);
  const S1 = spline([[8620, -56.0], [8680, -37.7], [8710, -30.6], [8740, -26.6], [8770, -24.6], [8800, -25.7], [8830, -29.9], [8860, -35.3], [8890, -37.1], [8920, -36.9], [8950, -34.9], [8980, -32.1], [9010, -28.9], [9040, -26.8], [9070, -25.5], [9100, -26.0], [9130, -28.3], [9190, -30.4], [9280, -31.4], [9340, -30.9], [9370, -31.3], [9490, -34.8], [9580, -35.0], [9640, -36.4], [9730, -39.3], [9790, -41.6], [9820, -42.0], [9850, -43.6], [9880, -48.1], [9910, -55.0], [9940, -66.1], [9970, -78.9], [10000, -89.6], [10030, -99.6], [10060, -107.1], [10090, -111.5], [10120, -113.1], [10150, -113.3], [10180, -113.0], [10210, -112.0], [10240, -110.4], [10270, -107.8]]);
  const S2 = spline([[8620, -60.3], [8680, -41.3], [8710, -33.8], [8740, -29.6], [8770, -28.5], [8800, -29.8], [8830, -33.9], [8860, -39.1], [8890, -40.8], [8920, -40.8], [8950, -38.8], [8980, -36.1], [9010, -33.0], [9040, -30.6], [9070, -29.5], [9100, -30.3], [9130, -32.8], [9190, -34.7], [9250, -35.2], [9280, -35.8], [9340, -35.8], [9460, -39.9], [9490, -40.2], [9520, -39.6], [9550, -39.5], [9580, -39.8], [9640, -41.0], [9670, -41.9], [9760, -45.7], [9820, -47.0], [9850, -49.2], [9880, -55.6], [9910, -63.6], [9940, -76.2], [9970, -90.3], [10000, -103.0], [10030, -114.7], [10060, -123.2], [10090, -128.7], [10120, -130.7], [10150, -131.1], [10180, -131.0], [10210, -130.1], [10240, -128.8], [10270, -126.3]]);
  // 高さ。rise は自分の線路（新宿 = 0）、OH はほかの線路、UH は上野東京ラインの高架（どちらも自分の線路から見て）
  const rise = spline([[7920, -24.6], [8060, -24.7], [8340, -25], [8800, -24.6], [9300, -24.8], [9450, -24.7], [9500, -23.8], [9560, -22.1], [9660, -19.2], [9720, -18], [9780, -17.6], [10900, -17.6]]);
  const OH = (s) => (s < 9450 ? 0 : -24.7 - rise(s));
  const UH = spline([[8620, 8.6], [9040, 8.6], [9120, 7], [9250, 4.4], [9350, 2], [9430, 0.2], [9450, 0]]);
  const uh = (s) => (s < 9450 ? UH(s) : OH(s));
  // 道の標高。線路の左と右
  const L = spline([[7950, 7], [8030, 4.6], [8110, 3.4], [8300, 3.6], [8340, 4.7], [9380, 5.2], [9450, 3], [9600, 3], [10900, 3.4]]);
  const G = spline([[7950, 10], [8030, 6], [8110, 5], [9380, 4.8], [9450, 3.6], [9600, 3], [10900, 3]]);
  const RIVER = [9393, 9430]; // 日本橋川

  const right = (s) => (s > 9960 ? 3.5 : R(s) + (s > 8180 && s < 8340 ? 3.4 : 2.8));
  /** 自分の線路と同じ高さの面の、左の端 */
  const left = (s) => {
    if (s < 8110) return -4.2;
    if (s < 8335) return -11;
    if (s > 9450) return s > 9890 ? Math.min(-3.3, T2(s) - 3) : -3.3;
    return -3.3;
  };
  /** ほかの線路が並ぶ面 [左, 右] */
  const yard = (s) => (s < 8606 ? null : [S2(s) - 3, s > 9450 ? left(s) : K1(s) + 2.6]);
  const span = (s) => {
    const y = yard(Math.min(s, 10290));
    return s > 10310 ? [y[0], 12] : [y ? y[0] - 3 : left(s) - 1.2, right(s) + 1.5];
  };

  const railAt = (s) => rise(s) + STREET;
  const cuts = new Map();
  /** その場所の断面。[横 m, 高さ m（自分の線路の面から）, 種類（前の点からその点まで）] を左から */
  const cut = (s0) => {
    const s = Math.round(s0);
    if (cuts.has(s)) return cuts.get(s);
    const [l, g] = [L(s) - railAt(s), G(s) - railAt(s)];
    const [a, b, y] = [left(s), right(s), yard(Math.min(s, 10290))];
    const out = [[-200, l, 'road']];
    const add = (...p) => out.push(...p);
    if (s < 8076) { // 神田川
      const w = 1.4 - railAt(s);
      const [n, f] = [Math.min(near(s), -13), Math.min(far(s), -22)];
      add([f - 1.5, l, 'road'], [f, w, 'wall'], [n, w, 'water'], [n + 1, l, 'wall'], [a - 4, l, 'road'], [a, 0, 'grass']);
    } else if (!y) add([a - 0.2, l, 'road'], [a, 0, 'wall']);
    else if (s > 9450) add([y[0], l, 'road'], [y[0] + 0.2, OH(s), 'wall'], [a - 0.2, OH(s), 'stone'], [a, 0, 'wall']);
    else if (y[1] < -3.8) add([y[0] - 0.2, l, 'road'], [y[0], 0, 'wall'], [y[1], 0, 'stone'], [y[1] + 0.2, l, 'wall'], [a - 0.2, l, 'road'], [a, 0, 'wall']);
    else add([y[0] - 0.2, l, 'road'], [y[0], 0, 'wall']);
    if (a < -4 && s > 8110 && s < 8335) add([-3, 0, 'grass']);
    const deck = s > 9490 && s < 9900 ? 'slab' : 'stone';
    add([-1.6, 0, deck], [b, 0, deck]);
    if (s >= RIVER[0] && s < RIVER[1]) add([b + 0.2, 1 - railAt(s), 'wall'], [200, 1 - railAt(s), 'water']);
    else add([b + 0.2, g, 'wall'], [200, g, 'road']);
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

  /** 線路の上にかかるもの。下は暗い */
  const COVERS = [[9399, 9417]];
  const BOX = [7956, 7994]; // 総武線の下をくぐる箱
  const VIADUCT = [[8057, -36.5], [8113, -75]]; // 総武線の緑の鉄のアーチの両端 [m, 横 m]
  const BANK = [[8086, 8100, -46, 21, 'office', '#f4f4f0'], [8101, 8118, -48, 26, 'balcony', '#eef0ee'], [8119, 8134, -50, 19, 'office', '#dfe3e2'], [8135, 8156, -52, 24, 'balcony', '#e8e4da'], [8157, 8176, -50, 17, 'office', '#f1efe8']]; // [s0, s1, 奥の横 m, 高さ, 見た目, 色]
  /** 手で作った建物の範囲 [s0, s1, x0, x1] */
  const TAKEN = [[8085, 8177, -53, -31], [7996, 8023, -24, 0], [8023, 8057, -46, -10], [8057, 8085, -64, -30], [8085, 8113, -83, -48], [8113, 8150, -110, -68], [8150, 8195, -142, -94], [8195, 8240, -172, -126], [9555, 10470, -235, -160], [8250, 8320, 15, 60], [8362, 8402, -40, -5], [8500, 8634, -30, -5], [10020, 10345, -16, 64]];

  const build = (k, lo, hi) => {
    const { GROUND, FLOOR, at, box, tube, quad, card, wire, plant, weeds, signal, rgb, mul, rand, LEGS } = k;
    const { on, rib, each, zero, land, track, NONE, cross, hang, arch, truss, stand, between } = trainEast.tools(k, lo, hi);
    const [KANDA, TOKYO] = LEGS.slice(-2).map((l) => l.stop);
    land(cut);
    if (on(FROM - 1, FROM + 1)) zero(() => { // 手前の区間より岸が高いので、段差に壁を立てて空が見えないようにする
      const [l, w, f] = [L(FROM) - railAt(FROM), 1.4 - railAt(FROM), Math.min(far(FROM), -22)];
      const q = Math.max(FROM, lo);
      quad('concrete', q, [at(q, -200, w + GROUND), at(q, f, w + GROUND), at(q, f - 1.5, l + GROUND), at(q, -200, l + GROUND)], [0, 0, 22, 0, 22, 1, 0, 1], rgb('#8f8d7f'));
    });

    // ---- 線路 ----
    const SIDE = [[K1, OH], [Y1, OH], [Y2, OH], [K2, OH], [U1, uh], [U2, uh], [S1, OH], [S2, OH]];
    /** 遠い線路。砂利とまくらぎの帯に、レールの頭だけ */
    const plain = (a, b, x, y) => {
      rib('bed', a, b, (s) => [x(s) - 1.35, y(s) - 0.17], (s) => [x(s) + 1.35, y(s) - 0.17], [1, 0.95, 0.88], { ul: 2.4, step: 10 });
      for (const c of [-0.55, 0.55]) rib('steel', a, b, (s) => [x(s) + c - 0.05, y(s)], (s) => [x(s) + c + 0.05, y(s)], [0.84, 0.86, 0.88], { step: 10 });
    };
    zero(() => {
      track(FROM, TRACK_END, NONE, NONE, true);
      track(FROM, 9985, R, NONE, false, 0.006);
      track(9905, 10290, T2, NONE, false, 0.012);
      track(9908, 9962, cross(9908, 9962, R, T2), NONE, false, 0.02); // 東京の手前の両渡り
      SIDE.slice(0, 2).forEach(([x, y]) => track(8612, 9450, x, y, false, 0.01));
      SIDE.slice(0, 2).forEach(([x, y]) => plain(9450, 10290, x, y));
      SIDE.slice(2).forEach(([x, y], i) => plain(8612 + i * 4, 10290, x, y));
      // 万世橋の引き込み線と、前後の渡り
      const pocket = (s) => mix(3.7, R(s) / 2, clamp((s - 8150) / 50, 0, 1));
      track(8088, 8118, cross(8088, 8118, NONE, R), NONE, false, 0.02);
      track(8118, 8150, cross(8118, 8150, NONE, pocket), NONE, false, 0.024);
      track(8122, 8152, cross(8122, 8152, R, pocket), NONE, false, 0.028);
      track(8150, 8186, pocket, NONE, false, 0.016);
      // 神田の先の渡り
      track(9062, 9098, cross(9062, 9098, R, NONE), NONE, false, 0.02);
      track(9106, 9142, cross(9106, 9142, NONE, K1), NONE, false, 0.024);
    });

    // ---- 総武線の下をくぐる ----
    if (on(BOX[0] - 20, BOX[1] + 30)) zero(() => {
      const [a, b] = BOX;
      const top = 5.3;
      const out = 3.1;
      rib('concrete', a, b, [-3, GROUND], [-3, top], rgb('#5b5852'), { ul: 6, step: 6 });
      rib('concrete', a, b, [out, GROUND], [out, top], rgb('#6b675f'), { ul: 6, step: 6 });
      rib('flat', a, b, [-3, top], [out, top], rgb('#1f2125'), { step: 6 });
      rib('flat', a, b, [-2.96, GROUND], [-2.96, 1.9], rgb('#d9d7cd'), { step: 6 }); // 左の壁の下半分は白い
      each(a + 1, b, 2.4, (q) => { box('flat', q, q + 0.5, -3, -2.75, GROUND, top, '#8f8b82', { skip: 'tuB' }); box('flat', q, q + 0.3, -3, out, top - 0.4, top, '#3a3c3e', { skip: 'tB' }); });
      box('concrete', a - 1, a + 0.6, -6.5, -2.7, GROUND, 6.4, '#a7a296', { u: 5, v: 6, skip: 'uB' });
      box('concrete', a - 1, a + 0.6, out - 0.05, out + 6, GROUND, 6.4, '#a7a296', { u: 5, v: 6, skip: 'uB' });
      for (let i = 0; i < 6; i++) plant(a - 2 - rand(i) * 4, -4.2 - i * 0.6, -0.3, 4.4, 3.4 + rand(i + 0.4) * 1.6, 1, 0.86 + rand(i) * 0.14);
      box('concrete', a - 1, a + 0.6, -6.5, out + 5, top, 6.6, '#a7a296', { u: 5, v: 6 });
      rib('concrete', a - 44, a, [out, GROUND], [out + 0.5, 6.6], rgb('#a29d92'), { ul: 9 }); // 右の高いよう壁
      each(a - 43, a, 4.4, (q) => box('flat', q, q + 0.18, out - 0.06, out + 0.3, GROUND, 6.4, '#8c877c', { skip: 'uB' }));
      for (const y of [7.1, 7.7]) box('fine', a - 0.9, a - 0.8, -6.5, 8, y, y + 0.08, '#aeb5b2', { skip: 'uB' });
      for (let x = -6.5; x < 8; x += 1.4) box('fine', a - 0.9, a - 0.8, x, x + 0.08, 6.6, 7.8, '#aeb5b2', { skip: 'uB' });
      for (let x = -6; x < 7; x += 1.7) plant(a, x, 6.6, 3, 1.6 + rand(x), 1, 0.85);
      each(a - 40, a - 2, 3, (q) => { const r = rand(q + 3); plant(q, -4 - r * 2, -0.4, 4.2, 2.4 + r, 1, 0.95); });
    });

    // ---- 左へ離れていく総武線の高架と、昌平橋の交差点をまたぐ緑の鉄のアーチ。位置は各駅停車の線路（trainLocal）を快速から見た所 ----
    if (on(BOX[0] - 20, 8250)) zero(() => {
      const road = [[7996, -4], [8023, -16.8], ...VIADUCT, [8238, -164]];
      road.slice(1).forEach(([s1, x1], i) => {
        const [s0, x0] = road[i];
        const q = clamp(s0, lo, hi - 0.1);
        const strip = (d0, y0, d1, y1, c) => quad('flat', q, [at(s0, x0 + d0, y0), at(s1, x1 + d0, y0), at(s1, x1 + d1, y1), at(s0, x0 + d1, y1)], null, rgb(c));
        strip(-5, 7, 5, 7, '#9a978d');
        strip(-5, 5, 5, 5, '#565c58');
        for (const d of [-5, 5]) { strip(d, 5, d, 7, i === 2 ? '#86cb9b' : '#7e9a8c'); strip(d, 7, d, 8, '#c3c1b6'); }
        for (let d = i === 3 ? 25 : 0; i > 1 && d < s1 - s0; d += i === 3 ? 25 : 999) { // 橋脚
          const x = mix(x0, x1, d / (s1 - s0));
          box('concrete', s0 + d - 1.2, s0 + d + 1.2, x - 4.6, x + 4.6, -9, 5, '#a7a296', { u: 5, v: 6, skip: 'uB' });
        }
      });
      const [[a, xa], [b, xb]] = VIADUCT;
      const long = Math.hypot(b - a, xb - xa);
      const n = 12;
      const g = '#86cb9b';
      const top = (i) => 7.6 + 11.6 * Math.sin(i / n * Math.PI) ** 0.8; // 外側の弦
      const low = (i) => 7.2 + 9.2 * Math.sin(i / n * Math.PI);         // 内側の弦
      const pt = (i, d, y) => [mix(a, b, i / n) - (xb - xa) / long * d, mix(xa, xb, i / n) + (b - a) / long * d, y];
      for (const d of [-4.4, 4.4]) {
        for (let i = 0; i < n; i++) {
          tube('flat', [pt(i, d, top(i)), pt(i + 1, d, top(i + 1))], 0.45, g, 4);
          tube('flat', [pt(i, d, low(i)), pt(i + 1, d, low(i + 1))], 0.36, g, 4);
          if (i) tube('flat', [pt(i, d, 7), pt(i, d, top(i))], 0.22, g, 4); // 床を吊る柱
          const [y0, y1] = i < n / 2 ? [low(i), top(i + 1)] : [top(i), low(i + 1)];
          tube('flat', [pt(i, d, y0), pt(i + 1, d, y1)], 0.18, g, 4);
        }
      }
      for (let i = 2; i <= n - 2; i++) for (const y of [low(i), top(i)]) tube('flat', [pt(i, -4.4, y), pt(i, 4.4, y)], 0.17, g, 4);
      // 神田川の向こう岸の白いビル。形と高さは映像の見え方に合わせたもの
      for (const [s0, s1, x0, h, look, c] of BANK) box(look, s0, s1, x0, -32, -8, h, c, { u: 12, v: 13, step: 40, skip: 'uB', topColor: '#a7a9a7' });
    });

    // ---- 旧万世橋駅 ----
    zero(() => {
      const rail = (a, b, f, c, h = 1.1) => {
        for (const y of [h * 0.5, h]) rib('flat', a, b, (q) => [f(q), y - 0.06], (q) => [f(q), y], rgb(c));
        each(a, b, 2, (q) => box('fine', q, q + 0.09, f(q) - 0.045, f(q) + 0.045, GROUND, h, c, { skip: 'uB' }));
      };
      rail(8000, 8112, () => -3.9, '#8fa39a');
      rail(8112, 8335, () => -10.6, '#c3c9c4');
      rail(8000, 8335, (q) => right(q) - 0.3, '#d3d8d5');
      each(8112, 8330, 3, (q, i) => { // 左の緑地。手前は木、奥は生け垣
        const r = rand(q + 1);
        plant(q, -4.6 - r * 1.4, 0, 3, (q < 8180 ? 1.6 : 1) + r, i % 4 ? 1 : 0, 0.92 + r * 0.14);
        if (q < 8200 || i % 4 === 0) plant(q + 1, -7 - r * 3, 0, 6, (q < 8200 ? 5 : 2.6) + r * 2.4, q < 8200 ? 3 : 1, 0.86 + r * 0.14);
      });
      each(8004, 8110, 3.4, (q) => plant(q, -5.4 - rand(q), -0.6, 4, 2.4 + rand(q + 1), 1, 0.92));
      for (const [a, b] of [[8000, 8110], [8110, 8335]]) for (let q = a; q < b; q += 20) if (q >= lo && q < hi) {
        weeds(q, q + 20, -3.2, -1.9, 14, 0.8);
        weeds(q, q + 20, q > 8190 ? 1.9 : 1.8, (s) => Math.max(2, Math.min(R(s) - 2, q > 8190 ? 3.4 : R(s) - 2)), q > 8150 ? 22 : 6, q > 8190 ? 1 : 0.6);
      }
      // 白い小屋
      box('flat', 8190, 8193.4, 4.4, 6.8, GROUND, 2.8, '#e6e7e2'); box('flat', 8189.8, 8193.6, 4.2, 7, 2.8, 3, '#b9bcb6');
      // 線路の間に残るホーム跡の、ガラスで囲った通路
      const [a, b] = [8212, 8328];
      const [x0, x1] = [() => 3.6, (q) => Math.max(5.4, R(q) - 2.2)];
      rib('flat', a, b, (q) => [x0(q), GROUND], (q) => [x0(q), 1.1], rgb('#e9ebe8'));
      rib('flat', a, b, (q) => [x0(q) - 0.15, 1.1], (q) => [x1(q), 1.1], rgb('#cfd2cd'));
      rib('flat', a, b, (q) => [x0(q) - 0.12, 1.02], (q) => [x0(q) - 0.12, 1.3], rgb('#f3f4f1'));
      for (const f of [x0, x1]) {
        rib('glass', a, b, (q) => [f(q), 1.3], (q) => [f(q), 3.6], rgb('#cfe3e6'), { ul: 16, uw: 0.12 });
        rib('flat', a, b, (q) => [f(q), 3.6], (q) => [f(q), 3.78], rgb('#dfe3e1'));
        each(a, b, 2.4, (q) => box('fine', q, q + 0.08, f(q) - 0.05, f(q) + 0.05, 1.1, 3.6, '#c3cbca', { skip: 'uB' }));
      }
      rib('flat', a, b, (q) => [x0(q) - 0.2, 3.78], (q) => [x1(q) + 0.2, 3.78], rgb('#d9dedc'));
      quad('glass', a, [at(a, x0(a), 1.1), at(a, x1(a), 1.1), at(a, x1(a), 3.7), at(a, x0(a), 3.7)], [0, 0, 0.5, 0, 0.5, 0.15, 0, 0.15], rgb('#cfe3e6'));
    });
    // 右の、赤い柱のガラスのビル。左の、角の丸いベージュのビル
    if (on(8250, 8320)) {
      const y0 = G(8280) - railAt(8280);
      zero(() => {
        box('glass', 8258, 8315, 20, 56, y0, y0 + 99, '#86a6c4', { u: 12, v: 13, step: 60, skip: 'u', topColor: '#8f9a9f' });
        for (let q = 8258; q <= 8315; q += 9.4) box('flat', q - 0.5, q + 0.5, 19.2, 20.2, y0, y0 + 99, '#a5533c', { skip: 'uB' });
        for (let x = 20; x <= 56; x += 9) box('flat', 8257.4, 8258.2, x - 0.5, x + 0.5, y0, y0 + 99, '#a5533c', { skip: 'uB' });
        box('brick', 8206, 8330, 17.6, 19, y0, 1, '#a65a44', { u: 8, v: 6.4 });
      });
    }
    if (on(8362, 8402)) zero(() => {
      const y0 = L(8380) - railAt(8380);
      const h = 34;
      const ring = [[-36, 8366], [-15, 8366]];
      for (let i = 1; i <= 6; i++) { const t = i / 6 * Math.PI / 2; ring.push([-15 + 9 * Math.sin(t), 8375 - 9 * Math.cos(t)]); }
      ring.push([-6, 8400]);
      ring.slice(1).forEach(([x, s], i) => {
        const [px, ps] = ring[i];
        const len = Math.hypot(x - px, s - ps);
        const wall = (z0, z1, c, lay = 'flat', uv = null) => quad(lay, 8366, [at(ps, px, z0), at(s, x, z0), at(s, x, z1), at(ps, px, z1)], uv, rgb(c));
        wall(y0, y0 + h, '#c9b79c');
        for (let y = y0 + 4.4; y < y0 + h - 2; y += 3.4) { // 帯になった窓
          const [ax, bx] = [px + 0.04, x + 0.04];
          quad('glass', 8366, [at(ps - 0.05, ax, y), at(s - 0.05, bx, y), at(s - 0.05, bx, y + 1.5), at(ps - 0.05, ax, y + 1.5)], [0, 0, len / 12, 0, len / 12, 0.1, 0, 0.1], rgb('#7d8b96'));
        }
      });
      quad('flat', 8366, [at(8366, -36, y0 + h), at(8370, -8, y0 + h), at(8400, -6, y0 + h), at(8400, -36, y0 + h)], null, rgb('#a7a297'));
      for (let q = 8340; q < 8364; q += 6) plant(q, -9, y0 - 0.5, 6, 7.4 + rand(q) * 2, 3, 1);
    });
    // 中央通りを渡る、緑の鉄の桁
    zero(() => {
      for (const [f, d] of [[() => 2.25, 1], [(q) => R(q) - 2.1, -1], [(q) => R(q) + 2.2, 1]]) {
        rib('flat', 8334, 8402, (q) => [f(q), GROUND - 1], (q) => [f(q), 0.95], rgb('#4d9b84'));
        rib('flat', 8334, 8402, (q) => [f(q) - 0.2, 0.95], (q) => [f(q) + 0.2, 0.95], rgb('#8cc3b1'));
        each(8334, 8402, 2.2, (q) => box('fine', q, q + 0.12, f(q) - 0.16 * d, f(q) + 0.16 * d, GROUND, 0.95, '#3f8570', { skip: 'uB' }));
      }
    });

    // ---- 高架の縁の柵 ----
    /** 低い壁と、上の手すり */
    const edging = (a, b, f, wall, bar, h = 0.6) => {
      rib('concrete', a, b, (q) => [f(q), GROUND], (q) => [f(q), h], rgb(wall), { ul: 8 });
      rib('flat', a, b, (q) => [f(q) - 0.1, h], (q) => [f(q) + 0.1, h], mul(rgb(wall), 1.12));
      for (const y of [h + 0.3, h + 0.6]) rib('flat', a, b, (q) => [f(q), y], (q) => [f(q), y + 0.07], rgb(bar));
      each(a, b, 2.5, (q) => box('fine', q, q + 0.09, f(q) - 0.05, f(q) + 0.05, h, h + 0.66, bar, { skip: 'uB' }));
    };
    zero(() => {
      edging(8335, 8480, () => -3.15, '#c9c5b6', '#86a896', 0.3);
      edging(8480, 8680, () => -3.15, '#b7a88f', '#a98f63', 0.45);
      edging(8402, 8690, (q) => right(q) - 0.15, '#b7b1a2', '#a0a79f', 0.45);
      rib('flat', 8690, 8786, (q) => [right(q) - 0.15, GROUND], (q) => [right(q) - 0.15, 1.15], rgb('#b98672'));
      rib('flat', 8690, 8786, (q) => [right(q) - 0.25, 1.15], (q) => [right(q) - 0.05, 1.15], rgb('#dba893'));
      edging(9040, 9340, (q) => right(q) - 0.15, '#c7c4b9', '#dfe4e3', 0.3);
      rib('flat', 9340, 9392, (q) => [right(q) - 0.15, GROUND], (q) => [right(q) - 0.15, 1.1], rgb('#ad8a7a'));
      edging(9392, 9470, (q) => right(q) - 0.15, '#c7c4b9', '#dfe4e3', 0.3);
      rib('concrete', 9040, 9400, (q) => [S2(q) - 2.6, GROUND], (q) => [S2(q) - 2.6, 1.6], rgb('#cbc8bd'), { ul: 8 });
      rib('flat', 8430, 8640, (q) => [R(q) / 2 - 0.45, -0.1], (q) => [R(q) / 2 + 0.45, -0.1], rgb('#a9a497')); // 線路の間の通路
      // 右の、川ぎわの木
      each(9345, 9450, 4.5, (q) => { const r = rand(q); plant(q, right(q) + 2 + r * 3, -5, 6.4, 7.6 + r * 2.4, 3, 0.84 + r * 0.16); });
      // 分かれ目の草
      for (let q = 8680; q < 8790; q += 20) weeds(q, q + 20, -3, -1.9, 9, 0.6);
      for (let q = 9040; q < 9100; q += 20) weeds(q, q + 20, 1.8, (s) => R(s) - 1.9, 8, 0.6);
      for (let q = 9440; q < 9500; q += 20) weeds(q, q + 20, -3.1, -1.9, 16, 1);
    });
    // 神田の手前の左。線路に沿って立つ、大きな白い建物の列（地図の形は線路の曲がりと重なるので、ここで作る）
    if (on(8500, 8640)) zero(() => {
      const y0 = L(8550) - railAt(8550);
      for (const [a, b, x0, x1, top, look, c] of [[8502, 8544, -17, -5.4, 15, 'board', '#e6e8e6'], [8547, 8602, -28, -5.6, 13, 'tile', '#f1f2f0'], [8609, 8632, -17, -6.4, 24, 'glass', '#a9bccb']]) {
        box(look, a, b, x0, x1, y0, top, c, { u: look === 'glass' ? 12 : 8, v: 12.8, step: 8, skip: 'u', topColor: '#a5a7a4' });
        for (let y = y0 + 4.4; y < top; y += 4.3) box('flat', a - 0.12, b + 0.12, x0, x1 + 0.12, y, y + 0.35, mul(rgb(c), 0.86), { step: 8, skip: 'uB' }); // 階ごとの帯
        box('flat', a - 0.2, b + 0.2, x0 - 0.2, x1 + 0.2, top, top + 0.8, mul(rgb(c), 0.9), { step: 8, skip: 'u' });
        box('flat', a + 6, a + 12, x0 + 3, x0 + 8, top + 0.8, top + 3.4, '#c9ccca', { skip: 'u' });
      }
      each(8508, 8600, 13, (q) => tube('flat', [[q, -5.2, y0], [q, -5.2, 12]], 0.12, '#b9bebc', 5)); // 縦の雨どい
    });
    // 左の、赤い鉄骨の広告塔の枠と、線路ぎわの小屋
    if (on(8636, 8760)) zero(() => {
      for (const x of [-7, -13]) for (const q of [8640, 8646]) box('flat', q, q + 0.4, x - 0.2, x + 0.2, -5, 17, '#b5452f', { skip: 'uB' });
      for (let y = 2; y < 17; y += 3) { for (const q of [8640, 8646]) box('flat', q, q + 0.25, -13, -7, y, y + 0.25, '#c24f36', { skip: 'uB' }); box('fine', 8640, 8646, -7.1, -6.9, y, y + 0.2, '#c24f36', { skip: 'uB' }); }
      box('flat', 8730, 8733.4, -4.6, -3, GROUND, 2.1, '#c9bfae'); box('flat', 8729.8, 8733.6, -4.8, -2.8, 2.1, 2.3, '#8f8778');
    });

    // ---- 左の、二階建ての高架（上野東京ライン） ----
    if (on(8600, 9450)) zero(() => {
      const [xl, xr] = [(q) => U2(q) - 2.7, (q) => U1(q) + 2.7];
      const c = '#d6d8d4';
      const thick = (q) => Math.min(1.5, Math.max(0.1, UH(q) - 0.2));
      const seg = { step: 10 };
      rib('flat', 8610, 9440, (q) => [xl(q), UH(q) - 0.25], (q) => [xr(q), UH(q) - 0.25], rgb('#a5a296'), seg);
      rib('flat', 8610, 9440, (q) => [xl(q), UH(q) - 0.25 - thick(q)], (q) => [xr(q), UH(q) - 0.25 - thick(q)], rgb('#7d7f7c'), seg);
      rib('concrete', 8610, 9440, (q) => [xr(q), UH(q) - 0.25 - thick(q)], (q) => [xr(q), UH(q) + 1.1], rgb(c), { ul: 12, step: 10 });
      rib('flat', 8610, 9440, (q) => [xr(q) + 0.12, UH(q) + 0.95], (q) => [xr(q) + 0.12, UH(q) + 1.15], rgb('#eceeea'), seg);
      rib('flat', 8610, 9440, (q) => [xr(q) + 0.14, UH(q) - 0.5], (q) => [xr(q) + 0.14, UH(q) - 0.3], rgb('#b4b7b2'), seg);
      rib('concrete', 8610, 9440, (q) => [xl(q), UH(q) - 0.25], (q) => [xl(q), UH(q) + 1.1], rgb(c), { ul: 12, step: 10 });
      each(8618, 9330, 14, (q) => { // 橋脚。神田の手前は鉄骨
        const steel = q < 8790;
        for (const f of [xl, xr]) box(steel ? 'flat' : 'concrete', q, q + (steel ? 0.6 : 1.4), f(q) - 0.7, f(q) + 0.1, GROUND, UH(q) - 1.6, steel ? '#a9b5b8' : '#bdbbb2', { u: 4, v: 6, skip: 'tuB' });
        box('flat', q, q + 1, xl(q), xr(q), UH(q) - 2.4, UH(q) - 1.6, steel ? '#b4c0c3' : '#b1afa6', { skip: 'B' });
        if (steel) for (const y of [2.4, 4.8]) box('flat', q, q + 0.3, xl(q), xr(q), y, y + 0.3, '#a9b5b8', { skip: 'uB' });
      });
      each(8650, 9440, 46, (q) => { // 高架の上の架線柱
        for (const f of [xl, xr]) box('flat', q, q + 0.3, f(q) - 0.15, f(q) + 0.15, UH(q), UH(q) + 6.6, '#b7c1c5', { skip: 'uB' });
        for (const y of [5.9, 6.5]) box('flat', q, q + 0.12, xl(q), xr(q), UH(q) + y, UH(q) + y + 0.12, '#b7c1c5', { skip: 'uB', step: 1 });
      });
      // その奥の黒っぽい壁（新幹線の側）
      rib('panel', 8800, 9330, (q) => [S1(q) + 2.2, GROUND], (q) => [S1(q) + 2.2, 2.4], rgb('#a9adab'), { ul: 8, step: 10 });
    });

    // ---- 架線の柱 ----
    const roofed = (q) => COVERS.some(([a, b]) => q > a - 8 && q < b + 6) || (q > BOX[0] - 8 && q < BOX[1] + 5) || q > 10008;
    zero(() => {
      each(8004, 8336, 38, (q) => arch(q, q < 8112 ? -3.4 : -3.6, right(q) - 0.6, 0, [0, R(q)], 7));
      each(8346, 8690, 36, (q) => truss(q, -2.9, right(q) - 0.4, [0, R(q)], 7, '#b3bec2'));
      each(8700, 9440, 42, (q) => {
        if (roofed(q)) return;
        const wide = q > 8730;
        const inside = q > 8786 && q < 9040; // 神田のホームの間は、柱をホームの真ん中に立てる
        const x0 = wide ? (inside ? (K1(q) + Y1(q)) / 2 : K2(q) - 2.4) : -2.9;
        truss(q, x0, inside ? R(q) / 2 : right(q) - 0.5, [0, ...(inside ? [K1(q)] : [R(q), ...(wide ? [K1(q), Y1(q), Y2(q), K2(q)] : [])])], 7, '#b3bec2');
      });
      /** 灰色の弓なりの門。東京へ上る高架で使う */
      const bow = (q, x0, x1, tracks, h = 8) => {
        const m = (x0 + x1) / 2;
        const w = (x1 - x0) / 2;
        const pts = [[q, x0, GROUND]];
        for (let i = 0; i <= 10; i++) { const t = Math.PI * (1 - i / 10); pts.push([q, m + Math.cos(t) * w, h - 2.2 + Math.sin(t) * 2.2]); }
        tube('flat', [...pts, [q, x1, GROUND]], 0.15, '#93a0a8', 6);
        tracks.forEach((x) => hang(q, x, 0, h - 0.4 - 2.2 * (1 - Math.sqrt(Math.max(0, 1 - ((x - m) / w) ** 2)))));
      };
      each(9478, 10010, 42, (q) => bow(q, left(q) + 0.3, right(q) - 0.3, q < 9960 ? [0, R(q)] : [0, T2(q)]));
      // 下のほかの線路の柱
      each(9466, 10010, 44, (q) => {
        const [x0, x1] = [S2(q) - 2.4, left(q) - 0.9];
        const y = OH(q);
        for (const x of [x0, x1, (U1(q) + K2(q)) / 2]) box('flat', q, q + 0.35, x - 0.17, x + 0.17, y, y + 8, '#b3bec2', { skip: 'uB' });
        for (const z of [6.6, 7.3]) box('flat', q, q + 0.12, x0, x1, y + z, y + z + 0.14, '#b3bec2', { skip: 'uB', step: 1 });
      });
      // 架線
      [[NONE, FROM, TRACK_END], [R, FROM, 9960], [T2, 9960, 10270], [K1, 8700, 9450], [Y1, 8730, 9450]].forEach(([x, a, b]) => each(a, b, 30, (s) => {
        const p = (i, h) => [s + i * 5, x(s + i * 5), h];
        for (let i = 0; i < 6; i++) {
          const sag = (j) => 5.35 + 0.75 * Math.pow(Math.abs(j / 3 - 1), 2);
          wire(p(i, 5.1), p(i + 1, 5.1), 0.24);
          if (!roofed(s + 15)) wire(p(i, sag(i)), p(i + 1, sag(i + 1)), 0.27);
        }
      }));
    });

    // ---- 神田 ----
    zero(() => {
      const gates = [['old'], ['old']];
      const cream = '#cfc9b4';
      // 5・6 番線。ホームドアはまだない（2028 年度末までの予定）
      stand('神田', 8788, 9037, between(NONE, 1.62), between(R, -1.62), { roof: [8796, 9016], people: 1.1, post: cream, use: [8816, KANDA + 4], lines: [['JC', 1], ['JC', -1]] });
      stand('神田', 8846, 9058, between(Y1, 1.62), between(K1, -1.62), { roof: [8850, 9050], gates, people: 0.4, post: cream, use: [8850, 9054], lines: [['JY', 1], ['JK', 1]] });
      stand('神田', 8790, 9002, between(K2, 1.62), between(Y2, -1.62), { roof: [8796, 8996], gates, people: 0.3, post: cream, use: [8794, 8998], lines: [['JK', -1], ['JY', -1]] });
      each(8800, 9012, 24, (q) => { for (let i = 0; i < 6; i++) box('fine', q - 0.02, q, 3.4, 4.1, 3.2 + i * 0.13, 3.33 + i * 0.13, i % 2 ? '#d8472f' : '#f4f2ea', { skip: 'tuB' }); }); // 柱の赤と白の札
      // ホームの先の、灰色の鉄骨の囲い
      const [a, b] = [KANDA + 5, 9042];
      const x = (q) => 2.6 + (q - a) * 0.03;
      rib('flat', a, b, (q) => [x(q), GROUND], (q) => [x(q), 4.8], rgb('#aab2b3'));
      quad('flat', a, [at(a, x(a), GROUND), at(a, 5.6, GROUND), at(a, 5.6, 4.8), at(a, x(a), 4.8)], null, rgb('#bcc3c3'));
      for (const y of [0.9, 2.2, 3.5, 4.7]) rib('flat', a, b, (q) => [x(q) - 0.16, y], (q) => [x(q) - 0.16, y + 0.16], rgb('#d0d6d5'));
      each(a, b, 2.6, (q) => box('flat', q, q + 0.24, x(q) - 0.2, x(q), GROUND, 4.8, '#c6cdcc', { skip: 'uB' }));
      if (on(9044, 9060)) signal(9048, 2.2, 3.7, 'green', GROUND);
    });
    // ---- 首都高。日本橋川の上を斜めにまたぐ ----
    if (on(9340, 9480)) zero(() => {
      const mid = (x) => 9408 - x * 0.64;
      const [y0, y1] = [6, 8];
      for (let x = -104; x < 104; x += 8) {
        const [a, b] = [x, x + 8];
        const q = clamp(mid(x), lo, hi - 0.1);
        const side = (d, u, v, c) => quad('flat', q, [at(mid(a) + d, a, u), at(mid(b) + d, b, u), at(mid(b) + d, b, v), at(mid(a) + d, a, v)], null, rgb(c));
        side(-8.6, y0, y1, '#d3d6d1'); side(-8.75, y1, y1 + 1, '#e6e8e3'); side(-8.8, y1 - 0.15, y1 + 0.1, '#a5aba9');
        for (const h of [1.9, 2.7]) side(-8.7, y1 + h, y1 + h + 0.1, '#8b979c');
        for (let i = 0; i < 4; i++) { const p = x + i * 2; quad('fine', q, [at(mid(p) - 8.7, p, y1 + 1), at(mid(p) - 8.7, p + 0.12, y1 + 1), at(mid(p) - 8.7, p + 0.12, y1 + 2.8), at(mid(p) - 8.7, p, y1 + 2.8)], null, rgb('#8b979c')); }
        quad('flat', q, [at(mid(a) - 8.6, a, y0), at(mid(b) - 8.6, b, y0), at(mid(b) + 8.6, b, y0), at(mid(a) + 8.6, a, y0)], null, rgb('#7a7f80'));
      }
      for (const x of [-46, 13]) box('concrete', mid(x) - 1.4, mid(x) + 1.4, x - 1.4, x + 1.4, -9, y0, '#c1c2bb', { u: 6, v: 6, skip: 'uB' });
    });

    // ---- 東京へ上る高架 ----
    zero(() => {
      if (on(9465, 9475)) { box('flat', 9468, 9472, -5.7, -4.4, 0, 3.2, '#eceee9'); box('flat', 9467.8, 9472.2, -5.8, -4.2, 3.2, 3.4, '#b9bdb9'); }
      for (const f of [(q) => left(q) + 0.15, (q) => right(q) - 0.15]) {
        rib('flat', 9466, 10016, (q) => [f(q), GROUND], (q) => [f(q), 1.25], rgb('#9d9585'));
        rib('flat', 9466, 10016, (q) => [f(q) - 0.1, 1.25], (q) => [f(q) + 0.1, 1.25], rgb('#c4bdae'));
        each(9466, 10016, 2.5, (q) => box('fine', q, q + 0.16, f(q) - 0.12, f(q) + 0.12, GROUND, 1.25, '#847c6d', { skip: 'uB' }));
      }
      // まくらぎを受ける、はしごのようなコンクリートの梁
      for (const f of [NONE, R]) { for (const d of [-1.05, 1.05]) rib('flat', 9500, 9896, (q) => [f(q) + d - 0.2, -0.1], (q) => [f(q) + d + 0.2, -0.1], rgb('#a49c8b')); }
      rib('flat', 9500, 9896, (q) => [R(q) / 2 - 0.35, 0.02], (q) => [R(q) / 2 + 0.35, 0.02], rgb('#a39c8d'));
      if (on(9690, 9700)) signal(9694, -2.6, 3.6, 'green', GROUND);
      if (on(9870, 9880)) { signal(9876, -2.6, 3.8, 'yellow', GROUND); }
    });

    // 左の、線路の向こうに並ぶ八重洲のビル。[手前 m, 横 m, 長さ, 奥行き, 高さ, 見た目, 色]（位置と高さはおおよそ）
    zero(() => [[9560, -168, 40, 30, 52, 'office', '#d5d8d6'], [9615, -176, 34, 30, 74, 'glass', '#a9c0d2'], [9668, -170, 44, 28, 48, 'tile', '#d9cfc0'], [9730, -182, 40, 34, 96, 'office', '#dfe3e5'],
      [9790, -172, 46, 30, 58, 'glass', '#9fb9cc'], [9880, -170, 44, 34, 166, 'glass', '#bcd0de'], [9945, -180, 38, 30, 62, 'office', '#cfd3d2'], [10000, -176, 50, 36, 72, 'tile', '#e3e2dc'],
      [10070, -186, 60, 44, 205, 'glass', '#a8c4d8'], [10150, -174, 90, 26, 56, 'glass', '#c9d6dd'], [10260, -180, 40, 34, 88, 'office', '#dcdfdf'], [10325, -186, 60, 44, 205, 'glass', '#b2cadb'], [10410, -170, 50, 36, 120, 'office', '#cbd3d8']]
      .forEach(([q, x, len, deep, h, look, c]) => { const y = L(q) - railAt(q); box(look, q, q + len, x - deep, x, y, y + h, c, { u: look === 'office' || look === 'glass' ? 12 : 8, v: 13, step: 400, skip: 'ulB', topColor: '#a7a9a7' }); }));

    // ---- 東京 ----
    if (on(9900, 10400)) zero(() => {
      const [s0, s1] = [10022, 10272];
      const [a, b] = [(q) => T2(q) + 1.62, () => -1.62];
      stand('東京', s0, s1, a, b, { roof: [s0 + 4, s1 - 4], people: 1.6, y: 4.9, post: '#b9bcb6', use: [s0 + 8, TOKYO + 6], lines: [['JC', -1], ['JC', -1]] });
      // 線路の上まで張り出す、丸みのある黒っぽい屋根。縁に灯りの列
      const bulge = (d, y) => (q) => [b(q) + d, y];
      const hull = [[-2.4, 4.6], [-1, 4.7], [0.2, 5.1], [0.9, 5.8], [1, 6.5]];
      for (let i = 0; i < 4; i++) rib('flat', s0 + 2, s1 - 8, bulge(...hull[i]), bulge(...hull[i + 1]), rgb(['#7a756c', '#6d6a65', '#5c5d5e', '#4c5157'][i]));
      rib('flat', s0 + 2, s1 - 8, (q) => [a(q) - 1, 6.5], bulge(1, 6.5), rgb('#6a7076'));
      each(s0 + 6, s1 - 12, 5, (q) => { box('flat', q, q + 3.6, -3.1, -2.98, 4.44, 4.5, [1.1, 1.1, 1.06], { skip: 'B' }); box('flat', q, q + 3.6, -5.2, -5.08, 4.44, 4.5, [1.1, 1.1, 1.06], { skip: 'B' }); });
      // 右の、光を通す板の壁。先で一度せり出す
      const step = 10206;
      const w = (q) => (q < step ? 3.35 : 2.75);
      for (const [p, q, x1] of [[10012, step, 3.35], [step, 10246, 2.75]]) {
        rib('flat', p, q, [x1, GROUND], [x1, 1.5], rgb('#c9cdca'));
        rib('flat', p, q, [x1, 1.5], [x1, 2.9], rgb('#dde1dd'));
        rib('flat', p, q, [x1, 2.9], [x1, 4.3], rgb('#efe6cd'));
        for (const y of [1.45, 2.85, 4.3]) rib('flat', p, q, [x1 - 0.12, y], [x1 - 0.12, y + 0.14], rgb('#8f999e'));
        each(p, q, 3, (t) => box('flat', t, t + 0.22, x1 - 0.2, x1, GROUND, 4.4, '#8f999e', { skip: 'uB' }));
      }
      box('flat', step - 0.1, step, 2.75, 3.6, GROUND, 4.4, '#dfe2de', { skip: 'uB' });
      /** 壁の上から線路をまたぐ、太い弓なりの骨 */
      const rib2 = (q, x0, x1, y0, y1) => {
        const pts = [];
        for (let i = 0; i <= 7; i++) { const t = i / 7 * Math.PI / 2; pts.push([q, x1 + (x0 - x1) * Math.cos(t), y0 + (y1 - y0) * Math.sin(t)]); }
        tube('flat', [[q, x0, GROUND], ...pts], 0.24, '#a3aeb4', 6);
      };
      each(10014, 10280, 12, (q) => { rib2(q, w(q) + 0.3, -1.4, 3.4, 7.4); rib2(q, T2(q) - 3, T2(q) + 1.4, 3.4, 7.4); });
      rib('flat', 10012, 10270, (q) => [T2(q) - 2.7, GROUND], (q) => [T2(q) - 2.7, 3.6], rgb('#dcdad0'));
      each(10012, 10270, 4, (q) => box('fine', q, q + 0.2, T2(q) - 2.7, T2(q) - 2.5, GROUND, 3.6, '#9aa3a6', { skip: 'uB' }));
      // ホームの先の、白いタイルの壁の部屋と、丸い天井の出口
      const tile = (q) => Math.max(a(q) + 1.4, -8);
      box('tile', 10206, 10212, tile(10206), -4, FLOOR, 4.6, '#dcdcd4', { u: 40, v: 40, skip: 'tuB' });
      rib('flat', 10206, 10258, [-4, FLOOR], [-4, 4.6], rgb('#e3e3dc'));
      for (let y = FLOOR + 0.6; y < 4.6; y += 0.6) rib('fine', 10206, 10258, [-3.98, y], [-3.98, y + 0.03], rgb('#aeb0aa'));
      each(10206, 10258, 1.8, (q) => box('fine', q, q + 0.03, -4, -3.97, FLOOR, 4.6, '#aeb0aa', { skip: 'tuB' }));
      for (let i = 0; i < 8; i++) { // 出口の丸い枠
        const p = (j, r) => { const t = Math.PI * (1 - j / 8); return [-5.6 + Math.cos(t) * r, FLOOR + 1.3 + Math.sin(t) * r]; };
        const [[ax, ay], [bx, by], [cx, cy], [dx, dy]] = [p(i, 1.7), p(i + 1, 1.7), p(i + 1, 1.4), p(i, 1.4)];
        quad('flat', 10262, [at(10262, ax, ay), at(10262, bx, by), at(10262, cx, cy), at(10262, dx, dy)], null, rgb('#7d868a'));
        quad('flat', 10263, [at(10263, cx, cy), at(10263, dx, dy), at(10263, -5.6, FLOOR + 1.3), at(10263, -5.6, FLOOR + 1.3)], null, rgb('#d9c27c'));
      }
      quad('flat', 10263, [at(10263, -7, FLOOR), at(10263, -4.2, FLOOR), at(10263, -4.2, FLOOR + 1.3), at(10263, -7, FLOOR + 1.3)], null, rgb('#c4a857'));
      // 車止め
      for (const x of [0, T2(10290)]) {
        box('flat', TRACK_END - 1, TRACK_END, x - 1.3, x + 1.3, 0.5, 1.1, '#d9433a', { skip: 'u' });
        for (const d of [-0.9, 0.9]) box('flat', TRACK_END - 0.8, TRACK_END + 1.4, x + d - 0.15, x + d + 0.15, GROUND, 1.1, '#e7e5db');
      }
      rib('flat', 10262, 10300, [2.6, 0.5], [2.6, 0.58], rgb('#b9c4c8')); rib('flat', 10262, 10300, [2.6, 1.1], [2.6, 1.18], rgb('#b9c4c8'));
      each(10262, 10300, 2, (q) => box('fine', q, q + 0.08, 2.56, 2.64, GROUND, 1.18, '#b9c4c8', { skip: 'uB' }));
      box('flat', 10286, 10286.3, -14, 5, 6.2, 6.45, '#aeb8bd', { skip: '' }); for (const x of [-7, 3.4]) box('flat', 10286, 10286.3, x, x + 0.3, GROUND, 8, '#aeb8bd', { skip: 'uB' });

      // 丸の内の赤れんがの駅舎。3 階建てで、線路はその屋根に近い高さを通る
      const y0 = G(10100) - railAt(10100);
      const brick = '#a4533f';
      const white = '#e6dfd0';
      const slate = '#4b535a';
      /** れんがの壁。白い帯を 3 本 */
      const wing = (p, q, x0, x1, top) => {
        box('brick', p, q, x0, x1, y0, top, brick, { u: 8, v: 14, step: 400, skip: 'tu' });
        for (const y of [top - 0.7, top - 5, top - 9.4]) box('flat', p - 0.15, q + 0.15, x0 - 0.15, x1 + 0.15, y, y + 0.55, white, { step: 400, skip: 'u' });
      };
      /** 寄せ棟の屋根 */
      const hip = (p, q, x0, x1, y, h, inset = 4) => {
        const [A, B, C, D] = [[p, x0], [p, x1], [q, x1], [q, x0]].map(([s, x]) => at(s, x, y));
        const [E, F, H, I] = [[p + inset, x0 + inset], [p + inset, x1 - inset], [q - inset, x1 - inset], [q - inset, x0 + inset]].map(([s, x]) => at(s, x, y + h));
        [[A, B, F, E], [B, C, H, F], [C, D, I, H], [D, A, E, I], [E, F, H, I]].forEach((f) => quad('flat', p, f, null, rgb(slate)));
      };
      const dome = (s, x, r, y, h) => { // 八角の胴に、丸い屋根
        const ring = (rr, yy) => Array.from({ length: 16 }, (_, i) => at(s + Math.sin(i / 8 * Math.PI) * rr, x + Math.cos(i / 8 * Math.PI) * rr, yy));
        const rows = [[r, y, brick], [r, y + h * 0.3, white], [r * 1.05, y + h * 0.34, slate]];
        for (let i = 1; i <= 5; i++) { const t = i / 5 * Math.PI / 2; rows.push([r * 1.02 * Math.cos(t) + 0.3, y + h * 0.34 + h * 0.6 * Math.sin(t), slate]); }
        for (let j = 0; j + 1 < rows.length; j++) { const [u, v] = [ring(rows[j][0], rows[j][1]), ring(rows[j + 1][0], rows[j + 1][1])]; for (let i = 0; i < 16; i++) quad('flat', s, [u[i], u[(i + 1) % 16], v[(i + 1) % 16], v[i]], null, mul(rgb(rows[j][2]), i % 2 ? 1 : 0.92)); }
        tube('flat', [[s, x, y + h * 0.94], [s, x, y + h * 1.12]], 0.35, '#c9c4b4', 6);
      };
      for (let q = 10098; q < 10232; q += 33.5) { wing(q, q + 33.5, 11, 28, 3.2); hip(q - 0.2, q + 33.7, 10.6, 28.4, 3.2, 4.2, 5); }
      for (const m of [10070, 10258]) {
        wing(m - 30, m + 30, 12, 34, 3.2); hip(m - 30.4, m + 30.4, 11.6, 34.4, 3.2, 4.4, 5);
        wing(m - 22, m + 22, 30, 58, 4.6); hip(m - 22.4, m + 22.4, 29.6, 58.4, 4.6, 3.6, 5);
        dome(m, 44, 11.5, 7.6, 15);
        for (const [d, x] of [[-22, 32], [22, 32]]) dome(m + d, x, 3, 4.4, 7);
      }
      // 線路の終わりの先に見える、駅舎の南の端
      box('flat', 10316, 10330, -24, 14, -3, 3.4, brick, { step: 40, skip: 'u' });
      for (const y of [-0.6, 1.6, 3.2]) box('flat', 10315.8, 10316, -24, 14, y, y + 0.35, white, { step: 40 });
      hip(10315.6, 10330.4, -24.4, 14.4, 3.5, 2.6, 4);

      // 下の、ほかの線路のホームの屋根
      const low = OH(10100);
      for (const [f, g, c] of [[Y1, K1, '#8fa39c'], [K2, Y2, '#86a79f'], [(q) => U1(q) - 9, (q) => U1(q) + 1, '#a9b3b1'], [(q) => S1(q) + 2, (q) => U2(q) - 2, '#b4bab7']]) {
        rib('flat', 9960, 10276, (q) => [f(q) + 1.4, low + 4.9], (q) => [(f(q) + g(q)) / 2, low + 5.5], rgb(c), { step: 10 });
        rib('flat', 9960, 10276, (q) => [(f(q) + g(q)) / 2, low + 5.5], (q) => [g(q) - 1.4, low + 4.9], mul(rgb(c), 1.08), { step: 10 });
        quad('flat', 9960, [at(9960, f(9960) + 1.4, low + 4.3), at(9960, g(9960) - 1.4, low + 4.3), at(9960, g(9960) - 1.4, low + 5.2), at(9960, f(9960) + 1.4, low + 5.2)], null, rgb('#dfe3e0'));
        rib('flat', 9966, 10272, (q) => [f(q) + 1.7, low + 1.1], (q) => [g(q) - 1.7, low + 1.1], rgb('#c9c5b8'), { step: 10 });
      }
    });

    // ---- 停止位置・残りの距離・制限速度の札 ----
    zero(() => {
      LEGS.slice(-2).forEach(({ stop, limits }, i) => {
        if (stop + 6 >= lo && stop + 6 < hi) {
          const x = i ? 1.95 : -1.9;
          tube('flat', [[stop + 9.05, x, GROUND], [stop + 9.05, x, 0.6]], 0.04, '#444a4e', 6);
          card('stop', stop + 9, x, 0.55, 0.66, 0.66);
          box('flat', stop + 6, stop + 6.3, -0.62, 0.62, 0, 0.03, '#f7f6f0', { skip: 'uB' });
        }
        for (const m of [600, 400, 200, 100]) { const q = stop - m; tube('flat', [[q + 0.05, -2.12, GROUND], [q + 0.05, -2.12, 1.6]], 0.04, '#c9ccc9', 6); card(`left${m}`, q, -2.12, 1.4, 0.8, 0.5); }
        limits.slice(1).forEach(k.limit);
      });
      for (const d of [20, 15, 10, 5]) { const s = (103 - d) * 100; const [w, y, h] = d % 10 ? [0.26, 0.28, 0.58] : [0.42, 0.75, 0.66]; box('flat', s, s + 0.12, -2.1 - w * 0.5, -2.1 + w * 0.5, GROUND, y + h + 0.03, '#f0efe8', { skip: 'uB' }); card(`km${d}`, s - 0.015, -2.1, y, w, h); }
      if (on(8150, 8160)) signal(8154, -2.5, 3.6, 'green', GROUND);
      if (on(8460, 8470)) signal(8466, R(8466) / 2, 3.5, 'green', GROUND);
      if (on(8770, 8780)) signal(8774, 2.4, 3.5, 'green', GROUND);
      each(8010, 9440, 41, (q) => { if (!roofed(q)) box('fine', q, q + 0.7, 1.7, 2.1, GROUND, 0.05, '#c9c8c0', { skip: 'uB' }); });
    });
  };

  /** ほかの電車が走る線路。[横の位置, 高さ] */
  const TRACKS = { t2: [T2, () => 0], k1: [K1, OH], y1: [Y1, OH], y2: [Y2, OH], k2: [K2, OH], u1: [U1, uh], u2: [U2, uh] };

  return { FROM, BENDS: 8240, COVERS, TUNNELS: [BOX], TAKEN, TRACKS, bend, rise, terrain, cut, span, R, build };
})();
