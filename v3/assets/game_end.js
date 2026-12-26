/* =====================================================================
 *  assets/game_end.js — ゲームが終わったときの演出（全ゲーム共通。見た目は game_end.css）
 * =====================================================================
 *  await gameEnd.finish(text)      … 「終了」などの帯。消えたら続きへ（結果欄はこのあとに出す）
 *  await gameEnd.cutin(kind, text, sub) … 途中経過の帯。見た目は result と同じで、アビーは載せない。kind = turn（自分の番。赤い帯だけ）も使える
 *  gameEnd.hold(text)              … 呼び出し側が消すまで残る帯（待ち時間の知らせ）。戻り値の関数を呼ぶと帯が引く。
 *                                    「動きを減らす」設定でも、動かさずに出す
 *  gameEnd.result(kind, text, sub) … 結果の帯。kind = win（紙吹雪）/ lose（暗転と揺れ）/ draw（帯だけ）
 *  gameEnd.score(r, score, ranked) … 点数を競うゲームの結果の帯。r（API の返事）が記録更新なら win、なければ点数を lose で出す。
 *                                    ranked = false（記録の対象外・送信に失敗）なら draw
 *  gameEnd.clear()                 … 次のゲームを始めるときに、残っている演出を消す
 *  操作はさえぎらない（pointer-events: none）。読み上げは各画面の結果欄に任せる。
 *  「動きを減らす」設定では hold のほかは何も出さず、finish もすぐ終わる。
 *  呼ぶのは終わった瞬間だけ。再読み込みやポーリングで終わった状態を描くときは呼ばない。
 * ===================================================================== */
const gameEnd = (() => {
  'use strict';
  const FINISH_MS = 800;
  const RESULT_MS = 1200;
  const CONFETTI_MS = 1800; // 紙吹雪が落ち切るまで（帯より長く残る）
  const PIECES = 36;
  const COLORS = ['#d90f0f', '#f39a3d', '#f7d774', '#2563eb', '#13915c', '#d6338a'];
  const main = document.querySelector('main');
  let layer = null;
  let timer = 0;
  let carryTimer = 0;
  let carry = null; // 帯に載せているアビー { held, el }

  /** 帯の「+○」を左上の所持金へ飛ばす（app.js の abbyFly） */
  function release() {
    clearTimeout(carryTimer);
    if (!carry) return;
    const { held, el } = carry;
    carry = null;
    abbyFly(held, el.isConnected ? el.getBoundingClientRect() : null);
    el.style.visibility = 'hidden';
  }

  function clear() {
    release();
    clearTimeout(timer);
    layer?.remove();
    layer = null;
    main?.classList.remove('is-game-end-shake');
  }

  function show(kind, text, sub, ms, pay = kind !== 'finish') {
    clear();
    const held = pay ? abbyTake() : null;
    if (held) ms = Math.max(ms, 1800); // 額が読めるように少し長く出す
    layer = document.createElement('div');
    layer.className = `game-end is-${kind}`;
    layer.setAttribute('aria-hidden', 'true');
    layer.style.setProperty('--ms', `${ms}ms`);
    const band = document.createElement('div');
    band.className = 'game-end__band';
    [['b', text], ['span', sub]].forEach(([tag, t]) => {
      if (!t) return;
      const e = document.createElement(tag);
      e.textContent = t;
      band.append(e);
    });
    if (held) {
      if (held.pt != null && !text.endsWith('点')) { // 点数が見出しに出ていれば重ねない
        const pt = document.createElement('span');
        pt.textContent = `${held.pt.toLocaleString()}pt`;
        band.append(pt);
      }
      const el = document.createElement('span');
      el.className = 'game-end__abby';
      el.append(...abbyText(`+${held.n.toLocaleString()} アビー`));
      band.append(el);
      carry = { held, el };
      carryTimer = setTimeout(release, ms * .83); // 帯が引き始めるところ
    }
    layer.append(band);
    if (kind === 'win') layer.append(...Array.from({ length: PIECES }, confetti));
    if (kind === 'lose') main?.classList.add('is-game-end-shake');
    document.body.append(layer);
    timer = setTimeout(clear, kind === 'win' ? CONFETTI_MS : ms);
  }

  function confetti(_, i) {
    const p = document.createElement('i');
    const set = (k, v) => p.style.setProperty(k, v);
    set('left', `${Math.random() * 100}%`);
    set('background', COLORS[i % COLORS.length]);
    set('--dx', `${Math.random() * 160 - 80}px`);
    set('--rot', `${Math.random() * 1080 - 540}deg`);
    set('--delay', `${Math.random() * 400}ms`);
    return p;
  }

  function result(kind, text, sub = '') {
    if (!motion.reduced()) show(kind, text, sub, RESULT_MS);
    else if (abbyHeld) abbyFly(abbyTake());
  }

  function hold(text) {
    show('draw', text, '', 0, false);
    const mine = layer;
    clearTimeout(timer);
    mine.classList.add('is-hold');
    return () => {
      if (layer !== mine) return;
      mine.classList.add('is-leaving');
      timer = setTimeout(clear, motion.reduced() ? 0 : mine.firstChild.getAnimations()[0]?.effect.getTiming().duration ?? 0);
    };
  }

  return {
    clear,
    hold,
    result,
    cutin(kind, text, sub = '') {
      if (motion.reduced()) return Promise.resolve();
      show(kind, text, sub, RESULT_MS, false);
      return new Promise((done) => { setTimeout(done, RESULT_MS); });
    },
    finish(text = '終了') {
      if (motion.reduced()) return Promise.resolve();
      show('finish', text, '', FINISH_MS);
      return new Promise((done) => { setTimeout(done, FINISH_MS); });
    },
    score(r, score, ranked = true) {
      const best = Ranking.bestText(r);
      if (best) result('win', best);
      else result(ranked ? 'lose' : 'draw', `${Ranking.fmt(score)}点`);
    },
  };
})();
