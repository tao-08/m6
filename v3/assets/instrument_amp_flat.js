/* =====================================================================
 *  assets/instrument_amp_flat.js — アンプの中の平面の絵。3D と同じ表（SPACE）から描く
 * =====================================================================
 *  上の段 = 裏から見た真空管とトランス（真空管の無いアンプでは省く）、下の段 = シャーシの開いている側から見た中身。
 *  表の形は instrument_amp_3d.js の createInside の説明。平面だけで使う値は type（真空管の名前）と names（つまみの名前）
 * ===================================================================== */
import { route } from './instrument_amp_2203.js';

const WIDE = 832, ROOM = 732; // 絵の幅、シャーシに使う幅
/** 部品の表 [種類, x, y] を、3D と平面で使う形にする。shape = 種類 → [幅, 高さ, 色, 厚み, 帯]（幅と高さは写真の px）。y = 付いている板の高さ */
export const lay = (shape, list, y) => list.map(([kind, x, py]) => { const [w, h, color, tall = 0.26, bar = false] = shape[kind]; return { x, y: py, w, h, color, tall, bar, under: y - 0.03 }; });

const plan = (space) => {
  const [left, right, rear, face] = space.walls, K = ROOM / (right - left), mm = space.px * 0.0342 * K; // mm = 1mm が絵で何 px か
  const upper = space.valves.length > 0, tall = Math.max(0, ...space.valves.map((v) => v.size[1]), ...(space.iron || []).filter((i) => !i.under).map((i) => i.size[2]));
  // 前と後ろの列が重なって見える機種は、小さい真空管を1つ下の段に並べる
  const near = (a, b) => Math.abs(a.at[0] - b.at[0]) * K < (a.size[0] + b.size[0]) * mm / 2 + 6 && Math.abs(a.at[1] - b.at[1]) * K > 12;
  const small = space.valves.filter((v) => v.size[1] < 60), shelf = small.some((v) => space.valves.some((o) => o.size[1] >= 60 && near(v, o))) ? Math.round(Math.max(...small.map((v) => v.size[1])) * mm + 72) : 0;
  const TOP = upper ? Math.round(tall * mm + 62) : 0, BELOW = upper ? TOP + 46 + shelf : 8, low = BELOW + (face - rear) * K;
  return { K, mm, upper, shelf, TOP, BELOW, low, X: (px) => (px - left) * K, Y: (py) => BELOW + (py - rear) * K, high: Math.round(low + (space.pots.length ? 40 : 12)) };
};
export const sizeOf = (space) => [WIDE, plan(space).high];

/** kit = instrument_amp_view.js の部品 */
export function drawFlat(space, { svg, text, wire, bottle, cell, scope, speaker, lamp }) {
  const { K, mm, upper, shelf, TOP, BELOW, low, X, Y } = plan(space), [left, right, rear, face] = space.walls;
  const back = [], deck = [], front = [], glass = [];
  const rect = (x, y, width, height, fill, more = {}) => svg('rect', { x, y, width, height, fill, ...more });
  const area = ([x0, y0, x1, y1], fill, more) => rect(X(x0), Y(y0), (x1 - x0) * K, (y1 - y0) * K, fill, { rx: 1.5, stroke: '#0b1a15', ...more });

  /* 下の段の板 */
  deck.push(rect(0, BELOW, ROOM, low - BELOW, space.floor || '#8d8a6d', { rx: 2 }), rect(0, BELOW, ROOM, 5, '#0004'), rect(0, low - 5, ROOM, 5, '#0004'));
  if (upper) deck.push(rect(0, TOP, ROOM, 5, '#a7a48f'), rect(0, TOP + 5, ROOM, 37, space.panel || '#8f9296'), rect(0, TOP + 5, ROOM, 5, '#fff3'));
  if (shelf) deck.push(rect(0, TOP + 42 + shelf - 4, ROOM, 4, '#a7a48f'));

  /* トランスなど。上の段は後ろから見た形、シャーシの中の物は真上から見た形 */
  for (const { kind, at: [px, py], size: [w, d, h], color, name, under } of space.iron || []) {
    if (under || !upper) {
      const [cx, cy, a, b] = [X(px), Y(py), w * mm, d * mm];
      deck.push(kind === 'can' ? svg('circle', { cx, cy, r: a / 2, fill: color || '#25307a', stroke: '#0f1211' }) : rect(cx - a / 2, cy - b / 2, a, b, color || '#4a4e53', { rx: 3, stroke: '#0f1211' }));
      if (kind === 'can') deck.push(svg('circle', { cx, cy, r: a * 0.37, fill: '#c9ccd0' })); else if (kind !== 'box') deck.push(rect(cx - a * 0.36, cy - b * 0.36, a * 0.72, b * 0.72, '#d9b04a', { rx: 4 }));
      if (name) front.push(text(cx, cy + 4, name, 11));
      continue;
    }
    const [x, a, b] = [X(px), w * mm, h * mm];
    if (kind === 'bell') back.push(rect(x - a / 2, TOP - b, a, b, '#4a4e53', { rx: 2, stroke: '#0f1211' }), rect(x - a * 0.4, TOP - b * 0.94, a * 0.8, b * 0.86, color || '#8b8f89', { rx: 9 }));
    else if (kind === 'can') back.push(rect(x - a / 2, TOP - b, a, b, color || '#2b5f9e', { rx: 3, stroke: '#0f1211' }), svg('ellipse', { cx: x, cy: TOP - b + 1, rx: a / 2, ry: 3, fill: '#1c2024' }));
    else back.push(rect(x - a / 2, TOP - b, a, b, color || '#6f736f', { rx: 3, stroke: '#0f1211' }));
    if (name) back.push(text(x, TOP - b - 6, name, 11));
  }

  for (const b of space.boards) deck.push(area(b.at, b.color, b.clear ? { opacity: Math.min(1, b.clear + 0.2) } : {}));
  for (const { at: [px, py], size } of space.valves) {
    const r = (size[2] ? 17 : 11) * mm, cx = X(px), cy = Y(py), pins = size[2] ? 8 : 9;
    deck.push(svg('circle', { cx, cy, r, fill: space.socket, stroke: '#2d1b14' }), svg('circle', { cx, cy, r: r * 0.33, fill: '#17100d' }));
    for (let n = 0; n < pins; n++) { const a = (n + 0.5) / (pins === 8 ? 8 : 9.6) * 2 * Math.PI; deck.push(svg('circle', { cx: cx + Math.cos(a) * r * 0.7, cy: cy + Math.sin(a) * r * 0.7, r: 1.3, fill: '#d6d7cf' })); }
  }
  for (const { x, y, w, h, color, bar } of space.parts) {
    const [a, b, cx, cy] = [w * K, h * K, X(x), Y(y)], long = b >= a;
    deck.push(svg('path', { d: long ? `M${cx} ${cy - b / 2 - 3}v${b + 6}` : `M${cx - a / 2 - 3} ${cy}h${a + 6}`, stroke: '#c9cbc6', 'stroke-width': 0.9 }), rect(cx - a / 2, cy - b / 2, a, b, color, { rx: 1.2, stroke: '#0b1a15', 'stroke-width': 0.5 }));
    if (bar === true) for (const [at, c] of [[0.22, '#e8c04a'], [0.45, '#1b1512'], [0.68, '#e08a35']]) deck.push(long ? rect(cx - a / 2, cy - b / 2 + b * at, a, 1.4, c) : rect(cx - a / 2 + a * at, cy - b / 2, 1.4, b, c));
  }

  /* 線 */
  const wires = space.roads.flatMap(({ ch, points, color, side = 0, ...rest }) => wire(ch, route(points, X, Y), side, { color: space.wires[color], width: 2.4, ...rest }));

  /* つまみ */
  space.pots.forEach((px, i) => {
    const x = X(px), w = Math.min(15 * mm, 26);
    front.push(rect(x - w / 2, low - 5, w, 7, '#6e7276', { rx: 1 }), rect(x - w * 0.32, low + 22, w * 0.64, 11, '#1a1b1e', { rx: 2, stroke: '#585b60' }));
    if (space.names?.[i]) front.push(text(x, low + 16, space.names[i], space.names[i].length > 4 ? 9 : 11));
  });

  /* 光る部品（トランジスタ・IC・ダイオード） */
  for (const { at: [px, py], size: [w, d], color = '#1b1c1f', ch, side = 0, tube = true, round, name, wave } of space.lamps || []) {
    const [cx, cy, a, b] = [X(px), Y(py), w * mm, d * mm], make = (fill, more) => (round ? svg('ellipse', { cx, cy, rx: a / 2, ry: b / 2, fill, ...more }) : rect(cx - a / 2, cy - b / 2, a, b, fill, { rx: 2, ...more }));
    front.push(make(color, { stroke: '#c9cbc6', 'stroke-width': 0.7 }));
    if (ch !== undefined) front.push(lamp(ch, make(side ? '#7ad0ff' : '#ffe27a', { opacity: 0, class: 'isim-ampview__lamp' }), tube));
    if (wave) { const [wx, wy] = [X(wave[0]), Y(wave[1])]; front.push(...scope(wx - 26, wy - 12, 52, 24, ch, side, !tube)); if (name) front.push(text(wx, wy + 23, name, 11)); }
    else if (name) front.push(text(cx, cy + b / 2 + 11, name, 11));
  }

  /* 真空管と波形 */
  const tops = new Map(); // 出力管の側 → 波形を置く場所
  for (const v of [...space.valves].map((v, i) => ({ name: `V${i + 1}`, ...v })).sort((a, b) => a.at[1] - b.at[1])) {
    const x = X(v.at[0]), small = !v.size[2] && v.cells.length > 1, foot = shelf && v.size[1] < 60 ? TOP + 38 + shelf : TOP, head = foot - v.size[1] * mm;
    glass.push(bottle(x, foot, v.size, mm, (y, h, w) => v.cells.flatMap(([ch, side, dark], half) => cell(ch, small ? x + (half ? 1 : -1) * w * 0.215 : x, y, w * (small ? 0.24 : 0.5), h, side, dark))));
    glass.push(text(x, head - (v.type ? 15 : 5), v.name, 12), ...(v.type ? [text(x, head - 5, v.type, 9)] : []));
    if (small) { const live = v.cells.map((c, half) => [c, half]).filter(([c]) => !c[2]), w = Math.min(24, v.size[0] * mm); live.forEach(([[ch, side]], i) => glass.push(...scope(x - (live.length * (w + 1)) / 2 + i * (w + 1), head - 52, w, 24, ch, side))); }
    else for (const [ch, side, dark] of v.cells) if (!dark) { const t = tops.get(ch) || { side, xs: [], y: head }; t.xs.push(x); t.y = Math.min(t.y, head); tops.set(ch, t); }
  }
  for (const [ch, { side, xs, y }] of tops) { // 2つの側の真空管が互い違いに並ぶときは、上下にずらす
    const mid = xs.reduce((a, b) => a + b, 0) / xs.length, crossed = [...tops.values()].some((o) => o.side !== side && Math.min(...o.xs) < Math.max(...xs) && Math.max(...o.xs) > Math.min(...xs));
    glass.push(...scope(mid - 36 + (crossed ? (side ? 40 : -40) : 0), Math.max(4, y - 50), 72, 20, ch, side));
  }

  /* スピーカー（箱は別） */
  const sy = upper ? Math.max(70, TOP - 50) : Math.min(110, (BELOW + low) / 2), from = upper ? `M${X(space.jack)} ${TOP + 26}V${TOP + 44}H739V${sy}H760` : `M${X(space.jack)} ${BELOW + 4}V4H739V${sy}H760`;
  const cord = wire(space.cone, from, 0, { tube: false, color: '#17181b', width: 3.4 });
  if (upper) deck.push(svg('circle', { cx: X(space.jack), cy: TOP + 26, r: 7, fill: '#1c1d20', stroke: '#5b5e63', 'stroke-width': 1.5 }), svg('circle', { cx: X(space.jack), cy: TOP + 26, r: 2.6, fill: '#000' }));
  return [...back, ...deck, ...wires, ...front, ...cord, ...glass, ...speaker(space.cone, 786, sy, 36), ...scope(746, sy + 48, 78, 28, space.cone, 0, true), text(785, sy + 90, 'スピーカー', 12)];
}
