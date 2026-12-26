/* =====================================================================
 *  assets/reversi_vs.js — 部員どうしのリバーシ（reversi_vs.php）の画面
 *  判定はすべて api_reversi_vs.php。ここは返事を描き、操作を送るだけ。名前などの値は textContent で入れる
 * ===================================================================== */
(() => {
  'use strict';
  const app = document.getElementById('reversi-vs');
  if (!app) return;
  const API = 'api_reversi_vs.php';
  const room = Number(app.dataset.room);
  const $ = (sel) => app.querySelector(sel);
  const errorText = (e) => (e instanceof TypeError ? '通信できません' : e.message);
  const send = (body) => apiPost(API, body, '通信できません');
  const el = (tag, cls, text) => {
    const e = document.createElement(tag);
    e.className = cls;
    if (text !== undefined) e.textContent = text;
    return e;
  };

  /* ---------- トップ ---------- */
  if (!room) {
    const list = $('[data-rooms]');
    let timer = 0;
    let loading = false;
    const load = async () => {
      clearTimeout(timer);
      if (loading || document.hidden) return;
      loading = true;
      try {
        const { rooms } = await send({ action: 'list' });
        list.replaceChildren(...rooms.map((r) => {
          const a = el('a', `card rv-room${r.mine ? ' is-mine' : ''}`);
          a.href = `reversi_vs?room=${Number(r.id)}`;
          a.append(el('b', 'rv-name', r.names.join(' 対 ')), el('span', 'tag', r.phase === 'wait' ? '待機中' : '対戦中'));
          const li = document.createElement('li');
          li.append(a);
          return li;
        }));
        $('[data-empty]').hidden = rooms.length > 0;
      } catch { /* 次の回で取り直す */ }
      loading = false;
      timer = setTimeout(load, 5000);
    };
    document.addEventListener('visibilitychange', load);
    load();

    const create = $('[data-act="create"]');
    create.addEventListener('click', async () => {
      create.disabled = true;
      try {
        const res = await send({ action: 'create' });
        location.href = `reversi_vs?room=${Number(res.room)}`;
      } catch (e) {
        create.disabled = false;
        flashToast(errorText(e), 'error');
      }
    });
    return;
  }

  /* ---------- 部屋 ---------- */
  const TITLES = { win: '勝ち', lose: '負け', draw: '引き分け' };
  const drawBoard = ReversiBoard($('[data-board]'), play);
  const passEl = $('[data-pass]');
  const timeEl = $('[data-time]');
  const rankBox = document.getElementById('reversi-ranking');
  let cur = null;
  let pending = null;  // 送信中の手 {n, at}。返事を待たずに自分の石を置く
  let refetch = false; // 次は全部取り直す
  let timer = 0;
  let inflight = false;
  let busy = false;
  let dead = false;
  let fails = 0;
  let deadline = 0; // 残り時間が切れる時刻（performance.now() の値）
  let ranked = false;
  let ending = false; // 「終了」の演出中。結果欄はまだ出さない

  function apply(res) {
    if (cur && res.v < cur.v) return; // 操作より先に送ったポーリングの古い返事
    if ('left' in res) deadline = res.left === null ? 0 : performance.now() + res.left;
    const ended = cur && cur.phase !== 'end' && res.phase === 'end'; // 開いたときに終わっていた対局では演出しない
    if (res.phase) cur = res;
    else if (cur && res.v === cur.v) [1, 2].forEach((side) => { cur.seats[side].away = res.away[side]; });
    else return;
    if (ended) finish();
    else render();
  }

  async function finish() {
    ending = true;
    render();
    await gameEnd.finish('終局');
    ending = false;
    if (dead) return;
    render();
    const { winner } = cur.result;
    const outcome = !winner ? 'draw' : cur.me === null || winner === cur.me ? 'win' : 'lose'; // 観戦は勝った側を祝う
    gameEnd.result(outcome, $('[data-title]').textContent, $('[data-best]').textContent);
  }

  function render() {
    const { phase, me, seats, result } = cur;
    const wait = phase === 'wait';
    const playing = phase === 'play';
    versusChat.show(me !== null && (playing || phase === 'end'));
    $('[data-wait]').hidden = !wait;
    $('[data-stats]').hidden = wait;
    $('[data-wrap]').hidden = wait;
    timeEl.hidden = !playing;
    $('[data-actions]').hidden = !playing;
    $('[data-result]').hidden = phase !== 'end';
    if (wait) {
      $('[data-wait-text]').textContent = cur.member ? '対戦相手を待っています' : seats[1]?.name || '';
      $('[data-spin]').hidden = !cur.member;
      $('[data-act="leave"]').hidden = !cur.member;
      $('[data-act="join"]').hidden = cur.member;
      $('[data-wait-home]').hidden = cur.member;
      $('[data-wait-back]').hidden = !cur.member;
      if (cur.member) versusJoined(`reversi:${room}`, []);
      return;
    }

    if (me !== null) versusJoined(`reversi:${room}`, [seats[3 - me].name]);
    const board = cur.board.slice();
    const sent = pending && pending.n === cur.n ? pending : null;
    if (sent) board[sent.at] = me;
    drawBoard(board, playing && !sent ? cur.legal : [], sent ? sent.at : cur.last ?? -1);

    app.querySelectorAll('[data-side]').forEach((box) => {
      const side = Number(box.dataset.side);
      const seat = seats[side];
      const name = box.querySelector('[data-name]');
      name.textContent = seat.name;
      name.title = seat.name;
      const power = box.querySelector('[data-power]');
      power.hidden = me === null || side === me;
      power.textContent = `×${seat.power}`;
      power.dataset.tip = `勝つと石の差×${seat.power * 100}点`;
      box.querySelector('[data-away]').hidden = !(playing && seat.away);
      box.querySelector('[data-count]').textContent = board.filter((s) => s === side).length;
      box.classList.toggle('is-turn', playing && cur.turn === side);
    });

    const pass = playing && cur.pass ? (cur.pass === me ? '打てる場所がないためパス' : `${seats[cur.pass].name}はパス`) : '';
    if (passEl.textContent !== pass) passEl.textContent = pass;

    $('[data-act="resign"]').hidden = me === null;
    $('[data-watching]').hidden = me !== null;
    $('[data-watch-home]').hidden = me !== null;

    if (ending) $('[data-result]').hidden = true;
    else if (phase === 'end') showResult(result);
  }

  function showResult(r) {
    const won = cur.me !== null && r.winner === cur.me;
    const outcome = !r.winner ? 'draw' : won ? 'win' : 'lose';
    $('[data-title]').textContent = cur.me === null && r.winner ? `${cur.seats[r.winner].name}の勝ち` : TITLES[outcome];
    $('[data-reason]').textContent = r.reason === 'resign' ? '降参' : '';
    $('[data-score]').textContent = won ? Ranking.fmt(r.score) : '';
    $('[data-best]').textContent = Ranking.bestText(r);
    $('[data-rank]').textContent = won ? Ranking.rankText(cur) : '';
    if (rankBox && !ranked) Ranking.render(rankBox, cur);
    ranked = true;
  }

  function stop(message) {
    dead = true;
    clearTimeout(timer);
    ['[data-wait]', '[data-stats]', '[data-wrap]', '[data-time]', '[data-actions]', '[data-result]', '[data-offline]']
      .forEach((sel) => { $(sel).hidden = true; });
    versusChat.show(false);
    $('[data-stopped-text]').textContent = message;
    $('[data-stopped]').hidden = false;
  }

  async function poll() {
    clearTimeout(timer);
    if (dead || inflight) return;
    inflight = true;
    const full = refetch;
    refetch = false;
    try {
      const res = await postJson(API, { action: 'state', room, v: cur && !full ? cur.v : -1, hidden: document.hidden });
      const json = await res.json().catch(() => null);
      if ([401, 403, 404].includes(res.status)) stop(json?.error || '部屋が見つかりません');
      else if (!res.ok || !json) throw new Error('state');
      else if (!dead) { fails = 0; if (json.abby) abbyToast(json.abby); apply(json); } // 相手の手で終局したときは、状態の確認で報酬が届く
    } catch {
      fails++;
      refetch = refetch || full;
    }
    inflight = false;
    if (dead) return;
    $('[data-offline]').hidden = fails < 3;
    if (cur?.phase === 'end' && !refetch) return; // 終わった対局は変わらない
    const slow = !cur || cur.phase === 'wait';
    timer = setTimeout(poll, fails || document.hidden ? 5000 : slow ? 2000 : 1000);
  }

  async function act(action, extra = {}) {
    if (busy) return;
    busy = true;
    try {
      const res = await send({ action, room, ...extra });
      if (action === 'leave') {
        dead = true;
        location.href = 'reversi_vs';
        return;
      }
      pending = null;
      apply(res);
    } catch (e) {
      pending = null;
      refetch = true;
      flashToast(errorText(e), 'error');
      if (cur) render();
      poll();
    }
    busy = false;
  }

  function play(at) {
    if (busy || dead || !cur || cur.phase !== 'play' || !cur.legal.includes(at)) return;
    pending = { n: cur.n, at };
    act('move', pending);
    render();
  }

  $('[data-act="join"]').addEventListener('click', () => act('join'));
  $('[data-act="leave"]').addEventListener('click', () => act('leave'));
  $('[data-act="resign"]').addEventListener('click', async () => {
    if (await askYesNo('降参しますか？')) act('resign');
  });

  // 残り時間のバーは手元の時計で減らす
  (function tick() {
    if (!timeEl.hidden && cur?.limit) {
      timeEl.style.setProperty('--rv-left', Math.min(1, Math.max(0, (deadline - performance.now()) / cur.limit)));
    }
    if (!dead) requestAnimationFrame(tick);
  })();

  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) { if (cur?.phase !== 'end') poll(); return; }
    // アプリを閉じる直前に、見ていないことを伝える（始まったら通知が届くように）
    if (!dead && cur?.phase === 'wait' && cur.member) postJson(API, { action: 'state', room, v: cur.v, hidden: true }, { keepalive: true }).catch(() => {});
  });
  poll();
})();
