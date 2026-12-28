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
  const undoBtn = $('[data-act="undo"]');
  const trainingBtn = $('[data-training]');
  const trainingNote = $('[data-training-note]');
  const playRow = $('[data-play]');
  const setupRow = $('[data-training-slot]');
  const rankBox = document.getElementById('reversi-ranking');

  let view = null;  // サーバーの今の対局
  let board = START.slice();
  let busy = false; // 送信中・再生中は盤を押せない

  const drawBoard = ReversiBoard(boardEl, play);
  const review = ReversiReview(app);
  let training = false; // トレーニングの表示（待ったと手の分析）。オンにした対局は、オフにしても記録の対象外
  let shownGame = null;

  /** 切り替えのボタンと注記を、開始前は設定の欄、対局中は盤の下に置く */
  function drawTraining() {
    const playing = !!view && !view.over;
    (view ? playRow : setupRow).prepend(trainingBtn, trainingNote);
    trainingBtn.hidden = !!view && view.over;
    trainingBtn.disabled = busy;
    trainingBtn.setAttribute('aria-pressed', String(training));
    trainingNote.hidden = view ? !(playing && view.practice && !training) : !training;
    const rate = app.querySelector('.abby-rate');
    if (rate) rate.hidden = training;
    undoBtn.hidden = !playing || !training;
    review(view ? view.log : [], training);
  }

  /** 盤と石の数を描く。turn = 手番（0 はなし）、last = 直前の手 */
  function draw(turn, last = -1) {
    drawBoard(board, view && !busy ? view.legal : [], last);
    undoBtn.disabled = busy || !view || view.over || !view.log.length;
    trainingBtn.disabled = busy;
    app.querySelectorAll('[data-side]').forEach((el) => {
      const side = Number(el.dataset.side);
      el.querySelector('[data-count]').textContent = board.filter((s) => s === side).length;
      el.classList.toggle('is-turn', side === turn);
      el.setAttribute('aria-busy', String(busy && side === 2 && turn === 2));
    });
  }

  function showError(e) {
    // fetch 自体の失敗は TypeError（文が英語なので置きかえる）
    $('[data-error-text]').textContent = e instanceof TypeError ? '通信できません' : e.message;
    $('[data-error]').hidden = false;
  }

  const send = (body) => apiPost('api_reversi.php', body, '通信できません');

  /** サーバーの対局をそのまま映す。null なら開始前 */
  function show(v) {
    view = v;
    board = (v ? v.board : START).slice();
    busy = false;
    passEl.textContent = v && v.passText ? v.passText : '';
    $('[data-setup]').hidden = !!v;
    $('[data-stats]').hidden = !v;
    playRow.hidden = !v;
    if (v && v.game !== shownGame) training = v.practice;
    shownGame = v ? v.game : null;
    drawTraining();
    quitBtn.hidden = !!v && v.over;
    startBtn.disabled = false;
    $('[data-error]').hidden = true;
    $('[data-result]').hidden = !(v && v.over);
    draw(v && !v.over ? 1 : 0, v ? v.last : -1);
    if (v && v.over) showResult(v);
  }

  let fbGame = null;
  function showResult(v) {
    const r = v.result;
    $('[data-title]').textContent = TITLES[r.outcome];
    $('[data-score]').textContent = r.outcome === 'win' && !v.practice ? Ranking.fmt(r.score) : '';
    $('[data-best]').textContent = v.practice ? 'トレーニングのため記録の対象外' : Ranking.bestText(r);
    $('[data-rank]').textContent = Ranking.rankText(v);
    if (v.game !== fbGame) { // 同じ対局を映し直しても、記録は1回
      fbGame = v.game;
      app.querySelector('.cpu-fb')?.remove();
      // トレーニングは勝ちやすいので、CPU の勝率には数えない
      if (!v.practice) $('[data-act="again"]').before(cpuMatch('reversi', v.level, r.outcome, `${r.black}-${r.white}`));
    }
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
    review([...view.log, [board.join(''), at]], training); // 相手の手を待つ間に分析を始める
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
      if (v.over) {
        draw(0, v.last);
        await gameEnd.finish('終局');
      }
      show(v);
      if (v.over) gameEnd.result(v.result.outcome, TITLES[v.result.outcome], $('[data-best]').textContent);
    } catch (e) {
      showError(e); // busy のままにして、再送信で取り直すまで盤を押せなくする
    }
    quitBtn.disabled = false;
  }

  startBtn.addEventListener('click', async () => {
    startBtn.disabled = true;
    try {
      show(await send({ action: 'start', level: Number(app.querySelector('input[name="level"]:checked').value), training }));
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
  undoBtn.addEventListener('click', async () => {
    if (busy || !view || !training) return;
    busy = true;
    quitBtn.disabled = true;
    draw(1, view.last);
    try {
      show(await send({ action: 'undo', game: view.game, n: view.n }));
    } catch (e) {
      showError(e); // 手と同じく、再送信で取り直す
    }
    quitBtn.disabled = false;
  });
  trainingBtn.addEventListener('click', async () => {
    if (busy) return;
    if (!training && view && !view.practice) {
      if (!(await askYesNo('トレーニングにすると、この対局は記録とアビーの対象外です。切り替えますか？'))) return;
      if (busy || !view || view.over) return;
      busy = true;
      draw(1, view.last);
      try {
        const v = await send({ action: 'training', game: view.game });
        training = true;
        show({ ...v, last: view.last, passText: view.passText });
      } catch (e) {
        showError(e); // 手と同じく、再送信で取り直す
      }
      return;
    }
    training = !training;
    drawTraining();
  });
  $('[data-act="retry"]').addEventListener('click', () => sync(true));
  $('[data-act="again"]').addEventListener('click', () => { gameEnd.clear(); show(null); });

  draw(0);
  sync(false); // 再読み込みしたときは、途中の対局の続きから
})();
