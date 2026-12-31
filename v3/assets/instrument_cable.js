/* =====================================================================
 *  assets/instrument_cable.js — 演奏の画面のシールド（ギターとアンプをつなぐ線）
 * =====================================================================
 *  線は重さのある点の列として解き、SVG の1本の道で描く。3D にはしないので軽く、止まったら計算も止める。
 *  両端は画面の座標で受け取る。{ x, y 差し込み口, bx, by プラグの根元, size 1mm の長さ（px）, loose 刺していないか, hidden 画面の外か }
 *  ギターの側は gx, gy = 胴の外へ出る所。そこまでは胴の手前、先は胴の後ろを通す。
 *  floor = その端の下の床の高さ（画面の y）。両端にあれば、垂れて床に着き、余りは床で波打つ。床は端から端へ斜めにつながる。
 * ===================================================================== */
const NS = 'http://www.w3.org/2000/svg';
const COUNT = 40;     // 点の数
const PASSES = 22;    // 長さを合わせる回数。多いほど伸びない
const FALL = 2600;    // 落ちる速さ（px/s²）
const DRAG = 0.965;   // 1コマ（1/60 秒）で残る勢い
const OUT = 3;        // 胴の外へ出る所の点の番号
const JUMP = 160;     // これより飛んだら（見る所が替わったら）、振り回さずに置き直す（px）
const STIFF = 0.9;    // 曲がりにくさ。1つ置いた点どうしを、真っすぐのときのこの割合より近づけない
const WAVES = 1.5, SWELL = 0.07; // 床の上の波の数と、端から端の距離に対する振れ幅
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

  const out = () => (ends[0].gx === undefined ? 0 : OUT);
  /** 線の長さ。胴の手前と、その先に分ける */
  function lengths() {
    const [a, b] = ends, from = out(), [x, y] = from ? [a.gx, a.gy] : [a.bx, a.by], span = Math.hypot(b.bx - x, b.by - y);
    const long = laid() ? Math.max(0, a.floor - y) + Math.max(0, b.floor - b.by) + Math.hypot(b.bx - x, b.floor - a.floor) * 1.12 + 40 : span * 1.3 + 90;
    return { near: from && Math.hypot(x - a.bx, y - a.by) / from, far: long / (COUNT - 1 - from) };
  }
  const laid = () => ends[0].floor !== undefined && ends[1].floor !== undefined;
  /** i 番目の点の下の床 */
  function ground(i) {
    const [a, b] = ends, t = clamp((i - OUT) / (COUNT - 1 - OUT), 0, 1), swell = Math.min(30, Math.hypot(b.bx - a.bx, b.by - a.by) * SWELL);
    return a.floor + (b.floor - a.floor) * t + Math.sin(t * Math.PI * 2 * WAVES) * swell;
  }
  /** 1コマ進める。いちばん動いた点の動き（px）を返す */
  function step() {
    const [a, b] = ends, from = out(), { near, far } = lengths(), lying = laid(), last = COUNT - 1;
    let most = 0;
    for (let i = 1; i < last; i++) {
      const p = points[i], low = lying && p.y >= ground(i) - 1, vx = (p.x - p.px) * (low ? 0.6 : DRAG), vy = (p.y - p.py) * DRAG; // 床の上では、こすれて止まる
      p.px = p.x; p.py = p.y;
      p.x += vx; p.y += vy + FALL * STEP * STEP;
    }
    const pin = (p, x, y) => { p.x = p.px = x; p.y = p.py = y; };
    pin(points[0], a.bx, a.by); pin(points[last], b.bx, b.by);
    if (from) pin(points[from], a.gx, a.gy);
    const fixed = (i) => i === 0 || i === last || (from && i === from);
    /** 2つの点の間を long にする。apart = 近すぎるときだけ離す */
    const hold = (i, j, long, apart) => {
      const p = points[i], q = points[j], dx = q.x - p.x, dy = q.y - p.y, now = Math.hypot(dx, dy) || 1e-6;
      if (apart && now >= long) return;
      const off = (now - long) / now, [f, g] = [fixed(i), fixed(j)], share = f || g ? 1 : 0.5;
      if (!f) { p.x += dx * off * share; p.y += dy * off * share; }
      if (!g) { q.x -= dx * off * share; q.y -= dy * off * share; }
    };
    for (let pass = 0; pass < PASSES; pass++) {
      for (let i = 1; i <= last; i++) hold(i - 1, i, i <= from ? near : far);
      for (let i = 2; i <= last; i++) hold(i - 2, i, ((i - 1 <= from ? near : far) + (i <= from ? near : far)) * STIFF, true);
      if (lying) for (let i = 1; i < last; i++) if (!fixed(i)) points[i].y = Math.min(points[i].y, ground(i));
    }
    for (const p of points) most = Math.max(most, Math.hypot(p.x - p.px, p.y - p.py));
    return most;
  }
  /** 初めの形。床があれば、両端から真下へ下ろして床に置く */
  function lay() {
    const [a, b] = ends, from = out(), last = COUNT - 1, x0 = from ? a.gx : a.bx, y0 = from ? a.gy : a.by, { far } = lengths();
    points = Array.from({ length: COUNT }, (_, i) => {
      if (i < from) { const t = i / from; return { x: a.bx + (x0 - a.bx) * t, y: a.by + (y0 - a.by) * t }; }
      const t = (i - from) / (last - from), x = x0 + (b.bx - x0) * t, y = y0 + (b.by - y0) * t;
      if (!laid()) return { x, y };
      const down = Math.max(0, a.floor - y0) / far, up = Math.max(0, b.floor - b.by) / far, n = i - from, m = last - i;
      if (n < down) return { x: x0, y: y0 + n * far };
      if (m < up) return { x: b.bx, y: b.by + m * far };
      return { x: x0 + (b.bx - x0) * (n - down) / Math.max(1, last - from - down - up), y: ground(i) };
    });
    for (const p of points) { p.px = p.x; p.py = p.y; }
  }
  function draw() {
    const at = (i) => `${points[i].x.toFixed(1)} ${points[i].y.toFixed(1)}`;
    const between = (i) => `${((points[i].x + points[i + 1].x) / 2).toFixed(1)} ${((points[i].y + points[i + 1].y) / 2).toFixed(1)}`; // 点と点の真ん中で切ると、角が丸くなる
    const curve = (start, end) => { let d = start ? `M${between(start)}` : `M${at(0)}`; for (let i = start + 1; i <= end && i < COUNT - 1; i++) d += `Q${at(i)} ${between(i)}`; return end < COUNT - 1 ? d : `${d}L${at(end)}`; };
    const split = out();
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
        lay();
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
