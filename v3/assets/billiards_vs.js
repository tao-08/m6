/* =====================================================================
 *  assets/billiards_vs.js — 部員どうしのビリヤード（billiards_vs.php）の画面
 *  判定はすべて api_billiards_vs.php。ここは返事を描き、打ち方を送るだけ。名前などの値は textContent で入れる
 * ===================================================================== */
(() => {
  'use strict';
  const app = document.getElementById('billiards-vs');
  if (!app) return;
  const API = 'api_billiards_vs.php';
  const room = Number(app.dataset.room);
  const $ = (sel) => app.querySelector(sel);
  const errorText = (e) => (e instanceof TypeError ? '通信できません' : e.message);
  const send = async (body) => {
    const res = await postJson(API, body);
    const json = await res.json().catch(() => null);
    if (!res.ok || !json) throw new Error(json?.error || '通信できません');
    return json; // アビーは再生が終わってから出す
  };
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
          a.href = `billiards_vs?room=${Number(r.id)}`;
          a.append(el('b', 'rv-name', r.names.join(' 対 ')));
          if (r.guide) a.append(el('span', 'tag', '跳ね返りガイドあり'));
          a.append(el('span', 'tag', r.phase === 'wait' ? '待機中' : '対戦中'));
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
        const res = await send({ action: 'create', guide: $('[data-guide-rule]').checked });
        location.href = `billiards_vs?room=${Number(res.room)}`;
      } catch (e) {
        create.disabled = false;
        flashToast(errorText(e), 'error');
      }
    });
    return;
  }

  /* ---------- 部屋 ---------- */
  const TITLES = { win: '勝ち', lose: '負け' };
  const tableBox = $('[data-table]');
  const table = BilliardsTable(app, (shot) => {
    sent = cur.n;
    act('shot', { n: cur.n, ...shot });
  });
  const timeEl = $('[data-time]');
  let cur = null;
  let shown = null;    // 再生まで済んだ一打の番号（null = まだ何も映していない）
  let animating = false;
  let refetch = false; // 次は全部取り直す
  let sent = null;     // 打って返事を待っている番号。二度打ちさせない
  let timer = 0;
  let inflight = false;
  let busy = false;
  let dead = false;
  let fails = 0;
  let deadline = 0; // 残り時間が切れる時刻（performance.now() の値）
  let turn = 0;     // 最後に知らせた番
  let ending = false; // 「終了」の演出中。結果欄はまだ出さない

  async function apply(res) {
    if (cur && res.v < cur.v) return; // 操作より先に送ったポーリングの古い返事
    if ('left' in res) deadline = res.left === null ? 0 : performance.now() + res.left;
    const before = cur?.phase;
    if (res.phase) cur = res;
    else if (cur && res.v === cur.v) [1, 2].forEach((side) => { cur.seats[side].away = res.away[side]; });
    else return;
    const shot = cur.shot;
    const fresh = shot && shown !== null && shot.n > shown;
    if (cur.phase !== 'wait') shown = cur.n;
    if (animating && !fresh) return; // 再生が終わったら、最新の状態を描く
    if (fresh) {
      animating = true;
      const v = cur.v;
      render();
      await table.play(shot);
      if (dead || (cur.v !== v && cur.shot?.n > shot.n)) return; // 次の一打の再生に任せる
      animating = false;
    }
    if (before === 'play' && cur.phase === 'end') finish(); // 開いたときに終わっていた対局では演出しない
    else {
      render();
      if (cur.phase === 'play') turnTo(before !== undefined);
    }
  }

  /** 番が変わったら帯で知らせる。開いた直後は出さない */
  function turnTo(tell) {
    if (cur.turn === turn) return;
    turn = cur.turn;
    if (!tell) return;
    const why = !cur.foul ? '' : cur.shot ? 'ファウル' : '時間切れ';
    if (why && motion.reduced()) table.say(why); // 帯を出さない設定
    const mine = turn === cur.me;
    table.sound(why ? 'foul' : mine ? 'turn' : 'other');
    gameEnd.cutin(mine ? 'turn' : 'draw', mine ? 'あなたの番' : `${cur.seats[turn].name}の番`, why);
  }

  async function finish() {
    ending = true;
    render();
    await gameEnd.finish('試合終了');
    ending = false;
    if (dead) return;
    render();
    const { winner } = cur.result;
    table.sound(cur.me === null || winner === cur.me ? 'win' : 'lose');
    gameEnd.result(cur.me === null || winner === cur.me ? 'win' : 'lose', $('[data-title]').textContent, ''); // 観戦は勝った側を祝う
  }

  function render() {
    const { phase, me, seats, result } = cur;
    const wait = phase === 'wait';
    const playing = phase === 'play';
    versusChat.show(me !== null && (playing || phase === 'end'));
    $('[data-wait]').hidden = !wait;
    $('[data-stats]').hidden = wait;
    tableBox.hidden = wait;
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
      $('[data-guide-tag]').textContent = cur.guide ? '跳ね返りガイドあり' : '跳ね返りガイドなし';
      if (cur.member) versusJoined(`billiards:${room}`, []);
      table.active(false);
      return;
    }

    if (me !== null) versusJoined(`billiards:${room}`, [seats[3 - me].name]);
    table.guide(cur.guide, true);
    table.active(playing || animating); // 決着の一打も全画面で見せる
    if (!animating) table.set(cur.balls, cur.hand, playing && cur.turn === me && sent !== cur.n);

    app.querySelectorAll('[data-side]').forEach((box) => {
      const side = Number(box.dataset.side);
      const seat = seats[side];
      const name = box.querySelector('[data-name]');
      name.textContent = seat.name;
      name.title = seat.name;
      box.querySelector('[data-away]').hidden = !(playing && seat.away);
      box.classList.toggle('is-turn', playing && cur.turn === side);
    });

    $('[data-act="resign"]').hidden = me === null;
    $('[data-watching]').hidden = me !== null;
    $('[data-watch-home]').hidden = me !== null;

    if (ending || animating) $('[data-result]').hidden = true;
    else if (phase === 'end') {
      $('[data-title]').textContent = me === null ? `${seats[result.winner].name}の勝ち` : TITLES[result.winner === me ? 'win' : 'lose'];
      $('[data-reason]').textContent = result.reason === 'resign' ? '降参' : '';
      if (cur.abby) abbyToast(cur.abby);
    }
  }

  function stop(message) {
    dead = true;
    clearTimeout(timer);
    table.active(false);
    ['[data-wait]', '[data-stats]', '[data-table]', '[data-time]', '[data-actions]', '[data-result]', '[data-offline]']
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
      else if (!dead) { fails = 0; apply(json); }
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
        location.href = 'billiards_vs';
        return;
      }
      apply(res);
    } catch (e) {
      sent = null;
      refetch = true;
      flashToast(errorText(e), 'error');
      if (cur) render();
      poll();
    }
    busy = false;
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
