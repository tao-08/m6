/* =====================================================================
 *  assets/train_view.js — 電車の運転ゲームの眺め（train.php。動きは train.js）
 * =====================================================================
 *  trainView(g, LINE) で作る。size(W, H) のあと draw(pos, t) で 1 コマ描く。
 *  座標は x = 自分の線路の中心から右へ m、y = 線路の面からの高さ m、z = 前へ m。
 *  右隣は対向の線路（x = rx）、その外が各駅停車の線路（x = rx + 4.2）。島式ホームの駅では右へ離れる。
 *  景色の並びは、実際の前面展望（高尾→東京の新宿→四ツ谷）を書き出したもの。時刻は動画の発車からの秒。
 * ===================================================================== */
const trainView = (g, LINE) => {
  'use strict';
  const EYE = 2.6;
  const FAR = 360;
  const SEG = 6;
  const SKY = [200, 226, 244];
  const [TUNNEL_IN, TUNNEL_OUT] = LINE.tunnel || [Infinity, Infinity];
  // [動画の秒, 新宿からの m]。駅とトンネルを目印に、間は比例で割る
  const MARKS = LINE.start || LINE.back ? [[0, 0], [9000, 9000]] : [[0, 0], [36, 700], [102, 1700], [136, 2400], [170, 3040], [196, 3420], [226, 3700], [260, 4200]];
  const at = (sec) => {
    const i = Math.max(1, MARKS.findIndex(([t]) => t >= sec));
    const [[t1, s1], [t2, s2]] = [MARKS[i - 1], MARKS[i]];
    return s1 + (s2 - s1) * (sec - t1) / (t2 - t1);
  };
  const range = ([from, to, ...rest]) => [at(from), at(to), ...rest];
  const back = !!LINE.back; // 各駅停車の西行き。下の表を左右と前後を入れ替えて使う。位置は - の m
  const east = LINE.start > 0 || back; // 四ツ谷から先。こちらの表は m で書く
  const nakano = LINE.start < 0 && !back; // 中野 → 新宿。こちらも m
  const west = !east && !nakano;
  const FOUR = back ? -Infinity : east ? 7900 : Infinity; // ここから先は複線（各駅停車の線路は川の向こうへ離れる）
  // 線路の脇。[秒から, 秒まで, 種類, 色, 高さ m]
  let LEFT = nakano ? [
    [-4340, -4080, 'build', '#d8d4ca', 14], [-4080, -3800, 'build', '#c9bba8', 11], [-3800, -3440, 'build', '#e2e2dc', 9], [-3440, -2905, 'trees'], [-2905, -2812, 'wall', '#4b4a48', 5], [-2812, -2550, 'build', '#cfc8bc', 18],
    [-2550, -2300, 'trees'], [-2300, -1980, 'build', '#c8ced1', 12], [-1980, -1700, 'trees'], [-1700, -1430, 'build', '#b9a894', 18], [-1430, -1360, 'trees'], [-1360, -1000, 'build', '#d9dbd8', 14],
    [-896, -848, 'build', '#c6ced0', 17], [-790, -650, 'wall', '#c4c0b4', 1.3], [-640, -330, 'behind', '#8fa0aa', 26], [-330, -214, 'behind', '#e9ebe8', 26], [-108, 10, 'wall', '#3a3d41', 5],
  ] : east ? [
    [3700, 3800, 'trees'], [3870, 4050, 'slope', '#546e42', 3], [4050, 4310, 'trees'], [4525, 4920, 'trees'], [4950, 5500, 'trees'],
    [5700, 5960, 'behind', '#d2d8dc', 20], [5960, 6260, 'build', '#8fa0aa', 22], [6260, 6520, 'build', '#c8ced1', 20], [6520, 6745, 'wall', '#dcdcd3', 5],
    [6750, 6850, 'trees'], [6850, 6954, 'wall', '#aaa59a', 4], [7024, 7330, 'trees'], [7330, 7355, 'build', '#e3dcc9', 8], [7355, 7550, 'trees'], [7766, 7806, 'wall', '#cfccc1', 5], [7806, 7940, 'build', '#d4d9dc', 9],
    [7940, 7956, 'wall', '#a7a296', 6], [7994, 8130, 'trees'], [8130, 8340, 'build', '#cfd5d8', 14], [8340, 8420, 'build', '#7fa3c4', 24], [8420, 8606, 'build', '#eceeec', 15],
    [8606, 8790, 'viaduct', '#b4b8b8'], [8790, 9500, 'viaduct', '#b4b8b8'], [9500, 9990, 'wall', '#8f8d84', 1.4], [10270, 10600, 'wall', '#b9c2c9', 3],
  ] : [
    [0, 19, 'wall', '#5a5e63', 5], [19, 27, 'build', '#c8cfd4', 9], [27, 38, 'build', '#9eb3c2', 14], [38, 41, 'build', '#eae5d6', 13],
    [41, 56, 'build', '#c8ced1', 20], [56, 66, 'build', '#8fa0aa', 18], [66, 70, 'trees'], [70, 79, 'behind', '#d2d8dc', 20], [79, 81, 'build', '#c8bba8', 6],
    [81, 85, 'build', '#b85b38', 15], [85, 89, 'build', '#e0e2de', 9], [89, 93, 'build', '#a8947c', 12], [93, 108, 'trees'],
    [108, 112, 'build', '#5fa6c7', 12], [112, 116, 'trees'], [116, 119, 'behind', '#8b7366', 14], [119, 122, 'build', '#d4c5b6', 10],
    [122, 130, 'wall', '#7f7d76', 5], [130, 150, 'wall', '#3d444a', 5], [150, 158, 'trees'], [158, 163, 'build', '#e3e8ea', 9], [163, 170, 'trees'],
    [196, 204, 'trees'], [204, 216, 'wall', '#777a78', 5], [216, 240, 'slope', '#8d918d', 3],
  ].map(range);
  let RIGHT = nakano ? [
    [-4340, -4316, 'wall', '#d9d6c9', 6], [-4316, -4256, 'wall', '#cfd2cc', 2], [-4120, -3930, 'wall', '#c9b47a', 2], [-3830, -3400, 'build', '#c9c2b6', 11], [-3370, -2905, 'slope', '#5f8a45', 4], [-2905, -2812, 'wall', '#55534f', 5],
    [-2812, -2560, 'behind', '#c4cacb', 20], [-2550, -2050, 'build', '#d3cec4', 12], [-2050, -1720, 'build', '#7fa3c4', 22], [-1720, -1420, 'build', '#d5d2c8', 14], [-1420, -1180, 'behind', '#c8bba8', 14], [-1180, -850, 'build', '#d8d4ca', 20],
    [-770, -560, 'wall', '#b1aea3', 4], [-560, -230, 'behind', '#c3cbd0', 30],
  ] : east ? [
    [3700, 3800, 'slope', '#546e42', 4], [3870, 4070, 'trees'], [4070, 4370, 'wall', '#8c8678', 7], [4405, 5580, 'trees'], [5684, 5800, 'wall', '#c4c1b6', 3],
    [5800, 6850, 'build', '#b8bdbf', 22], [6850, 7180, 'wall', '#aaa59a', 5], [7180, 7556, 'wall', '#aaa598', 7], [7590, 7836, 'wall', '#8f8b81', 6], [7836, 7956, 'wall', '#8f8b81', 6], [7994, 8240, 'build', '#b9c0c4', 22],
    [8240, 8790, 'build', '#d5c6b2', 24], [9050, 9330, 'build', '#d9dbd8', 26], [9330, 9470, 'trees'], [9470, 9800, 'build', '#cbbfae', 24], [9800, 10000, 'build', '#9c4a38', 16], [10000, 10270, 'wall', '#e6e4d6', 5],
  ] : [
    [0, 19, 'wall', '#8d8b84', 5], [19, 25, 'wall', '#8c867b', 7], [25, 29, 'build', '#6f7e89', 20], [29, 34, 'trees'],
    [34, 70, 'build', '#c4bfb4', 9], [70, 75, 'wall', '#8a9298', 4], [75, 82, 'slope', '#546e42', 3], [82, 92, 'viaduct', '#879aa6'],
    [92, 120, 'build', '#b8bdbf', 8], [120, 145, 'wall', '#6c7176', 5], [145, 152, 'behind', '#cfd5d8', 16], [152, 170, 'wall', '#9aa0a3', 3],
    [196, 260, 'wall', '#b8b2a5', 6],
  ].map(range);
  // 線路をまたぐ橋。[秒, 色]
  let BRIDGES = nakano ? [[-3216, '#d5d8d6'], [-2905, '#7d4b3f'], [-2590, '#e4e8e6'], [-810, '#7f8c86']] : east ? [[3806, '#a99781'], [4376, '#b9bcb8'], [4928, '#bcc2c2'], [5584, '#a77f6c'], [6320, '#c3c9ca'], [7557, '#aebcbc'], [7744, '#efede5'], [8110, '#3f8f6c'], [9408, '#c9cdcc']] : [[16, '#566270'], [121, '#9aa5ab'], [124, '#a9b2b7'], [161, '#3fa8e0'], [196, '#8d7b6c']].map(([t, c]) => [at(t), c]);
  // 屋根で覆われる所。[秒から, 秒まで, 天井の色]
  let COVERS = nakano ? [[-2905, -2812, '#33363a'], [-836, -786, '#4a4d50'], [-108, 10, '#3a3f44']] : east ? [[3806, 3868, '#4a4d50'], [4378, 4402, '#4a4d50'], [5588, 5682, '#4a4d50'], [7559, 7582, '#4a4d50'], [9399, 9417, '#4a4d50']] : [[5, 10, '#8d8b84'], [130, 141, '#3d444a'], [199, 202, '#696d70']].map(range);
  // 曲がる所。[秒から, 秒まで, 向き（右 = 1）]
  let CURVES = nakano ? [[-4400, -4320, 1], [-4180, -4080, -1], [-2660, -2300, 1], [-2300, -1500, 1], [-1420, -1240, 1], [-1160, -880, 1], [-820, -640, 1]] : east ? [[3760, 3960, 1], [4400, 4510, -1], [5640, 6100, 1], [6900, 7000, -1], [7010, 7260, 1], [7500, 7680, -1], [7900, 8060, 1], [8380, 8620, 1], [9880, 9990, 1]] : [[7, 13, 1], [27, 33, 1], [47, 52, 1], [53, 60, -1], [93, 99, 1], [144, 154, -1], [187, 196, 1], [224, 240, 1]].map(range);
  // ほかの電車。at = 自分がここまで来たら現れる、ahead = そのとき何 m 先か、v = 速さ（負は対向）、track = 1 が各駅停車側
  let TRAINS = nakano ? [
    { at: -3950, ahead: 300, v: -18, track: 0, color: '#f07c24' }, { at: -2960, ahead: 200, v: 0, track: 1, color: '#f4c419' }, { at: -1760, ahead: 300, v: -17, track: 0, color: '#f07c24' }, { at: -900, ahead: 90, v: 9, track: 1, color: '#8fc31f' },
  ] : east ? [
    { at: 4880, ahead: 300, v: -18, track: 0, color: '#f07c24' }, { at: 5400, ahead: 200, v: 0, track: 1, color: '#f4c419' }, { at: 6150, ahead: 300, v: -18, track: 0, color: '#f07c24' },
    { at: 8120, ahead: 300, v: -15, track: 0, color: '#f07c24' }, { at: 9200, ahead: 300, v: -18, track: 0, color: '#f07c24' },
  ] : [
    { at: at(12), ahead: 90, v: 7, left: true, color: '#a8a9a0' },
    { at: at(30), ahead: 40, v: 11, track: 1, color: '#8fc31f' },
    { at: at(48), ahead: 60, v: 9, track: 1, color: '#f4c419' },
    { at: at(58), ahead: 260, v: -18, track: 0, color: '#f07c24' },
    { at: at(95), ahead: 70, v: 8, track: 1, color: '#f4c419' },
    { at: at(130), ahead: 80, v: 0, track: 1, color: '#a6a9a0' },
    { at: at(139), ahead: 30, v: 15, track: 1, color: '#f4c419' },
  ];
  if (back) {
    const turn = (list) => list.map(([a, b, ...rest]) => [-b, -a, ...rest]);
    [LEFT, RIGHT] = [turn(RIGHT), turn(LEFT)];
    BRIDGES = BRIDGES.map(([s, color]) => [-s, color]);
    COVERS = turn(COVERS.filter(([a]) => a !== 3806)); // 立体交差は上を通る
    CURVES = CURVES.map(([a, b, way]) => [-b, -a, -way]);
    if (LINE.start >= -3485) { // 四ツ谷から西。こちらは始めから、進む向きの左右と - の m で書く
      LEFT = [[-3485, -3424, 'slope', '#8d918d', 5], [-3036, -2960, 'wall', '#777a78', 5], [-2960, -2510, 'viaduct', '#879aa6'], [-2290, -1880, 'trees'], [-1880, -1100, 'viaduct', '#879aa6'], [-1100, -830, 'build', '#c8ced1', 18],
        [-540, -430, 'behind', '#8fa0aa', 26], [-424, -205, 'viaduct', '#c9cfd1'], [-28, 200, 'wall', '#e4e3dc', 6]];
      RIGHT = [[-3036, -2510, 'trees'], [-2290, -2060, 'wall', '#a5a297', 6], [-2060, -1960, 'trees'], [-1960, -1890, 'build', '#d8b9a8', 16], [-1890, -1810, 'trees'], [-1810, -1580, 'wall', '#a9a7a2', 3], [-1580, -1240, 'build', '#d2d8dc', 11],
        [-1240, -830, 'build', '#d9d2c4', 16], [-560, -210, 'behind', '#5b7391', 30]];
      BRIDGES = [[-3036, '#3fa8e0'], [-2508, '#8d8b84'], [-2110, '#a9b2b7'], [-2010, '#9aa5ab'], [-205, '#d3d8d9']];
      COVERS = [[-2508, -2310, '#3d444a'], [-205, -28, '#2c2e31']];
      CURVES = [[-3480, -3420, 1], [-2800, -2600, 1], [-1650, -1560, -1], [-1160, -860, 1], [-460, -340, -1], [-300, -180, 1], [-140, 60, -1]];
    }
    TRAINS = LINE.trains.filter(([, on]) => on === 'e').map(([, , at, from]) => ({ at, ahead: Math.max(60, from - at), v: -14, track: 0, color: '#f4c419' }));
  }
  let W = 0;
  let H = 0;
  let pos = 0;
  let bends = [];
  let started = [];

  const rand = (n) => { const v = Math.sin(n * 91.7) * 43758.5; return v - Math.floor(v); };
  const curveAt = (s) => { const c = CURVES.find(([a, b]) => s >= a && s < b); return c ? c[2] * 0.012 : 0; };
  /** 右隣の線路の位置。新宿と四ツ谷は、間に島式ホームが入る */
  const rx = (s) => 4.2 + (back ? 0 : 5.3) * Math.max(0, Math.min(1, nakano ? (s + 330) / 80 : east ? Math.max((3750 - s) / 80, Math.min((s - 7560) / 60, (7910 - s) / 60), Math.min((s - 8730) / 50, (9090 - s) / 50)) : Math.max((230 - s) / 80, (s - 3425) / 30)));
  const shade = (hex, k) => '#' + [1, 3, 5].map((i) => Math.max(0, Math.min(255, Math.round(parseInt(hex.slice(i, i + 2), 16) * k))).toString(16).padStart(2, '0')).join('');

  /** 4 本目の線路（各駅停車の反対向き）。各駅停車の駅では島式ホームを挟んで外へ */
  const rx4 = (s) => (back ? rx(s) : rx(s) + 8.4 * Math.max(0, Math.min(1, (FOUR - s) / 60)) + (east ? 0 : 4) * Math.max(0, ...LINE.passing.map(([, p]) => Math.min(1, (150 - Math.abs(s - p)) / 45))));
  // ---- 遠いものほど空の色に寄せる ----
  const cache = new Map();
  const fog = (hex, z) => {
    const k = Math.round(Math.max(0, Math.min(1, (z - 60) / 420)) * 12);
    if (!k) return hex;
    const key = hex + k;
    if (!cache.has(key)) {
      const c = [1, 3, 5].map((i, n) => { const v = parseInt(hex.slice(i, i + 2), 16); return Math.round(v + (SKY[n] - v) * k / 16); });
      cache.set(key, `rgb(${c.join(',')})`);
    }
    return cache.get(key);
  };

  // ---- 投影と基本の形 ----
  const bendAt = (z) => {
    const i = Math.max(0, z) / SEG;
    const k = Math.min(bends.length - 2, Math.floor(i));
    return bends[k] + (bends[k + 1] - bends[k]) * Math.min(1, i - k);
  };
  const P = (x, y, z) => {
    const d = Math.max(1.5, z);
    const f = focal();
    return [W / 2 + f * (x + bendAt(z)) / d, H * 0.42 + f * (EYE - y) / d];
  };
  const focal = () => Math.min(W, H * 1.5) * 0.85; // 横長の大画面で寄りすぎないように
  const px = (m, z) => focal() * m / Math.max(1.5, z);
  const poly = (color, pts) => {
    g.fillStyle = color;
    g.beginPath();
    pts.forEach((p, i) => (i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])));
    g.closePath();
    g.fill();
  };
  const span = (z1, z2) => {
    const out = [];
    const end = Math.min(z2, FAR);
    for (let z = Math.max(1.5, z1); ; z = Math.min(z + SEG, end)) {
      out.push(z);
      if (z >= end) return out;
    }
  };
  const visible = (z1, z2) => z2 > 1.5 && z1 < FAR;
  const val = (x, z) => (typeof x === 'function' ? x(z) : x);
  /** 地面と平行な帯（x1〜x2、高さ y） */
  const strip = (color, x1, x2, y, z1, z2) => {
    if (!visible(z1, z2)) return;
    const zs = span(z1, z2);
    poly(color, [...zs.map((z) => P(val(x1, z), y, z)), ...zs.reverse().map((z) => P(val(x2, z), y, z))]);
  };
  /** 線路に沿って立つ面（高さ y1〜y2） */
  const wall = (color, x, y1, y2, z1, z2) => {
    if (!visible(z1, z2)) return;
    const zs = span(z1, z2);
    poly(color, [...zs.map((z) => P(val(x, z), y1, z)), ...zs.reverse().map((z) => P(val(x, z), y2, z))]);
  };
  /** 正面を向いた四角（中心 x、下端 y） */
  const box = (color, x, y, z, w, h) => poly(color, [P(x - w / 2, y, z), P(x + w / 2, y, z), P(x + w / 2, y + h, z), P(x - w / 2, y + h, z)]);
  const line = (color, width, a, b) => {
    g.strokeStyle = color;
    g.lineWidth = width;
    g.beginPath();
    g.moveTo(...a);
    g.lineTo(...b);
    g.stroke();
  };
  const circle = (color, x, y, r) => {
    g.fillStyle = color;
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fill();
  };
  const textAt = (text, x, y, z, size, color) => {
    const s = px(size, z);
    if (s < 5) return;
    g.fillStyle = color;
    g.font = `900 ${s}px sans-serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(text, ...P(x, y, z));
  };

  // ---- 沿線の物 ----
  function tree(x, z, seed, y = 0) {
    const size = 0.8 + rand(seed) * 0.7;
    box(fog('#6b4f36', z), x, y, z, 0.35 * size, 2 * size);
    const dark = fog(['#2f6b3c', '#3b7a3a', '#4a7f35'][Math.floor(rand(seed + 1) * 3)], z);
    const light = fog('#5c9a4a', z);
    [[0, 3.2, 1.7, dark], [-0.9, 2.5, 1.2, dark], [0.9, 2.6, 1.2, dark], [-0.4, 3.7, 0.9, light]].forEach(([dx, dy, r, c]) => {
      const [sx, sy] = P(x + dx * size, y + dy * size, z);
      circle(c, sx, sy, px(r * size, z));
    });
  }

  /** ビル。side = 線路から見て左（-1）か右（1）、inner = 線路側の面の x */
  function building(side, inner, z, seed, color, h) {
    const w = 6 + rand(seed + 1) * 4;
    const d = 9 + rand(seed + 2) * 3;
    const x = inner + side * w / 2;
    const flank = shade(color, 0.82);
    wall(fog(flank, z), inner, 0, h, z, z + d);
    box(fog(color, z), x, 0, z, w, h);
    if (px(1, z) > 2.5) {
      const win = fog(shade(color, 0.55), z);
      const cols = Math.max(2, Math.floor(w / 1.9));
      for (let y = 0.9; y + 1.4 < h; y += 3) {
        for (let c = 0; c < cols; c++) box(win, x - w / 2 + (c + 0.5) * w / cols, y, z, w / cols * 0.62, 1.4);
        for (let m = 1; m + 1.3 < d; m += 2.6) wall(win, inner, y, y + 1.4, z + m, z + m + 1.3);
      }
    }
    box(fog(shade(color, 0.7), z), x, h, z, w + 0.2, 0.35);
    if (rand(seed + 6) < 0.4) box(fog('#a9aeb4', z), x + side * w * 0.2, h + 0.35, z, 1.8, 1.4); // 屋上の水そう
  }

  function pole(z) {
    const steel = fog('#6f767e', z);
    box(steel, -3.3, 0, z, 0.22, 6.8);
    const r = rx(pos + z);
    const right = rx4(pos + z) + 2.5;
    box(steel, right, 0, z, 0.22, 6.8);
    box(steel, (right - 3.3) / 2, 6.3, z, right + 3.3, 0.16);
    box(steel, (right - 3.3) / 2, 6.75, z, right + 3.3, 0.08);
    (pos + z < FOUR ? [0, r, r + 4.2, rx4(pos + z)] : [0, r]).forEach((x) => box(steel, x, 5.3, z, 0.08, 1));
  }

  function signal(z) {
    box(fog('#555b62', z), -2.6, 0, z, 0.14, 3.2);
    box('#17181c', -2.6, 3.2, z, 0.5, 1.3);
    const [sx, sy] = P(-2.6, 3.5, z);
    circle('#3ddc84', sx, sy, px(0.16, z));
  }

  function sign(x, z, text, ring) {
    box('#666a70', x, 0, z, 0.1, 2.2);
    const [sx, sy] = P(x, 2.7, z);
    const r = px(0.6, z);
    circle(ring, sx, sy, r * 1.15);
    circle('#fff', sx, sy, r * 0.85);
    textAt(text, x, 2.7, z, 0.6, '#14131a');
  }

  /** 駅。edge = 線路側の端の x、back = 奥の端、island = 島式（奥の壁がない） */
  function station(name, from, to, edge, back, island) {
    const z1 = from - pos;
    const z2 = to - pos;
    if (!visible(z1, z2)) return;
    const side = Math.sign(back - edge);
    wall('#77736d', edge, 0, 1, z1, z2);
    strip('#d3cfc6', edge, back, 1, z1, z2);
    strip('#f2c230', edge + side * 0.6, edge + side * 0.85, 1.01, z1, z2);
    if (island) wall('#77736d', back, 0, 1, z1, z2);
    else wall('#b9c2c9', back, 1, 2.4, z1, z2);
    const roof = [Math.max(z1, from - pos + 15), Math.min(z2, to - pos - 15)];
    strip('#59677a', edge + side * 0.9, back - (island ? side * 0.9 : 0), 4.1, ...roof);
    wall('#46556b', edge + side * 0.9, 3.8, 4.15, ...roof);
    for (let s = to - 18; s > from + 15; s -= 12) {
      const z = s - pos;
      if (z <= 2 || z >= FAR) continue;
      box(fog('#5b6470', z), edge + side * 3, 1, z, 0.22, 3.1);
      if (rand(s) < 0.6) { // ホームで待つ人
        const x = edge + side * (1.4 + rand(s + 1) * 1.4);
        const at = z - 3 - rand(s + 2) * 4;
        if (at <= 2) continue;
        box(fog(['#2f3b52', '#7a3b3b', '#3d5a46', '#4a4a52'][Math.floor(rand(s + 3) * 4)], at), x, 1, at, 0.45, 1.3);
        const [sx, sy] = P(x, 2.5, at);
        circle(fog('#e8c09a', at), sx, sy, px(0.2, at));
      }
    }
    for (let s = to - 30; s > from + 15; s -= 36) { // 屋根からつった駅名標。線路と平行なので、板の面だけ
      const z = s - pos;
      const x = edge + side * 2.4;
      wall('#2b2c2e', x, 3.44, 4.17, z - 0.06, z + 2.76);
      wall('#f8f9f6', x, 3.5, 4.11, z, z + 2.7);
      wall('#008c45', x, 3.66, 3.8, z, z + 2.7);
      wall(back ? '#ffd400' : '#f15a22', x, 3.66, 3.8, z + 1.28, z + 1.42);
    }
  }

  function car(color, x, z1, z2, front) {
    const side = x - 1.45 * Math.sign(x);
    wall(fog('#c9ced4', z1), side, 0.7, 3.9, z1, z2);
    wall(fog(color, z1), side, 1.45, 1.85, z1, z2);
    wall(fog(color, z1), side, 3.45, 3.65, z1, z2);
    for (let z = z1 + 1.2; z + 2.4 < z2; z += 3.6) wall(fog('#2b3947', z1), side, 2.1, 3.15, z, z + 2.4);
    wall('#2a2c31', side, 0.25, 0.7, z1 + 1, z2 - 1);
    if (z1 <= 2) return;
    box(fog('#d5d9de', z1), x, 0.7, z1, 2.9, 3.2);
    if (front) {
      box(fog('#1f2833', z1), x, 2.2, z1, 2.5, 1.35);
      box(fog(color, z1), x, 1.5, z1, 2.9, 0.4);
      [-0.95, 0.95].forEach((dx) => { const [sx, sy] = P(x + dx, 1.15, z1); circle('#fff6cf', sx, sy, px(0.17, z1)); });
    } else {
      box(fog('#4a5058', z1), x, 0.9, z1, 1.2, 2.6);
    }
  }

  // ---- 目印 ----
  function tower(z) { // 代々木の先に見える、時計のある高いビル
    const x = -18;
    const steps = [[0, 26, 62], [62, 20, 16], [78, 14, 12], [90, 9, 10], [100, 4, 8]];
    steps.forEach(([y, w, h]) => box(fog('#aeb6bd', z * 0.6), x, y, z, w, h));
    box(fog('#8d8378', z * 0.6), x, 108, z, 0.8, 18);
    for (let y = 6; y < 58; y += 5) box(fog('#76889a', z * 0.6), x, y, z, 22, 2);
    const [sx, sy] = P(x, 70, z);
    circle(fog('#f4f1e8', z * 0.6), sx, sy, px(4.5, z));
  }

  function glassTower(z) { // 信濃町の覆いの上に見える、ガラスのビル
    box(fog('#9eb3bf', z), 4, 0, z, 22, 34);
    for (let y = 3; y < 33; y += 3) box(fog('#c4d6df', z), 4, y, z, 20, 0.5);
  }

  function bridge(color, z) {
    const r = rx4(pos + z) + 3;
    box(fog(shade(color, 0.7), z), -4.2, 0, z, 0.8, 6);
    box(fog(shade(color, 0.7), z), r, 0, z, 0.8, 6);
    box(fog(color, z), (r - 16) / 2, 6, z, r + 24, 1.4);
    box(fog(shade(color, 1.15), z), (r - 16) / 2, 7.4, z, r + 24, 0.25);
  }

  // ---- 地面と線路 ----
  function track(x, to, near) {
    const off = (d) => (z) => val(x, z) + d;
    strip('#958c80', off(-1.95), off(1.95), 0, 0, to);
    strip('#a9a095', off(-1.45), off(1.45), 0.005, 0, to);
    for (let s = Math.floor(pos / 0.9) * 0.9; s < pos + Math.min(near, to); s += 0.9) {
      const z = s - pos;
      if (z > 1.5) strip('#5d4a3a', off(-1.3), off(1.3), 0.02, z, z + 0.3);
    }
    [-0.62, 0.55].forEach((dx) => {
      wall('#77706a', off(dx), 0, 0.12, 0, to);
      strip('#dfe4ea', off(dx), off(dx + 0.07), 0.12, 0, to);
    });
  }

  function wires(to) {
    [[() => 0, to], [rx, to], [(s) => rx(s) + 4.2, FOUR - pos], [rx4, FOUR - pos]].forEach(([x, end]) => {
      if (end < 4) return;
      const zs = span(3, Math.min(to, end));
      g.strokeStyle = 'rgba(45,48,55,.55)';
      g.lineWidth = 1;
      g.beginPath();
      zs.forEach((z, i) => g[i ? 'lineTo' : 'moveTo'](...P(x(pos + z), 5.3, z)));
      g.stroke();
    });
  }

  // ---- 空と遠景 ----
  function sky(horizon) {
    const fill = g.createLinearGradient(0, 0, 0, horizon);
    fill.addColorStop(0, '#4c95dd');
    fill.addColorStop(1, `rgb(${SKY.join(',')})`);
    g.fillStyle = fill;
    g.fillRect(0, 0, W, horizon + 1);
    let turn = 0; // 向きが変わった分だけ遠景を流す
    for (let s = Math.min(0, LINE.start); s < pos; s += 10) turn += curveAt(s) * 10;
    const wrap = (v) => ((v % (W * 1.5)) + W * 1.5) % (W * 1.5) - W * 0.25;
    g.fillStyle = 'rgba(255,255,255,.85)';
    for (let i = 0; i < 5; i++) {
      const x = wrap(rand(i + 40) * W * 1.5 - turn * W * 0.05);
      const y = H * (0.05 + rand(i + 50) * 0.17);
      const r = W * (0.02 + rand(i + 60) * 0.025);
      g.beginPath();
      [[0, 0, 1], [1.1, 0.2, 0.75], [-1.1, 0.25, 0.7], [0.4, -0.45, 0.8]].forEach(([dx, dy, k]) => {
        g.moveTo(x + dx * r + r * k, y + dy * r);
        g.arc(x + dx * r, y + dy * r, r * k, 0, Math.PI * 2);
      });
      g.fill();
    }
    const near = Math.max(0, 1 - Math.abs(pos) / 1400); // 新宿の高層ビル群は、離れると低くなる
    [['#adc4d8', 0.07, 0.06, 34, 1], ['#8fa9bf', 0.13, 0.045, 26, 2]].forEach(([color, drift, size, n, layer]) => {
      for (let i = 0; i < n; i++) {
        const k = i + layer * 100;
        const tower = layer === 1 && i % 7 < 3;
        const x = wrap(i * W * 1.5 / n - turn * W * drift);
        const h = H * (0.015 + rand(k) * size + (tower ? near * (0.1 + rand(k + 1) * 0.13) : 0));
        const w = W * (tower ? 0.038 : 0.03 + rand(k + 2) * 0.03);
        g.fillStyle = color;
        g.fillRect(x, horizon - h, w, h);
        g.fillStyle = 'rgba(255,255,255,.28)';
        for (let y = horizon - h + 3; y < horizon - 3; y += 5) g.fillRect(x + 1, y, w - 2, 1);
      }
    });
  }

  // ---- 1コマ ----
  const zoneAt = (list, s) => list.find(([a, b]) => s >= a && s < b);

  /** 線路の脇を 12m ずつ置く */
  function scenery(things) {
    const add = (z, fn) => { if (z > 2 && z < FAR) things.push([z, fn]); };
    for (let k = Math.max(LINE.start < 0 ? -Infinity : 0, Math.floor((pos - 12) / 12)); k * 12 < pos + FAR; k++) {
      const s = k * 12;
      const z = s - pos;
      const end = z + 12.2;
      [[LEFT, -1], [RIGHT, 1]].forEach(([list, side]) => {
        const zone = zoneAt(list, s);
        if (!zone) return;
        const [, , kind, color, h] = zone;
        // 線路側の端。右は各駅停車の線路の外（代々木〜信濃町の駅はホームの分も空ける）
        const platform = side > 0 && !east && LINE.passing.some(([, p]) => Math.abs(s - p) < 110);
        const x = side < 0 ? (s < 240 || s > 3420 ? -8.5 : -10) : rx4(s) + (platform ? 2 : 4);
        const seed = k * 14 + (side < 0 ? 1 : 2);
        const solid = (dist, hex, y1, y2) => {
          if (end > 2) things.push([Math.max(2, end), () => wall(fog(hex, z), x + side * dist, y1, y2, z, end)]);
        };
        if (kind === 'wall' || kind === 'slope') {
          solid(0, k % 2 ? color : shade(color, 0.93), 0, h);
          solid(0, shade(color, 1.2), h, h + 0.3);
          if (kind === 'slope' || color === '#7f7d76') add(z, () => tree(x + side * 1.5, z, seed, h));
        } else if (kind === 'viaduct') {
          solid(1, color, 4, 8);
          solid(1, shade(color, 0.75), 3.4, 4);
          add(z, () => box(fog('#777d84', z), x + side * 1.6, 0, z, 0.9, 3.4));
        } else if (kind === 'trees') {
          add(z, () => tree(x + side * (1 + rand(seed) * 2), z, seed));
          add(z + 6, () => tree(x + side * (4 + rand(seed + 3) * 5), z + 6, seed + 3));
        } else {
          const far = kind === 'behind' ? 6 : rand(seed) * 1.5;
          if (kind === 'behind') add(z, () => tree(x + side, z, seed));
          add(z + 0.1, () => building(side, x + side * far, z, seed, rand(seed + 7) < 0.7 ? color : shade(color, 1.1), h * (0.75 + rand(seed + 8) * 0.4)));
        }
      });
      if (s % 48 === 0) add(z, () => pole(z));
      if (k && s % 516 === 0) add(z - 6, () => signal(z - 6));
      // 覆い
      const cover = zoneAt(COVERS, s);
      if (cover && end > 2) {
        things.push([Math.max(2, z), () => {
          strip(cover[2], -7, (d) => rx4(pos + d) + 3, 6, z, end);
          if (z > 2) {
            box(fog(shade(cover[2], 0.8), z), -5.5, 0, z, 0.6, 6);
            box(fog(shade(cover[2], 0.8), z), (rx(s) + 1) / 2, 5.6, z, rx(s) + 15, 0.4);
          }
        }]);
      }
    }
  }

  function trains(things, t) {
    TRAINS.forEach((tr, i) => {
      if (!started[i] && pos >= tr.at && pos < tr.at + 60) started[i] = { t, s: pos + tr.ahead };
      if (!started[i]) return;
      const head = started[i].s + tr.v * (t - started[i].t); // 先頭の位置
      for (let c = 0; c < 8; c++) {
        const tail = tr.v < 0; // 対向は先頭が手前、同じ向きは手前が後ろ
        const a = (tail ? head + c * 20 : head - (c + 1) * 20) - pos;
        const x = tr.left ? -4.4 : rx(pos + Math.max(0, a)) + tr.track * 4.2;
        if (a + 19.4 > 2 && a < FAR) things.push([Math.max(2, a), () => car(tr.color, x, a, a + 19.4, tail && c === 0)]);
      }
    });
  }

  function tunnel(out) {
    g.fillStyle = '#111315';
    g.fillRect(0, 0, W, H);
    const to = Math.min(FAR, out);
    if (out < FAR) box('#d4ecfb', 0, 0, out, 5.2, 5.8);
    strip('#202227', -2.6, 2.6, 0, 0, to);
    track(0, to, 60);
    wall('#1d1f24', -2.6, 0, 5.8, 1.5, to);
    wall('#191b1f', 2.6, 0, 5.8, 1.5, to);
    wall('#34373f', -2.6, 1.1, 1.3, 1.5, to);
    for (let s = Math.ceil((pos + 3) / 14) * 14; s < pos + to; s += 14) {
      const z = s - pos;
      box('#2c2e35', -2.5, 0, z, 0.25, 5.8);
      box('#2c2e35', 2.5, 0, z, 0.25, 5.8);
      box('#2c2e35', 0, 5.6, z, 5.3, 0.3);
      wall('#ffe9a8', -2.55, 3, 3.3, z, z + 1);
    }
    const green = out - 60; // 出口の手前の信号
    if (green > 3 && green < FAR) signal(green);
  }

  function draw(now, t) {
    if (now < pos) started = [];
    pos = now;
    bends = [0];
    for (let i = 1, x = 0, dx = 0; i <= FAR / SEG + 1; i++) {
      dx = dx * 0.93 + curveAt(pos + i * SEG);
      x += dx * SEG;
      bends.push(x);
    }
    if (pos >= TUNNEL_IN && pos < TUNNEL_OUT) {
      tunnel(TUNNEL_OUT - pos);
      wires(Math.min(FAR, TUNNEL_OUT - pos));
      cab();
      return;
    }
    const horizon = H * 0.42;
    const hidden = pos < TUNNEL_IN ? TUNNEL_IN - pos : Infinity; // 入口の向こうは描かない
    sky(horizon);
    const ground = (zoneAt(LEFT, pos + 80) || [])[2] === 'trees' ? '#8a9a72' : '#a8a497';
    g.fillStyle = fog(ground, 200);
    g.fillRect(0, horizon, W, H - horizon);
    strip(ground, -60, 60, -0.02, 0, FAR);
    // 目印は遠くからでも見える
    if (west) [[at(127), glassTower, 450], [at(62), tower, 750]].forEach(([s, fn, reach]) => { const z = s - pos; if (z > 8 && z < reach && z < hidden) fn(z); });
    if (pos < FOUR - 4) {
      track((z) => rx4(pos + z), Math.min(FAR, FOUR - pos), 35);
      track((z) => rx(pos + z) + 4.2, Math.min(FAR, FOUR - pos), 45);
    }
    track((z) => rx(pos + z), FAR, 55);
    track(0, FAR, 70);

    const things = [];
    scenery(things);
    trains(things, t);
    const add = (s, fn) => { const z = s - pos; if (z > 2 && z < FAR) things.push([z, () => fn(z)]); };
    LINE.limits.slice(1).forEach(([from, limit, size], i) => { if (size !== null) add(from, (z) => sign(-2.7, z, limit === 100 ? '' : String(limit), limit <= LINE.limits[i][1] ? '#d90f0f' : '#2563eb')); });
    [600, 400, 200, 100].forEach((m) => add(LINE.stop - m, (z) => sign(-2.7, z, String(m), '#f39a3d')));
    if (west) add(TUNNEL_IN, (z) => { // 御所トンネルの入口。4つ並ぶ坑口の、左から2番目に入る
      box(fog('#8f8a80', z), 2.7, 0, z, 90, 9);
      [-5.4, 0, 5.4, 10.8].forEach((x) => box('#15161a', x, 0, z, 4.4, 5.6));
      box('#6f6a62', 2.7, 5.6, z, 22, 0.5);
      for (let i = -34; i <= 46; i += 4) tree(i, z + 0.5, i + 90, 8.4);
    });
    else if (LINE.tunnel) add(TUNNEL_IN, (z) => { // 四角い坑口
      box(fog('#a7a296', z), 0, 0, z, 26, 7);
      box('#15161a', 0, 0, z, 5.2, 5.8);
    });
    // 停止位置の目印。ぴったり止まると、運転席の少し先に見える
    add(LINE.stop + 5, (z) => {
      strip('#fff', -0.62, 0.62, 0.14, z, z + 0.3);
      box('#444', -2, 0, z, 0.1, 0.5);
      const diamond = (color, r) => poly(color, [P(-2, 0.75 + r, z), P(-2 + r, 0.75, z), P(-2, 0.75 - r, z), P(-2 - r, 0.75, z)]);
      diamond('#ff8c1a', 0.45);
      diamond('#f7f6f0', 0.28);
    });
    BRIDGES.forEach(([s, color]) => add(s, (z) => bridge(color, z)));
    // 駅。新宿は左右、途中の3駅は各駅停車の右、四ツ谷は右の島式
    const platforms = back ? [
      ...[[LINE.from, LINE.start], [LINE.to, LINE.stop]].map(([name, s]) => (['秋葉原', '御茶ノ水', '水道橋', '千駄ケ谷', '代々木'].includes(name) ? [name, s - 210, s + 10, () => -2, () => -6.5, false] : [name, s - 210, s + 10, () => 2, () => 7.5, true])),
    ] : [
      ...(nakano ? [] : east ? [[LINE.from, LINE.start - 200, LINE.start + 14, () => 2, () => rx(LINE.start) - 2, true]] : [[LINE.from, -20, 150, () => 2, () => rx(0) - 2, true], [LINE.from, -20, 130, () => -6, () => -10.5, false]]),
      LINE.to === '東京' ? [LINE.to, LINE.stop - 250, LINE.stop + 14, () => -2, () => -9.5, true] // 1 番線のホームは左
        : [LINE.to, LINE.stop - 250, LINE.stop + 14, () => 2, () => rx(LINE.stop) - 2, true],
      ...LINE.passing.map(([name, s]) => (east ? [name, s - 100, s + 100, () => -6, () => -10.5, false] : [name, s - 100, s + 100, () => rx(s) + 5.9, () => rx(s) + 10.75, true])),
    ];
    platforms.forEach(([name, from, to, edge, back, island]) => {
      if (to > pos) things.push([Math.max(2.1, from - pos), () => station(name, from, to, edge(), back(), island)]);
    });
    things.sort((a, b) => b[0] - a[0]);
    things.forEach(([z, fn]) => { if (z <= hidden) fn(); });
    wires(Math.min(FAR, hidden));
    cab();
  }

  function cab() {
    // 運転台
    poly('#232630', [[0, H], [0, H * 0.9], [W * 0.3, H * 0.86], [W * 0.7, H * 0.86], [W, H * 0.9], [W, H]]);
    line('#41465a', 2, [W * 0.3, H * 0.86], [W * 0.7, H * 0.86]);
    g.fillStyle = '#232630';
    g.fillRect(0, 0, W * 0.015, H);
    g.fillRect(W * 0.985, 0, W * 0.015, H);
  }

  return { size: (w, h) => { W = w; H = h; }, draw };
};
