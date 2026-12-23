/* =====================================================================
 *  assets/daifugo.js — 大富豪（daifugo.php）の画面
 *  判定はすべて api_daifugo.php。ここは返事を描き、操作を送るだけ。名前などの値は textContent で入れる
 * ===================================================================== */
(() => {
  const app = document.getElementById('dfg');
  if (!app) return;
  const API = 'api_daifugo.php';
  const RULES = JSON.parse(app.dataset.rules);
  const room = Number(app.dataset.room);
  const SUITS = ['♠\uFE0E', '♥\uFE0E', '♦\uFE0E', '♣\uFE0E'];
  const SUIT_NAMES = ['スペード', 'ハート', 'ダイヤ', 'クラブ'];
  const RANKS = ['3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A', '2'];

  const el = (tag, cls, ...kids) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    e.append(...kids.filter((k) => k !== null && k !== undefined && k !== false));
    return e;
  };
  const icon = (name) => {
    const e = el('span', 'icon', name);
    e.setAttribute('aria-hidden', 'true');
    return e;
  };
  const button = (key, cls, onClick, ...kids) => {
    const b = el('button', cls, ...kids);
    b.type = 'button';
    b.dataset.k = key; // 描き直しのあとにフォーカスを戻す目印
    b.addEventListener('click', onClick);
    return b;
  };
  const tag = (text, cls = '') => el('span', `tag ${cls}`, text);
  const homeLink = () => {
    const a = el('a', 'btn btn--ghost', 'トップへ戻る');
    a.href = 'daifugo';
    return a;
  };
  const errorText = (e) => (e instanceof TypeError ? '通信に失敗しました' : e.message);

  function ruleTags(games, rules, tips) {
    const on = Object.keys(RULES).filter((k) => rules[k]).map((k) => {
      const t = tag(RULES[k][0], tips ? 'dfg-tip' : '');
      if (tips) t.dataset.tip = RULES[k][1];
      return t;
    });
    return el('span', 'dfg-tags', tag(`${games}ゲーム`), ...on);
  }

  /* ---------- トップ ---------- */
  if (!room) {
    const list = document.getElementById('dfg-rooms');
    const empty = document.getElementById('dfg-empty');
    let timer = 0;
    let loading = false;
    const load = async () => {
      clearTimeout(timer);
      if (loading || document.hidden) return;
      loading = true;
      try {
        const { rooms } = await apiPost(API, { action: 'list' }, '');
        list.replaceChildren(...rooms.map((r) => {
          const a = el('a', 'card dfg-room', el('b', 'dfg-name', r.host), el('span', 'muted small', `${r.count}/4`), ruleTags(r.games, r.rules, false));
          a.href = `daifugo?room=${Number(r.id)}`;
          return el('li', '', a);
        }));
        empty.hidden = rooms.length > 0;
      } catch { /* 次の回で取り直す */ }
      loading = false;
      timer = setTimeout(load, 5000);
    };
    document.addEventListener('visibilitychange', load);
    load();

    const form = document.getElementById('dfg-create-form');
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const submit = form.querySelector('[type="submit"]');
      submit.disabled = true;
      const rules = Object.fromEntries(Object.keys(RULES).map((k) => [k, form.elements[k].checked]));
      try {
        const res = await apiPost(API, { action: 'create', games: Number(form.elements.games.value), rules }, '作成できませんでした');
        location.href = `daifugo?room=${Number(res.room)}`;
      } catch (err) {
        submit.disabled = false;
        flashToast(errorText(err), 'error');
      }
    });
    return;
  }

  /* ---------- 部屋 ---------- */
  const offline = document.getElementById('dfg-offline');
  const rankWrap = document.getElementById('dfg-ranking-wrap');
  const sel = new Set();
  let cur = null;
  let timer = 0;
  let inflight = false;
  let busy = false;
  let dead = false;
  let fails = 0;
  let deadline = 0; // 残り時間が切れる時刻（performance.now() の値）。0 = 時間制限なし

  const myTurn = (s) => s.phase === 'play' && s.turn === s.me;
  const selecting = () => cur.phase === 'swap' && cur.swap.give > 0 && !cur.swap.done;

  function apply(res) {
    if (cur && res.v < cur.v) return; // 操作より先に送ったポーリングの古い返事
    if ('left' in res) deadline = res.left === null ? 0 : performance.now() + res.left;
    // 待機中は v が同じでも、開始できる人が入れ替わることがある
    const same = res.phase !== 'wait' || JSON.stringify(res.seats) === JSON.stringify(cur?.seats);
    if (cur && res.v === cur.v && same && (res.member === undefined || res.member === cur.member)) {
      let changed = false;
      const away = res.away || (res.seats || []).map((s) => s.away);
      cur.seats.forEach((s, i) => {
        if (away[i] !== undefined && !!away[i] !== !!s.away) { s.away = away[i]; changed = true; }
      });
      if (changed) render();
      return;
    }
    if (!res.phase) return;
    if (!cur || String(res.hand) !== String(cur.hand) || res.phase !== cur.phase) sel.clear();
    else if (myTurn(res)) sel.forEach((c) => { if (!res.playable.includes(c)) sel.delete(c); });
    cur = res;
    render();
  }

  function stop(message) {
    dead = true;
    clearTimeout(timer);
    deadline = 0;
    offline.hidden = true;
    rankWrap.hidden = true;
    app.replaceChildren(el('p', '', message), homeLink());
  }

  async function poll() {
    clearTimeout(timer);
    if (dead || inflight) return;
    inflight = true;
    try {
      const res = await postJson(API, { action: 'state', room, v: cur ? cur.v : -1 });
      const json = await res.json().catch(() => null);
      if ([401, 403, 404].includes(res.status)) stop(json?.error || '部屋が見つかりません');
      else if (!res.ok || !json) throw new Error('state');
      else if (!dead) { fails = 0; apply(json); }
    } catch {
      fails++;
    }
    inflight = false;
    if (dead) return;
    offline.hidden = fails < 3;
    const slow = !cur || cur.phase === 'wait' || cur.phase === 'end';
    timer = setTimeout(poll, fails || document.hidden ? 5000 : slow ? 2000 : 1000);
  }

  async function act(action, extra = {}) {
    if (busy) return;
    busy = true;
    try {
      const res = await apiPost(API, { action, room, ...extra }, '通信に失敗しました');
      if (action === 'leave') { location.href = 'daifugo'; return; }
      if (action === 'play' || action === 'swap') sel.clear();
      apply(res);
      render(); // ポーリングが先に同じ v を描いていても、選択の解除を反映する
    } catch (e) {
      flashToast(errorText(e), 'error'); // 選択は残す
    }
    busy = false;
  }

  /* ---------- 描画 ---------- */
  const cardName = (c) => (c >= 52 ? 'ジョーカー' : `${SUIT_NAMES[Math.floor(c / 13)]}の${RANKS[c % 13]}`);

  function face(e, c) {
    e.classList.add('dfg-card');
    e.setAttribute('aria-label', cardName(c));
    if (c >= 52) {
      e.append(el('span', 'dfg-joker', 'JOKER'));
      return e;
    }
    const suit = Math.floor(c / 13);
    if (suit === 1 || suit === 2) e.classList.add('dfg-card--red');
    // エースはサイトのロゴの A（CSS の mask）
    e.append(el('span', 'dfg-rank', c % 13 === 11 ? el('span', 'dfg-ace') : RANKS[c % 13]), el('span', 'dfg-suit', SUITS[suit]));
    return e;
  }
  const staticCard = (c) => {
    const e = face(el('span', ''), c);
    e.setAttribute('role', 'img');
    return e;
  };

  function handCard(c) {
    const swap = selecting();
    const b = face(button(`c${c}`, '', () => {
      if (sel.has(c)) sel.delete(c);
      else {
        sel.add(c);
        if (selecting() && sel.size > cur.swap.give) sel.delete(sel.values().next().value); // 古い選択から外す
      }
      render();
    }), c);
    b.disabled = cur.phase === 'swap' ? !swap : myTurn(cur) && !cur.playable.includes(c);
    b.setAttribute('aria-pressed', String(sel.has(c)));
    if (cur.phase === 'play' && cur.got.includes(c)) {
      b.classList.add('is-got');
      b.setAttribute('aria-label', `${cardName(c)}、受け取った札`);
    }
    return b;
  }

  function status(s) {
    return el('span', 'dfg-tags',
      s.title && tag(s.title),
      s.place && tag(`${s.place}位`, 'tag--plan'),
      !s.place && s.passed && tag('パス'),
      s.away && tag('離席'));
  }

  const timeBar = () => el('div', 'dfg-time', el('span', 'dfg-time__bar'));

  function tableView() {
    const { seats, me, last, field } = cur;
    const others = [1, 2, 3].map((k) => (me + k) % 4).map((i) => el('li', `card dfg-seat${cur.turn === i ? ' is-turn' : ''}`,
      el('b', 'dfg-name', seats[i].name),
      el('span', 'dfg-count', icon('playing_cards'), `${seats[i].count}枚`),
      status(seats[i])));

    const shown = field || (last?.cleared && last.cards ? last : null);
    const center = el('div', 'dfg-field',
      el('span', 'dfg-tags',
        tag(`ゲーム ${cur.game}/${cur.games}`),
        cur.reversed && tag('強さ逆転', 'tag--mine'),
        cur.lock && tag(`しばり ${cur.lock.map((s) => SUITS[s]).join('')}`, 'tag--mine'),
        last?.note && tag(last.note, 'tag--plan')),
      el('div', `dfg-pile${field ? '' : ' is-cleared'}`, ...(shown ? shown.cards.map(staticCard) : [])),
      el('span', 'muted small', shown ? seats[shown.by].name : ''));

    const mine = el('div', 'dfg-mine', el('b', 'dfg-name', seats[me].name), status(seats[me]));
    const actions = el('div', 'dfg-actions');
    if (cur.phase === 'play') {
      const pass = button('pass', 'btn', () => act('pass'), 'パス');
      pass.disabled = !cur.can_pass;
      const play = button('play', 'btn btn--primary', () => act('play', { cards: [...sel] }), '出す');
      play.disabled = !myTurn(cur) || !sel.size;
      actions.append(pass, play);
    } else if (selecting()) {
      const give = button('swap', 'btn btn--primary', () => act('swap', { cards: [...sel] }), '渡す');
      give.disabled = sel.size !== cur.swap.give;
      actions.append(el('span', 'strong', `渡す札 ${cur.swap.give}枚`), give);
    } else {
      actions.append(el('span', 'muted', '交換を待っています'));
    }

    return [el('ul', 'dfg-seats', ...others), center, timeBar(),
      el('div', `dfg-self${myTurn(cur) || selecting() ? ' is-turn' : ''}`, mine, el('div', 'dfg-hand', ...cur.hand.map(handCard)), actions)];
  }

  function waitView() {
    const humans = cur.seats;
    const rows = [0, 1, 2, 3].map((i) => {
      const s = humans[i];
      if (!s) return el('li', 'dfg-row muted', 'CPU');
      return el('li', 'dfg-row', el('span', 'dfg-name', s.name), s.me && tag('自分', 'tag--mine'), s.away && tag('離席'));
    });
    const actions = el('div', 'dfg-actions');
    if (cur.member) {
      actions.append(button('copy', 'btn', async () => {
        try {
          await navigator.clipboard.writeText(location.href);
          flashToast('URL をコピーしました');
        } catch {
          window.prompt('URL', location.href);
        }
      }, icon('content_copy'), '招待 URL'));
      if (humans.some((s) => s.me && s.host)) actions.append(button('start', 'btn btn--primary', () => act('start'), icon('play_arrow'), '開始'));
      actions.append(button('leave', 'btn btn--ghost', () => act('leave'), '退出'));
    } else {
      actions.append(button('join', 'btn btn--primary', () => act('join'), '参加'), homeLink());
    }
    return [el('div', 'card dfg-panel', ruleTags(cur.games, cur.rules, true), el('ul', 'dfg-rows', ...rows), actions)];
  }

  function resultView() {
    const end = cur.phase === 'end';
    const rows = [...cur.result].sort((a, b) => a.place - b.place).map((r) => el('li', `dfg-row${r.seat === cur.me ? ' is-me' : ''}`,
      el('b', '', `${r.place}位`),
      el('span', 'dfg-name', cur.seats[r.seat].name),
      !end && el('span', 'muted small', `+${r.gain}`),
      el('b', 'dfg-points', `${r.points}点`)));
    const panel = el('div', 'card dfg-panel',
      el('h2', 'dfg-title', end ? '最終結果' : `ゲーム ${cur.game}/${cur.games}`),
      el('ol', 'dfg-rows', ...rows));
    if (end) panel.append(el('div', 'dfg-actions', button('again', 'btn btn--primary', () => act('again'), icon('restart_alt'), 'もう一度'), homeLink()));
    else panel.append(timeBar());
    return [panel];
  }

  function render() {
    const key = document.activeElement?.dataset.k;
    const view = cur.phase === 'wait' ? waitView : cur.phase === 'result' || cur.phase === 'end' ? resultView : tableView;
    app.replaceChildren(...view());
    if (key) app.querySelector(`[data-k="${key}"]`)?.focus({ preventScroll: true });
    const showRank = cur.phase === 'end' && !!cur.ranking;
    if (showRank && rankWrap.hidden) Ranking.render(rankWrap.firstElementChild, cur.ranking);
    rankWrap.hidden = !showRank;
  }

  // 残り時間のバーは手元の時計で減らす
  (function tick() {
    const bar = app.querySelector('.dfg-time__bar');
    if (bar) {
      const ratio = deadline && cur.limit ? Math.min(1, Math.max(0, (deadline - performance.now()) / cur.limit)) : 0;
      bar.style.transform = `scaleX(${ratio})`;
    }
    requestAnimationFrame(tick);
  })();

  document.addEventListener('visibilitychange', () => { if (!document.hidden) poll(); });
  poll();
})();
