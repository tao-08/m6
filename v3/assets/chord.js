/* =====================================================================
 *  assets/chord.js — コード鍵盤（chord.php）の画面の動き
 * =====================================================================
 *  鍵盤モードはここだけで完結（コード名の判定は chordNames）。音当ての出題・採点は api_chord.php。
 *  音は Web Audio で作る。ランキングの描き直しは assets/ranking.js。
 *  chordNames は node のテスト（tests/solo_chord.test.js）から読むので、DOM に触る前に定義する。
 * ===================================================================== */

/** 押している鍵（MIDI 番号）からコード名の候補を返す。根音が最低音のものが先頭。判定できなければ [] */
function chordNames(midis) {
  const NAMES = ['C', 'C#', 'D', 'E♭', 'E', 'F', 'F#', 'G', 'A♭', 'A', 'B♭', 'B'];
  // キー = 根音からの半音。後ろの 3 つは 5 度を省いた形
  const DICT = {
    '0,4,7': '', '0,3,7': 'm', '0,3,6': 'dim', '0,4,8': 'aug', '0,5,7': 'sus4', '0,2,7': 'sus2', '0,7': '5',
    '0,4,7,9': '6', '0,3,7,9': 'm6', '0,4,7,10': '7', '0,4,7,11': 'maj7', '0,3,7,10': 'm7', '0,3,7,11': 'mM7',
    '0,3,6,10': 'm7-5', '0,3,6,9': 'dim7', '0,4,8,10': 'aug7', '0,5,7,10': '7sus4', '0,2,4,7': 'add9', '0,2,3,7': 'madd9',
    '0,2,4,7,10': '9', '0,2,4,7,11': 'maj9', '0,2,3,7,10': 'm9', '0,2,4,7,9': '69', '0,1,4,7,10': '7-9', '0,3,4,7,10': '7+9',
    '0,4,10': '7', '0,4,11': 'maj7', '0,3,10': 'm7',
  };
  if (!midis.length) return [];
  const bass = Math.min(...midis) % 12;
  const up = (from) => (a, b) => ((a - from + 12) % 12) - ((b - from + 12) % 12);
  const pcs = [...new Set(midis.map((m) => m % 12))].sort(up(bass));
  if (pcs.length === 1) return [NAMES[bass]];
  return pcs.flatMap((root) => {
    const suffix = DICT[pcs.map((p) => (p - root + 12) % 12).sort((a, b) => a - b).join()];
    if (suffix === undefined) return [];
    return [NAMES[root] + suffix + (root === bass ? '' : `/${NAMES[bass]}`)];
  });
}

if (typeof module !== 'undefined') { module.exports = { chordNames }; }

(() => {
  'use strict';
  if (typeof document === 'undefined') return;
  const app = document.getElementById('chord-app');
  if (!app) return;

  const SECONDS = 10;    // lib/chord.php の CHORD_SECONDS と同じ
  const LEAD = 1;        // 単音の問で基準のドを聞かせる時間（秒。lib/chord.php の CHORD_LEAD と同じ）
  const LOW_SECONDS = 3; // 残りがこれ以下になったらバーの色を変える
  const NAMES = ['C', 'C#', 'D', 'E♭', 'E', 'F', 'F#', 'G', 'A♭', 'A', 'B♭', 'B'];

  const $ = (sel) => app.querySelector(sel);
  const fmt = (n) => Number(n).toLocaleString('ja-JP');

  /* ---------- 音 ---------- */
  let ctx = null;
  let master = null;
  const voices = new Set();

  // iOS は操作の中でしか音を始められないので、ボタンを押した処理の中で（通信を待つ前に）呼ぶ
  function audio() {
    if (!ctx) {
      ctx = new (window.AudioContext || window.webkitAudioContext)();
      master = ctx.createDynamicsCompressor(); // 続けて押して重なっても歪まないように
      master.connect(ctx.destination);
    }
    ctx.resume();
    return ctx;
  }

  function playNotes(midis, delay = 0) {
    const t = audio().currentTime + 0.01 + delay; // 少し先に予約する（過ぎた時刻だと立ち上がりが欠けてプチッと鳴る）
    midis.forEach((midi) => {
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0, t);
      gain.gain.linearRampToValueAtTime(0.5 / midis.length, t + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 1.5);
      const tail = ctx.createGain(); // 止めるとき専用。gain の減衰を取り消すと音量が跳ねてプチッと鳴る
      gain.connect(tail).connect(master);
      const f = 440 * 2 ** ((midi - 69) / 12);
      const oscs = [['triangle', 1, 1], ['sine', 2, 0.2], ['sine', 3, 0.1]].map(([type, mul, level]) => {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = type;
        osc.frequency.value = f * mul;
        g.gain.value = level;
        osc.connect(g).connect(gain);
        osc.start(t);
        osc.stop(t + 1.5);
        return osc;
      });
      const voice = { tail, oscs };
      voices.add(voice);
      oscs[0].onended = () => { voices.delete(voice); tail.disconnect(); };
    });
  }

  /** 鳴っている音と、これから鳴る予定の音を止める */
  function stopSound() {
    voices.forEach(({ tail, oscs }) => {
      const now = ctx.currentTime + 0.01;
      tail.gain.setTargetAtTime(0, now, 0.02);
      oscs.forEach((o) => o.stop(now + 0.15));
    });
    voices.clear();
  }

  /* ---------- 鍵盤 ---------- */
  const selected = new Set();
  const keys = app.querySelectorAll('[data-midi]');
  const btnPlay = $('[data-act="play"]');
  const btnClear = $('[data-act="clear"]');
  const sorted = () => [...selected].sort((a, b) => a - b);

  function showChord() {
    const midis = sorted();
    const [name, ...alts] = chordNames(midis);
    $('[data-name]').textContent = name || (midis.length ? '該当なし' : '—');
    $('[data-alt]').textContent = alts.join(' / ');
    $('[data-tones]').textContent = [...new Set(midis.map((m) => NAMES[m % 12]))].join(' ');
    keys.forEach((k) => k.setAttribute('aria-pressed', String(selected.has(Number(k.dataset.midi)))));
    btnPlay.disabled = btnClear.disabled = !midis.length;
  }

  keys.forEach((k) => k.addEventListener('click', () => {
    const midi = Number(k.dataset.midi);
    if (!selected.delete(midi)) {
      selected.add(midi);
      playNotes([midi]);
    }
    showChord();
  }));

  /* ---------- 音当て ---------- */
  const quiz = document.getElementById('chord-quiz');
  const screens = {};
  quiz.querySelectorAll('[data-screen]').forEach((el) => { screens[el.dataset.screen] = el; });
  const readyErr = screens.ready.querySelector('[data-error]');
  const playErr = screens.play.querySelector('[data-error]');
  const btnStart = $('[data-act="start"]');
  const btnReplay = $('[data-act="replay"]');
  const btnRetry = $('[data-act="retry"]');
  const timerBar = $('[data-timer]');
  const choicesBox = $('[data-choices]');
  const answerBox = $('[data-answer]');

  let st = null; // いまのラウンド: {round, total, i, q, answered, pending, final, lead, raf}。捨てたら null か別の物になる

  const post = (body) => apiPost('api_chord.php', body, '送信できませんでした');
  const showScreen = (name) => Object.entries(screens).forEach(([k, node]) => { node.hidden = k !== name; });

  function stopRound() {
    gameEnd.clear();
    if (st) { cancelAnimationFrame(st.raf); clearTimeout(st.lead); }
    stopSound();
  }

  /** ラウンドを捨てて開始前に戻す。message があれば理由を出す */
  function toReady(message) {
    stopRound();
    st = null;
    btnStart.disabled = false;
    readyErr.textContent = message || '';
    readyErr.hidden = !message;
    showScreen('ready');
  }

  function playQuestion() {
    stopSound();
    if (st.q.kind === 'note') { playNotes([60]); playNotes(st.q.notes, LEAD); }
    else playNotes(st.q.notes);
  }

  async function present(i) {
    const round = st;
    round.i = i;
    round.answered = false;
    round.q = null;
    $('[data-stat="n"]').textContent = String(i + 1);
    choicesBox.replaceChildren();
    answerBox.hidden = playErr.hidden = btnRetry.hidden = true;
    btnReplay.disabled = true;
    timerBar.style.transform = 'scaleX(1)';
    timerBar.classList.remove('is-low');
    let q;
    try {
      q = await post({ action: 'reveal', round: round.round, q: i });
    } catch (e) {
      if (st === round) toReady(e.message);
      return;
    }
    if (st !== round) return;
    round.q = q;
    choicesBox.replaceChildren(...q.choices.map((text, idx) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'intro-choice';
      b.textContent = text;
      b.disabled = true;
      b.style.setProperty('--i', String(idx));
      b.addEventListener('click', () => submit(idx));
      return b;
    }));
    playQuestion();
    // 単音の問は、当てる音が鳴るまで選べない
    round.lead = setTimeout(() => {
      choicesBox.querySelectorAll('button').forEach((b) => { b.disabled = false; });
      btnReplay.disabled = false;
      startTimer(round);
    }, q.kind === 'note' ? LEAD * 1000 : 0);
  }

  function startTimer(round) {
    const t0 = performance.now();
    const tick = () => {
      if (st !== round || round.answered) return;
      const left = Math.max(0, SECONDS - (performance.now() - t0) / 1000);
      timerBar.style.transform = `scaleX(${left / SECONDS})`;
      timerBar.classList.toggle('is-low', left <= LOW_SECONDS);
      if (left <= 0) { submit(null); return; }
      round.raf = requestAnimationFrame(tick);
    };
    round.raf = requestAnimationFrame(tick);
  }

  function submit(choice) {
    if (!st || st.answered) return;
    st.answered = true;
    st.pending = choice;
    cancelAnimationFrame(st.raf);
    choicesBox.querySelectorAll('button').forEach((b) => { b.disabled = true; });
    sendAnswer();
  }

  async function sendAnswer() {
    const round = st;
    playErr.hidden = btnRetry.hidden = true;
    let r;
    try {
      r = await post({ action: 'answer', round: round.round, q: round.i, choice: round.pending });
    } catch (e) {
      if (st !== round) return;
      playErr.textContent = e.message || '送信できませんでした';
      playErr.hidden = btnRetry.hidden = false;
      return;
    }
    if (st !== round) return;
    $('[data-stat="score"]').textContent = fmt(r.score);
    choicesBox.querySelectorAll('button').forEach((b, idx) => {
      b.classList.toggle('is-correct', idx === r.correct);
      b.classList.toggle('is-wrong', idx === round.pending && idx !== r.correct);
    });
    $('[data-verdict]').classList.toggle('is-right', r.right);
    const icon = $('[data-verdict-icon]');
    icon.className = 'icon';
    icon.setAttribute('aria-hidden', 'true');
    icon.textContent = r.right ? 'check_circle' : 'cancel';
    $('[data-points]').textContent = r.right ? `+${fmt(r.points)}` : '0';
    $('[data-label]').textContent = r.label;
    if (r.finished) round.final = r;
    answerBox.hidden = false;
    answerBox.scrollIntoView({ block: 'nearest' });
  }

  async function finish(round) {
    if (round.over) return; // 「終了」の演出中にもう一度押された
    round.over = true;
    await gameEnd.finish();
    if (st !== round) return; // 待っている間にタブを切り替えた
    showOver(round.final);
    gameEnd.score(round.final, round.final.score);
  }

  function showOver(r) {
    stopRound();
    const res = (k) => quiz.querySelector(`[data-result="${k}"]`);
    res('score').textContent = fmt(r.score);
    res('best').textContent = Ranking.bestText(r);
    res('best').hidden = !res('best').textContent;
    res('rank').textContent = Ranking.rankText(r);
    Ranking.render(document.getElementById('chord-ranking'), r);
    showScreen('over');
  }

  async function start() {
    audio();
    readyErr.hidden = true;
    btnStart.disabled = true;
    const round = { i: 0, q: null, answered: false, pending: null, final: null, lead: 0, raf: 0 };
    st = round;
    try {
      Object.assign(round, await post({ action: 'start' }));
    } catch (e) {
      if (st === round) toReady(e.message);
      return;
    }
    if (st !== round) return;
    btnStart.disabled = false;
    $('[data-stat="total"]').textContent = String(round.total);
    $('[data-stat="score"]').textContent = '0';
    showScreen('play');
    present(0);
  }

  /* ---------- タブ・ボタン ---------- */
  const tabs = app.querySelectorAll('[data-mode]');
  tabs.forEach((tab) => tab.addEventListener('click', () => {
    tabs.forEach((t) => {
      const on = t === tab;
      t.classList.toggle('is-active', on);
      t.setAttribute('aria-selected', String(on));
      document.getElementById(t.dataset.mode).hidden = !on;
    });
    if (tab.dataset.mode === 'chord-keys') toReady();
    else stopSound();
  }));

  app.addEventListener('click', (e) => {
    const act = e.target.closest('[data-act]')?.dataset.act;
    if (act === 'play') { stopSound(); playNotes(sorted()); }
    else if (act === 'clear') { selected.clear(); stopSound(); showChord(); }
    else if (act === 'start') start();
    else if (act === 'replay') playQuestion();
    else if (act === 'retry') sendAnswer();
    else if (act === 'next' && st && st.answered) {
      stopSound();
      if (st.final) finish(st);
      else present(st.i + 1);
    } else if (act === 'again') toReady();
  });

  // 遊んでいる途中にページを離れるとラウンドが消えるので、確認を出す
  window.addEventListener('beforeunload', (e) => {
    if (screens.play.hidden) return;
    e.preventDefault();
    e.returnValue = '';
  });
})();
