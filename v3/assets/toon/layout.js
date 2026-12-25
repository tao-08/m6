// スマホの操作ボタンの位置と大きさ、指でなぞる範囲。縦向きと横向きを別々に、この端末だけに覚える
const KEY = 'toon-buttons', MIN = 44, MAX = 130;
const EDGE = 4, TOP = 56; // 画面の端との間と、上に残す高さ(時間・戻る・消音・編集の道具)
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// 画面の外へ出ない中心の位置(px)。x, y は画面に対する割合
export function place({ x, y, size }, w, h) {
  const r = size / 2;
  return { x: clamp(x * w, r + EDGE, w - r - EDGE), y: clamp(y * h, TOP + r, h - r - EDGE) };
}

// なぞる範囲。画面に対する割合で、左上の位置と大きさ
export const ZONES = { zMove: { x: 0, y: 0, w: 0.5, h: 1 }, zLook: { x: 0.5, y: 0, w: 0.5, h: 1 } };
const MIN_W = 0.15, MIN_H = 0.2, GRAB = 30; // GRAB は端をつかめる幅(px)

// その点がどの範囲か。重なった所は移動を優先する
export function zoneAt(zones, x, y) {
  return Object.keys(ZONES).find((id) => {
    const z = zones[id] || ZONES[id];
    return x >= z.x && x < z.x + z.w && y >= z.y && y < z.y + z.h;
  }) || null;
}

// つかんだ端(l, r, t, b)を動かす。端でなければ範囲ごと動かす
export function dragZone(z, edges, dx, dy) {
  let { x, y } = z, x1 = z.x + z.w, y1 = z.y + z.h;
  if (!edges) { x = clamp(x + dx, 0, 1 - z.w); y = clamp(y + dy, 0, 1 - z.h); return { x, y, w: z.w, h: z.h }; }
  if (edges.includes('l')) x = clamp(x + dx, 0, x1 - MIN_W);
  if (edges.includes('r')) x1 = clamp(x1 + dx, x + MIN_W, 1);
  if (edges.includes('t')) y = clamp(y + dy, 0, y1 - MIN_H);
  if (edges.includes('b')) y1 = clamp(y1 + dy, y + MIN_H, 1);
  return { x, y, w: x1 - x, h: y1 - y };
}

// 壊れた保存や古い形は捨てる
export function parse(text, ids) {
  const out = { portrait: {}, landscape: {} };
  let data = null;
  try { data = JSON.parse(text); } catch { /* 既定の配置を使う */ }
  for (const way of Object.keys(out)) for (const id of ids) {
    const b = data?.[way]?.[id];
    if (b && [b.x, b.y, b.size].every(Number.isFinite)) out[way][id] = { x: clamp(b.x, 0, 1), y: clamp(b.y, 0, 1), size: clamp(b.size, MIN, MAX) };
  }
  for (const way of Object.keys(out)) for (const id of Object.keys(ZONES)) {
    const z = data?.[way]?.[id];
    if (!z || ![z.x, z.y, z.w, z.h].every(Number.isFinite)) continue;
    const w = clamp(z.w, MIN_W, 1), h = clamp(z.h, MIN_H, 1);
    out[way][id] = { x: clamp(z.x, 0, 1 - w), y: clamp(z.y, 0, 1 - h), w, h };
  }
  return out;
}

export function createLayout({ touch, size, reset }) {
  const buttons = [...touch.querySelectorAll('button')], zones = [...touch.querySelectorAll('.zone')];
  let text = null, picked = buttons[0], drag = null;
  try { text = localStorage.getItem(KEY); } catch { /* 保存できない環境では今回だけ */ }
  const saved = parse(text, buttons.map((b) => b.id));
  const now = () => saved[innerWidth < innerHeight ? 'portrait' : 'landscape'];
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(saved)); } catch { /* 同上 */ } };

  function apply() {
    for (const el of zones) {
      const z = now()[el.id] || ZONES[el.id];
      Object.assign(el.style, { left: z.x * 100 + '%', top: z.y * 100 + '%', width: z.w * 100 + '%', height: z.h * 100 + '%' });
    }
    for (const b of buttons) {
      const s = now()[b.id];
      if (!s) { b.removeAttribute('style'); continue; } // CSS の既定の配置
      const at = place(s, innerWidth, innerHeight);
      Object.assign(b.style, { left: at.x - s.size / 2 + 'px', top: at.y - s.size / 2 + 'px', right: 'auto', bottom: 'auto', width: s.size + 'px', height: s.size + 'px' });
    }
  }
  // 既定のままのボタンは、今見えている位置と大きさから始める
  function own(b) {
    const r = b.getBoundingClientRect();
    return (now()[b.id] ||= { x: (r.left + r.width / 2) / innerWidth, y: (r.top + r.height / 2) / innerHeight, size: r.width });
  }
  function pick(b) {
    picked = b;
    for (const o of [...buttons, ...zones]) o.classList.toggle('picked', o === b);
    size.style.visibility = zones.includes(b) ? 'hidden' : ''; // 範囲の大きさは端を引いて変える
    if (buttons.includes(b)) size.value = b.getBoundingClientRect().width;
  }

  size.min = MIN; size.max = MAX;
  size.addEventListener('input', () => { own(picked).size = +size.value; apply(); });
  size.addEventListener('change', save);
  reset.addEventListener('click', () => { for (const b of [...buttons, ...zones]) delete now()[b.id]; apply(); pick(picked); save(); });
  addEventListener('resize', () => { drag = null; apply(); if (touch.classList.contains('edit')) pick(picked); });
  apply();

  return {
    zone: (x, y) => zoneAt(now(), x / innerWidth, y / innerHeight),
    edit(on) {
      drag = null;
      touch.classList.toggle('edit', on);
      if (on) pick(picked); else for (const b of [...buttons, ...zones]) b.classList.remove('picked');
    },
    down(e, b) {
      if (!b || drag) return;
      pick(b);
      if (zones.includes(b)) {
        const r = b.getBoundingClientRect(), x = e.clientX, y = e.clientY;
        const edges = (x - r.left < GRAB ? 'l' : r.right - x < GRAB ? 'r' : '') + (y - r.top < GRAB ? 't' : r.bottom - y < GRAB ? 'b' : '');
        drag = { id: e.pointerId, zone: b.id, from: now()[b.id] || ZONES[b.id], edges, x, y };
        return;
      }
      const s = own(b), at = place(s, innerWidth, innerHeight);
      drag = { id: e.pointerId, s, dx: at.x - e.clientX, dy: at.y - e.clientY };
    },
    move(e) {
      if (e.pointerId !== drag?.id) return;
      if (drag.zone) {
        now()[drag.zone] = dragZone(drag.from, drag.edges, (e.clientX - drag.x) / innerWidth, (e.clientY - drag.y) / innerHeight);
        apply();
        return;
      }
      const at = place({ x: (e.clientX + drag.dx) / innerWidth, y: (e.clientY + drag.dy) / innerHeight, size: drag.s.size }, innerWidth, innerHeight);
      drag.s.x = at.x / innerWidth; drag.s.y = at.y / innerHeight;
      apply();
    },
    up(e) { if (e.pointerId === drag?.id) { drag = null; save(); } },
  };
}
