/* =====================================================================
 *  assets/mines.js — マインスイーパー（mines.php）の画面の動き
 * =====================================================================
 *  盤の判定はすべて api_mines.php。ここは「盤を描く」「旗を持つ」「結果を見せる」だけ（旗はブラウザだけに持つ）。
 *  通信は 1 本の Promise の列に並べて順に送る（速く押しても入力を落とさない）。
 * ===================================================================== */
/** 盤の押し方。onPress = 押した / onFlag = 長押し・右クリック・F キー（mines_tutorial.js も使う） */
function minesInput(board, onPress, onFlag) {
  'use strict';
  const LONG_PRESS_MS = 400;
  const MOVE_PX = 10; // 長押し中にこれ以上動いたら、スクロールとみなしてやめる
  const index = (e) => {
    const b = e.target.closest('.mines-cell');
    return b ? Number(b.dataset.i) : null;
  };

  let timer = 0;
  let down = null;       // 押している指の位置
  let pointerType = 'mouse';
  let skipClick = false; // 長押しのあとの click を無視する
  const cancelPress = () => clearTimeout(timer);

  board.addEventListener('pointerdown', (e) => {
    cancelPress();
    skipClick = false;
    pointerType = e.pointerType;
    const i = index(e);
    if (i === null || e.pointerType === 'mouse') return;
    down = { x: e.clientX, y: e.clientY };
    timer = setTimeout(() => { skipClick = true; onFlag(i); }, LONG_PRESS_MS);
  });
  board.addEventListener('pointermove', (e) => {
    if (down && Math.hypot(e.clientX - down.x, e.clientY - down.y) > MOVE_PX) cancelPress();
  });
  ['pointerup', 'pointercancel', 'pointerleave'].forEach((t) => board.addEventListener(t, cancelPress));
  window.addEventListener('scroll', cancelPress, { passive: true, capture: true });

  board.addEventListener('click', (e) => {
    const i = index(e);
    if (skipClick) { skipClick = false; return; }
    if (i !== null) onPress(i);
  });
  board.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    const i = index(e);
    if (i !== null && pointerType === 'mouse') onFlag(i); // 指の長押しは上のタイマーが受け持つ（二重に切り替えない）
  });
  board.addEventListener('keydown', (e) => {
    skipClick = false;
    pointerType = 'mouse'; // メニューキーの contextmenu でも旗を立てる
    const i = index(e);
    if (i !== null && e.key.toLowerCase() === 'f' && !e.ctrlKey && !e.metaKey && !e.altKey) {
      e.preventDefault();
      onFlag(i);
    }
  });
}

(() => {
  'use strict';
  const app = document.getElementById('mines-app');
  if (!app) return;

  const $ = (sel) => app.querySelector(sel);
  const board = $('[data-board]');
  const levels = $('.mines-levels');
  const errBox = $('[data-error]');
  const retryBtn = $('[data-act="retry"]');
  const resultBox = $('[data-result]');
  const flagBtn = $('[data-act="flagmode"]');
  const rankBox = document.getElementById('mines-ranking');

  let g = null;          // いまの盤の view
  let btns = [];         // マスのボタン（番号順）
  const nums = new Map(); // 開いたマス: 番号 → 数字
  const flags = new Set();
  let flagMode = false;
  let failed = false;    // 通信に失敗したら、再送信まで次を送らない
  let queue = Promise.resolve();
  let t0 = 0;
  let clock = 0;

  const post = (body) => apiPost('api_mines.php', body, '送信できませんでした');
  const level = () => Number(levels.querySelector('input:checked').value);

  function enqueue(job) {
    queue = queue.then(async () => {
      if (failed) return;
      try {
        await job();
      } catch (e) {
        failed = true;
        errBox.textContent = e.message || '送信できませんでした';
        errBox.hidden = false;
        retryBtn.hidden = false;
      }
    });
  }

  function neighbors(i) {
    const x = i % g.w;
    const y = Math.floor(i / g.w);
    const out = [];
    for (let ny = Math.max(0, y - 1); ny <= Math.min(g.h - 1, y + 1); ny++) {
      for (let nx = Math.max(0, x - 1); nx <= Math.min(g.w - 1, x + 1); nx++) {
        if (nx !== x || ny !== y) out.push(ny * g.w + nx);
      }
    }
    return out;
  }

  /* ---------- 描画（変わったマスだけ呼ぶ） ---------- */
  function paint(i, mine = false) {
    const b = btns[i];
    const open = nums.has(i);
    const n = nums.get(i);
    const flag = flags.has(i);
    const wrong = g.over && flag && !mine;
    let state = '未開封';
    b.className = 'mines-cell';
    b.textContent = '';
    delete b.dataset.n;
    if (open) {
      b.classList.add('is-open');
      state = n ? String(n) : '空白';
      if (n) { b.textContent = String(n); b.dataset.n = String(n); }
    } else if (flag) {
      b.classList.add('is-flag');
      if (wrong) b.classList.add('is-wrong');
      const icon = document.createElement('span');
      icon.className = 'icon';
      icon.setAttribute('aria-hidden', 'true');
      icon.textContent = wrong ? 'close' : 'flag';
      b.append(icon);
      state = wrong ? '間違った旗' : '旗';
    } else if (mine) {
      b.classList.add('is-mine');
      if (i === g.result.hit) b.classList.add('is-hit');
      state = 'ビッグマフ';
    }
    b.setAttribute('aria-label', `${Math.floor(i / g.w) + 1}行${(i % g.w) + 1}列 ${state}`);
  }

  function stats() {
    $('[data-left]').textContent = String(g.mines - flags.size);
  }

  function tick() {
    $('[data-time]').textContent = String(Math.floor((performance.now() - t0) / 1000));
  }

  /** サーバーの返事を盤に反映する */
  function apply(view) {
    g = view;
    view.opened.forEach(([i, n]) => {
      nums.set(i, n);
      flags.delete(i);
      paint(i);
    });
    clearInterval(clock);
    t0 = performance.now() - view.seconds * 1000;
    tick();
    if (!view.over && nums.size) clock = setInterval(tick, 250);
    if (view.over) showResult();
    stats();
  }

  /** 盤を作り直す。同じゲームを取り直したときは旗を残す */
  function build(view) {
    if (!g || g.game !== view.game) flags.clear();
    nums.clear();
    g = view;
    btns = Array.from({ length: view.w * view.h }, (_, i) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.dataset.i = String(i);
      return b;
    });
    board.style.setProperty('--w', String(view.w));
    board.replaceChildren(...btns);
    btns.forEach((_, i) => paint(i));
    resultBox.hidden = true;
    gameEnd.clear();
    frame.classList.remove('is-blast', 'is-ringing');
    const radio = levels.querySelector(`input[value="${view.level}"]`);
    radio.checked = true;
    levels.dispatchEvent(new Event('change')); // タブの丸を合わせる（app_ui.js の setupTabGlide）
    apply(view);
  }

  function showResult() {
    const r = g.result;
    const mines = new Set(r.mines);
    btns.forEach((_, i) => { if (mines.has(i) || flags.has(i)) paint(i, mines.has(i)); });
    $('[data-title]').textContent = r.won ? 'クリア' : 'GAME OVER';
    $('[data-score]').textContent = r.won ? Ranking.fmt(r.score) : '';
    $('[data-seconds]').textContent = r.won ? `${r.seconds.toFixed(1)}秒` : '';
    $('[data-best]').textContent = r.best ? '自己ベスト更新' : (r.month_best ? '今月の自己ベスト更新' : '');
    $('[data-rank]').textContent = [g.month_mine && `月間 ${g.month_mine.rank}位`, g.mine && `ベスト ${g.mine.rank}位`].filter(Boolean).join(' / ');
    resultBox.querySelectorAll('p').forEach((p) => { p.hidden = !p.textContent; });
    resultBox.hidden = false;
    if (rankBox) Ranking.render(rankBox, g);
  }

  /**
   * ビッグマフを開けた: 大音量で鳴ったように盤を揺らし、開けたマスから同心円の波を広げる（動きは mines.css）。
   * 揺れ（is-blast）は1回、波（is-ringing）は次の盤を作るまで続く
   */
  const BLAST_MS = 1100; // 揺れの時間（mines.css の is-blast と同じ）
  const WAVE_SPEED = 260; // 波が1秒に進む px
  const frame = $('.mines-scroll');
  frame.addEventListener('animationend', (e) => { if (e.target === frame) frame.classList.remove('is-blast'); });
  function blast() {
    const center = (el) => {
      const r = el.getBoundingClientRect();
      return [r.left + r.width / 2, r.top + r.height / 2];
    };
    const [cx, cy] = center(btns[g.result.hit]);
    btns.map((el) => [el, center(el)]).forEach(([el, [x, y]]) => { // 位置をすべて測ってから書く
      const dist = Math.hypot(x - cx, y - cy);
      el.style.setProperty('--wave-x', (dist ? (x - cx) / dist : 0).toFixed(2));
      el.style.setProperty('--wave-y', (dist ? (y - cy) / dist : 0).toFixed(2));
      el.style.setProperty('--wave-angle', `${Math.atan2(y - cy, x - cx).toFixed(2)}rad`);
      el.style.setProperty('--wave-delay', `${(dist / WAVE_SPEED).toFixed(2)}s`);
    });
    frame.classList.add('is-blast', 'is-ringing');
  }

  /* ---------- 操作 ---------- */
  function start(lv) {
    enqueue(async () => build(await post({ action: 'start', level: lv })));
  }

  /** 途中の盤を捨ててよいか聞いてから始める。やめたら難しさの表示を戻す */
  async function restart(lv) {
    if (g && !g.over && nums.size && !await askYesNo('今の盤をやめて、最初から始めますか？')) {
      levels.querySelector(`input[value="${g.level}"]`).checked = true;
      levels.dispatchEvent(new Event('change'));
      return;
    }
    start(lv);
  }

  /** 再読み込み・再送信: サーバーの状態を取り直す */
  function sync() {
    failed = false;
    errBox.hidden = true;
    retryBtn.hidden = true;
    enqueue(async () => {
      const { view } = await post({ action: 'state' });
      build(view || await post({ action: 'start', level: level() }));
    });
  }

  function open(cells) {
    const game = g.game;
    enqueue(async () => {
      if (g.game !== game || g.over) return; // 待っている間に盤が変わった・終わった
      const rest = cells.filter((i) => !nums.has(i));
      if (!rest.length) return;
      apply(await post({ action: 'open', game, cells: rest }));
      if (!g.over) return;
      if (g.result.won) {
        gameEnd.result('win', 'クリア', $('[data-best]').textContent);
        return;
      }
      blast();
      const lost = g;
      resultBox.hidden = true; // 結果は揺れが終わってから
      setTimeout(() => {
        if (g !== lost) return; // 待っている間に次の盤になった
        resultBox.hidden = false;
        gameEnd.result('lose', 'GAME OVER');
      }, motion.reduced() ? 0 : BLAST_MS);
    });
  }

  function toggleFlag(i) {
    if (!g || g.over || nums.has(i)) return;
    if (!flags.delete(i)) flags.add(i);
    paint(i);
    stats();
  }

  function press(i) {
    if (!g || g.over) return;
    if (nums.has(i)) { // 数字: 周りの旗の数が合っていれば、残りをまとめて開ける
      const around = neighbors(i);
      if (nums.get(i) === 0 || around.filter((j) => flags.has(j)).length !== nums.get(i)) return;
      const rest = around.filter((j) => !flags.has(j) && !nums.has(j));
      if (rest.length) open(rest);
    } else if (flagMode) {
      toggleFlag(i);
    } else if (!flags.has(i)) {
      open([i]);
    }
  }

  minesInput(board, press, toggleFlag);

  levels.addEventListener('change', (e) => {
    if (e.target.name === 'level') restart(Number(e.target.value));
  });
  app.addEventListener('click', (e) => {
    const act = e.target.closest('[data-act]')?.dataset.act;
    if (act === 'flagmode') {
      flagMode = !flagMode;
      flagBtn.setAttribute('aria-pressed', String(flagMode));
    } else if (act === 'restart') restart(level());
    else if (act === 'again') start(g.level);
    else if (act === 'retry') sync();
  });

  sync();
})();
