/* =====================================================================
 *  assets/pinball/art.js — ミッドナイトパークの絵（canvas に描いてテクスチャにする）
 *  画像ファイルは使わない。盤面の絵の座標は layout.js と同じ 500 × 960
 * ===================================================================== */
import * as L from './layout.js';

export const ICONS = ['🎪', '🎫', '🎢', '🌟', '🎠', '🔋', '🎯', '🚗', '👻', '🎆', '🌀', '✨']; // game.js の MISSIONS と同じ順
export const HUB = { x: L.MID, y: 606, r: 84 };            // ミッションの丸い表示
export const iconAt = (i) => {
  const a = -Math.PI / 2 + (i * Math.PI) / 6;
  return [HUB.x + Math.cos(a) * 65, HUB.y + Math.sin(a) * 65];
};
// 的のそばの床の印（LUCK・提灯）と、花火タイムの丸
export const LUCK_AT = [[164, 456], [178, 402], [290, 402], [304, 456]];
export const LANTERN_AT = [[92, 168], [337, 83], [36, 648], [432, 638]];
export const FRENZY_AT = [316, 684];
const TAU = Math.PI * 2;
const FONT = '900 {}px "Arial Black", "Hiragino Sans", "Noto Sans JP", system-ui, sans-serif';

function make(w, h, scale = 1) {
  const c = document.createElement('canvas');
  c.width = w * scale;
  c.height = h * scale;
  const g = c.getContext('2d');
  g.scale(scale, scale);
  return [c, g];
}
function label(g, str, x, y, size, color, angle = 0, edge = '') {
  g.save();
  g.translate(x, y);
  g.rotate(angle);
  g.font = FONT.replace('{}', size);
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  if (edge) {
    g.lineWidth = size * 0.22;
    g.lineJoin = 'round';
    g.strokeStyle = edge;
    g.strokeText(str, 0, 0);
  }
  g.fillStyle = color;
  g.fillText(str, 0, 0);
  g.restore();
}
function star(g, x, y, r, color) {
  g.fillStyle = color;
  g.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const q = i % 2 ? r * 0.45 : r;
    g.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q);
  }
  g.fill();
}
function ring(g, x, y, r, width, color) {
  g.strokeStyle = color;
  g.lineWidth = width;
  g.beginPath();
  g.arc(x, y, r, 0, TAU);
  g.stroke();
}

export function floor() {
  const [c, g] = make(L.W, L.H, 2);
  g.fillStyle = '#150a35';
  g.fillRect(0, 0, L.W, L.H);
  // サーカスの幕のような放射の縞
  for (let i = 0; i < 36; i++) {
    const a = (i / 36) * TAU;
    g.fillStyle = i % 2 ? '#2a1164' : '#1a0b45';
    g.beginPath();
    g.moveTo(HUB.x, HUB.y);
    g.lineTo(HUB.x + Math.cos(a) * 1100, HUB.y + Math.sin(a) * 1100);
    g.lineTo(HUB.x + Math.cos(a + TAU / 36) * 1100, HUB.y + Math.sin(a + TAU / 36) * 1100);
    g.fill();
  }
  const shade = g.createRadialGradient(HUB.x, HUB.y, 60, HUB.x, HUB.y, 620);
  shade.addColorStop(0, 'rgba(255,90,170,.30)');
  shade.addColorStop(0.35, 'rgba(90,60,220,.18)');
  shade.addColorStop(1, 'rgba(3,2,20,.72)');
  g.fillStyle = shade;
  g.fillRect(0, 0, L.W, L.H);
  // 上のバンパー広場
  g.save();
  g.beginPath();
  g.ellipse(L.ARC.x, L.ARC.y, L.ARC.rx, L.ARC.ry, 0, 0, TAU);
  g.clip();
  const plaza = g.createRadialGradient(232, 190, 10, 232, 190, 230);
  plaza.addColorStop(0, '#0fa3b8');
  plaza.addColorStop(0.5, '#1b4a9c');
  plaza.addColorStop(1, 'rgba(20,10,60,0)');
  g.fillStyle = plaza;
  g.fillRect(0, 0, L.W, 420);
  for (let r = 40; r < 220; r += 26) ring(g, 232, 190, r, 2, 'rgba(180,250,255,.16)');
  g.restore();
  for (const b of L.BUMPERS) {
    ring(g, b.x, b.y, b.r * 1.36, b.r / 5, '#ffd34d');
    ring(g, b.x, b.y, b.r * 1.6, 2, '#ff4f8b');
  }
  // 散らした星
  for (let i = 0; i < 90; i++) {
    const x = (i * 97.3) % 440 + 16;
    const y = (i * 211.7) % 900 + 30;
    star(g, x, y, 1.5 + (i % 4), `rgba(255,240,190,${0.12 + (i % 5) * 0.06})`);
  }
  // 周回・坂への道筋
  const path = (pts, color) => {
    g.strokeStyle = color;
    g.lineCap = 'round';
    for (const [w, a] of [[26, 0.13], [3, 0.8]]) {
      g.globalAlpha = a;
      g.lineWidth = w;
      g.beginPath();
      g.moveTo(pts[0], pts[1]);
      g.quadraticCurveTo(pts[2], pts[3], pts[4], pts[5]);
      g.stroke();
    }
    g.globalAlpha = 1;
  };
  path([276, 800, 60, 660, 35, 400], '#4de3ff');
  path([270, 800, 150, 640, 128, 420], '#ff5a5a');
  path([198, 800, 320, 640, 340, 420], '#5dff9b');
  path([192, 800, 410, 660, 431, 400], '#4de3ff');
  path([234, 790, 234, 560, 234, 400], '#ffd34d');
  // 中央のミッションの丸
  g.fillStyle = '#12072f';
  g.beginPath();
  g.arc(HUB.x, HUB.y, HUB.r + 8, 0, TAU);
  g.fill();
  ring(g, HUB.x, HUB.y, HUB.r + 6, 6, '#ffd34d');
  ring(g, HUB.x, HUB.y, HUB.r, 2, '#ff4f8b');
  star(g, HUB.x, HUB.y, 36, '#ffd34d');
  star(g, HUB.x, HUB.y, 25, '#e2325f');
  ICONS.forEach((icon, i) => {
    const [x, y] = iconAt(i);
    g.fillStyle = '#2b1660';
    g.beginPath();
    g.arc(x, y, 15.5, 0, TAU);
    g.fill();
    label(g, icon, x, y + 1, 18, '#fff');
  });
  for (const s of L.STARS) {
    ring(g, s.x, s.y, 17, 3, '#ffd34d');
    star(g, s.x, s.y, 13, '#6b56c9');
  }
  // 名前
  label(g, 'MIDNIGHT', HUB.x, 727, 22, '#ffe27a', 0, '#8a1346');
  label(g, 'PARK', HUB.x, 752, 26, '#7df3ff', 0, '#1c2f8a');
  // 部品の名前
  label(g, 'SHOW', 62, 527, 15, '#ffd34d', -Math.PI / 2);
  label(g, '⚡POWER', 412, 530, 14, '#8dff7a', Math.PI / 2);
  // 道の効果
  label(g, 'BONUS', 84, 440, 10, '#7df3ff');
  label(g, 'JACKPOT', 431, 432, 8.5, '#7df3ff');
  label(g, 'COASTER', 128, 412, 8.5, '#ffb0a0');
  label(g, 'PRIZE', 340, 412, 10, '#a8ffcf');
  for (const x of [66, 402]) label(g, '×2', x, 724, 13, '#8dff7a');
  label(g, 'KICK', 30, 812, 10, '#ff9a9a');
  label(g, 'RETRY', 438, 812, 9, '#ffcf5a');
  label(g, 'HURRY', 82, 392, 11, '#ffb0d0');
  label(g, 'GHOST', 383, 392, 11, '#d6b3ff');
  [...'LUCK'].forEach((s, i) => {
    const [x, y] = LUCK_AT[i];
    ring(g, x, y, 10, 2, '#7dffcf');
    label(g, s, x, y + 1, 13, '#7dffcf');
  });
  for (const [x, y] of LANTERN_AT) label(g, '🏮', x, y, 15, '#fff');
  for (const m of Object.values(L.MIRRORS)) {
    ring(g, m.x, m.y, m.r + 8, 3, '#7df3ff');
    label(g, 'MIRROR', m.x - 12, m.y + 32, 10, '#7df3ff');
  }
  g.fillStyle = '#2b1660';
  g.beginPath();
  g.arc(FRENZY_AT[0], FRENZY_AT[1], 20, 0, TAU);
  g.fill();
  ring(g, ...FRENZY_AT, 20, 3, '#ff8a5a');
  label(g, '🎆', FRENZY_AT[0], FRENZY_AT[1] + 1, 22, '#fff');
  label(g, '×3', FRENZY_AT[0] + 14, FRENZY_AT[1] + 31, 11, '#ff8a5a');
  label(g, 'TICKET', L.BOOTH.x, 386, 12, '#ffd34d');
  for (const [i, s] of ['P', 'A', 'R'].entries()) label(g, s, L.LANES[i].x, 112, 13, '#fff');
  [2, 3, 4, 5].forEach((n, i) => label(g, `×${n}`, 162 + i * 48, 782, 15, '#fff', 0, '#5a1a8a'));
  // フリッパーのまわり
  for (const s of L.SLINGS) {
    g.fillStyle = '#c21f58';
    g.beginPath();
    s.forEach((p) => g.lineTo(p[0], p[1]));
    g.fill();
  }
  for (let i = 0; i < 7; i++) star(g, 176 + i * 19.4, 930 - Math.abs(i - 3) * 5, 7, i % 2 ? '#ffd34d' : '#ff4f8b');
  // 打ち出しのレーン
  g.fillStyle = '#0a1030';
  g.fillRect(457, 300, 33, 640);
  for (let y = 330; y < 880; y += 36) {
    g.strokeStyle = 'rgba(255,211,77,.75)';
    g.lineWidth = 4;
    g.beginPath();
    g.moveTo(464, y + 9);
    g.lineTo(473, y);
    g.lineTo(482, y + 9);
    g.stroke();
  }
  return c;
}

/** テントの屋根の縞 */
export function stripes(a, b, n = 12) {
  const [c, g] = make(256, 64);
  for (let i = 0; i < n; i++) {
    g.fillStyle = i % 2 ? a : b;
    g.fillRect((i * 256) / n, 0, 256 / n + 1, 64);
  }
  return c;
}

/** 看板 */
export function sign(str, w, h, bg, fg, edge = '#ffd34d') {
  const [c, g] = make(w, h, 4);
  g.fillStyle = bg;
  g.fillRect(0, 0, w, h);
  g.strokeStyle = edge;
  g.lineWidth = h * 0.12;
  g.strokeRect(0, 0, w, h);
  label(g, str, w / 2, h / 2 + 1, Math.min(h * 0.62, (w * 1.05) / [...str].length), fg);
  return c;
}

/** 射的の的（青と白の同心円） */
export function bullseye() {
  const [c, g] = make(64, 64, 4);
  for (let i = 0; i < 5; i++) {
    g.fillStyle = i % 2 ? '#ffffff' : '#1456c8';
    g.beginPath();
    g.arc(32, 32, 32 - i * 6.5, 0, Math.PI * 2);
    g.fill();
  }
  return c;
}

/** 光（中心が明るい丸） */
export function glow() {
  const [c, g] = make(64, 64);
  const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  r.addColorStop(0, 'rgba(255,255,255,1)');
  r.addColorStop(0.25, 'rgba(255,255,255,.5)');
  r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r;
  g.fillRect(0, 0, 64, 64);
  return c;
}

/** 遠くの夜空と街 */
export function sky() {
  const [c, g] = make(1024, 512);
  const r = g.createLinearGradient(0, 0, 0, 512);
  r.addColorStop(0, '#050218');
  r.addColorStop(0.55, '#23105c');
  r.addColorStop(1, '#a02a7c');
  g.fillStyle = r;
  g.fillRect(0, 0, 1024, 512);
  for (let i = 0; i < 160; i++) {
    g.fillStyle = `rgba(255,255,255,${0.2 + (i % 7) * 0.1})`;
    g.fillRect((i * 173.3) % 1024, (i * 71.9) % 330, 2, 2);
  }
  for (let i = 0; i < 34; i++) {
    const w = 24 + ((i * 13) % 26);
    const h = 60 + ((i * 47) % 120);
    g.fillStyle = '#0c0628';
    g.fillRect(i * 31, 512 - h, w, h);
    for (let k = 0; k < 9; k++) {
      if ((i * 7 + k * 5) % 3) continue;
      g.fillStyle = '#ffd98a';
      g.fillRect(i * 31 + 5 + (k % 3) * 7, 520 - h + Math.floor(k / 3) * 14, 3, 5);
    }
  }
  return c;
}
