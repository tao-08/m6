/* =====================================================================
 *  assets/instrument_pick.js — ピックと指の絵（「弾く物」のボタンと、弦の上を動くピック）
 * =====================================================================
 *  形はティアドロップ（351 型）。ナイロンは厚さで色が違う（Dunlop Nylon Standard: .38 白 → 1.0 黒）。
 * ===================================================================== */
const NS = 'http://www.w3.org/2000/svg';
const SHAPE = 'M50 4C78 4 97 15 97 34C97 56 68 100 50 116C32 100 3 56 3 34C3 15 22 4 50 4Z';
const NYLON = [[0.38, '#f6f5f0'], [0.46, '#ece2c4'], [0.6, '#bdbdbd'], [0.73, '#8c8d8f'], [0.88, '#55575a'], [1, '#1f2022']];
const BLOTS = [[28, 28, 15, 10], [66, 22, 12, 8], [58, 52, 19, 12], [34, 68, 10, 14], [75, 44, 9, 11], [50, 90, 11, 9], [20, 46, 8, 7]]; // べっ甲柄
let last = 0;

const node = (name, attrs, ...children) => { const e = document.createElementNS(NS, name); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v); e.append(...children); return e; };
const mix = (a, b, t) => `#${[1, 3, 5].map((i) => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - t) + parseInt(b.slice(i, i + 2), 16) * t).toString(16).padStart(2, '0')).join('')}`;
/** 厚さに一番近い、実物のナイロンの色 */
export const nylonColor = (mm) => NYLON.reduce((best, v) => (Math.abs(v[0] - mm) < Math.abs(best[0] - mm) ? v : best))[1];

/** kind = finger・nylon・celluloid・ultem、mm = 厚さ。先が下を向いた SVG を返す */
export function pickArt(kind, mm = 0.73) {
  const svg = node('svg', { viewBox: '0 0 100 120', 'aria-hidden': 'true', class: 'pick-art' });
  if (kind === 'finger') {
    svg.append(node('path', { d: 'M24 2V74C24 98 36 114 50 114S76 98 76 74V2Z', fill: '#e3ad88' }), node('path', { d: 'M34 78a16 26 0 0 1 32 0v8c0 14-7 22-16 22S34 100 34 86Z', fill: '#f5d9c8' }), node('path', { d: 'M30 34q20 8 40 0', fill: 'none', stroke: '#c58c66', 'stroke-width': 3 }));
    return svg;
  }
  const id = `pick${last += 1}`, base = kind === 'nylon' ? nylonColor(mm) : null;
  const stops = base ? [mix(base, '#ffffff', 0.25), mix(base, '#000000', 0.15)] : kind === 'ultem' ? ['#f3bd55', '#a8660c'] : ['#b96a22', '#5a2a0c'];
  svg.append(node('defs', {},
    node('linearGradient', { id, x2: 1, y2: 1 }, node('stop', { offset: 0, 'stop-color': stops[0] }), node('stop', { offset: 1, 'stop-color': stops[1] })),
    node('clipPath', { id: `${id}c` }, node('path', { d: SHAPE }))),
  node('path', { d: SHAPE, fill: `url(#${id})`, 'fill-opacity': kind === 'ultem' ? 0.9 : 1 }));
  const skin = node('g', { 'clip-path': `url(#${id}c)` });
  if (kind === 'celluloid') BLOTS.forEach(([x, y, rx, ry], i) => skin.append(node('ellipse', { cx: x, cy: y, rx, ry, fill: i % 3 ? '#2a0f04' : '#e39a3c', opacity: i % 3 ? 0.75 : 0.55, transform: `rotate(${i * 37} ${x} ${y})` })));
  if (kind === 'nylon') for (let row = 0; row < 4; row++) for (let x = 30; x <= 70; x += 10) skin.append(node('circle', { cx: x, cy: 20 + row * 8, r: 1.8, fill: mix(base, mm < 0.95 ? '#000000' : '#ffffff', 0.3) })); // すべり止めの粒
  skin.append(node('path', { d: 'M8 30C20 8 60 4 88 18C60 16 30 24 14 52Z', fill: '#fff', opacity: kind === 'nylon' ? 0.14 : 0.3 }));
  svg.append(skin, node('path', { d: SHAPE, fill: 'none', stroke: '#000', 'stroke-opacity': 0.4, 'stroke-width': 1.5 + Math.min(2, mm) * 2 }));
  return svg;
}
