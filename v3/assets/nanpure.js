/* =====================================================================
 *  assets/nanpure.js — ナンプレ（nanpure.php）の画面の動き
 * =====================================================================
 *  正誤とクリアの判定は api_nanpure.php。メモ・元に戻す・固定はブラウザだけに持ち、
 *  正解したマスは変えられない。 *  盤は再読み込みしても残るように localStorage に入れる。
 *  通信は 1 本の Promise の列に並べて順に送る（速く押しても入力を落とさない）。
 * ===================================================================== */
(() => {
  'use strict';
  const app = document.getElementById('nanpure-app');
  if (!app) return;

  const HOLD_MS = 400;
  const BONUS_WAIT_MS = 1300; // クリアの帯が引いてから、ハートのボーナスを足し始める
  const BONUS_STEP_MS = 450;
  const SAVE_KEY = 'nanpure';
  const $ = (sel) => app.querySelector(sel);
  const board = $('[data-board]');
  const pad = $('[data-pad]');
  const levels = $('.nanpure-levels');
  const errBox = $('[data-error]');
  const retryBtn = $('[data-act="retry"]');
  const startBtn = $('[data-act="start"]');
  const memoBtn = $('[data-act="memo"]');
  const resultBox = $('[data-result]');
  const hintBox = $('[data-hint]');
  const mini = Array.from({ length: 81 }, () => document.createElement('div'));
  // 説明の「○行○列」を数えなくて済むように、盤の上と左に番号を出す（nanpure.css）
  mini.forEach((c, i) => {
    if (i < 9) c.dataset.col = String(i + 1);
    if (i % 9 === 0) c.dataset.row = String(i / 9 + 1);
  });
  $('[data-hint-board]').append(...mini);
  const rankBox = document.getElementById('nanpure-ranking');
  const nums = [...pad.querySelectorAll('.nanpure-num')];
  const hearts = [...app.querySelectorAll('[data-lives] .icon')];

  let g = null;            // いまの盤の view（始める前は null）
  let vals = Array(81).fill(0);
  let memos = Array(81).fill(0); // 1 マス = ビットの集まり（数字 n は 1 << n）
  let wrong = new Set();   // 間違いと分かった "マス:数字"
  let solved = new Set();  // 正解と分かったマス。もう変えられない
  let undos = [];
  let redos = [];
  let selected = null;
  let memoMode = false;
  let fixed = 0;           // 長押しで固定した数字（0 = 固定していない）
  let failed = false;
  let paused = false;
  let bonusTimers = [];
  let hintStep = 0;        // ヒントの何段目を見ているか
  let queue = Promise.resolve();
  let t0 = 0;
  let clock = 0;
  const pending = new Set(); // 正誤の返事を待っている "マス:数字"（そろった数に入れない）
  let done = new Set();    // 9 個そろった数字。null = 次の描画は演出なしで数え直す

  const cells = Array.from({ length: 81 }, (_, i) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.dataset.i = String(i);
    return b;
  });
  board.append(...cells);

  const post = (body) => apiPost('api_nanpure.php', body, '送信できませんでした');
  const level = () => Number(levels.querySelector('input:checked').value);
  const playing = () => !!g && !g.over;
  const active = () => playing() && !paused; // 盤を操作できる
  const row = (i) => Math.floor(i / 9);
  const col = (i) => i % 9;
  const isPeer = (a, b) => row(a) === row(b) || col(a) === col(b)
    || (Math.floor(row(a) / 3) === Math.floor(row(b) / 3) && Math.floor(col(a) / 3) === Math.floor(col(b) / 3));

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

  /* ---------- 効果音（オン・オフは端末に覚える） ---------- */
  const SOUND_KEY = 'nanpure_sound';
  const soundBtn = $('[data-act="sound"]');
  let soundOn = true;
  try { soundOn = localStorage.getItem(SOUND_KEY) !== 'off'; } catch (e) { /* 保存できない */ }
  let audio = null;
  /**
   * 名前 => [波形, 音量, 音の間隔（秒）, 長さ（秒）, 周波数…]
   * 音量は聞こえる大きさがそろう値。音を変えるときは音量も合わせ直す。低い音はスマホで聞こえにくいので使わない
   */
  const SOUNDS = {
    put: ['triangle', .15, 0, .12, 660],
    memo: ['triangle', .128, 0, .12, 880],
    erase: ['triangle', .176, 0, .12, 523],
    fixed: ['triangle', .094, .07, .12, 660, 990],
    wrong: ['sawtooth', .143, .11, .18, 330, 247],
    done: ['triangle', .064, .07, .18, 784, 988, 1175, 1568],
    win: ['triangle', .073, .12, .3, 523, 659, 784, 1047, 784, 1047],
    lose: ['sawtooth', .098, .18, .25, 523, 415, 330, 262],
  };

  /** 音の出口。最初は指で押したときに呼ばないと鳴らない */
  function unlock() {
    const Context = window.AudioContext || window.webkitAudioContext;
    if (!soundOn || !Context) return null;
    if (!audio) {
      audio = new Context();
      // 無音が続くと出力が眠り、次の短い音の出だしが欠けて小さく聞こえるので、聞こえない音を流し続ける
      const keep = audio.createOscillator();
      const quiet = audio.createGain();
      quiet.gain.value = .0001;
      keep.connect(quiet).connect(audio.destination);
      keep.start();
    }
    if (audio.state === 'suspended') audio.resume();
    return audio;
  }

  function play(name) {
    if (!unlock()) return;
    const [type, volume, gap, dur, ...notes] = SOUNDS[name];
    notes.forEach((freq, i) => {
      const t = audio.currentTime + .03 + i * gap; // 「今」にすると、処理の間に過ぎた分が欠ける
      const osc = audio.createOscillator();
      const gain = audio.createGain();
      osc.type = type;
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0, t);
      gain.gain.linearRampToValueAtTime(volume, t + .005);
      gain.gain.exponentialRampToValueAtTime(.001, t + dur);
      const boost = audio.createGain();
      boost.gain.value = 3; // 画面ごとに全部の音を同じ倍率で上げる（音どうしの差は変えない）
      osc.connect(gain).connect(boost).connect(audio.destination);
      osc.start(t);
      osc.stop(t + dur);
    });
  }

  function showSound() {
    soundBtn.setAttribute('aria-pressed', String(soundOn));
    soundBtn.querySelector('.icon').textContent = soundOn ? 'volume_up' : 'volume_off';
  }

  /* ---------- 描画 ---------- */
  /** 正しく 9 個そろった数字を灰色にして押せなくする。そろった瞬間は、その数字を光らせる */
  function paintDone() {
    const count = Array(10).fill(0);
    if (g) {
      for (let i = 0; i < 81; i++) {
        const n = g.puzzle[i] || vals[i];
        if (n && (g.puzzle[i] || (!wrong.has(`${i}:${n}`) && !pending.has(`${i}:${n}`)))) count[n]++;
      }
    }
    const now = new Set(nums.map((b) => Number(b.dataset.n)).filter((n) => count[n] === 9));
    const fresh = done ? [...now].filter((n) => !done.has(n)) : [];
    done = now;
    nums.forEach((b) => {
      const n = Number(b.dataset.n);
      b.disabled = done.has(n);
      if (!fresh.includes(n)) b.classList.remove('is-pop');
    });
    if (!fresh.length || g.over) return; // クリアのときはクリアの演出だけ
    play('done');
    if (motion.reduced()) return;
    fresh.forEach((n) => {
      nums[n - 1].classList.add('is-pop');
      cells.forEach((b, i) => { if ((g.puzzle[i] || vals[i]) === n) b.classList.add('is-pop'); });
    });
  }

  function paint() {
    // 強調する数字: 固定中はその数字（メモも）、それ以外は選んだマスの数字
    const mark = fixed || (g && selected !== null ? g.puzzle[selected] || vals[selected] : 0);
    cells.forEach((b, i) => {
      const given = g ? g.puzzle[i] : 0;
      const n = given || vals[i];
      const bad = !given && n > 0 && wrong.has(`${i}:${n}`);
      b.className = 'nanpure-cell';
      b.classList.toggle('is-given', given > 0);
      b.classList.toggle('is-wrong', bad);
      b.classList.toggle('is-same', n > 0 && n === mark);
      b.classList.toggle('is-selected', i === selected);
      b.classList.toggle('is-peer', selected !== null && i !== selected && isPeer(i, selected));
      let state = n ? `${n}${bad ? ' 間違い' : ''}` : '空き';
      if (!n && memos[i]) {
        const box = document.createElement('span');
        box.className = 'nanpure-memos';
        const marked = [];
        for (let m = 1; m <= 9; m++) {
          const s = document.createElement('span');
          if (memos[i] & (1 << m)) { s.textContent = String(m); marked.push(m); s.classList.toggle('is-same', m === fixed); }
          box.append(s);
        }
        b.replaceChildren(box);
        state = `メモ ${marked.join(' ')}`;
      } else {
        b.textContent = n ? String(n) : '';
      }
      b.setAttribute('aria-label', `${row(i) + 1}行${col(i) + 1}列 ${state}`);
    });
    paintHint();
    paintDone();
    if (done.has(fixed)) fixed = 0;
    board.classList.toggle('is-memo', memoMode);
    pad.classList.toggle('is-memo', memoMode);
    nums.forEach((b) => b.setAttribute('aria-pressed', String(Number(b.dataset.n) === fixed)));
    memoBtn.setAttribute('aria-pressed', String(memoMode));
    const lives = g ? g.lives : hearts.length;
    hearts.forEach((h, i) => {
      h.classList.toggle('is-lost', i >= lives);
      h.classList.toggle('is-half', i < lives && i + 1 > lives);
    });
    $('[data-lives]').setAttribute('aria-label', `残りのハート ${lives}`);
    $('[data-lives]').hidden = !!g?.study;
    $('[data-study]').hidden = !g?.study;
    $('[data-act="undo"]').disabled = !active() || !undos.length;
    $('[data-act="redo"]').disabled = !active() || !redos.length;
    $('[data-act="erase"]').disabled = !active();
    board.classList.toggle('is-paused', paused);
    board.inert = paused;
    $('[data-act="resume"]').hidden = !paused;
    const pauseBtn = $('[data-act="pause"]');
    pauseBtn.disabled = !playing();
    pauseBtn.querySelector('.icon').textContent = paused ? 'play_arrow' : 'pause';
    pauseBtn.title = paused ? '再開' : '一時停止';
    pauseBtn.setAttribute('aria-label', pauseBtn.title);
  }

  /** ヒントの図解（モーダル）と、盤で見る場所。最後の段は答えのマスを目立たせる */
  function paintHint() {
    const hint = active() ? g.hint : null;
    $('[data-act="hint"]').disabled = !active();
    if (!hint) { if (hintBox.open) hintBox.close(); return; }
    const last = hint.steps.length - 1;
    const step = hint.steps[hintStep];
    $('[data-hint-name]').textContent = step.name || '';
    $('[data-hint-text]').textContent = step.text;
    $('[data-hint-page]').textContent = `${hintStep + 1}/${last + 1}`;
    $('[data-act="hint-back"]').disabled = hintStep === 0;
    $('[data-act="hint-next"]').disabled = hintStep === last;
    step.cells.forEach((i) => cells[i].classList.add(hintStep === last ? 'is-hint-target' : 'is-hint'));
    paintMini(hint, step);
  }

  /** 図解の盤。候補は小さい数字、消すものは取り消し線、入らないマスは ×、仮に置いた数字はオレンジ */
  function paintMini(hint, step) {
    const remove = step.remove || [];
    mini.forEach((c, i) => {
      const trial = step.trial?.find((t) => t[0] === i)?.[1];
      const n = hint.board[i] || trial;
      const cand = step.cand?.[i];
      const cut = remove.filter((r) => r[0] === i).map((r) => r[1]);
      c.className = '';
      c.classList.toggle('is-look', step.cells.includes(i));
      c.classList.toggle('is-cut', cut.length > 0 && !step.cells.includes(i));
      c.classList.toggle('is-answer', !!step.answer && i === hint.cell);
      c.classList.toggle('is-trial', !!trial);
      if (step.answer && i === hint.cell) c.textContent = String(hint.n);
      else if (cand) {
        const box = document.createElement('span');
        box.className = 'nanpure-mini__cand';
        for (let m = 1; m <= 9; m++) {
          const s = document.createElement('span');
          if (cand.includes(m)) { s.textContent = String(m); s.classList.toggle('is-struck', cut.includes(m)); }
          box.append(s);
        }
        c.replaceChildren(box);
      } else {
        const cross = step.cross?.includes(i);
        c.textContent = n ? String(n) : (cross ? '×' : '');
        c.classList.toggle('is-cross', !!cross);
      }
    });
  }

  function openHint() {
    paint();
    if (g.hint && !hintBox.open) hintBox.showModal();
  }

  /** ハートを使ってヒントをもらう。残り 1 個のときは半分だけ使う。解説モードはそのまま出し、使い切っていたら解説モードを勧める */
  async function askHint() {
    if (!active() || g.hint) return;
    const toStudy = !g.study && g.lives < 1;
    if (!g.study && !await askYesNo(toStudy ? '解説モードに切り替えますか？ポイントとアビーは獲得できません'
      : `ハートを${g.lives > 1 ? 1 : 0.5}個使ってヒントを表示しますか？`)) return;
    const game = g.game;
    enqueue(async () => {
      if (g.game !== game || !active()) return;
      if (toStudy) apply(await post({ action: 'study', game }));
      apply(await post({ action: 'hint', game, board: vals.map((n, i) => g.puzzle[i] || n) }));
      hintStep = 0;
      openHint();
    });
  }

  /** GAME OVER の盤を解説モードで続ける */
  function study() {
    const game = g.game;
    enqueue(async () => {
      if (g.game !== game || !g.over) return;
      const view = await post({ action: 'study', game });
      resultBox.hidden = true;
      gameEnd.clear();
      apply(view);
    });
  }

  function save() {
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify({ game: g.game, vals, memos, wrong: [...wrong], solved: [...solved] }));
    } catch (e) { /* 保存できない環境では、再読み込みで盤が戻るだけ */ }
  }

  function tick() {
    $('[data-time]').textContent = String(Math.floor((performance.now() - t0) / 1000));
  }

  /** サーバーの返事（ハート・時間・終了）を反映する */
  function apply(view) {
    if (view.hint?.cell !== g?.hint?.cell) hintStep = 0;
    g = view;
    if (Array.isArray(view.unlocked)) {
      levels.querySelectorAll('label[data-requires]').forEach((label) => {
        const input = label.querySelector('input[name="level"]');
        label.hidden = !view.unlocked.includes(Number(input.value));
      });
    }
    clearInterval(clock);
    t0 = performance.now() - view.seconds * 1000;
    tick();
    if (view.over) { paused = false; showResult(); }
    else if (!paused) clock = setInterval(tick, 250);
    startBtn.hidden = true;
    paint();
  }

  /** 別の盤に切り替える。同じゲームを取り直したときは、書いた内容を残す */
  function build(view) {
    if (!g || g.game !== view.game) {
      let saved = null;
      try { saved = JSON.parse(localStorage.getItem(SAVE_KEY)); } catch (e) { /* 壊れていたら捨てる */ }
      const same = saved && saved.game === view.game;
      vals = same ? saved.vals : Array(81).fill(0);
      memos = same ? saved.memos : Array(81).fill(0);
      wrong = new Set(same ? saved.wrong : []);
      solved = new Set(same ? saved.solved : []);
      undos = [];
      redos = [];
      selected = null;
      fixed = 0;
    }
    paused = !!view.paused;
    done = null;
    resultBox.hidden = true;
    stopBonus();
    gameEnd.clear();
    levels.querySelector(`input[value="${view.level}"]`).checked = true;
    levels.dispatchEvent(new Event('change')); // タブの丸を合わせる（app_ui.js の setupTabGlide）
    apply(view);
  }

  function showResult() {
    const r = g.result;
    fixed = 0;
    $('[data-title]').textContent = r.won ? 'クリア' : 'GAME OVER';
    $('[data-score]').textContent = r.won && !g.study ? Ranking.fmt(r.score) : '';
    $('[data-seconds]').textContent = r.won ? `${r.seconds.toFixed(1)}秒` : '';
    $('[data-best]').textContent = g.study ? '' : Ranking.bestText(r);
    $('[data-rank]').textContent = g.study ? '' : Ranking.rankText(g);
    $('[data-act="study"]').hidden = r.won;
    $('[data-bonus]').replaceChildren(...hearts.slice(0, r.won && !g.study ? Math.ceil(g.lives) : 0).map((h, i) => {
      const icon = h.cloneNode(true);
      icon.classList.remove('is-lost');
      icon.classList.toggle('is-half', i + 1 > g.lives);
      return icon;
    }));
    resultBox.querySelectorAll('p').forEach((p) => { p.hidden = !p.textContent; });
    motion.show(resultBox, true);
    if (rankBox) Ranking.render(rankBox, g);
  }

  function stopBonus() {
    bonusTimers.forEach(clearTimeout);
    bonusTimers = [];
  }

  /** ハートを 1 個ずつ出して、そのたびに点数を増やす。クリアした瞬間だけ呼ぶ */
  function countBonus() {
    stopBonus();
    if (motion.reduced()) return;
    const { base, score } = g.result;
    const icons = [...$('[data-bonus]').children];
    const box = $('[data-score]');
    box.textContent = Ranking.fmt(base);
    icons.forEach((h) => h.classList.add('is-waiting'));
    resultBox.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    bonusTimers = icons.map((h, k) => setTimeout(() => {
      h.classList.replace('is-waiting', 'is-in');
      // 途中は 1 個につき 10%。最後はサーバーの点数（ノーミスは大きく跳ねる）
      box.textContent = Ranking.fmt(k === icons.length - 1 ? score : Math.round(base * (10 + k + 1) / 10));
      box.classList.remove('is-pop');
      void box.offsetWidth; // 同じ動きを最初からやり直す
      box.classList.add('is-pop');
      play('memo');
    }, BONUS_WAIT_MS + k * BONUS_STEP_MS));
  }

  /* ---------- 一時停止 ---------- */
  /** 返事を待たずに隠す。ページを離れる途中でも届くように、列に並べず keepalive で送る */
  function pause() {
    if (!active()) return;
    paused = true;
    clearInterval(clock);
    cancelHold();
    paint();
    const game = g.game;
    apiPost('api_nanpure.php', { action: 'pause', game }, '', { keepalive: true })
      .then((view) => { if (g.game === game && paused) apply(view); })
      .catch(() => { /* 届かなければ時間は進むが、再開すれば正しい表示に戻る */ });
  }

  function resume() {
    if (!paused) return;
    const game = g.game;
    enqueue(async () => {
      if (g.game !== game || !paused) return;
      const view = await post({ action: 'resume', game });
      paused = false;
      apply(view);
    });
  }

  document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });
  window.addEventListener('pagehide', pause);

  /* ---------- 盤の操作 ---------- */
  /** 盤の内容を送る。cell を付けると、その数字の正誤も調べる */
  function send(cell) {
    const game = g.game;
    const sent = vals.map((n, i) => g.puzzle[i] || n);
    enqueue(async () => {
      if (g.game !== game || g.over) return;
      const view = await post(cell === undefined ? { action: 'put', game, board: sent } : { action: 'put', game, board: sent, cell });
      if (cell !== undefined) pending.delete(`${cell}:${sent[cell]}`);
      if (view.wrong) { wrong.add(`${cell}:${sent[cell]}`); play('wrong'); }
      else if (cell !== undefined) lock(cell, sent[cell]);
      apply(view);
      save();
      if (!view.over) return;
      play(view.result.won ? 'win' : 'lose');
      if (view.result.won) {
        const sub = view.unlocked_expert
          ? 'スーパーアルティメットエキスパートが解放されました'
          : $('[data-best]').textContent;
        gameEnd.result('win', 'クリア', sub);
        if (!view.study) countBonus();
      } else gameEnd.result('lose', 'GAME OVER');
    });
  }

  const snapshot = () => ({ vals: [...vals], memos: [...memos] });

  /** 正解したマスを固定する。元に戻す・やり直しでも変わらないように、履歴も書き換える */
  function lock(i, n) {
    solved.add(i);
    [...undos, ...redos].forEach((s) => {
      s.vals[i] = n;
      s.memos[i] = 0;
      cells.forEach((_, j) => { if (isPeer(i, j)) s.memos[j] &= ~(1 << n); });
    });
    // 書き換えて何も変わらなくなった履歴は捨てる
    const now = snapshot();
    const key = (s) => `${s.vals}/${s.memos}`;
    const trim = (stack) => stack.filter((s, k) => key(s) !== key(stack[k + 1] ?? now));
    undos = trim(undos);
    redos = trim(redos);
  }

  /** いまの状態を「元に戻す」に積んでから書き換える */
  function change(write) {
    undos.push(snapshot());
    redos = [];
    write();
    paint();
    save();
  }

  function input(i, n) {
    if (!active() || g.puzzle[i] || solved.has(i)) return;
    if (memoMode) {
      if (!vals[i]) { change(() => { memos[i] ^= 1 << n; }); play('memo'); }
      return;
    }
    // 返事を待っているマスは、正解かもしれないので書き換えない
    if (vals[i] === n || pending.has(`${i}:${vals[i]}`)) return;
    pending.add(`${i}:${n}`);
    play('put');
    change(() => {
      vals[i] = n;
      memos[i] = 0;
      cells.forEach((_, j) => { if (isPeer(i, j)) memos[j] &= ~(1 << n); });
    });
    send(i);
  }

  function erase() {
    const i = selected;
    if (!active() || i === null || g.puzzle[i] || solved.has(i) || pending.has(`${i}:${vals[i]}`) || (!vals[i] && !memos[i])) return;
    change(() => { vals[i] = 0; memos[i] = 0; });
    play('erase');
  }

  function travel(from, to) {
    if (!active() || !from.length) return;
    to.push(snapshot());
    ({ vals, memos } = from.pop());
    paint();
    play('erase');
    save();
    if (vals.every((n, i) => n || g.puzzle[i])) send(); // やり直しで埋まったときもクリアになる
  }

  app.addEventListener('pointerdown', unlock); // 音が鳴る前に出口を起こしておく

  board.addEventListener('click', (e) => {
    const b = e.target.closest('.nanpure-cell');
    if (!b || !g || paused) return;
    selected = Number(b.dataset.i);
    paint();
    if (fixed) input(selected, fixed);
  });

  /* ---------- 数字ボタン: 押すと入力、長押しで固定 ---------- */
  let timer = 0;
  let holding = null;
  let skipClick = false;

  function cancelHold() {
    clearTimeout(timer);
    holding?.classList.remove('is-holding');
    holding = null;
  }

  pad.style.setProperty('--hold', `${HOLD_MS}ms`);
  pad.addEventListener('pointerdown', (e) => {
    cancelHold();
    skipClick = false;
    const b = e.target.closest('.nanpure-num');
    if (!b || b.disabled || e.button !== 0 || !active()) return;
    unlock();
    holding = b;
    b.classList.add('is-holding');
    timer = setTimeout(() => {
      cancelHold();
      skipClick = true; // 指を離したときの click で解除しない
      fixed = Number(b.dataset.n);
      paint();
      play('fixed');
    }, HOLD_MS);
  });
  ['pointerup', 'pointercancel', 'pointerleave'].forEach((t) => nums.forEach((b) => b.addEventListener(t, cancelHold)));
  pad.addEventListener('contextmenu', (e) => e.preventDefault());

  function pressNumber(n) {
    if (!active() || done?.has(n)) return;
    if (fixed) {
      fixed = fixed === n ? 0 : n;
      paint();
    } else if (selected !== null) {
      input(selected, n);
    }
  }

  pad.addEventListener('click', (e) => {
    const b = e.target.closest('.nanpure-num');
    if (skipClick) { skipClick = false; return; }
    if (b) pressNumber(Number(b.dataset.n));
  });

  hintBox.addEventListener('click', (e) => { if (e.target === hintBox) hintBox.close(); }); // 外側を押したら閉じる

  app.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || hintBox.open) return;
    skipClick = false;
    if (e.key >= '1' && e.key <= '9') pressNumber(Number(e.key));
    else if (e.key === 'Backspace' || e.key === 'Delete') erase();
    else return;
    e.preventDefault();
  });

  /* ---------- 開始・その他のボタン ---------- */
  function start(lv) {
    enqueue(async () => build(await post({ action: 'start', level: lv })));
  }

  /** 途中の盤を捨ててよいか聞いてから始める。やめたら難しさの表示を戻す */
  async function restart(lv) {
    if (playing() && !await askYesNo('今の盤をやめて、新しい問題を始めますか？')) {
      levels.querySelector(`input[value="${g.level}"]`).checked = true;
      levels.dispatchEvent(new Event('change'));
      return;
    }
    start(lv);
  }

  /** 再読み込み・再送信: サーバーの状態を取り直す。盤が無ければ「はじめる」を出す */
  function sync() {
    failed = false;
    pending.clear();
    errBox.hidden = true;
    retryBtn.hidden = true;
    enqueue(async () => {
      const { view } = await post({ action: 'state' });
      if (!view) { startBtn.hidden = false; paint(); return; }
      build(view);
      // 送れていなかった入力で盤が埋まっていれば、判定し直す
      if (!view.over && vals.every((n, i) => n || view.puzzle[i])) send();
    });
  }

  levels.addEventListener('change', (e) => {
    if (e.target.name === 'level' && g) restart(Number(e.target.value));
  });
  app.addEventListener('click', (e) => {
    const act = e.target.closest('[data-act]')?.dataset.act;
    if (act === 'start') { startBtn.hidden = true; start(level()); }
    else if (act === 'restart') restart(level());
    else if (act === 'again') start(g.level);
    else if (act === 'study') study();
    else if (act === 'retry') sync();
    else if (act === 'undo') travel(undos, redos);
    else if (act === 'redo') travel(redos, undos);
    else if (act === 'erase') erase();
    else if (act === 'hint') { if (g?.hint) openHint(); else askHint(); }
    else if (act === 'hint-close') hintBox.close();
    else if (act === 'pause') { if (paused) resume(); else pause(); }
    else if (act === 'resume') resume();
    else if (act === 'hint-back') { hintStep--; paint(); }
    else if (act === 'hint-next') { hintStep++; paint(); }
    else if (act === 'memo') { memoMode = !memoMode; paint(); }
    else if (act === 'sound') {
      soundOn = !soundOn;
      try { localStorage.setItem(SOUND_KEY, soundOn ? 'on' : 'off'); } catch (err) { /* 保存できない */ }
      showSound();
      play('put');
    }
  });

  showSound();
  paint();
  sync();
})();
