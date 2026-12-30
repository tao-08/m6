/* =====================================================================
 *  assets/pinball.js — アビスダイバー（pinball.php）の描画・音・操作
 * =====================================================================
 *  盤面とルールは pinball_core.js。ここは canvas に描いて、指とキーを伝えるだけ。
 *  動かない絵（海・壁）は最初に 1 枚の canvas に描いて使い回す。光は丸いグラデーションの絵を
 *  重ねる（shadowBlur はスマホで重いので、動く物には使わない）。
 * ===================================================================== */
(function () {
  'use strict';
  const app = document.getElementById('pinball-app');
  if (!app || !window.Pinball) return;
  const P = window.Pinball;
  const $ = (s) => app.querySelector(s);
  const canvas = $('canvas');
  const ctx = canvas.getContext('2d');
  const overlay = $('[data-overlay]');
  const startBtn = $('[data-act="start"]');
  const pauseBtn = $('[data-act="pause"]');
  const muteBtn = $('[data-act="mute"]');
  const rankingRoot = document.getElementById('pinball-ranking');
  const csrf = document.querySelector('meta[name="csrf-token"]').content;
  const fmt = (n) => Math.round(n).toLocaleString('ja-JP');
  const TAU = Math.PI * 2;
  const rand = (a, b) => a + Math.random() * (b - a);

  let table = null;
  let state = 'ready'; // ready | playing | paused | over
  let token = null;
  let scale = 1;
  let background = null;
  let last = 0;
  let acc = 0;
  let clock = 0;          // 演出用の時間（秒）
  let charging = null;    // 打ち出しを引いている指（またはキー）と始めた時刻
  let autoLaunch = 0;
  let shake = 0;
  let banner = null;      // {title, sub, t}
  let shownScore = 0;
  const particles = [];
  const popups = [];
  const flashes = { bumper: [0, 0, 0], sling: [0, 0], fuel: [0, 0, 0], kraken: 0, hatch: 0 };
  const trail = [];

  /* ---------- 音（WebAudio で作る） ---------- */
  let audio = null;
  let muted = localStorage.getItem('pinball.muted') === '1';
  function unlockAudio() {
    if (!audio && window.AudioContext) audio = new AudioContext();
    if (audio && audio.state === 'suspended') audio.resume();
  }
  function tone(freq, to, sec, type = 'sine', vol = 0.12, delay = 0) {
    if (muted || !audio) return;
    const t = audio.currentTime + delay;
    const o = audio.createOscillator();
    const g = audio.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + sec);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + sec);
    o.connect(g).connect(audio.destination);
    o.start(t);
    o.stop(t + sec);
  }
  const notes = (list, type, vol) => list.forEach((f, i) => tone(f, f, 0.18, type, vol, i * 0.09));
  const SOUNDS = {
    flip: () => tone(140, 60, 0.07, 'square', 0.08),
    bumper: (e) => tone(330 + e.i * 110, 990 + e.i * 110, 0.12, 'sine', 0.16),
    sling: () => tone(520, 180, 0.08, 'triangle', 0.14),
    wall: (e) => tone(190, 120, 0.04, 'triangle', Math.min(0.1, e.v / 9000)),
    drop: () => tone(880, 440, 0.12, 'square', 0.07),
    bank: () => notes([523, 659, 784, 1047], 'square', 0.07),
    fuel: () => tone(300, 900, 0.16, 'sawtooth', 0.05),
    lane: () => tone(1200, 1500, 0.08, 'sine', 0.09),
    lanes: () => notes([784, 988, 1175], 'sine', 0.12),
    tick: () => tone(1500, 900, 0.025, 'triangle', 0.05),
    orbit: () => tone(250, 1100, 0.3, 'sine', 0.1),
    hatch: () => tone(600, 100, 0.45, 'sine', 0.18),
    eject: () => tone(120, 700, 0.18, 'square', 0.08),
    launch: (e) => tone(90, 500 + e.power * 500, 0.3, 'sawtooth', 0.09),
    kraken: () => tone(160, 40, 0.35, 'sawtooth', 0.18),
    mission: () => notes([392, 523, 392, 659], 'triangle', 0.13),
    complete: () => notes([523, 659, 784, 1047, 784, 1319], 'triangle', 0.15),
    multiball: () => notes([440, 554, 659, 880, 1109, 1319, 1760], 'square', 0.08),
    fail: () => notes([330, 277, 220], 'sawtooth', 0.07),
    dark: () => tone(220, 40, 1.2, 'sine', 0.2),
    power: () => tone(60, 700, 0.5, 'sine', 0.14),
    save: () => notes([659, 880], 'sine', 0.1),
    drain: () => tone(300, 50, 0.8, 'triangle', 0.18),
  };

  /* ---------- 描くための小道具 ---------- */
  const glows = new Map();
  function glow(c, x, y, r, rgb, alpha = 1) {
    let img = glows.get(rgb);
    if (!img) {
      img = document.createElement('canvas');
      img.width = img.height = 128;
      const g = img.getContext('2d');
      const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
      grad.addColorStop(0, `rgba(${rgb},.9)`);
      grad.addColorStop(0.35, `rgba(${rgb},.35)`);
      grad.addColorStop(1, `rgba(${rgb},0)`);
      g.fillStyle = grad;
      g.fillRect(0, 0, 128, 128);
      glows.set(rgb, img);
    }
    c.globalAlpha = alpha;
    c.drawImage(img, x - r, y - r, r * 2, r * 2);
    c.globalAlpha = 1;
  }
  function disc(c, x, y, r, color) {
    c.fillStyle = color;
    c.beginPath();
    c.arc(x, y, r, 0, TAU);
    c.fill();
  }
  function stroke(c, pts, width, color) {
    c.strokeStyle = color;
    c.lineWidth = width;
    c.lineCap = 'round';
    c.lineJoin = 'round';
    c.beginPath();
    c.moveTo(pts[0], pts[1]);
    for (let i = 2; i < pts.length; i += 2) c.lineTo(pts[i], pts[i + 1]);
    c.stroke();
  }
  function text(c, str, x, y, size, color, weight = 900) {
    c.font = `${weight} ${size}px system-ui, sans-serif`;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillStyle = color;
    c.fillText(str, x, y);
  }

  /* ---------- 動かない絵 ---------- */
  function drawBackground() {
    const bg = document.createElement('canvas');
    bg.width = canvas.width;
    bg.height = canvas.height;
    const c = bg.getContext('2d');
    c.scale(scale, scale);
    const sea = c.createLinearGradient(0, 0, 0, P.H);
    sea.addColorStop(0, '#0d5c86');
    sea.addColorStop(0.35, '#08305c');
    sea.addColorStop(0.7, '#0a1238');
    sea.addColorStop(1, '#05030f');
    c.fillStyle = sea;
    c.fillRect(0, 0, P.W, P.H);
    // 差し込む光
    for (const [x, w, a] of [[60, 50, 0.09], [170, 80, 0.07], [300, 40, 0.1]]) {
      const ray = c.createLinearGradient(0, 0, 0, 460);
      ray.addColorStop(0, `rgba(170,240,255,${a})`);
      ray.addColorStop(1, 'rgba(170,240,255,0)');
      c.fillStyle = ray;
      c.beginPath();
      c.moveTo(x, 0);
      c.lineTo(x + w, 0);
      c.lineTo(x + w * 1.6 - 70, 460);
      c.lineTo(x - 90, 460);
      c.fill();
    }
    // 沈没船
    c.fillStyle = 'rgba(2,6,22,.55)';
    c.beginPath();
    c.moveTo(40, 470); c.lineTo(345, 430); c.lineTo(300, 505); c.lineTo(100, 520);
    c.fill();
    stroke(c, [120, 470, 135, 340], 6, 'rgba(2,6,22,.55)');
    stroke(c, [225, 455, 232, 390, 270, 405], 5, 'rgba(2,6,22,.55)');
    for (let i = 0; i < 6; i++) disc(c, 105 + i * 36, 482 - i * 4.6, 5, 'rgba(255,200,90,.25)');
    // 海藻
    for (let i = 0; i < 14; i++) {
      const x = i < 7 ? 14 + i * 13 : 240 + (i - 7) * 17;
      const h = 50 + ((i * 37) % 60);
      c.strokeStyle = i % 2 ? 'rgba(30,150,110,.35)' : 'rgba(20,110,120,.45)';
      c.lineWidth = 6;
      c.lineCap = 'round';
      c.beginPath();
      c.moveTo(x, P.H);
      c.bezierCurveTo(x - 18, P.H - h * 0.4, x + 18, P.H - h * 0.7, x - 4, P.H - h);
      c.stroke();
    }
    // 潜水艇の計器のような同心円
    c.strokeStyle = 'rgba(90,220,255,.12)';
    c.lineWidth = 2;
    for (const r of [52, 84, 118]) {
      c.beginPath();
      c.arc(P.HATCH.x, P.HATCH.y, r, 0, TAU);
      c.stroke();
    }
    text(c, 'ABYSS DIVER', 185, 528, 26, 'rgba(140,235,255,.22)');
    // 壁（太いにじみ → 本体 → 細い光）
    for (const [width, color] of [[14, 'rgba(60,220,255,.16)'], [7, '#1c7fb5'], [2.5, '#bff4ff']]) {
      for (const w of P.walls) {
        if (w.gate || w.kick) continue;
        stroke(c, [w.x1, w.y1, w.x2, w.y2], width, color);
      }
    }
    for (const w of P.walls) if (w.gate) stroke(c, [w.x1, w.y1, w.x2, w.y2], 3, 'rgba(255,255,255,.45)');
    // スリングショットの面
    for (const pts of [[72, 530, 104, 600, 72, 578], [298, 530, 266, 600, 298, 578]]) {
      c.fillStyle = 'rgba(255,90,160,.22)';
      c.beginPath();
      c.moveTo(pts[0], pts[1]); c.lineTo(pts[2], pts[3]); c.lineTo(pts[4], pts[5]);
      c.fill();
    }
    background = bg;
  }

  /* ---------- 動く絵 ---------- */
  function drawJellyfish(i) {
    const m = P.BUMPERS[i];
    const hit = flashes.bumper[i];
    const bob = Math.sin(clock * 2 + i * 2) * 2;
    const rgb = ['255,110,200', '110,255,220', '190,140,255'][i];
    const r = m.r * (1 + hit * 0.25);
    glow(ctx, m.x, m.y, r * 2.4, rgb, 0.5 + hit * 0.5);
    for (let t = -2; t <= 2; t++) { // 足
      ctx.strokeStyle = `rgba(${rgb},.65)`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(m.x + t * 7, m.y + 6);
      ctx.quadraticCurveTo(m.x + t * 9 + Math.sin(clock * 5 + t + i) * 7, m.y + 22, m.x + t * 7 + Math.sin(clock * 4 + t) * 5, m.y + 34);
      ctx.stroke();
    }
    ctx.fillStyle = `rgba(${rgb},${0.75 + hit * 0.25})`;
    ctx.beginPath();
    ctx.arc(m.x, m.y + bob, r, Math.PI, 0);
    ctx.quadraticCurveTo(m.x + r * 0.5, m.y + bob + r * 0.85, m.x, m.y + bob + r * 0.55);
    ctx.quadraticCurveTo(m.x - r * 0.5, m.y + bob + r * 0.85, m.x - r, m.y + bob);
    ctx.fill();
    disc(ctx, m.x - r * 0.35, m.y + bob - r * 0.45, r * 0.22, 'rgba(255,255,255,.75)');
    disc(ctx, m.x - 7, m.y + bob - 1, 3, '#120a2a');
    disc(ctx, m.x + 7, m.y + bob - 1, 3, '#120a2a');
  }

  function drawKraken() {
    const k = P.KRAKEN;
    const hit = flashes.kraken;
    glow(ctx, k.x, k.y, 95, '255,60,80', 0.55 + hit * 0.45);
    for (let i = 0; i < 6; i++) { // うねる腕
      const side = i < 3 ? -1 : 1;
      const n = i % 3;
      ctx.strokeStyle = 'rgba(190,40,80,.75)';
      ctx.lineWidth = 7 - n;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(k.x + side * 12, k.y + n * 7);
      const wave = Math.sin(clock * 3 + i) * 18;
      ctx.bezierCurveTo(k.x + side * 60, k.y + 20 + n * 30 + wave, k.x + side * 90, k.y - 40 + n * 45, k.x + side * (135 - n * 12), k.y - 5 + n * 55 + wave);
      ctx.stroke();
    }
    disc(ctx, k.x, k.y, k.r + hit * 5, '#7a1238');
    disc(ctx, k.x, k.y, k.r * 0.72, hit > 0.3 ? '#fff' : '#ffd23f');
    const look = table.balls[0] ? Math.atan2(table.balls[0].y - k.y, table.balls[0].x - k.x) : 1.57;
    ctx.fillStyle = '#1a0210';
    ctx.beginPath();
    ctx.ellipse(k.x + Math.cos(look) * 5, k.y + Math.sin(look) * 5, 4, 11, 0, 0, TAU);
    ctx.fill();
  }

  function drawObjects() {
    const m = table.mission && table.mission.key;
    const blink = Math.sin(clock * 8) > 0;
    // 上のレーン
    P.LANES.forEach((l, i) => {
      const on = table.lanes[i];
      if (on) glow(ctx, l.x, l.y, 24, '255,220,90');
      disc(ctx, l.x, l.y, 7, on ? '#ffe680' : 'rgba(255,255,255,.18)');
    });
    // 周回レーンの矢印
    for (const x of [35, 337]) {
      for (let i = 0; i < 3; i++) {
        const lit = m === 'trench' && Math.floor(clock * 8) % 3 === i;
        stroke(ctx, [x - 9, 290 - i * 22, x, 279 - i * 22, x + 9, 290 - i * 22], 4,
          lit ? '#ffe680' : m === 'trench' ? 'rgba(255,230,128,.45)' : 'rgba(255,255,255,.14)');
      }
    }
    // 渦潮（スピナー）
    const sx = (P.SPINNER.x1 + P.SPINNER.x2) / 2;
    if (m === 'whirl') glow(ctx, sx, P.SPINNER.y, 48, '80,255,210', blink ? 1 : 0.4);
    const wide = Math.abs(Math.cos(table.spinAngle * Math.PI));
    ctx.fillStyle = '#4dffd2';
    ctx.fillRect(P.SPINNER.x1 + 4, P.SPINNER.y - 2 - wide * 9, P.SPINNER.x2 - P.SPINNER.x1 - 8, 4 + wide * 18);
    text(ctx, '🌀', sx, P.SPINNER.y, 13 + wide * 4, '#fff');
    // 宝の的
    P.DROPS.forEach((d, i) => {
      if (!table.drops[i]) {
        disc(ctx, d.x1, (d.y1 + d.y2) / 2, 3, 'rgba(255,200,80,.3)');
        return;
      }
      if (m === 'treasure') glow(ctx, d.x1, (d.y1 + d.y2) / 2, 30, '255,200,60', blink ? 1 : 0.5);
      stroke(ctx, [d.x1, d.y1, d.x2, d.y2], 9, '#d8931f');
      stroke(ctx, [d.x1 + 1, d.y1 + 3, d.x2 + 1, d.y2 - 3], 3, '#ffe9a0');
    });
    // 燃料の的
    const low = table.fuel < 30;
    P.FUELS.forEach((f, i) => {
      const hit = flashes.fuel[i];
      if (hit > 0 || (low && blink)) glow(ctx, f.x1, (f.y1 + f.y2) / 2, 30, '255,140,40', Math.max(hit, 0.7));
      stroke(ctx, [f.x1, f.y1, f.x2, f.y2], 9, hit > 0.3 ? '#fff' : '#ff8a2a');
    });
    text(ctx, '⛽', 336, 340, 18, '#fff');
    // 潜航口
    const h = P.HATCH;
    const open = !table.mission && !table.dark;
    glow(ctx, h.x, h.y, 46, open ? '80,200,255' : '90,90,140', open ? 0.6 + Math.sin(clock * 4) * 0.35 : 0.3);
    disc(ctx, h.x, h.y, h.r + 3, '#9fdcff');
    disc(ctx, h.x, h.y, h.r, '#020514');
    ctx.strokeStyle = 'rgba(160,230,255,.8)';
    ctx.lineWidth = 2;
    for (let i = 0; i < 3; i++) {
      const a = clock * 2.5 + (i * TAU) / 3;
      ctx.beginPath();
      ctx.arc(h.x, h.y, h.r * 0.6, a, a + 1.1);
      ctx.stroke();
    }
    // 任務の順番の明かり
    P.MISSIONS.forEach((ms, i) => {
      const x = 130 + i * 29;
      const done = i < table.next;
      const now = i === table.next;
      if (done || (now && (table.mission ? true : blink))) glow(ctx, x, 418, 20, done ? '80,255,170' : '255,220,90');
      disc(ctx, x, 418, 11, 'rgba(3,8,30,.75)');
      ctx.globalAlpha = done || now ? 1 : 0.4;
      text(ctx, ms.icon, x, 419, 13, '#fff');
      ctx.globalAlpha = 1;
    });
    for (let i = 0; i < 3; i++) drawJellyfish(i);
    if (m === 'kraken') drawKraken();
    // スリングが弾いた光
    [[72, 530, 104, 600], [298, 530, 266, 600]].forEach((s, i) => {
      const hit = flashes.sling[i];
      if (hit > 0) glow(ctx, (s[0] + s[2]) / 2, (s[1] + s[3]) / 2, 60, '255,90,170', hit);
      stroke(ctx, s, 6, hit > 0.3 ? '#fff' : '#ff5aa0');
    });
    // フリッパー
    for (const f of table.flippers) {
      const tx = f.x + Math.cos(f.a) * f.len;
      const ty = f.y + Math.sin(f.a) * f.len;
      const nx = -Math.sin(f.a);
      const ny = Math.cos(f.a);
      const r0 = P.FLIP_R;
      const r1 = P.FLIP_R - 2;
      ctx.fillStyle = '#ffb52e';
      ctx.beginPath();
      ctx.moveTo(f.x + nx * r0, f.y + ny * r0);
      ctx.lineTo(tx + nx * r1, ty + ny * r1);
      ctx.arc(tx, ty, r1, f.a + Math.PI / 2, f.a - Math.PI / 2, true);
      ctx.lineTo(f.x - nx * r0, f.y - ny * r0);
      ctx.arc(f.x, f.y, r0, f.a - Math.PI / 2, f.a + Math.PI / 2, true);
      ctx.fill();
      stroke(ctx, [f.x, f.y, tx, ty], 3, '#fff1c2');
      disc(ctx, f.x, f.y, 3, '#7a4a00');
    }
    // 打ち出しのばね
    const pull = charging ? power() * 24 : 0;
    const top = 672 + pull;
    const coil = [];
    for (let i = 0; i <= 7; i++) coil.push(i % 2 ? 384 : 362, top + ((712 - top) * i) / 7);
    stroke(ctx, coil, 2.5, '#9fdcff');
    ctx.fillStyle = '#ff5a4d';
    ctx.fillRect(360, top - 3, 26, 6);
    if (charging) {
      ctx.fillStyle = 'rgba(0,0,0,.5)';
      ctx.fillRect(362, 420, 22, 200);
      ctx.fillStyle = `hsl(${50 - power() * 50} 100% 60%)`;
      ctx.fillRect(364, 618 - power() * 196, 18, power() * 196);
    }
  }

  function drawBalls() {
    for (const b of table.balls) {
      if (b.held) continue;
      glow(ctx, b.x, b.y, 24, table.dark ? '255,240,200' : '170,230,255', 0.6);
      const g = ctx.createRadialGradient(b.x - 3, b.y - 4, 1, b.x, b.y, P.BALL_R);
      g.addColorStop(0, '#fff');
      g.addColorStop(0.45, '#b9c6d8');
      g.addColorStop(1, '#3d4860');
      disc(ctx, b.x, b.y, P.BALL_R, g);
    }
  }

  function draw() {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(background, 0, 0);
    const jx = shake > 0 ? rand(-shake, shake) * 6 : 0;
    ctx.setTransform(scale, 0, 0, scale, jx * scale, 0);
    // 泡
    for (let i = 0; i < 14; i++) {
      const x = (i * 71) % 360 + 14 + Math.sin(clock + i) * 8;
      const y = P.H - ((clock * (14 + (i % 5) * 7) + i * 131) % P.H);
      disc(ctx, x, y, 1.5 + (i % 3), 'rgba(190,240,255,.18)');
    }
    drawObjects();
    for (const t of trail) disc(ctx, t.x, t.y, P.BALL_R * t.life, `rgba(120,220,255,${t.life * 0.25})`);
    drawBalls();
    for (const p of particles) disc(ctx, p.x, p.y, p.r * p.life, `rgba(${p.rgb},${p.life})`);
    if (table.dark) { // 燃料切れ: 球のまわりだけ見える
      const b = table.balls[0] || { x: 188, y: 620 };
      const g = ctx.createRadialGradient(b.x, b.y, 30, b.x, b.y, 170);
      g.addColorStop(0, 'rgba(0,0,8,0)');
      g.addColorStop(1, 'rgba(0,0,8,.8)');
      ctx.fillStyle = g;
      ctx.fillRect(-10, 0, P.W + 20, P.H);
      P.FUELS.forEach((f) => glow(ctx, f.x1, f.y1 + 12, 24, '255,140,40', 0.8));
      text(ctx, '⛽ 燃料切れ', 188, 310, 24, Math.sin(clock * 6) > 0 ? '#ff6b4a' : '#ffd0c4');
    }
    for (const p of popups) {
      ctx.globalAlpha = Math.min(1, p.life * 2);
      text(ctx, p.text, p.x, p.y, p.size, '#fff6c2');
      ctx.globalAlpha = 1;
    }
    if (table.saveLeft > 0 && state === 'playing') text(ctx, 'BALL SAVE', 185, 600, 13, `rgba(120,255,190,${0.5 + Math.sin(clock * 6) * 0.3})`);
    if (banner) {
      const a = Math.min(1, banner.t * 3, (2.2 - banner.t) * 6);
      ctx.globalAlpha = Math.max(0, a);
      ctx.fillStyle = 'rgba(2,6,24,.82)';
      ctx.fillRect(-10, 450, P.W + 20, 84);
      ctx.fillStyle = '#4ddcff';
      ctx.fillRect(-10, 450, P.W + 20, 3);
      ctx.fillRect(-10, 531, P.W + 20, 3);
      text(ctx, banner.title, 200, 480, 30, '#fff');
      text(ctx, banner.sub, 200, 513, 17, '#ffe680', 700);
      ctx.globalAlpha = 1;
    }
    if (table.waiting && !charging && state === 'playing' && !banner) text(ctx, '長押し ▶ 離す', 200, 580, 16, `rgba(255,255,255,${0.6 + Math.sin(clock * 4) * 0.35})`);
  }

  /* ---------- 起きたことを音と演出にする ---------- */
  function burst(x, y, rgb, n, speed = 130) {
    for (let i = 0; i < n && particles.length < 160; i++) {
      const a = rand(0, TAU);
      const v = rand(speed * 0.3, speed);
      particles.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, r: rand(1.5, 4), life: 1, rgb });
    }
  }
  const show = (title, sub = '') => { banner = { title, sub, t: 0 }; };
  const goalText = () => (table.mission ? `${table.mission.icon} ${table.mission.name}  ${table.mission.count} / ${table.mission.goal}` : '');

  function handleEvents() {
    for (const e of table.events) {
      if (SOUNDS[e.type]) SOUNDS[e.type](e);
      switch (e.type) {
        case 'score':
          if (e.n >= 300) popups.push({ x: Math.min(350, Math.max(45, e.x)), y: e.y, text: fmt(e.n), size: e.n >= 3000 ? 22 : 14, life: 0.9 });
          break;
        case 'bumper': flashes.bumper[e.i] = 1; burst(P.BUMPERS[e.i].x, P.BUMPERS[e.i].y, '180,240,255', 8); break;
        case 'sling': flashes.sling[e.i] = 1; break;
        case 'fuel': flashes.fuel[e.i] = 1; burst(344, P.FUELS[e.i].y1 + 12, '255,170,60', 8); break;
        case 'drop': burst(48, P.DROPS[e.i].y1 + 14, '255,210,80', 12); break;
        case 'bank': burst(60, 355, '255,210,80', 30, 220); break;
        case 'lanes': show('燃料補給', '⛽ +40'); break;
        case 'hatch': burst(P.HATCH.x, P.HATCH.y, '110,210,255', 24); break;
        case 'mission': show(`${e.icon} ${e.name}`, goalText().split('  ')[1] || ''); break;
        case 'kraken': flashes.kraken = 1; shake = 0.35; burst(P.KRAKEN.x, P.KRAKEN.y, '255,90,110', 26, 220); break;
        case 'complete': show('任務成功', `深度 ${table.done * 200} m  ×${table.mult}`); burst(188, 300, '255,230,120', 70, 320); shake = 0.3; break;
        case 'multiball': show('MULTI BALL', '全任務制覇'); burst(188, 368, '120,255,220', 90, 380); shake = 0.7; break;
        case 'fail': show('任務失敗', '⛽ 燃料切れ'); break;
        case 'power': show('電源復旧'); break;
        case 'save': show('BALL SAVE'); break;
        case 'drain': shake = 0.5; break;
        case 'over': gameOver(); break;
        default:
      }
    }
    table.events.length = 0;
  }

  /* ---------- 上の表示 ---------- */
  const hud = {
    score: $('[data-score]'), balls: $('[data-balls]'), fuel: $('[data-fuel]'), bar: $('[data-fuel-bar]'),
    mission: $('[data-mission]'), mult: $('[data-mult]'),
  };
  const shown = {};
  function setText(key, value) {
    if (shown[key] !== value) { shown[key] = value; hud[key].textContent = value; }
  }
  function updateHud() {
    shownScore += (table.score - shownScore) * 0.25;
    if (table.score - shownScore < 30) shownScore = table.score;
    setText('score', fmt(shownScore));
    setText('balls', '●'.repeat(Math.max(0, table.ballsLeft)));
    setText('mult', `×${table.mult}`);
    setText('mission', table.mission ? goalText() : table.dark ? '⛽ 燃料を補給' : `🕳️ 潜航口 ▶ ${P.MISSIONS[table.next].icon}`);
    const fuel = Math.round(table.fuel);
    if (shown.fuel !== fuel) {
      shown.fuel = fuel;
      hud.bar.style.width = `${fuel}%`;
      hud.bar.classList.toggle('is-low', fuel < 30);
      hud.fuel.setAttribute('aria-valuenow', String(fuel));
    }
  }

  /* ---------- 時間を進める ---------- */
  function power() {
    if (!charging) return 0;
    const t = (performance.now() - charging.at) / 900;
    return Math.min(1, t);
  }
  function fade(list, dt, speed) {
    for (let i = list.length - 1; i >= 0; i--) {
      list[i].life -= dt * speed;
      if (list[i].life <= 0) list.splice(i, 1);
    }
  }
  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000 || 0); // 裏に回って戻っても一気に進めない
    last = now;
    if (state !== 'paused') {
      clock += dt;
      if (state === 'playing') {
        acc += dt;
        while (acc >= P.STEP) { table.step(); acc -= P.STEP; }
        handleEvents();
        // 同時に複数の球があるときに戻ってきた球は、自動で打ち出す
        if (table.waiting && table.balls.length > 1) {
          autoLaunch += dt;
          if (autoLaunch > 0.6) { table.launch(Math.random()); autoLaunch = 0; }
        }
      }
      for (const p of particles) { p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 200 * dt; }
      fade(particles, dt, 1.4);
      for (const p of popups) p.y -= 34 * dt;
      fade(popups, dt, 1);
      for (const b of table.balls) {
        if (!b.plunger && !b.held && Math.hypot(b.vx, b.vy) > 500) trail.push({ x: b.x, y: b.y, life: 1 });
      }
      fade(trail, dt, 7);
      for (const key of ['bumper', 'sling', 'fuel']) flashes[key] = flashes[key].map((v) => Math.max(0, v - dt * 5));
      flashes.kraken = Math.max(0, flashes.kraken - dt * 3);
      shake = Math.max(0, shake - dt * 1.6);
      if (banner && (banner.t += dt) > 2.2) banner = null;
    }
    draw();
    updateHud();
    requestAnimationFrame(frame);
  }

  /* ---------- 大きさ ---------- */
  function resize() {
    const top = canvas.parentElement.getBoundingClientRect().top + window.scrollY;
    const nav = window.matchMedia('(max-width: 760px)').matches ? 76 : 16;
    const room = Math.max(360, window.innerHeight - top - nav);
    const width = Math.min(app.clientWidth, (room * P.W) / P.H, 480);
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.style.width = `${width}px`;
    canvas.style.height = `${(width * P.H) / P.W}px`;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round((width * P.H * dpr) / P.W);
    scale = canvas.width / P.W;
    drawBackground();
  }

  /* ---------- 記録 ---------- */
  async function post(body) {
    const res = await fetch('api_pinball_score.php', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrf },
      body: JSON.stringify(body),
    });
    const json = await res.json();
    if (!res.ok) throw new Error(json.error || '記録を保存できませんでした');
    return json;
  }

  async function submit() {
    const result = $('[data-result]');
    const retry = $('[data-act="retry"]');
    const err = $('[data-error]');
    retry.hidden = true;
    err.hidden = true;
    if (!token || table.score <= 0) return;
    try {
      const r = await post({ action: 'finish', token, score: table.score });
      token = null;
      if (rankingRoot) Ranking.render(rankingRoot, r);
      result.textContent = Ranking.bestText(r) || Ranking.rankText(r);
      gameEnd.score(r, table.score);
    } catch (e) {
      err.textContent = e.message;
      err.hidden = false;
      retry.hidden = false;
    }
  }

  function gameOver() {
    state = 'over';
    charging = null;
    pauseBtn.hidden = true;
    setTimeout(() => {
      $('[data-over]').hidden = false;
      $('[data-final]').textContent = fmt(table.score);
      $('[data-result]').textContent = '';
      startBtn.querySelector('span:last-child').textContent = 'もう一度';
      overlay.hidden = false;
      submit();
    }, 900);
  }

  async function start() {
    unlockAudio();
    if (state === 'paused') {
      state = 'playing';
      overlay.hidden = true;
      pauseBtn.hidden = false;
      return;
    }
    startBtn.disabled = true;
    token = null;
    try {
      token = (await post({ action: 'start' })).token;
    } catch (e) { /* 通信できなくても遊べる（記録はされない） */ }
    startBtn.disabled = false;
    gameEnd.clear();
    table = new P.Table();
    state = 'playing';
    shownScore = 0;
    acc = 0;
    banner = null;
    particles.length = popups.length = trail.length = 0;
    overlay.hidden = true;
    pauseBtn.hidden = false;
    resize();
  }

  function pause() {
    if (state !== 'playing') return;
    state = 'paused';
    charging = null;
    table.flip(0, false);
    table.flip(1, false);
    fingers.clear();
    $('[data-over]').hidden = true;
    startBtn.querySelector('span:last-child').textContent = '再開';
    overlay.hidden = false;
    pauseBtn.hidden = true;
  }

  /* ---------- 操作 ---------- */
  const fingers = new Map(); // pointerId → 左右
  const canCharge = () => table.waiting && table.balls.length === 1;
  function press(side, id) {
    if (state !== 'playing') return;
    if (canCharge() && !charging) {
      charging = { id, at: performance.now() };
      return;
    }
    fingers.set(id, side);
    table.flip(side, true);
  }
  function release(id) {
    if (charging && charging.id === id) {
      if (state === 'playing') table.launch(power());
      charging = null;
      return;
    }
    const side = fingers.get(id);
    if (side === undefined) return;
    fingers.delete(id);
    if (![...fingers.values()].includes(side)) table.flip(side, false);
  }

  const stage = $('[data-stage]');
  stage.addEventListener('pointerdown', (e) => {
    if (e.target.closest('button')) return;
    e.preventDefault();
    unlockAudio();
    const box = stage.getBoundingClientRect();
    press(e.clientX < box.left + box.width / 2 ? 0 : 1, e.pointerId);
  });
  for (const type of ['pointerup', 'pointercancel']) window.addEventListener(type, (e) => release(e.pointerId));
  stage.addEventListener('contextmenu', (e) => e.preventDefault());
  // iOS の長押しの虫めがねや拡大を止める
  stage.addEventListener('touchstart', (e) => { if (!e.target.closest('button')) e.preventDefault(); }, { passive: false });

  const KEYS = { KeyZ: 0, ArrowLeft: 0, ShiftLeft: 0, Slash: 1, ArrowRight: 1, ShiftRight: 1 };
  window.addEventListener('keydown', (e) => {
    if (e.target.closest('input, textarea, select')) return;
    if (e.code === 'Escape') { pause(); return; }
    if (state !== 'playing') return;
    if (e.code === 'Space' || e.code === 'ArrowDown') {
      e.preventDefault();
      unlockAudio();
      if (!e.repeat && table.waiting && !charging) charging = { id: 'key', at: performance.now() };
    } else if (e.code in KEYS) {
      e.preventDefault();
      if (!e.repeat) {
        fingers.set(e.code, KEYS[e.code]);
        table.flip(KEYS[e.code], true);
      }
    }
  });
  window.addEventListener('keyup', (e) => release(e.code === 'Space' || e.code === 'ArrowDown' ? 'key' : e.code));

  startBtn.addEventListener('click', start);
  pauseBtn.addEventListener('click', pause);
  $('[data-act="retry"]').addEventListener('click', submit);
  function showMute() {
    muteBtn.querySelector('.icon').textContent = muted ? 'volume_off' : 'volume_up';
    muteBtn.setAttribute('aria-pressed', String(muted));
  }
  muteBtn.addEventListener('click', () => {
    muted = !muted;
    localStorage.setItem('pinball.muted', muted ? '1' : '0');
    showMute();
  });
  document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });
  window.addEventListener('blur', pause);
  window.addEventListener('resize', resize);

  showMute();
  table = new P.Table();
  resize();
  requestAnimationFrame(frame);
})();
