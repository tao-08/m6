// 棚に飾る物の絵と並び。見た目だけで、拾えない。絵は1マスの中心が原点
import { INK, GOLD, GUITARS, ACOUSTICS, circle, box, drawGuitar } from './guitars.js';

const framed = (c, x, y, w, h, fill, r) => { box(c, x - 0.025, y - 0.025, w + 0.05, h + 0.05, INK, r + 0.02); box(c, x, y, w, h, fill, r); };
function stroke(c, color, width, draw) {
  c.strokeStyle = color; c.lineWidth = width; c.lineCap = 'round'; c.lineJoin = 'round';
  c.beginPath(); draw(); c.stroke();
}

const PROPS = {
  amp(c) {
    stroke(c, INK, 0.05, () => { c.moveTo(-0.12, -0.34); c.lineTo(-0.1, -0.4); c.lineTo(0.1, -0.4); c.lineTo(0.12, -0.34); });
    framed(c, -0.4, -0.34, 0.8, 0.7, '#2b2826', 0.05);
    box(c, -0.35, -0.29, 0.7, 0.13, '#c9a64f', 0.02);
    for (let n = 0; n < 6; n++) circle(c, -0.27 + n * 0.108, -0.225, 0.033, '#1e1a18');
    box(c, -0.35, -0.12, 0.7, 0.43, '#5b5650', 0.02);
    for (let y = -0.07; y < 0.3; y += 0.07) stroke(c, '#77716a', 0.015, () => { c.moveTo(-0.34, y); c.lineTo(0.34, y); });
    box(c, -0.13, -0.09, 0.26, 0.07, '#f4efe4', 0.02);
  },
  // 2マス分の幅
  keyboard(c) {
    framed(c, -0.9, -0.26, 1.8, 0.54, '#2f3338', 0.05);
    for (let n = 0; n < 5; n++) circle(c, -0.78 + n * 0.11, -0.17, 0.032, n % 2 ? '#d94a34' : '#d5d5d2');
    box(c, 0.1, -0.225, 0.34, 0.11, '#8fc7b5', 0.015);
    for (let n = 0; n < 14; n++) box(c, -0.84 + n * 0.12, -0.07, 0.112, 0.31, '#fbf8ef', 0.012);
    for (let n = 0; n < 13; n++) if (![2, 6, 9].includes(n % 14)) box(c, -0.755 + n * 0.12, -0.07, 0.065, 0.18, '#1e1a18', 0.01);
  },
  pedals(c) {
    [['#e8a628', -0.27], ['#3f8f5b', 0.02], ['#3b78b5', 0.31]].forEach(([color, x]) => {
      framed(c, x - 0.12, -0.2, 0.22, 0.42, color, 0.03);
      for (const dx of [-0.055, 0.035]) circle(c, x + dx, -0.12, 0.032, INK);
      circle(c, x - 0.01, -0.03, 0.018, '#ff5a45');
      circle(c, x - 0.01, 0.12, 0.05, '#e4e2dc');
    });
  },
  mic(c) {
    c.save(); c.rotate(0.6);
    c.fillStyle = INK; c.beginPath(); c.moveTo(-0.1, -0.12); c.lineTo(0.1, -0.12); c.lineTo(0.06, 0.45); c.lineTo(-0.06, 0.45); c.fill();
    box(c, -0.13, -0.16, 0.26, 0.07, '#8d8a82', 0.02);
    circle(c, 0, -0.27, 0.165, INK); circle(c, 0, -0.27, 0.14, '#c9c9c6');
    for (const d of [-0.06, 0, 0.06]) {
      stroke(c, '#8d8a82', 0.014, () => { c.moveTo(d, -0.39); c.lineTo(d, -0.16); c.moveTo(-0.11, -0.27 + d); c.lineTo(0.11, -0.27 + d); });
    }
    c.restore();
  },
  cymbal(c) {
    circle(c, 0, 0, 0.41, INK); circle(c, 0, 0, 0.385, '#d9ab3c');
    for (const r of [0.31, 0.24, 0.17]) stroke(c, '#b98a26', 0.014, () => c.arc(0, 0, r, 0, Math.PI * 2));
    circle(c, 0, 0, 0.11, '#efcb68'); circle(c, 0, 0, 0.03, INK);
    stroke(c, '#fff0b5', 0.035, () => c.arc(0, 0, 0.29, -2.5, -1.9));
  },
  headphones(c) {
    stroke(c, INK, 0.12, () => c.arc(0, 0.03, 0.27, Math.PI, 0));
    stroke(c, '#d94a34', 0.06, () => c.arc(0, 0.03, 0.27, Math.PI, 0));
    for (const x of [-0.38, 0.18]) { framed(c, x, 0, 0.2, 0.32, '#2f3338', 0.08); }
    box(c, -0.2, 0.03, 0.05, 0.26, '#77716a', 0.02); box(c, 0.15, 0.03, 0.05, 0.26, '#77716a', 0.02);
  },
  metronome(c) {
    c.beginPath(); c.moveTo(-0.12, -0.38); c.lineTo(0.12, -0.38); c.lineTo(0.27, 0.36); c.lineTo(-0.27, 0.36); c.closePath();
    c.fillStyle = '#9c4f2a'; c.fill(); c.strokeStyle = INK; c.lineWidth = 0.05; c.lineJoin = 'round'; c.stroke();
    c.beginPath(); c.moveTo(-0.07, -0.3); c.lineTo(0.07, -0.3); c.lineTo(0.14, 0.16); c.lineTo(-0.14, 0.16); c.closePath();
    c.fillStyle = '#f4e6c4'; c.fill();
    stroke(c, INK, 0.03, () => { c.moveTo(0, 0.16); c.lineTo(0.13, -0.3); });
    box(c, 0.03, -0.15, 0.11, 0.09, GOLD, 0.02);
    circle(c, 0, 0.26, 0.04, GOLD);
  },
};

// sim.js の SHELVES と同じ順。数字はギター（0〜7 がエレキ、8〜10 がアコギ）
const LAYOUT = [
  [0, 'amp', 8, 1], ['keyboard', 2, 9], [3, 5, 'pedals', 4], [7, 'amp', 'keyboard'],
  [6, 'headphones'], ['mic', 5], ['cymbal', 1], [10, 'metronome'],
  [4, 'amp', 8], [3, 'cymbal', 2],
];
const ALL = [...GUITARS, ...ACOUSTICS];

export function drawShelves(c, shelves) {
  shelves.forEach((s, i) => {
    box(c, s.x + 0.08, s.y + 0.08, s.w - 0.16, s.h - 0.16, '#7b5638');
    const tall = s.h > s.w, things = LAYOUT[i];
    // 縦の棚ではギターが場所を多く取り、横の棚ではキーボードが2つ分を取る
    const sizes = things.map((t) => (tall ? (typeof t === 'number' ? 1.25 : 0.85) : t === 'keyboard' ? 2 : 1));
    const unit = (tall ? s.h : s.w) / sizes.reduce((a, b) => a + b);
    let at = 0;
    things.forEach((t, n) => {
      const mid = (at + sizes[n] / 2) * unit;
      at += sizes[n];
      c.save();
      c.translate(tall ? s.x + s.w / 2 : s.x + mid, tall ? s.y + mid : s.y + s.h / 2);
      if (typeof t === 'number') { c.scale(1.05, 1.05); drawGuitar(c, ALL[t]); } else PROPS[t](c);
      c.restore();
    });
  });
}
