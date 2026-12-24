// スマホの操作ボタンの位置と大きさ。縦向きと横向きを別々に、この端末だけに覚える
const KEY = 'toon-buttons', MIN = 44, MAX = 130;
const EDGE = 4, TOP = 56; // 画面の端との間と、上に残す高さ(時間・戻る・消音・編集の道具)
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// 画面の外へ出ない中心の位置(px)。x, y は画面に対する割合
export function place({ x, y, size }, w, h) {
  const r = size / 2;
  return { x: clamp(x * w, r + EDGE, w - r - EDGE), y: clamp(y * h, TOP + r, h - r - EDGE) };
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
  return out;
}

export function createLayout({ touch, size, reset }) {
  const buttons = [...touch.querySelectorAll('button')];
  let text = null, picked = buttons[0], drag = null;
  try { text = localStorage.getItem(KEY); } catch { /* 保存できない環境では今回だけ */ }
  const saved = parse(text, buttons.map((b) => b.id));
  const now = () => saved[innerWidth < innerHeight ? 'portrait' : 'landscape'];
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(saved)); } catch { /* 同上 */ } };

  function apply() {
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
    for (const o of buttons) o.classList.toggle('picked', o === b);
    size.value = b.getBoundingClientRect().width;
  }

  size.min = MIN; size.max = MAX;
  size.addEventListener('input', () => { own(picked).size = +size.value; apply(); });
  size.addEventListener('change', save);
  reset.addEventListener('click', () => { for (const b of buttons) delete now()[b.id]; apply(); pick(picked); save(); });
  addEventListener('resize', () => { drag = null; apply(); if (touch.classList.contains('edit')) pick(picked); });
  apply();

  return {
    edit(on) {
      drag = null;
      touch.classList.toggle('edit', on);
      if (on) pick(picked); else for (const b of buttons) b.classList.remove('picked');
    },
    down(e, b) {
      if (!b || drag) return;
      pick(b);
      const s = own(b), at = place(s, innerWidth, innerHeight);
      drag = { id: e.pointerId, s, dx: at.x - e.clientX, dy: at.y - e.clientY };
    },
    move(e) {
      if (e.pointerId !== drag?.id) return;
      const at = place({ x: (e.clientX + drag.dx) / innerWidth, y: (e.clientY + drag.dy) / innerHeight, size: drag.s.size }, innerWidth, innerHeight);
      drag.s.x = at.x / innerWidth; drag.s.y = at.y / innerHeight;
      apply();
    },
    up(e) { if (e.pointerId === drag?.id) { drag = null; save(); } },
  };
}
