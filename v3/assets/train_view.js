/* =====================================================================
 *  assets/train_view.js — 電車の運転ゲームの眺め（train.php。動きは train.js）
 * =====================================================================
 *  trainView(g, LINE) で作る。size(W, H) のあと draw(pos, t) で 1 コマ描く。
 *  座標は x = 自分の線路の中心から右へ m、y = 線路の面からの高さ m、z = 前へ m。
 *  右隣は対向の線路（x = RAPID）、その外が各駅停車の線路（x = LOCAL）。
 *  建物や目印の形と位置は、実際の景色を簡単にしたもの。
 * ===================================================================== */
const trainView = (g, LINE) => {
  'use strict';
  const EYE = 2.6;
  const FAR = 360;
  const SEG = 6;
  const RAPID = 4.2;
  const LOCAL = 8.4;
  const SKY = [200, 226, 244];
  const [TUNNEL_IN, TUNNEL_OUT] = LINE.tunnel;
  const [[, YOYOGI], [, SENDAGAYA], [, SHINANOMACHI]] = LINE.passing;
  // 出会う電車。at = 自分がここまで来たら現れる、ahead = そのとき何 m 先か、v = 速さ（負は対向）
  const TRAINS = [
    { at: 330, ahead: 300, v: -19, x: RAPID, color: '#f07c24' },
    { at: 900, ahead: -30, v: 24, x: LOCAL, color: '#f4c419' },
    { at: 1950, ahead: 330, v: -20, x: RAPID, color: '#f07c24' },
    { at: 2500, ahead: 340, v: -17, x: LOCAL, color: '#f4c419' },
  ];
  let W = 0;
  let H = 0;
  let pos = 0;
  let bends = [];
  let started = [];

  const rand = (n) => { const v = Math.sin(n * 91.7) * 43758.5; return v - Math.floor(v); };
  const curveAt = (s) => (s > 250 && s < 420 ? 0.012 : s > 1100 && s < 1350 ? -0.014 : s > 2450 && s < 2750 ? 0.016 : 0);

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
    const f = W * 0.85;
    return [W / 2 + f * (x + bendAt(z)) / d, H * 0.42 + f * (EYE - y) / d];
  };
  const px = (m, z) => W * 0.85 * m / Math.max(1.5, z);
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
  /** 地面と平行な帯（x1〜x2、高さ y） */
  const strip = (color, x1, x2, y, z1, z2) => {
    if (!visible(z1, z2)) return;
    const zs = span(z1, z2);
    poly(color, [...zs.map((z) => P(x1, y, z)), ...zs.reverse().map((z) => P(x2, y, z))]);
  };
  /** 線路に沿って立つ面（高さ y1〜y2） */
  const wall = (color, x, y1, y2, z1, z2) => {
    if (!visible(z1, z2)) return;
    const zs = span(z1, z2);
    poly(color, [...zs.map((z) => P(x, y1, z)), ...zs.reverse().map((z) => P(x, y2, z))]);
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

  /** ビルや家。side = 線路から見て左（-1）か右（1）、inner = 線路側の面の x */
  function building(side, inner, z, seed, tall) {
    const w = 5 + rand(seed + 1) * 5;
    const d = 6 + rand(seed + 2) * 5;
    const h = 4 + rand(seed + 3) * tall;
    const x = inner + side * w / 2;
    const house = h < 7.5 && rand(seed + 4) < 0.6;
    const [front, flank, glass] = [
      ['#e9ddc6', '#c9bda6', '#5b748c'], ['#dbe4ea', '#b4c0c9', '#4d6a86'], ['#d9b6a2', '#b79380', '#4f5f70'],
      ['#cdd6c4', '#aab49f', '#55707a'], ['#f2f0ea', '#cfccc3', '#6585a3'], ['#a7775f', '#86604c', '#d5dde4'],
    ][Math.floor(rand(seed + 5) * 6)];
    wall(fog(flank, z), inner, 0, h, z, z + d);
    box(fog(front, z), x, 0, z, w, h);
    const floors = Math.max(1, Math.floor(h / 3));
    if (px(1, z) > 2.5) {
      const win = fog(glass, z);
      const cols = Math.max(2, Math.floor(w / 1.9));
      for (let f = 0; f < floors; f++) {
        const y = 0.9 + f * 3;
        for (let c = 0; c < cols; c++) box(win, x - w / 2 + (c + 0.5) * w / cols, y, z, w / cols * 0.62, 1.4);
        for (let m = 1; m + 1.3 < d; m += 2.6) wall(win, inner, y, y + 1.4, z + m, z + m + 1.3);
        if (!house && h > 9 && seed % 3 === 0) box(fog('#9aa0a6', z), x, y - 0.35, z, w, 0.45); // ベランダ
      }
    }
    if (house) {
      poly(fog(['#7a4a44', '#4a5568', '#6b5b4a'][seed % 3], z), [P(inner - side * 0.3, h, z), P(x + side * (w / 2 + 0.3), h, z), P(x, h + 2, z)]);
    } else {
      box(fog('#8b9096', z), x, h, z, w + 0.2, 0.35);
      if (rand(seed + 6) < 0.5) box(fog('#a9aeb4', z), x + side * w * 0.2, h + 0.35, z, 1.8, 1.4); // 屋上の水そう
    }
  }

  function pole(z) {
    const steel = fog('#6f767e', z);
    box(steel, -3.3, 0, z, 0.22, 6.8);
    box(steel, 10.9, 0, z, 0.22, 6.8);
    box(steel, 3.8, 6.3, z, 14.4, 0.16);
    box(steel, 3.8, 6.75, z, 14.4, 0.08);
    [0, RAPID, LOCAL].forEach((x) => box(steel, x, 5.3, z, 0.08, 1));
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

  /** 駅。side = -1 は左のホーム、1 は右（各駅停車の線路の外） */
  function station(name, from, to, side) {
    const z1 = from - pos;
    const z2 = to - pos;
    if (!visible(z1, z2)) return;
    const edge = side < 0 ? -2 : LOCAL + 2;
    const back = edge + side * 4.6;
    wall('#77736d', edge, 0, 1, z1, z2);
    strip('#d3cfc6', edge, back, 1, z1, z2);
    strip('#f2c230', edge + side * 0.6, edge + side * 0.85, 1.01, z1, z2);
    wall('#b9c2c9', back, 1, 2.4, z1, z2);
    const roof = [Math.max(z1, from - pos + 15), Math.min(z2, to - pos - 15)];
    strip('#59677a', edge + side * 0.9, back, 4.1, ...roof);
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
    const zs = from + (to - from) * 0.7 - pos;
    if (zs > 3 && zs < FAR) {
      const x = edge + side * 2;
      box('#fff', x, 2, zs, 3, 1.1);
      box('#f07c24', x, 2, zs, 3, 0.2);
      textAt(name, x, 2.65, zs, 0.62, '#14131a');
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

  // ---- 目印（新宿 → 四ツ谷） ----
  function docomoTower(z) { // 代々木の時計台のビル
    const x = -40;
    const steps = [[0, 26, 62], [62, 20, 16], [78, 14, 12], [90, 9, 10], [100, 4, 8]];
    steps.forEach(([y, w, h]) => box(fog('#c8b9a6', z * 0.6), x, y, z, w, h));
    box(fog('#8d8378', z * 0.6), x, 108, z, 0.8, 18);
    for (let y = 6; y < 58; y += 5) box(fog('#76889a', z * 0.6), x, y, z, 22, 2);
    const [sx, sy] = P(x, 70, z);
    circle(fog('#f4f1e8', z * 0.6), sx, sy, px(4.5, z));
  }

  function gym(z) { // 千駄ヶ谷の体育館
    const [sx, sy] = P(46, 4, z);
    box(fog('#c9ccd0', z), 46, 0, z, 34, 4);
    [['#aeb8c2', 18, 9], ['#d3dbe2', 11, 6.5], ['#eef2f5', 4, 4]].forEach(([c, rx, ry]) => {
      g.fillStyle = fog(c, z);
      g.beginPath();
      g.ellipse(sx, sy, px(rx, z), px(ry, z), 0, Math.PI, Math.PI * 2);
      g.fill();
    });
  }

  function stadium(z) { // 軒が重なる大きな競技場
    const x = 54;
    box(fog('#b9b6ae', z), x, 0, z, 56, 7);
    [7, 11, 15].forEach((y, i) => {
      box(fog('#e6e4de', z), x, y, z, 58 - i * 3, 0.9);
      box(fog('#9c7a56', z), x, y + 0.9, z, 54 - i * 3, 3.1);
    });
    box(fog('#eef0f2', z), x, 19, z, 50, 1.6);
    for (let i = -24; i <= 24; i += 6) box(fog('#8a8780', z), x + i, 0, z, 0.9, 19);
  }

  function hospital(z) { // 信濃町の病院
    [[-30, 20, 34], [-46, 14, 25]].forEach(([x, w, h]) => {
      box(fog('#f1efe9', z), x, 0, z, w, h);
      for (let y = 2; y < h - 2; y += 3.4) box(fog('#7e9ab3', z), x, y, z, w - 2, 1.5);
    });
  }

  function church(z) { // 四ツ谷の教会の鐘楼
    box(fog('#ece5d8', z), 30, 0, z, 16, 13);
    box(fog('#f3eee4', z), 23, 0, z, 4.5, 30);
    box(fog('#6d7f8f', z), 23, 24, z, 2.2, 3.4);
    poly(fog('#7b6a5c', z), [P(20.4, 30, z), P(25.6, 30, z), P(23, 35, z)]);
    box(fog('#5a4c42', z), 23, 34.6, z, 0.4, 3);
    box(fog('#5a4c42', z), 23, 36.2, z, 1.8, 0.4);
  }

  // ---- 地面と線路 ----
  function track(x, to, near) {
    strip('#958c80', x - 1.95, x + 1.95, 0, 0, to);
    strip('#a9a095', x - 1.45, x + 1.45, 0.005, 0, to);
    for (let s = Math.floor(pos / 0.9) * 0.9; s < pos + Math.min(near, to); s += 0.9) {
      const z = s - pos;
      if (z > 1.5) strip('#5d4a3a', x - 1.3, x + 1.3, 0.02, z, z + 0.3);
    }
    [-0.62, 0.55].forEach((dx) => {
      wall('#77706a', x + dx + (x + dx < 0 ? 0.07 : 0), 0, 0.12, 0, to);
      strip('#dfe4ea', x + dx, x + dx + 0.07, 0.12, 0, to);
    });
  }

  function wires(to) {
    [0, RAPID, LOCAL].forEach((x) => {
      const zs = span(3, to);
      g.strokeStyle = 'rgba(45,48,55,.55)';
      g.lineWidth = 1;
      g.beginPath();
      zs.forEach((z, i) => g[i ? 'lineTo' : 'moveTo'](...P(x, 5.3, z)));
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
    for (let s = 0; s < pos; s += 10) turn += curveAt(s) * 10;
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
    const near = Math.max(0, 1 - pos / 1400); // 新宿の高層ビル群は、離れると低くなる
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
  const gardenAt = (s) => s > YOYOGI + 130 && s < SENDAGAYA - 110; // 新宿御苑
  const gaienAt = (s) => s > SENDAGAYA + 100 && s < TUNNEL_IN; // 神宮外苑
  const cutAt = (s) => s > TUNNEL_OUT - 5 && s < LINE.stop + 60; // 四ツ谷の掘割

  function scenery(things) {
    const every = (gap, fn) => {
      for (let k = Math.max(0, Math.ceil((pos - 6) / gap)); k * gap < pos + FAR; k++) fn(k, k * gap, k * gap - pos);
    };
    const add = (z, fn) => { if (z > 2 && z < FAR) things.push([z, fn]); };
    const near = (s, list, m) => list.some((at) => Math.abs(s - at) < m);
    const left = [0, YOYOGI, SENDAGAYA, SHINANOMACHI, LINE.stop];
    every(13, (k, s, z) => {
      if (cutAt(s)) return;
      // 目印の手前は空けて、隠れないようにする
      const openLeft = s > SHINANOMACHI - 40 && s < SHINANOMACHI + 90;
      const openRight = s > SENDAGAYA + 30 && s < SENDAGAYA + 420;
      // 左側。駅のまわりはホームの分だけ空ける
      const lx = near(s, [0, LINE.stop], 180) ? -11 : -8;
      if (!openLeft) {
        if (gardenAt(s) || gaienAt(s)) {
          add(z, () => tree(lx - 1 - rand(k) * 3, z, k));
          add(z + 5, () => tree(lx - 6 - rand(k + 7) * 8, z + 5, k + 7));
        } else {
          add(z, () => building(-1, lx - rand(k) * 4, z, k * 7 + 1, s < 800 ? 18 : 8));
          if (rand(k + 9) < 0.4) add(z + 6, () => building(-1, lx - 13, z + 6, k * 7 + 2, s < 800 ? 30 : 12));
        }
      }
      // 右側は線路 3 本の外
      const rx = near(s, left.slice(1, 4), 120) ? 18 : 14;
      if (openRight) return;
      if (gaienAt(s) || (s > SENDAGAYA - 150 && s < SENDAGAYA + 100)) {
        add(z + 3, () => tree(rx + rand(k + 3) * 6, z + 3, k + 31));
      } else if (rand(k + 5) < 0.85) {
        add(z + 3, () => building(1, rx + rand(k + 4) * 5, z + 3, k * 7 + 4, s < 900 ? 22 : 9));
      } else {
        add(z + 3, () => tree(rx + 2, z + 3, k + 77));
      }
    });
    every(45, (k, s, z) => add(z, () => pole(z)));
    every(520, (k, s, z) => { if (k) add(z - 40, () => signal(z - 40)); });
  }

  function trains(things, t) {
    TRAINS.forEach((tr, i) => {
      if (!started[i] && pos >= tr.at && pos < tr.at + 60) started[i] = { t, s: pos + tr.ahead };
      if (!started[i]) return;
      const head = started[i].s + tr.v * (t - started[i].t); // 先頭の位置
      for (let c = 0; c < 8; c++) {
        const tail = tr.v < 0; // 対向は先頭が手前、同じ向きは手前が後ろ
        const a = (tail ? head + c * 20 : head - (c + 1) * 20) - pos;
        if (a + 19.4 > 2 && a < FAR) things.push([Math.max(2, a), () => car(tr.color, tr.x, a, a + 19.4, tail && c === 0)]);
      }
    });
  }

  function tunnel(out) {
    g.fillStyle = '#15161a';
    g.fillRect(0, 0, W, H);
    const to = Math.min(FAR, out);
    if (out < FAR) box('#d4ecfb', RAPID / 2, 0, out, 11, 5.8);
    strip('#26272d', -3.4, 8, 0, 0, to);
    track(RAPID, to, 50);
    track(0, to, 60);
    wall('#22242a', -3.4, 0, 5.8, 1.5, to);
    wall('#1e2026', 8, 0, 5.8, 1.5, to);
    wall('#3a3d45', -3.4, 1.1, 1.3, 1.5, to);
    for (let s = Math.ceil((pos + 3) / 14) * 14; s < pos + to; s += 14) {
      const z = s - pos;
      box('#34363d', -3.3, 0, z, 0.3, 5.8);
      box('#34363d', 2.3, 5.6, z, 11.4, 0.3);
      wall('#ffe9a8', -3.35, 3, 3.3, z, z + 2);
    }
  }

  function draw(at, t) {
    if (at < pos) started = [];
    pos = at;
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
    const ground = gardenAt(pos + 80) || gaienAt(pos + 80) ? '#7fae62' : '#a8a497';
    g.fillStyle = fog(ground, 200);
    g.fillRect(0, horizon, W, H - horizon);
    strip(ground, -60, 60, -0.02, 0, FAR);
    // 目印は遠くからでも見える
    [[1150, docomoTower, 750], [SENDAGAYA + 130, gym, 600], [SENDAGAYA + 420, stadium, 600], [SHINANOMACHI + 90, hospital, 600], [LINE.stop + 70, church, 600]]
      .sort((a, b) => b[0] - a[0])
      .forEach(([s, fn, range]) => { const z = s - pos; if (z > 8 && z < range && (z < hidden || fn === church && pos > TUNNEL_OUT)) fn(z); });
    track(LOCAL, FAR, 45);
    track(RAPID, FAR, 55);
    track(0, FAR, 70);

    const things = [];
    scenery(things);
    trains(things, t);
    const add = (s, fn) => { const z = s - pos; if (z > 2 && z < FAR) things.push([z, () => fn(z)]); };
    LINE.limits.slice(1).forEach(([from, limit], i) => add(from, (z) => sign(-2.7, z, String(limit), limit < LINE.limits[i][1] ? '#d90f0f' : '#2563eb')));
    [600, 400, 200, 100].forEach((m) => add(LINE.stop - m, (z) => sign(-2.7, z, String(m), '#f39a3d')));
    add(TUNNEL_IN, (z) => { // 御所トンネルの入口
      const face = fog('#8f8a80', z);
      box(face, -20, 0, z, 33, 9);
      box(face, 28, 0, z, 40, 9);
      box(face, 2.3, 5.8, z, 11.6, 3.2);
      box('#6f6a62', 2.3, 5.8, z, 12.4, 0.5);
      for (let i = -34; i <= 46; i += 4) tree(i, z + 0.5, i + 90, 8.4);
    });
    // 停止位置の目印。ぴったり止まると、運転席の少し先に見える
    add(LINE.stop + 5, (z) => {
      strip('#fff', -0.62, 0.62, 0.14, z, z + 0.3);
      box('#444', 1.8, 0, z, 0.1, 0.9);
      box('#d90f0f', 1.8, 0.9, z, 0.9, 0.9);
      textAt('停', 1.8, 1.36, z, 0.6, '#fff');
    });
    // 掘割の石垣と、上の木
    if (cutAt(pos) || cutAt(pos + FAR)) {
      const from = Math.max(0, TUNNEL_OUT - pos);
      for (let s = Math.floor(Math.max(pos, TUNNEL_OUT) / 12) * 12; s < pos + FAR; s += 12) {
        const z = s - pos;
        if (z + 12 < Math.max(2, from)) continue;
        const k = s / 12;
        things.push([Math.max(2, z + 12), () => {
          [-9, 16].forEach((x) => {
            wall(fog(k % 2 ? '#8d8b7e' : '#98958a', z), x, 0, 6.5, z, z + 12.2);
            wall(fog('#6e8a55', z), x, 6.5, 7.2, z, z + 12.2);
            if (z > 2) tree(x + Math.sign(x) * (1 + rand(k) * 2), z, k + (x > 0 ? 9 : 0), 6.6);
          });
        }]);
      }
    }
    // 駅
    [[LINE.from, -20, 130, -1], [LINE.to, LINE.stop - 160, LINE.stop + 14, -1], ...LINE.passing.map(([name, s]) => [name, s - 100, s + 100, 1])]
      .forEach(([name, from, to, side]) => {
        if (to > pos) things.push([Math.max(2.1, from - pos), () => station(name, from, to, side)]);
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
