/* =====================================================================
 *  assets/reversi.js — 一人用リバーシ（reversi.php）の画面の動き
 * =====================================================================
 *  打てる場所・返る石・コンピューターの手はすべて api_reversi.php が決める。ここは盤を描いて、返ってきた手順（steps）を順に見せるだけ。
 *  通信に失敗したら state を取り直して描き直す（サーバーの盤が正しい）。
 * ===================================================================== */
(() => {
  'use strict';
  const app = document.getElementById('reversi-app');
  if (!app) return;

  const STEP_MS = 500; // 手順を 1 つずつ見せる間隔（ミリ秒）
  const START = Array.from({ length: 64 }, (_, i) => (i === 27 || i === 36 ? 2 : i === 28 || i === 35 ? 1 : 0));
  const TITLES = { win: '勝ち', lose: '負け', draw: '引き分け' };

  const $ = (sel) => app.querySelector(sel);
  const boardEl = $('[data-board]');
  const passEl = $('[data-pass]');
  const startBtn = $('[data-act="start"]');
  const quitBtn = $('[data-act="quit"]');
  const rankBox = document.getElementById('reversi-ranking');

  let view = null;  // サーバーの今の対局
  let board = START.slice();
  let busy = false; // 送信中・再生中は盤を押せない

  const cells = START.map((_, i) => {
    const cell = document.createElement('button');
    cell.type = 'button';
    cell.className = 'rv-cell';
    cell.append(document.createElement('span'));
    cell.addEventListener('click', () => play(i));
    boardEl.append(cell);
    return cell;
  });

  /** 盤と石の数を描く。turn = 手番（0 はなし）、last = 直前の手 */
  function draw(turn, last = -1) {
    const legal = view && !busy ? view.legal : [];
    cells.forEach((cell, i) => {
      const s = board[i];
      const can = legal.includes(i);
      cell.classList.toggle('is-legal', can);
      cell.classList.toggle('is-last', i === last);
      cell.setAttribute('aria-disabled', String(!can)); // disabled にするとキーボードのフォーカスが外れる
      cell.setAttribute('aria-label', `${Math.floor(i / 8) + 1}行${(i % 8) + 1}列${s ? (s === 1 ? ' 黒' : ' 白') : ''}`);
      cell.firstChild.className = 'rv-disc' + (s ? (s === 1 ? ' is-black' : ' is-white') : '');
    });
    app.querySelectorAll('[data-side]').forEach((el) => {
      const side = Number(el.dataset.side);
      el.querySelector('[data-count]').textContent = board.filter((s) => s === side).length;
      el.classList.toggle('is-turn', side === turn);
      el.setAttribute('aria-busy', String(busy && side === 2 && turn === 2));
    });
  }

  function showError(e) {
    // fetch 自体の失敗は TypeError（文が英語なので置きかえる）
    $('[data-error-text]').textContent = e instanceof TypeError ? '通信できませんでした' : e.message;
    $('[data-error]').hidden = false;
  }

  const send = (body) => apiPost('api_reversi.php', body, '通信できませんでした');

  /** サーバーの対局をそのまま映す。null なら開始前 */
  function show(v) {
    view = v;
    board = (v ? v.board : START).slice();
    busy = false;
    passEl.textContent = v && v.passText ? v.passText : '';
    $('[data-setup]').hidden = !!v;
    $('[data-stats]').hidden = !v;
    quitBtn.hidden = !!v && v.over;
    startBtn.disabled = false;
    $('[data-error]').hidden = true;
    $('[data-result]').hidden = !(v && v.over);
    draw(v && !v.over ? 1 : 0, v ? v.last : -1);
    if (v && v.over) showResult(v);
  }

  function showResult(v) {
    const r = v.result;
    $('[data-title]').textContent = TITLES[r.outcome];
    $('[data-score]').textContent = r.outcome === 'win' ? Ranking.fmt(r.score) : '';
    $('[data-best]').textContent = r.best ? '自己ベスト更新' : r.month_best ? '今月の自己ベスト更新' : '';
    $('[data-rank]').textContent = [v.month_mine && `月間 ${v.month_mine.rank}位`, v.mine && `ベスト ${v.mine.rank}位`].filter(Boolean).join(' / ');
    if (rankBox) Ranking.render(rankBox, v);
  }

  /** state を取り直して描き直す。restoreOver = 終わった対局も映す（読み込み直後は映さず、開始前にする） */
  async function sync(restoreOver) {
    try {
      const v = await send({ action: 'state' });
      show(v.game && (restoreOver || !v.over) ? v : null);
    } catch (e) {
      startBtn.disabled = false;
      showError(e);
    }
  }

  async function play(at) {
    if (busy || !view || !view.legal.includes(at)) return;
    busy = true;
    quitBtn.disabled = true;
    passEl.textContent = '';
    $('[data-error]').hidden = true;
    board[at] = 1; // 返事を待たずに自分の石を置く
    draw(2, at);
    try {
      const v = await send({ action: 'move', game: view.game, n: view.n, at });
      for (const [i, step] of v.steps.entries()) {
        if (i) await new Promise((done) => setTimeout(done, STEP_MS));
        if (step.pass) {
          v.passText = step.pass === 1 ? '打てる場所がないためパス' : '相手はパス';
          passEl.textContent = v.passText;
        } else {
          v.passText = '';
          passEl.textContent = '';
          [step.at, ...step.flips].forEach((c) => { board[c] = step.by; });
          v.last = step.at;
          draw(3 - step.by, step.at);
        }
      }
      show(v);
    } catch (e) {
      showError(e); // busy のままにして、再送信で取り直すまで盤を押せなくする
    }
    quitBtn.disabled = false;
  }

  startBtn.addEventListener('click', async () => {
    startBtn.disabled = true;
    try {
      show(await send({ action: 'start', level: Number(app.querySelector('input[name="level"]:checked').value) }));
    } catch (e) {
      startBtn.disabled = false;
      showError(e);
    }
  });
  quitBtn.addEventListener('click', async () => {
    if (!(await askYesNo('対局をやめますか？'))) return;
    try {
      await send({ action: 'quit' });
      show(null);
    } catch (e) {
      showError(e);
    }
  });
  $('[data-act="retry"]').addEventListener('click', () => sync(true));
  $('[data-act="again"]').addEventListener('click', () => show(null));

  draw(0);
  sync(false); // 再読み込みしたときは、途中の対局の続きから
})();
