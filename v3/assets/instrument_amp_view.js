/* =====================================================================
 *  assets/instrument_amp_view.js — アンプの中の絵（真空管を流れる電流と、スピーカーの動き）
 * =====================================================================
 *  値は instrument_amp.js が解いた電流そのもの（amp.probe の並び。1枚は span 秒）。それを 1/100 の速さで再生する。
 *  真空管: まん中のカソードから、両側の板へ電子が飛ぶ。電流が多いほど明るく、速い。下の枠は電流の波形で、
 *  底に付いて平らな所は電流が止まった所、上で平らな所は流れきった所（どちらも歪み）。
 *  JCM800 と JCM2000 は実物の配置で、3D もある（選んだときだけ読み込む）。ほかは見やすく並べた図。
 *  外形は JJ のデータシートの寸法と写真（EL34 だけ Philips）に合わせた。小さい真空管は見やすいように、出力管より大きい縮尺で描く。
 *  1本に2つ入った真空管の組み合わせは回路図の番号どおり。使わない半分（別のチャンネルの分と、SVT の計算で省いた V1 のフォロワ）は光らせない
 * ===================================================================== */
import { POINTS } from './instrument_amp.js';
import { SIZE_DSL, SPACE_DSL, drawDsl, used } from './instrument_amp_dsl.js';
import { drawFlat, sizeOf } from './instrument_amp_flat.js';
import { SIZE_2203, SPACE_2203, draw2203 } from './instrument_amp_2203.js';

const NS = 'http://www.w3.org/2000/svg';
const svg = (tag, attrs = {}, ...children) => {
  const node = document.createElementNS(NS, tag);
  for (const [key, v] of Object.entries(attrs)) node.setAttribute(key, String(v));
  node.append(...children.filter(Boolean));
  return node;
};
const text = (x, y, words, size = 9.5) => { const node = svg('text', { x, y, 'text-anchor': 'middle', 'font-size': size, 'font-weight': 700 }); node.textContent = words; return node; };

const SLOW = 100; // 何倍ゆっくり見せるか
const [W, H] = [340, 336];
const HALVES = ['#ffe27a', '#7ad0ff']; // 押す側と引く側の色
// 外側の太さと、足を除いた高さ（mm）。base = 黒い台の高さ
const SIZE = { small: [22, 49, 0], EL84: [22, 71, 0], EL34: [33, 98, 14], '6L6GC': [38, 100, 16], 6550: [43, 110, 17] };
// pre = 小さい真空管 [名前, 使っている半分の数]。最後の2つの電流が、出力管の2つの側へ行く
/** 実物の配置。2D と 3D を1つの表から作る */
const placed = (space) => ({ real: { size: sizeOf(space), draw: (kit) => drawFlat(space, kit), space } });
const LAYOUT = {
  fender: { pre: [['12AX7', 2], ['12AT7', 2]], out: ['6L6GC', 2] },
  marshall: { real: { size: SIZE_2203, draw: draw2203, space: SPACE_2203 } }, // 実物の配置
  dsl: { real: { size: SIZE_DSL, draw: drawDsl, space: SPACE_DSL } },
  vox: { pre: [['12AX7', 1], ['12AX7', 2], ['12AX7', 2]], out: ['EL84', 2] },
  svt: { pre: [['12AX7', 1], ['12AX7', 2], ['12AX7', 2], ['12DW7', 2], ['12BH7', 2], ['12BH7', 2]], out: ['6550', 3], bass: true },
  bassman: { pre: [['12AY7', 1], ['12AX7', 2], ['12AX7', 2]], out: ['6L6GC', 1], bass: true },
  jc: { solid: true },
};
/** 3D で見られるアンプか */
export const hasSolid = (kind) => !!LAYOUT[kind]?.real;
const span = (kind) => (LAYOUT[kind].bass ? 0.034 : 0.017); // 低い E の1周期より長く

export function createAmpView() {
  const root = svg('svg', { viewBox: `0 0 ${W} ${H}`, class: 'isim-circuit isim-ampview', role: 'img', 'aria-label': 'アンプの中を流れる電流' });
  const box = document.createElement('div'); // 横に長い絵は、スマホでは横に動かして見る
  box.className = 'isim-ampbox'; box.append(root);
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  const made = {}; // 作った3D（アンプごとに1つ）
  let mode = '', kind = '', deep = false, model = null, parts = [], shot = null, next = null, rest = null, tops = [], fresh = 0, frame = 0, head = 0, last = 0;
  const channels = () => shot.length / POINTS;

  /* ----- 部品 ----- */
  /** 電子が飛ぶ所。x = 中心、w = 板の間の幅。side = 色 */
  function cell(ch, x, y, w, h, side, unlit = false) {
    const rows = Math.max(4, Math.round(h / 5)), half = w / 2;
    const d = Array.from({ length: rows }, (_, i) => { const at = y + h * (i + 0.5) / rows; return `M${x} ${at}H${x + half}M${x} ${at}H${x - half}`; }).join('');
    const flow = svg('path', { d, class: 'isim-ampview__electrons', stroke: HALVES[side], opacity: 0 });
    const glow = svg('rect', { x: x - half, y, width: w, height: h, fill: HALVES[side], opacity: 0 });
    let phase = 0;
    if (!unlit) parts.push({ ch, tube: true, show(level, _, dt) {
      phase = (phase + dt * 26 * level) % 6;
      flow.setAttribute('opacity', Math.min(1, level * 1.5).toFixed(3));
      flow.setAttribute('stroke-width', (0.8 + 1.4 * level).toFixed(2));
      flow.setAttribute('stroke-dashoffset', (-phase).toFixed(2));
      glow.setAttribute('opacity', (0.4 * level).toFixed(3));
    } });
    const wall = (at) => svg('rect', { x: at, y, width: 2.4, height: h, rx: 0.8, fill: '#7b808a' });
    return [svg('rect', { x: x - half, y, width: w, height: h, fill: '#101216' }), glow, flow, wall(x - half - 2.4), wall(x + half),
      svg('rect', { x: x - 1.1, y: y - 1, width: 2.2, height: h + 2, rx: 1, fill: unlit ? '#6b5646' : '#ff8a3a', class: unlit ? '' : 'isim-ampview__heat' })];
  }
  /** ガラスの管。上の銀色はゲッター */
  function bottle(x, foot, [mm, tall, base], k, cells) {
    const w = mm * k, h = tall * k, low = foot - base * k, top = foot - h, r = w * 0.42, tip = base ? 0 : 3.5 * k;
    const glass = `M${x - w / 2} ${low}V${top + tip + r}Q${x - w / 2} ${top + tip} ${x - (tip ? 2.5 : r * 0.5)} ${top + tip}${tip ? `L${x} ${top}L${x + 2.5} ${top + tip}` : `H${x + r * 0.5}`}Q${x + w / 2} ${top + tip} ${x + w / 2} ${top + tip + r}V${low}Z`;
    const silver = h * 0.17, inner = top + tip + silver + 5;
    return svg('g', {},
      svg('path', { d: glass, fill: '#c9dcea', 'fill-opacity': 0.13 }),
      svg('path', { d: `M${x - w / 2} ${top + tip + silver}V${top + tip + r}Q${x - w / 2} ${top + tip} ${x} ${top + tip}Q${x + w / 2} ${top + tip} ${x + w / 2} ${top + tip + r}V${top + tip + silver}Q${x} ${top + tip + silver * 0.72} ${x - w / 2} ${top + tip + silver}Z`, fill: '#aeb4bd', 'fill-opacity': 0.8 }),
      ...cells(inner, low - inner - 5, w),
      svg('path', { d: glass, fill: 'none', stroke: '#dfeaf2', 'stroke-opacity': 0.75, 'stroke-width': 1 }),
      svg('path', { d: `M${x - w * 0.36} ${top + tip + r}V${low - 6}`, stroke: '#fff', 'stroke-opacity': 0.35, 'stroke-width': 1.4, 'stroke-linecap': 'round' }),
      base ? svg('rect', { x: x - w * 0.46, y: low, width: w * 0.92, height: base * k, rx: 2, fill: '#1b1b1f', stroke: '#3a3a41' }) : null);
  }
  /** 流れる量だけ光る部品 */
  const lamp = (ch, node, tube = false) => { parts.push({ ch, tube, show(level) { node.setAttribute('opacity', Math.min(1, level).toFixed(3)); } }); return node; };
  /** 波形の枠。mid = 0 をまん中にする（電圧と位置） */
  function scope(x, y, w, h, ch, side, mid = false) {
    const line = svg('path', { fill: 'none', stroke: HALVES[side], 'stroke-width': 1.2, 'stroke-linejoin': 'round' }), dot = svg('circle', { r: 1.9, fill: '#fff', opacity: 0 });
    const at = (v) => (mid ? y + h / 2 - v * (h / 2 - 2) : y + h - 2 - v * (h - 4));
    parts.push({ ch, tube: !mid, trace(read) {
      let d = '';
      for (let i = 0; i < POINTS; i += 2) d += `${i ? 'L' : 'M'}${(x + 1 + (w - 2) * i / (POINTS - 2)).toFixed(1)} ${at(read(i)).toFixed(1)}`;
      line.setAttribute('d', d);
    }, show(level, swing) { dot.setAttribute('cx', (x + 1 + (w - 2) * head).toFixed(1)); dot.setAttribute('cy', at(mid ? swing : level).toFixed(1)); dot.setAttribute('opacity', 1); } });
    return [svg('rect', { x, y, width: w, height: h, rx: 2.5, fill: '#0c1411', stroke: '#33413a' }), line, dot];
  }
  /** 信号の線。ch の揺れに合わせて、粒が行ったり来たりする */
  function wire(ch, d, side, { oneway = false, tube = true, color = '#b87a3d', width = 3.4, when } = {}) {
    const flow = svg('path', { d, class: 'isim-circuit__flow', opacity: 0.15 });
    flow.style.stroke = HALVES[side];
    let phase = 0;
    parts.push({ ch, tube, when, show(level, swing, dt) {
      const size = oneway ? level : Math.abs(swing);
      phase = oneway ? (phase - dt * 60 * level) % 14 : swing * 10;
      flow.setAttribute('opacity', (0.12 + 0.88 * Math.min(1, size * 1.6)).toFixed(3));
      flow.setAttribute('stroke-width', (1.4 + 1.8 * Math.min(1, size)).toFixed(2));
      flow.setAttribute('stroke-dashoffset', phase.toFixed(2));
    } });
    return [svg('path', { d, fill: 'none', stroke: color, 'stroke-width': width, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }), flow];
  }
  /** 横から見たスピーカー。コーンは計算どおりに前後へ動く */
  function speaker(ch, x, y, r) {
    const cone = svg('path', { d: `M${x - 5} ${y - r * 0.24}L${x + 13} ${y - r}V${y + r}L${x - 5} ${y + r * 0.24}Z`, fill: '#4a4038', stroke: '#8d7b69' }), coil = svg('rect', { x: x - 13, y: y - r * 0.24, width: 9, height: r * 0.48, fill: '#c4622d' });
    const moving = svg('g', {}, coil, cone);
    parts.push({ ch, tube: false, show(_, swing) { moving.setAttribute('transform', `translate(${(swing * 5).toFixed(2)} 0)`); } });
    return [svg('rect', { x: x - 24, y: y - r * 0.55, width: 14, height: r * 1.1, rx: 2, fill: '#26262b', stroke: '#4b4b54' }), moving, svg('path', { d: `M${x - 10} ${y - r * 0.55}L${x + 14} ${y - r - 2}M${x - 10} ${y + r * 0.55}L${x + 14} ${y + r + 2}`, stroke: '#9a9ea8', 'stroke-width': 2, fill: 'none' })];
  }
  const jack = (x, y) => [svg('circle', { cx: x, cy: y, r: 7, fill: '#b9bcc4', stroke: '#83868f', 'stroke-width': 1.5 }), svg('circle', { cx: x, cy: y, r: 3.2, fill: '#17171a' })];
  const board = () => svg('rect', { width: W, height: H, rx: 12, fill: '#1d2422' });

  /* ----- 真空管のアンプ ----- */
  function tubes({ pre, out: [name, pairs] }) {
    const nodes = [], wires = [], count = pre.reduce((n, [, used]) => n + used, 0);
    const pitch = Math.min(80, 304 / pre.length), foot = 92, line = 98, start = 28;
    let ch = 1, from = 14;
    pre.forEach(([label, used], i) => {
      const x = start + pitch * (i + 0.5), own = ch, last = i === pre.length - 1, k = 1.5;
      // 位相反転の後の2つは、押す側と引く側
      const side = (h) => (count - (own + h - 1) <= 2 && !(name === '6550') ? (own + h - 1) - (count - 2) : name === '6550' && i >= pre.length - 2 ? i - (pre.length - 2) : 0);
      wires.push(...wire(i ? own - 1 : 0, `M${from} ${line}H${x}`, 0, { tube: i > 0 }));
      nodes.push(bottle(x, foot, SIZE.small, k, (y, h, w) => [0, 1].flatMap((half) => cell(own + half, x + (half ? 1 : -1) * w * 0.215, y, w * 0.24, h, half < used ? side(half) : 0, half >= used))));
      for (let half = 0; half < used; half++) nodes.push(...scope(used > 1 ? x - 22.5 + 23 * half : x - 11, 104, 22, 20, own + half, side(half)));
      nodes.push(text(x, 135, label));
      from = x; ch += used;
      if (last) from = x;
    });
    // 出力管へ。a・b = 2つの側へ行く電流の番号
    const [a, b] = name === '6550' ? [count - 2, count] : [count - 1, count], size = SIZE[name], room = 252, gap = pairs > 2 ? 3 : 8;
    const k = Math.min(1.2, (room - gap * (pairs * 2 + 1)) / (pairs * 2 * size[0])), base = 288, w = size[0] * k + gap, left = 12 + (room - w * pairs * 2 - 8) / 2;
    const place = (side, i) => left + side * (w * pairs + 8) + w * (i + 0.5), top = base - size[1] * k;
    const right = W - 8;
    [a, b].forEach((sent, side) => {
      const xs = Array.from({ length: pairs }, (_, i) => place(side, i)), y = 142 + side * 5, edge = 5 + side * 4, low = 294 + side * 4;
      wires.push(...wire(sent, `M${from} ${line}H${right - side * 4}V${y}H${edge}V${low}H${xs[pairs - 1]}`, side));
      const power = count + 1 + side, bus = Math.max(153, top - 9) + side * 4;
      wires.push(...wire(power, `${xs.map((x) => `M${x} ${top + 4}V${bus}`).join('')}M${xs[0]} ${bus}H${286 + side * 22}V${184}`, side, { oneway: true }));
      for (const x of xs) nodes.push(bottle(x, base, size, k, (y0, h, wide) => cell(power, x, y0, wide * 0.5, h, side)));
      nodes.push(...scope((xs[0] + xs[pairs - 1]) / 2 - 27, 303, 54, 20, power, side));
    });
    nodes.push(text((place(0, 0) + place(1, pairs - 1)) / 2, 333, pairs > 1 ? `${name} × ${pairs * 2}` : `${name} × 2`));
    // 出力トランスとスピーカー
    const tx = 297, cone = count + 3;
    nodes.push(svg('rect', { x: tx - 23, y: 184, width: 46, height: 40, rx: 2, fill: '#5b5f68', stroke: '#83868f' }), svg('path', { d: `M${tx - 21} 190h42M${tx - 21} 218h42`, stroke: '#3b3e45', 'stroke-width': 3 }), svg('rect', { x: tx - 15, y: 194, width: 30, height: 20, rx: 2, fill: '#c4622d' }), svg('path', { d: `M${tx - 10} 194v20M${tx - 5} 194v20M${tx} 194v20M${tx + 5} 194v20M${tx + 10} 194v20`, stroke: '#e9a06b' }), text(tx, 236, 'トランス'));
    wires.push(...wire(cone, `M${tx - 23} 214H${tx - 30}V272H${tx - 24}`, 0, { tube: false }));
    nodes.push(...speaker(cone, tx, 272, 27), ...scope(tx - 27, 303, 54, 20, cone, 0, true), text(tx, 333, 'スピーカー'));
    root.replaceChildren(board(), ...wires, ...jack(14, line), ...nodes);
  }

  /* ----- トランジスタのアンプ（JC） ----- */
  function solid() {
    const nodes = [], wires = [], y = 74, chips = [['入力', 1], ['歪み', 2], ['増幅', 4]], x = [70, 140, 270];
    let from = 14;
    chips.forEach(([label, ch], i) => {
      wires.push(...wire(i ? 1 : 0, `M${from} ${y + 12}H${x[i]}`, 0, { tube: i > 0 })); // 元の音は、歪みを通らない道でも後の段へ行く
      // FET（足が3本の小さい部品）
      const body = `M${x[i] - 13} ${y}V${y - 22}q0 -5 5 -5h16q5 0 5 5V${y}Z`;
      nodes.push(svg('path', { d: `M${x[i] - 8} ${y}v13M${x[i]} ${y}v13M${x[i] + 8} ${y}v13`, stroke: '#b9bcc4', 'stroke-width': 1.8 }), svg('path', { d: body, fill: '#26262b', stroke: '#4b4b54' }), lamp(ch, svg('path', { d: body, fill: HALVES[0], opacity: 0, class: 'isim-ampview__lamp' }), true), ...scope(x[i] - 25, 96, 50, 24, ch, 0), text(x[i], 133, label));
      from = x[i];
    });
    // 歪みのダイオード（向かい合わせの2本）
    nodes.push(...[0, 1].flatMap((n) => { const dx = 197 + n * 18; return [svg('path', { d: `M${dx} 42V86`, stroke: '#b9bcc4', 'stroke-width': 1.6 }), svg('rect', { x: dx - 4, y: 52, width: 8, height: 20, rx: 3, fill: '#d9803a' }), svg('rect', { x: dx - 4, y: n ? 66 : 54, width: 8, height: 3, fill: '#1b1b1f' }), lamp(3, svg('rect', { x: dx - 5, y: 51, width: 10, height: 22, rx: 4, fill: '#ffb52e', opacity: 0, class: 'isim-ampview__lamp' }))]; }), ...scope(181, 96, 50, 24, 3, 0, true), text(206, 133, 'ダイオード'));
    [0, 1].forEach((side) => {
      const cx = 70 + side * 100, ch = 5 + side;
      wires.push(...wire(4, `M270 ${y + 12}H${W - 10 - side * 4}V${146 + side * 5}H${cx}V178`, side), ...wire(ch, `M${cx} 246V${262 + side * 5}H258`, side, { oneway: true }));
      nodes.push(svg('path', { d: `M${cx - 9} 240v14M${cx} 240v14M${cx + 9} 240v14`, stroke: '#b9bcc4', 'stroke-width': 2.4 }), svg('rect', { x: cx - 24, y: 178, width: 48, height: 64, rx: 3, fill: '#26262b', stroke: '#4b4b54' }), svg('circle', { cx, cy: 192, r: 5, fill: '#1d2422', stroke: '#83868f' }), lamp(ch, svg('rect', { x: cx - 24, y: 178, width: 48, height: 64, rx: 3, fill: HALVES[side], opacity: 0, class: 'isim-ampview__lamp' }), true), ...scope(cx - 27, 280, 54, 24, ch, side), text(cx, 318, 'トランジスタ'));
    });
    nodes.push(...speaker(7, 284, 236, 34), ...scope(257, 280, 54, 24, 7, 0, true), text(284, 318, 'スピーカー'));
    root.replaceChildren(board(), ...wires, ...jack(14, y + 12), ...nodes);
  }

  /* ----- 動き ----- */
  /** 値 → 0〜1（電流）か、-1〜1（電圧と位置）。tube = 0 から上だけの値 */
  function scale(ch, v) { return Math.max(-1, Math.min(1, v / tops[ch])); }
  function step(now) {
    const dt = Math.max(0, Math.min(0.05, (now - last) / 1000)), n = channels();
    last = now;
    head = still.matches ? 0.25 : head + dt / (span(kind) * SLOW);
    if (head >= 1) { head %= 1; if (next) show(next); }
    const at = Math.min(POINTS - 1, Math.floor(head * POINTS));
    for (const { ch, tube, when, show: move } of parts) {
      if (!used(when, mode)) { move(0, 0, 0); continue; }
      const v = shot[at * n + ch], level = scale(ch, v);
      move(tube ? Math.max(0, level) : Math.abs(level), tube ? Math.max(-1, Math.min(1, (v - rest[ch]) / (tops[ch] - rest[ch]))) : level, dt);
    }
    model?.draw();
    const live = box.isConnected && !box.hasAttribute('hidden');
    if (live && now - fresh > 400 && next) show(next); // 音が止まったら、最後の1枚（音が無いとき）で止める
    else if (now - fresh > 400) { frame = 0; return; }
    frame = live ? requestAnimationFrame(step) : 0;
  }
  const loud = (w) => { let most = 0; for (let i = 0; i < w.length; i += w.length / POINTS) most = Math.max(most, Math.abs(w[i])); return most; };
  function trace() {
    const n = channels();
    for (const { ch, trace: line } of parts) line?.((i) => scale(ch, shot[i * n + ch]));
  }
  /** 3D。波形は下にまとめて置く */
  async function three(real) {
    const own = kind;
    root.classList.remove('is-wide'); root.replaceChildren();
    try { made[own] ||= (await import('./instrument_amp_3d.js')).createInside(real.space); } catch { if (kind === own && deep) { kind = ''; self.draw(own); } return; } // 3D が使えない環境では平面
    if (kind !== own || !deep) return;
    model = made[own];
    const nodes = [], wide = 440, unit = (wide - 8) / model.strip.reduce((n, [, list]) => n + (list.length > 1 ? 3 : 2), 0);
    let x = 4;
    for (const [name, list, wave = false] of model.strip) {
      const w = unit * (list.length > 1 ? 3 : 2) - 6, each = (w - 2 * (list.length - 1)) / list.length;
      list.forEach(([ch, side], i) => nodes.push(...scope(x + 3 + i * (each + 2), 6, each, 30, ch, side, name === 'スピーカー' || wave)));
      nodes.push(text(x + 3 + w / 2, 47, name)); x += w + 6;
    }
    parts.push(...model.parts);
    root.setAttribute('viewBox', `0 0 ${wide} 54`);
    root.replaceChildren(svg('rect', { width: wide, height: 54, rx: 8, fill: '#1d2422' }), ...nodes);
    box.replaceChildren(model.node, root);
    model.draw();
    if (shot) trace();
  }
  function show(wave) { shot = wave; next = null; trace(); }
  const self = {
    node: box, span,
    /** solid = 3D で見せる。mode = チャンネル（使わない道は光らせない） */
    draw(to, solidly = false, way = '') {
      mode = way;
      if (to === kind && solidly === deep) return;
      kind = to; deep = solidly; model = null; parts = []; shot = next = null; tops = []; head = 0;
      cancelAnimationFrame(frame); frame = 0;
      const { solid: chips, real } = LAYOUT[kind];
      box.replaceChildren(root);
      if (deep && real) { three(real); return; }
      const [w, h] = real ? real.size : [W, H];
      root.setAttribute('viewBox', `0 0 ${w} ${h}`); root.classList.toggle('is-wide', !!real);
      if (chips) solid(); else if (real) root.replaceChildren(svg('rect', { width: w, height: h, rx: 12, fill: '#1d2422' }), ...real.draw({ svg, text, wire, bottle, cell, scope, speaker, lamp, SIZE })); else tubes(LAYOUT[kind]);
    },
    /** アンプの計算から届いた波形 */
    take(data) {
      if (data.kind !== kind || box.hasAttribute('hidden')) return;
      const wave = data.shot, n = wave.length / POINTS;
      rest = data.rest;
      let grew = false;
      for (let ch = 0; ch < n; ch++) { // 音が無いときの電流の2倍か、これまでの最大を、いっぱいとする
        let most = tops[ch] || Math.max(1e-6, Math.abs(rest[ch]) * 2);
        for (let i = ch; i < wave.length; i += n) most = Math.max(most, Math.abs(wave[i]));
        grew ||= most !== tops[ch]; tops[ch] = most;
      }
      // 1枚を最後まで流してから次へ移る。弾き直して音が大きくなったときだけ、すぐ替える
      if (!shot || !frame || still.matches || loud(wave) > 1.5 * loud(shot) + 1e-3) { show(wave); head = 0; } else { next = wave; if (grew) trace(); }
      fresh = performance.now();
      if (!frame) { last = fresh; frame = requestAnimationFrame(step); }
    },
  };
  return self;
}
