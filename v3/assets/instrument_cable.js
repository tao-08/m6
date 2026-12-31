/* =====================================================================
 *  assets/instrument_cable.js — 演奏の画面のシールド（ギターとアンプをつなぐ線）
 * =====================================================================
 *  線は重さのある点の列として解き、SVG の1本の道で描く。3D にはしないので軽く、止まったら計算も止める。
 *  両端は画面の座標で受け取る。{ x, y 差し込み口, bx, by プラグの根元, size 1mm の長さ（px）, loose 刺していないか, hidden 画面の外か }
 *  ギターの側は gx, gy = 胴の外へ出る所。そこまでは胴の手前、先は胴の後ろを通す。
 * ===================================================================== */
const NS = 'http://www.w3.org/2000/svg';
const COUNT = 22;     // 点の数
const PASSES = 14;    // 長さを合わせる回数。多いほど伸びない
const FALL = 2600;    // 落ちる速さ（px/s²）
const DRAG = 0.965;   // 1コマ（1/60 秒）で残る勢い
const OUT = 3;        // 胴の外へ出る所の点の番号
const JUMP = 160;     // これより飛んだら（見る所が替わったら）、振り回さずに置き直す（px）
const REST = 0.06;    // これより動かなければ止まったとみなす（px）
const STEP = 1 / 60;
const clamp = (v, low, high) => Math.min(high, Math.max(low, v));
const path = (className) => { const p = document.createElementNS(NS, 'path'); p.setAttribute('class', className); return p; };

export function createCable() {
  const [behind, ahead] = ['room__cable', 'room__cable is-ahead'].map((name) => { const svg = document.createElementNS(NS, 'svg'); svg.setAttribute('class', name); svg.setAttribute('aria-hidden', 'true'); return svg; });
  const lines = [behind, ahead].map((svg) => { const list = ['shade', 'line', 'shine'].map((name) => path(`room__cable-${name}`)); svg.append(...list); return list; });
  const plugs = [0, 1].map(() => { const g = document.createElementNS(NS, 'g'), tip = path('room__plug-tip'), body = path('room__plug-body'), glint = path('room__plug-glint'); g.append(tip, body, glint); return { g, tip, body, glint }; });
  ahead.append(...plugs.map(({ g }) => g));
  let points = null, ends = null, frame = 0, before = 0, late = 0, still = 0;
  const calm = matchMedia('(prefers-reduced-motion: reduce)');

  /** 1コマ進める。いちばん動いた点の動き（px）を返す */
  function step() {
    const [a, b] = ends, span = Math.hypot(b.bx - a.bx, b.by - a.by), each = Math.max(span * 1.18, span + 70) / (COUNT - 1);
    let most = 0;
    for (let i = 1; i < COUNT - 1; i++) {
      const p = points[i], vx = (p.x - p.px) * DRAG, vy = (p.y - p.py) * DRAG;
      p.px = p.x; p.py = p.y;
      p.x += vx; p.y += vy + FALL * STEP * STEP;
    }
    [[points[0], a], [points[COUNT - 1], b]].forEach(([p, end]) => { p.x = p.px = end.bx; p.y = p.py = end.by; });
    const pinned = (i) => i === 0 || i === COUNT - 1 || (i === OUT && a.gx !== undefined);
    if (a.gx !== undefined) { const p = points[OUT]; p.x = p.px = a.gx; p.y = p.py = a.gy; }
    for (let pass = 0; pass < PASSES; pass++) for (let i = 1; i < COUNT; i++) {
      const p = points[i - 1], q = points[i], dx = q.x - p.x, dy = q.y - p.y, long = Math.hypot(dx, dy) || 1e-6, off = (long - each) / long, [pin, fix] = [pinned(i - 1), pinned(i)], share = pin || fix ? 1 : 0.5;
      if (i <= OUT && a.gx !== undefined && off < 0) continue; // 胴の手前では、余りを出さない
      if (!pin) { p.x += dx * off * share; p.y += dy * off * share; }
      if (!fix) { q.x -= dx * off * share; q.y -= dy * off * share; }
    }
    for (const p of points) most = Math.max(most, Math.hypot(p.x - p.px, p.y - p.py));
    return most;
  }
  function draw() {
    const at = (i) => `${points[i].x.toFixed(1)} ${points[i].y.toFixed(1)}`;
    const between = (i) => `${((points[i].x + points[i + 1].x) / 2).toFixed(1)} ${((points[i].y + points[i + 1].y) / 2).toFixed(1)}`; // 点と点の真ん中で切ると、角が丸くなる
    const curve = (start, end) => { let d = start ? `M${between(start)}` : `M${at(0)}`; for (let i = start + 1; i <= end && i < COUNT - 1; i++) d += `Q${at(i)} ${between(i)}`; return end < COUNT - 1 ? d : `${d}L${at(end)}`; };
    const split = ends[0].gx === undefined ? 0 : OUT;
    const wide = clamp((ends[0].size + ends[1].size) / 2 * 6.5, 4, 13); // 実物の太さは 6〜7mm
    lines.forEach((list, i) => { const d = i ? (split ? curve(0, split) : '') : curve(split, COUNT - 1); for (const p of list) p.setAttribute('d', d); });
    for (const svg of [behind, ahead]) svg.style.setProperty('--wide', `${wide.toFixed(1)}px`);
    ends.forEach((end, i) => {
      const { g, tip, body, glint } = plugs[i], { x, y, bx, by } = end, size = clamp(end.size, 0.7, 2.2);
      g.style.display = end.hidden ? 'none' : '';
      if (end.hidden) return;
      const long = Math.hypot(bx - x, by - y) || 1, [ux, uy] = [(x - bx) / long, (y - by) / long];
      tip.style.display = end.loose ? '' : 'none'; // 刺していない間だけ、金属の棒が見える
      if (end.loose) tip.setAttribute('d', `M${x} ${y}L${x + ux * 31 * size} ${y + uy * 31 * size}`);
      body.setAttribute('d', `M${x} ${y}L${bx} ${by}`); glint.setAttribute('d', `M${x - uy * 3 * size} ${y + ux * 3 * size}L${bx - uy * 3 * size} ${by + ux * 3 * size}`);
      g.style.setProperty('--size', `${size.toFixed(2)}px`);
    });
  }
  function run(now) {
    late = Math.min(0.05, late + Math.min(0.05, (now - before) / 1000)); before = now;
    let most = 0;
    while (late >= STEP) { most = Math.max(most, step()); late -= STEP; still = most < REST ? still + 1 : 0; }
    draw();
    frame = still > 12 ? 0 : requestAnimationFrame(run);
  }
  return {
    behind, ahead,
    /** 両端を動かす */
    pull(a, b) {
      const jump = ends && [a, b].some((end, i) => Math.hypot(end.bx - ends[i].bx, end.by - ends[i].by) > JUMP);
      ends = [a, b];
      if (!points || jump) {
        points = Array.from({ length: COUNT }, (_, i) => { const t = i / (COUNT - 1), x = a.bx + (b.bx - a.bx) * t, y = a.by + (b.by - a.by) * t; return { x, y, px: x, py: y }; });
        for (let i = 0; i < 90; i++) step(); // 初めから、たれた形で出す
      }
      still = 0;
      if (calm.matches) { for (let i = 0; i < 90; i++) step(); draw(); return; }
      if (!frame) { before = performance.now(); late = STEP; frame = requestAnimationFrame(run); }
    },
    show(on) { for (const svg of [behind, ahead]) svg.toggleAttribute('hidden', !on); if (!on) { cancelAnimationFrame(frame); frame = 0; points = null; } },
    moving: () => Boolean(frame),
  };
}
