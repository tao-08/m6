/* =====================================================================
 *  assets/mines_tutorial.js — マインスイーパーのチュートリアル（mines.php の「使い方」）
 * =====================================================================
 *  決まった盤を、枠のついたマスだけ操作して解く。サーバーとは通信しない（遊んでいる盤・ランキングに影響しない）。
 *  マスの見た目は mines.css、押し方（長押し・右クリック・F キー）は mines.js の minesInput を使う。
 * ===================================================================== */
const MinesTutorial = (() => {
  'use strict';
  const SIZE = 5;
  const MINES = [12, 14, 22]; // マス番号 = 行 × 5 + 列

  const around = (i) => {
    const out = [];
    for (let y = Math.floor(i / SIZE) - 1; y <= Math.floor(i / SIZE) + 1; y++) {
      for (let x = (i % SIZE) - 1; x <= (i % SIZE) + 1; x++) {
        if (x >= 0 && y >= 0 && x < SIZE && y < SIZE && y * SIZE + x !== i) out.push(y * SIZE + x);
      }
    }
    return out;
  };
  const count = (i) => around(i).filter((j) => MINES.includes(j)).length;

  /** cells を開いた後の opened（0 のマスは周りも開く） */
  function open(opened, cells) {
    const next = new Set(opened);
    const todo = [...cells];
    while (todo.length) {
      const i = todo.pop();
      if (next.has(i)) continue;
      next.add(i);
      if (count(i) === 0) todo.push(...around(i));
    }
    return next;
  }

  // act: open = マスを開ける / flag = 旗を立てる / rest = 数字を押して周りの残りを開ける。hint = 説明に出てくる数字
  const STEPS = [
    { act: 'open', at: 0, text: 'ビッグマフを踏まずに、ほかのマスをすべて開けます。枠のついたマスを押してください。' },
    { act: 'flag', at: 12, hint: 6, text: '数字は、周り8マスにあるビッグマフの数です。点線の「1」の周りで閉じているのは1マスだけなので、そこにビッグマフがあります。' },
    { act: 'rest', at: 7, text: '数字と同じ数の旗を周りに立てたら、その数字を押すと残りのマスが開きます。' },
    { act: 'flag', at: 14, hint: 9, text: '点線の「1」の周りで閉じているのも、1マスだけです。旗を立ててください。' },
    { act: 'rest', at: 13, text: '「2」の周りに旗が2本立ちました。押して残りのマスを開けてください。' },
    { act: 'rest', at: 19, text: '「1」の周りにも旗が1本あります。押して残りのマスを開けてください。' },
  ];
  return { SIZE, MINES, STEPS, around, count, open };
})();
if (typeof module !== 'undefined') module.exports = MinesTutorial;

if (typeof document !== 'undefined') (() => {
  'use strict';
  const app = document.getElementById('mines-app');
  if (!app) return;
  const { SIZE, MINES, STEPS, around, count, open } = MinesTutorial;
  const $ = (sel) => app.querySelector(sel);
  const root = $('[data-learn]');
  const board = $('[data-learn-board]');
  const flagBtn = $('[data-learn-flag]');
  const how = $('[data-learn-how]');
  let step = 0;
  let opened = new Set();
  let flags = new Set();
  let flagMode = false;

  const cells = Array.from({ length: SIZE * SIZE }, (_, i) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.dataset.i = String(i);
    return b;
  });
  board.style.setProperty('--w', String(SIZE));
  board.append(...cells);

  function render() {
    const s = STEPS[step];
    cells.forEach((b, i) => {
      const isOpen = opened.has(i);
      const n = isOpen ? count(i) : 0;
      b.className = 'mines-cell';
      b.classList.toggle('is-open', isOpen);
      b.classList.toggle('is-flag', flags.has(i));
      b.classList.toggle('is-mine', !s && MINES.includes(i) && !flags.has(i)); // クリアしたら残りの場所を見せる
      b.classList.toggle('is-target', s?.at === i);
      b.classList.toggle('is-hint', s?.hint === i);
      b.setAttribute('aria-disabled', String(s?.at !== i));
      b.textContent = n ? String(n) : '';
      if (n) b.dataset.n = String(n); else delete b.dataset.n;
      if (flags.has(i)) {
        const icon = document.createElement('span');
        icon.className = 'icon';
        icon.setAttribute('aria-hidden', 'true');
        icon.textContent = 'flag';
        b.append(icon);
      }
      const state = flags.has(i) ? '旗' : b.classList.contains('is-mine') ? 'ビッグマフ' : isOpen ? (n || '空白') : '未開封';
      b.setAttribute('aria-label', `${Math.floor(i / SIZE) + 1}行${(i % SIZE) + 1}列 ${state}${s?.at === i ? ' 枠のついたマス' : ''}`);
    });
    $('[data-learn-step]').textContent = s ? `${step + 1} / ${STEPS.length}` : 'クリア';
    $('[data-learn-text]').textContent = s ? s.text : 'ビッグマフ以外のマスがすべて開くとクリアです。ビッグマフを開けると失敗です。';
    how.hidden = flagBtn.hidden = s?.act !== 'flag';
    flagBtn.setAttribute('aria-pressed', String(flagMode));
    $('[data-learn-close]').hidden = !s;
    $('[data-learn-done]').hidden = !!s;
  }

  function next() {
    step++;
    flagMode = false;
    render();
  }

  function flag(i) {
    const s = STEPS[step];
    if (s?.act !== 'flag' || s.at !== i) return;
    flags.add(i);
    next();
  }

  function press(i) {
    const s = STEPS[step];
    if (!s || s.at !== i) return;
    if (s.act === 'flag') {
      if (flagMode) flag(i);
      return;
    }
    opened = open(opened, s.act === 'open' ? [i] : around(i).filter((j) => !flags.has(j)));
    next();
  }

  function show(on) {
    app.classList.toggle('is-learning', on);
    root.hidden = !on;
    if (!on) { $('[data-learn-open]').focus(); return; }
    step = 0;
    opened = new Set();
    flags = new Set();
    flagMode = false;
    render();
    cells[STEPS[0].at].focus({ preventScroll: true });
  }

  minesInput(board, press, flag);
  flagBtn.addEventListener('click', () => { flagMode = !flagMode; render(); });
  $('[data-learn-open]').addEventListener('click', () => show(true));
  $('[data-learn-close]').addEventListener('click', () => show(false));
  $('[data-learn-done]').addEventListener('click', () => show(false));
})();
