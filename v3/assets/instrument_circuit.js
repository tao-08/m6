/* =====================================================================
 *  assets/instrument_circuit.js — 楽器の回路の絵（部品が並んだ基板）
 * =====================================================================
 *  ピックアップ → トーン → ボリューム → ケーブル → アンプの入力。電流は instrument_voice.js の circuit が計算した値で、
 *  明るさと揺れ幅にする（1/60 秒ごとの大きさ。並びは FLOWS）。音の電流は行ったり来たりするので、光の粒も往復させる。
 * ===================================================================== */
import { FLOWS, FLOW_RATE } from './instrument_voice.js';

const NS = 'http://www.w3.org/2000/svg';
const svg = (tag, attrs = {}, ...children) => {
  const node = document.createElementNS(NS, tag);
  for (const [key, v] of Object.entries(attrs)) node.setAttribute(key, String(v));
  node.append(...children);
  return node;
};
const [HOT, EARTH] = [34, 172]; // 信号の線と、アースの線の高さ
const X = { coil: [[54], [38, 70], [22, 54, 86]], tone: 142, volume: 197, cable: 250, amp: 308 };
const SPAN = 50; // 明るさの幅（dB）。最も強い電流から、これだけ小さいと消える
const SWING = 1.3; // 光の粒が1秒に往復する回数（実際の音よりずっと遅い）
const size = (v, unit) => { const [k, name] = v >= 1e6 ? [1e6, 'M'] : v >= 1e3 ? [1e3, 'k'] : [1, '']; return `${Number((v / k).toPrecision(2))} ${name}${unit}`; };

/** 粒が通る道。2本目からは、アースの線を戻る分 */
const across = (a, b) => `M${a} ${HOT}H${b}M${b} ${EARTH}H${a}`;
const down = (x) => `M${x} ${HOT}V${EARTH}`;
const ROADS = {
  tone: down(X.tone), toVolume: across(X.tone, X.volume), volume: down(X.volume), toCable: across(X.volume, X.cable), cable: down(X.cable),
  amp: `M${X.cable} ${HOT}H${X.amp}V${EARTH}H${X.cable}`,
};

function pot(x) {
  const hand = svg('line', { x1: x, y1: 78, x2: x, y2: 67, stroke: '#1d1d22', 'stroke-width': 3, 'stroke-linecap': 'round' });
  return { node: svg('g', {}, svg('circle', { cx: x, cy: 78, r: 17, fill: '#b9bcc4', stroke: '#83868f', 'stroke-width': 2 }), svg('circle', { cx: x, cy: 78, r: 11, fill: '#ececf0' }), hand), turn: (v) => hand.setAttribute('transform', `rotate(${-140 + 280 * v} ${x} 78)`) };
}

/** onFlow = 電流が変わるたびに、所ごとの強さ 0〜1 と、粒の往復 -1〜1 を受け取る。onTurn(どのつまみ, 位置 0〜1, 手を離したか) = 絵のつまみを回したとき */
export function createBoard(onFlow, onTurn) {
  const root = svg('svg', { viewBox: '0 0 340 210', class: 'isim-circuit', role: 'img', 'aria-label': '回路と電流' });
  const roads = {}, texts = {};
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  const playing = new Map(); // 弦 → { flow, from, until }
  let top = 0, frame = 0, clock = null, tonePot = null, volumePot = null, eqPots = [];

  const label = (x, name, key) => { // 名前と値
    texts[key] = svg('text', { x, y: 204, class: 'isim-circuit__value', 'text-anchor': 'middle', 'font-size': 10 });
    const title = svg('text', { x, y: 190, 'text-anchor': 'middle', 'font-size': 10.5, 'font-weight': 700 });
    title.textContent = name;
    return [title, texts[key]];
  };
  /** 楽器か、使うピックアップが変わったとき。coils = [{ on, turns: 巻き数の割合, wire: 線の太さ mm, thin: コンデンサ越しにつながる }]、active = 電池で動く（ケーブルの前にプリアンプがあり、ボリュームはその後）、late = ボリュームがプリアンプの後にある、eq = プリアンプに低音・中音・高音のつまみがあり、トーンはつながっていない */
  function draw(coils, { active, late, eq }) {
    for (const key of Object.keys(texts)) delete texts[key];
    const xs = X.coil[coils.length - 1], used = xs.filter((_, i) => coils[i].on);
    ROADS.pickup = used.map((x) => `M${x} ${EARTH}V${HOT}`).join('') + (used.length ? `M${used[0]} ${HOT}H${X.tone}M${X.tone} ${EARTH}H${used[0]}` : '');
    const copper = (d) => svg('path', { d, fill: 'none', stroke: '#b87a3d', 'stroke-width': 5, 'stroke-linejoin': 'round' });
    const pads = [...(eq ? [] : [X.tone]), ...(late ? [] : [X.volume]), X.cable, X.amp, ...xs].flatMap((x) => [HOT, EARTH].map((y) => svg('circle', { cx: x, cy: y, r: 4.5, fill: '#d9dbe0' })));
    const coilNodes = coils.flatMap((coil, i) => {
      const x = xs[i], half = 5 + 4 * coil.turns, lines = Math.max(5, Math.round(9 * coil.turns * (0.063 / coil.wire)));
      return [
        copper(`M${x} ${EARTH}V64${coil.on ? `V${HOT}` : ''}`),
        svg('path', { d: coil.on ? `M${x} 62V${HOT}` : `M${x} 60l11 -17`, stroke: '#ececf0', 'stroke-width': 3, 'stroke-linecap': 'round' }), // 切り替えの接点
        ...(coil.thin ? [svg('circle', { cx: x, cy: 51, r: 7, fill: '#d98a2b', stroke: '#a8631a', 'stroke-width': 2 })] : []),
        svg('g', { opacity: coil.on ? 1 : 0.45 },
          svg('rect', { x: x - half, y: 76, width: half * 2, height: 72, rx: 3, fill: '#c4622d' }),
          ...Array.from({ length: lines }, (_, n) => svg('line', { x1: x - half, x2: x + half, y1: 79 + 66 * n / (lines - 1), y2: 79 + 66 * n / (lines - 1), stroke: '#e9a06b', 'stroke-width': Math.max(0.6, coil.wire * 22) })),
          svg('rect', { x: x - 14, y: 70, width: 28, height: 7, rx: 2, fill: '#26262b' }), svg('rect', { x: x - 14, y: 147, width: 28, height: 7, rx: 2, fill: '#26262b' })),
      ];
    });
    tonePot = pot(X.tone); volumePot = pot(X.volume);
    grip(tonePot.node, 'tone', X.tone, 78); grip(volumePot.node, 'volume', X.volume, 78);
    eqPots = eq ? [80, 103, 126].map((y) => { const hand = svg('line', { x1: X.amp, y1: y, x2: X.amp, y2: y - 7, stroke: '#1d1d22', 'stroke-width': 2, 'stroke-linecap': 'round' }); return { node: svg('g', {}, svg('circle', { cx: X.amp, cy: y, r: 9, fill: '#ececf0', stroke: '#83868f', 'stroke-width': 2 }), hand), turn: (v) => hand.setAttribute('transform', `rotate(${-140 + 280 * v} ${X.amp} ${y})`) }; }) : [];
    eqPots.forEach((knob, i) => grip(knob.node, ['low', 'mid', 'high'][i], X.amp, [80, 103, 126][i]));
    for (const name of FLOWS) roads[name] = svg('path', { d: (eq && name === 'tone' ? '' : ROADS[name]) || '', class: 'isim-circuit__flow', opacity: 0 });
    root.replaceChildren(...[
      svg('rect', { width: 340, height: 210, rx: 12, fill: '#1e4a39' }),
      copper(`M${xs[0]} ${HOT}H${X.amp}V${EARTH}H${xs[0]}${eq ? '' : `M${X.tone} ${HOT}V${EARTH}`}${late ? '' : `M${X.volume} ${HOT}V${EARTH}`}`),
      svg('path', { d: `M${X.cable} ${HOT}V96M${X.cable} 108V${EARTH}`, stroke: '#b87a3d', 'stroke-width': 3, 'stroke-dasharray': '4 3' }), // 部品ではなく、線の間に電気がたまる分
      svg('path', { d: `M${X.cable - 11} 97h22M${X.cable - 11} 107h22`, stroke: '#ececf0', 'stroke-width': 3 }),
      !active && svg('path', { d: `M${X.volume + 14} ${HOT}H${X.amp - 12}`, stroke: '#26262b', 'stroke-width': 11, 'stroke-linecap': 'round' }),
      ...pads, ...coilNodes, !eq && tonePot.node, !late && volumePot.node,
      !eq && svg('circle', { cx: X.tone, cy: 130, r: 13, fill: '#d98a2b', stroke: '#a8631a', 'stroke-width': 2 }),
      svg('rect', { x: X.amp - 21, y: 60, width: 42, height: 86, rx: 5, fill: '#26262b' }), ...(eq ? eqPots.map((knob) => knob.node) : [svg('circle', { cx: X.amp, cy: 118, r: 14, fill: '#3b3b43', stroke: '#83868f', 'stroke-width': 2 }), svg('circle', { cx: X.amp, cy: 78, r: 5, fill: '#d9dbe0' })]),
      ...FLOWS.map((name) => roads[name]),
      ...label(54, 'ピックアップ', 'coil'), ...(eq ? [] : label(X.tone, 'トーン', 'tone')), ...(late ? [] : label(X.volume, 'ボリューム', 'volume')), ...label(X.cable, active ? '配線' : 'ケーブル', 'cable'), ...label(X.amp, active ? 'プリアンプ' : 'アンプ', 'amp'),
    ].filter(Boolean));
  }
  let turnedNow = {};
  /** 絵のつまみを、円を描いて回せるようにする。(x, y) = 軸 */
  function grip(node, key, x, y) {
    let from = null, value = 0;
    const angleAt = (e) => { const at = new DOMPoint(e.clientX, e.clientY).matrixTransform(root.getScreenCTM().inverse()); return [Math.atan2(at.y - y, at.x - x), Math.hypot(at.x - x, at.y - y)]; };
    node.classList.add('isim-circuit__pot');
    // SVG の中の部品には touch-action が効かず、指で回すと画面がスクロールする。触れた時点で止める
    node.addEventListener('touchstart', (e) => e.preventDefault(), { passive: false });
    node.addEventListener('pointerdown', (e) => {
      if (e.button) return;
      [from] = angleAt(e); value = turnedNow[key];
      node.setPointerCapture(e.pointerId);
      e.preventDefault();
    });
    node.addEventListener('pointermove', (e) => {
      if (from === null) return;
      const [angle, far] = angleAt(e);
      if (far > 4) value = Math.min(1, Math.max(0, value + Math.atan2(Math.sin(angle - from), Math.cos(angle - from)) / (280 * Math.PI / 180))); // 軸の真上では向きが決まらない
      from = angle;
      onTurn?.(key, value, false);
    });
    for (const name of ['pointerup', 'pointercancel']) node.addEventListener(name, () => { if (from === null) return; from = null; onTurn?.(key, value, true); });
  }
  /** 部品の値。net = instrument_voice.js の netOf が返すもの。turns = つまみの回し具合 */
  function show(net, turns) {
    turnedNow = { ...turns, ...turns.eq };
    tonePot.turn(turns.tone); volumePot.turn(turns.volume);
    eqPots.forEach((knob, i) => knob.turn([turns.eq.low, turns.eq.mid, turns.eq.high][i]));
    texts.coil.textContent = `${net.h.toFixed(1)} H`; if (texts.tone) texts.tone.textContent = size(net.tone, 'Ω'); if (texts.volume) texts.volume.textContent = size(net.pot, 'Ω');
    texts.cable.textContent = `${Math.round(net.cable * 1e12)} pF`; texts.amp.textContent = size(net.amp, 'Ω');
  }
  function step() {
    const now = clock();
    const sum = new Float64Array(FLOWS.length);
    let alive = false;
    for (const [string, { flow, from, until }] of playing) {
      const at = Math.floor((now - from) * FLOW_RATE), n = flow.length / FLOWS.length;
      if (at >= n || now > until) { playing.delete(string); continue; }
      alive = true;
      if (at >= 0) for (let j = 0; j < FLOWS.length; j++) sum[j] += flow[at * FLOWS.length + j] ** 2;
    }
    top = Math.max(top, ...Array.from(sum, Math.sqrt));
    const swing = still.matches ? 0 : Math.sin(2 * Math.PI * SWING * now), levels = {};
    FLOWS.forEach((name, j) => {
      const level = sum[j] > 0 ? Math.max(0, 1 + 10 * Math.log10(sum[j] / top ** 2) / SPAN) : 0;
      levels[name] = level;
      if (!roads[name]) return;
      roads[name].setAttribute('opacity', level.toFixed(3));
      roads[name].setAttribute('stroke-width', (1.5 + 3 * level).toFixed(2));
      roads[name].setAttribute('stroke-dashoffset', (14 * level * swing).toFixed(2));
    });
    onFlow?.({ levels, swing });
    frame = alive ? requestAnimationFrame(step) : 0;
  }
  return {
    node: root, draw, show,
    /** time = 今の時刻（秒）を返す関数。from = 鳴り始める時刻 */
    play(string, flow, from, time) { clock = time; playing.set(string, { flow, from, until: Infinity }); if (!frame) frame = requestAnimationFrame(step); },
    stop(string, when) { const note = playing.get(string); if (note) note.until = when; },
    /** 楽器の種類が変わり、電流の大きさを比べられなくなったとき */
    reset() { top = 0; playing.clear(); },
  };
}
