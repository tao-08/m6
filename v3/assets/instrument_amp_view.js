/* =====================================================================
 *  assets/instrument_amp_view.js — アンプの中の絵（真空管を流れる電流と、スピーカーの動き）
 * =====================================================================
 *  値は instrument_amp.js が解いた電流そのもの（amp.probe の並び。1枚は span 秒）。それを 1/100 の速さで再生する。
 *  真空管: まん中のカソードから、両側の板へ電子が飛ぶ。電流が多いほど明るく、速い。下の枠は電流の波形で、
 *  底に付いて平らな所は電流が止まった所、上で平らな所は流れきった所（どちらも歪み）。
 *  どのアンプも実物の配置（instrument_amp_<機種>.js の表）。3D は、中だけの物と外側ごとの物があり、選んだときだけ読み込む。
 *  真空管の外形は JJ のデータシートの寸法と写真（EL34 だけ Philips）に合わせた。
 *  1本に2つ入った真空管の組み合わせは回路図の番号どおり。使わない半分（別のチャンネルの分と、計算で省いた段）は光らせない
 * ===================================================================== */
import { POINTS, columnOf } from './instrument_amp.js';
import { SIZE_DSL, SPACE_DSL, drawDsl, used } from './instrument_amp_dsl.js';
import { drawFlat, sizeOf } from './instrument_amp_flat.js';
import { SPACE_TWIN } from './instrument_amp_twin.js';
import { SPACE_AC30 } from './instrument_amp_ac30.js';
import { SPACE_JC } from './instrument_amp_jc.js';
import { SPACE_SVT } from './instrument_amp_svt.js';
import { SPACE_BASSMAN } from './instrument_amp_bassman.js';
import { SPACE_ORANGE } from './instrument_amp_orange.js';
import { SPACE_HARTKE } from './instrument_amp_hartke.js';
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
const HALVES = ['#ffe27a', '#7ad0ff']; // 押す側と引く側の色
// 外側の太さと、足を除いた高さ（mm）。base = 黒い台の高さ
const SIZE = { small: [22, 49, 0], EL84: [22, 71, 0], EL34: [33, 98, 14], '6L6GC': [38, 100, 16], 6550: [43, 110, 17] };
/** 実物の配置。2D と 3D を1つの表から作る */
const placed = (space) => ({ size: sizeOf(space), draw: (kit) => drawFlat(space, kit), space, whole: true });
const LAYOUT = {
  fender: placed(SPACE_TWIN),
  marshall: { size: SIZE_2203, draw: draw2203, space: SPACE_2203, whole: true },
  dsl: { size: SIZE_DSL, draw: drawDsl, space: SPACE_DSL, whole: true },
  orange: placed(SPACE_ORANGE), vox: placed(SPACE_AC30), jc: placed(SPACE_JC),
  hartke: { ...placed(SPACE_HARTKE), bass: true },
  svt: { ...placed(SPACE_SVT), bass: true }, bassman: { ...placed(SPACE_BASSMAN), bass: true },
};
/** 外側ごと見られるアンプか */
export const hasWhole = (kind) => LAYOUT[kind].whole;
const span = (kind) => (LAYOUT[kind].bass ? 0.034 : 0.017); // 低い E の1周期より長く

export function createAmpView() {
  const root = svg('svg', { class: 'isim-circuit isim-ampview', role: 'img', 'aria-label': 'アンプの中を流れる電流' });
  const box = document.createElement('div'); // 横に長い絵は、スマホでは横に動かして見る
  box.className = 'isim-ampbox'; box.append(root);
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  const made = {}; // 作った3D（アンプごとに1つ）
  let mode = '', kind = '', look = 'flat', knobs = {}, model = null, parts = [], shot = null, next = null, rest = null, tops = [], fresh = 0, frame = 0, head = 0, last = 0;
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
  function wire(ch, d, side, { oneway = false, tube = true, color = '#b87a3d', width = 3.4, when, other } = {}) {
    const flow = svg('path', { d, class: 'isim-circuit__flow', opacity: 0.15 });
    flow.style.stroke = HALVES[side];
    let phase = 0;
    parts.push({ ch, tube, when, other, show(level, swing, dt) {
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

  /* ----- 動き ----- */
  /** 値 → 0〜1（電流）か、-1〜1（電圧と位置）。tube = 0 から上だけの値 */
  function scale(ch, v) { return Math.max(-1, Math.min(1, v / tops[ch])); }
  function step(now) {
    const dt = Math.max(0, Math.min(0.05, (now - last) / 1000)), n = channels();
    last = now;
    head = still.matches ? 0.25 : head + dt / (span(kind) * SLOW);
    if (head >= 1) { head %= 1; if (next) show(next); }
    const at = Math.min(POINTS - 1, Math.floor(head * POINTS));
    const column = knobs.jack && columnOf(kind, knobs.jack);
    for (const { ch: own, tube, when, other, show: move } of parts) {
      if (!used(when, mode)) { move(0, 0, 0); continue; }
      const ch = other?.[column] ?? own, v = shot[at * n + ch], level = scale(ch, v);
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
  async function three() {
    const own = kind, way = look, key = `${way}:${own}`, stale = () => kind !== own || look !== way;
    root.classList.remove('is-wide'); root.replaceChildren();
    try {
      if (!made[key]) {
        const [{ createInside }, whole] = await Promise.all([import('./instrument_amp_3d.js'), way === 'whole' && import('./instrument_amp_whole.js')]);
        const { space } = LAYOUT[own];
        made[key] ||= createInside(space, whole ? whole.createWhole(own, space) : null);
      }
    } catch { if (!stale()) { kind = ''; self.draw(own, 'flat', mode, knobs); } return; } // 3D が使えない環境では平面
    if (stale()) return;
    model = made[key];
    self.turn(knobs);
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
    /** how = flat（平面）・inside（中の3D）・whole（外側ごとの3D）。way = チャンネル（使わない道は光らせない） */
    draw(to, how = 'flat', way = '', turned = {}) {
      mode = way; knobs = turned;
      if (to === kind && how === look) { self.turn(knobs); return; }
      kind = to; look = how; model = null; parts = []; shot = next = null; tops = []; head = 0;
      cancelAnimationFrame(frame); frame = 0;
      box.replaceChildren(root);
      if (look !== 'flat') { three(); return; }
      const { size: [w, h], draw } = LAYOUT[kind];
      root.setAttribute('viewBox', `0 0 ${w} ${h}`); root.classList.add('is-wide');
      root.replaceChildren(svg('rect', { width: w, height: h, rx: 12, fill: '#1d2422' }), ...draw({ svg, text, wire, bottle, cell, scope, speaker, lamp, SIZE }));
    },
    /** 外側のノブを、つまみに合わせて回す */
    turn(to) { knobs = to; if (!model?.turn) return; if (mode) model.setMode(mode); model.turn(knobs); model.draw(); },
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
