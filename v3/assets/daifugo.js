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
  const errorText = (e) => (e instanceof TypeError ? '通信できません' : e.message);

  function ruleTags(games, rules, tips) {
    const on = Object.keys(RULES).filter((k) => rules[k]).map((k) => {
      const t = tag(RULES[k][0], tips ? 'dfg-tip' : '');
      if (tips) t.dataset.tip = RULES[k][1];
      return t;
    });
    return el('span', 'dfg-tags', tag(`${games}ゲーム`), ...on);
  }

  let rulesOpen = false; // 描き直しても開いたままにする
  function ruleFold() {
    const summary = el('summary', '', 'ルール', icon('expand_more'));
    summary.dataset.k = 'rules';
    const box = el('details', 'dfg-rules', summary, ruleTags(cur.games, cur.rules, true));
    box.open = rulesOpen;
    box.addEventListener('toggle', () => { if (box.isConnected) rulesOpen = box.open; });
    return box;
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
          const a = el('a', 'card dfg-room', el('b', 'dfg-name', r.host), r.playing ? tag(r.mine ? '対戦に戻る' : '観戦', 'tag--plan') : el('span', 'muted small', `${r.count}/4`), ruleTags(r.games, r.rules, false));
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
    const STORE = 'dfgCreate'; // 前回の設定
    // JS で選び直すと change が起きず、タブの赤い丸が残るので知らせる
    const syncTabs = () => form.querySelectorAll('.tabs input:checked').forEach((i) => i.dispatchEvent(new Event('change', { bubbles: true })));
    // 3つから選ぶルール（値 0=なし 1=あり 2=上乗せあり）。キー => 上乗せのキー
    const EXTRA = Object.fromEntries([...form.querySelectorAll('[data-extra]')].map((g) => [g.querySelector('input').name, g.dataset.extra]));
    const boxes = () => Object.keys(RULES).filter((k) => !Object.values(EXTRA).includes(k));
    const getRules = () => Object.fromEntries(boxes().flatMap((k) => {
      if (!EXTRA[k]) return [[k, form.elements[k].checked]];
      const v = Number(form.elements[k].value);
      return [[k, v > 0], [EXTRA[k], v === 2]];
    }));
    const setRules = (rules) => boxes().forEach((k) => {
      if (!EXTRA[k]) form.elements[k].checked = !!rules[k];
      else form.elements[k].value = !rules[k] ? '0' : rules[EXTRA[k]] ? '2' : '1';
    });
    try {
      const saved = JSON.parse(localStorage.getItem(STORE));
      if ([1, 3, 4, 5].includes(saved?.games)) form.elements.games.value = String(saved.games);
      if (saved?.rules) setRules({ ...getRules(), ...saved.rules });
      syncTabs();
    } catch { /* 覚えられなくても動く */ }
    // 全部ついていれば全部外す。3つから選ぶルールは真ん中（あり）。ゲーム開始はいつも ♦3
    const all = form.querySelector('[data-all]');
    const allOn = () => boxes().filter((k) => k !== 'start_loser').every((k) => (EXTRA[k] ? form.elements[k].value !== '0' : form.elements[k].checked));
    all.addEventListener('click', () => {
      const on = !allOn();
      setRules(Object.fromEntries(Object.keys(RULES).map((k) => [k, on && k !== 'start_loser' && !Object.values(EXTRA).includes(k)])));
      syncTabs();
      form.dispatchEvent(new Event('change'));
    });
    form.querySelector('[data-preset]').addEventListener('click', (e) => {
      const on = e.currentTarget.dataset.preset.split(' ');
      setRules(Object.fromEntries(Object.keys(RULES).map((k) => [k, on.includes(k)])));
      form.elements.games.value = e.currentTarget.dataset.games;
      syncTabs();
      form.dispatchEvent(new Event('change'));
    });
    const lockKaidan = () => { form.elements.kaidankaku.disabled = !form.elements.kaidan.checked; };
    const refresh = () => { lockKaidan(); all.textContent = allOn() ? '全解除' : '全選択'; };
    form.addEventListener('change', refresh);
    refresh();
    // 1人で始めるは、部屋を作成の前回の設定（ゲーム数・ルール）のまま待機せず開始する
    const soloBtn = document.getElementById('dfg-solo');
    const create = async (solo) => {
      const btns = [soloBtn, form.querySelector('[type="submit"]')];
      btns.forEach((b) => { b.disabled = true; });
      const rules = getRules();
      const games = Number(form.elements.games.value);
      try {
        const res = await apiPost(API, { action: 'create', games, rules, solo }, solo ? '開始できませんでした' : '作成できませんでした');
        try { localStorage.setItem(STORE, JSON.stringify({ games, rules })); } catch { /* 同上 */ }
        location.href = `daifugo?room=${Number(res.room)}`;
      } catch (err) {
        btns.forEach((b) => { b.disabled = false; });
        flashToast(errorText(err), 'error');
      }
    };
    soloBtn.addEventListener('click', () => create(true));
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      create(false);
    });
    return;
  }

  /* ---------- 部屋 ---------- */
  const offline = document.getElementById('dfg-offline');
  const rankWrap = document.getElementById('dfg-ranking-wrap');
  const pushRow = document.getElementById('dfg-push'); // 「対戦の通知」。待機中だけ出す
  const sel = new Set();
  const bombSel = new Set(); // 12ボンバーで選んだ数字
  let cur = null;
  let timer = 0;
  let inflight = false;
  let busy = false;
  let dead = false;
  let ending = false; // 「終了」の演出中。最後の場を出したまま、結果はまだ描かない
  let fails = 0;
  let deadline = 0; // 残り時間が切れる時刻（performance.now() の値）。0 = 時間制限なし

  const myTurn = (s) => s.phase === 'play' && s.turn === s.me;
  let peek = false; // 観戦中に全員の手札を見る
  const selecting = () => cur.phase === 'swap' && cur.swap?.give > 0 && !cur.swap.done;
  const stuck = (s) => myTurn(s) && s.can_pass && !s.todo && !s.playable.length; // 出せる札がない
  const AUTO_PASS_MS = 1000;
  const PASS_MS = 1200; // 「パス」の文字を出す時間（daifugo.css の dfg-pass と同じ）
  const passedAt = new Map(); // 席 → パスした時刻（performance.now() の値）
  const bombing = () => cur.todo?.type === 'bomb';
  const need = () => (selecting() ? cur.swap.give : cur.todo && !bombing() ? cur.todo.n : 0); // 交換・渡す・捨てるで選ぶ枚数

  const viewOf = (s) => (s.phase === 'wait' ? waitView : s.phase === 'result' || s.phase === 'end' ? resultView : tableView);

  // ほかの席が出した札は、その席の裏向きの札から場へ飛ばす
  function tagPlayed(prev, res) {
    const { last } = res;
    if (res.v <= prev.v || !last?.cards || last.by === res.me || JSON.stringify([last.by, last.cards]) === JSON.stringify([prev.last?.by, prev.last?.cards])) return;
    const backs = [...app.querySelectorAll(`[data-seat="${last.by}"] .dfg-back`)].slice(-last.cards.length);
    backs.forEach((b, i) => { b.dataset.fly = last.cards[i]; });
  }

  /** 前の返事のあとにパスした席を覚える。場が流れる最後のパスは passed がすぐ戻るので、最後の手（last）でも見る */
  function markPassed(prev, res) {
    if (!prev?.seats || res.v <= prev.v) return;
    res.seats.forEach((s, i) => {
      if ((s.passed && !prev.seats[i]?.passed) || (res.last?.by === i && !res.last.cards)) passedAt.set(i, performance.now());
    });
  }

  /** パスした席に出す文字。描き直しても続きから動くよう、経過時間だけ進めておく */
  function passMark(i) {
    const ms = performance.now() - (passedAt.get(i) ?? -Infinity);
    if (ms >= PASS_MS) return null;
    const e = el('span', 'dfg-pass', 'パス');
    e.style.animationDelay = `${-Math.round(ms)}ms`;
    return e;
  }

  /** 新しく上がった人を、階級の帯で 1 人ずつ知らせる */
  let cutins = Promise.resolve();
  function announce(prev, res) {
    if (prev?.phase !== 'play' || res.game !== prev.game) return cutins;
    const places = res.result ? res.result.map((r) => [r.seat, r.place]) : res.seats.map((s, i) => [i, s.place]);
    places.filter(([i, place]) => place && !prev.seats[i].place).sort((a, b) => a[1] - b[1]).forEach(([i, place]) => {
      cutins = cutins.then(() => (dead ? null : gameEnd.cutin({ 1: 'win', 4: 'lose' }[place] || 'draw', TITLES[place - 1], res.seats[i].name)));
    });
    return cutins;
  }

  /** 新しい返事を描く。描いたら true */
  function apply(res) {
    if (cur && res.v < cur.v) return false; // 操作より先に送ったポーリングの古い返事
    if ('left' in res) deadline = res.left === null ? 0 : performance.now() + res.left;
    // 待機中は v が同じでも、開始できる人が入れ替わることがある
    const same = res.phase !== 'wait' || JSON.stringify(res.seats) === JSON.stringify(cur?.seats);
    if (cur && res.v === cur.v && same && (res.member === undefined || (res.member === cur.member && String(res.hands) === String(cur.hands)))) {
      let changed = false;
      const away = res.away || (res.seats || []).map((s) => s.away);
      cur.seats.forEach((s, i) => {
        if (away[i] !== undefined && !!away[i] !== !!s.away) { s.away = away[i]; changed = true; }
      });
      if (changed) render();
      return changed;
    }
    if (!res.phase) return false;
    if (!cur || String(res.hand) !== String(cur.hand) || res.phase !== cur.phase) sel.clear();
    else if (myTurn(res)) sel.forEach((c) => { if (!res.playable.includes(c)) sel.delete(c); });
    if (res.todo?.type !== 'bomb') bombSel.clear();
    const prev = cur;
    cur = res;
    if (selecting()) cur.swap.must.forEach((c) => sel.add(c));
    if (prev?.phase === 'swap' && res.phase === 'play' && res.sent?.length) showSwap(res.sent, res.got);
    markPassed(prev, res);
    if (prev && prev.phase !== 'end' && res.phase === 'end') { finish(prev); return true; } // 開いたときに終わっていた部屋では演出しない
    if (prev?.phase === 'end' && res.phase !== 'end') gameEnd.clear(); // もう一度
    const animate = !!prev && viewOf(prev) === tableView && viewOf(res) === tableView;
    if (animate) tagPlayed(prev, res);
    render(animate);
    if (prev && res.fx && res.fx.k !== prev.fx?.k) showFx(res.fx);
    announce(prev, res);
    if (stuck(res)) setTimeout(() => { if (!dead && cur.v === res.v) act('pass'); }, AUTO_PASS_MS); // オートパス
    return true;
  }

  /** 交換した札を見せる。渡した札は上へ出て行き、受け取った札は上から入る。押すと閉じる */
  function showSwap(sent, got) {
    const row = (cls, label, cards) => el('div', `dfg-swapfx__row ${cls}`, el('b', '', label), el('div', 'dfg-swapfx__cards', ...cards.map((c) => face(el('span', ''), c))));
    const box = el('button', 'dfg-swapfx', row('is-sent', '渡した札', sent), row('is-got-row', '受け取った札', got));
    box.type = 'button';
    const close = () => box.remove();
    box.addEventListener('click', close);
    document.body.append(box);
    setTimeout(close, 3200);
  }

  /** 7渡し・10捨ては札が席から席（場の外）へ飛び、ボンバーは爆発して指定の札が散る。中身が見えない札は裏向き */
  function showFx(fx) {
    if (motion.reduced()) return;
    const card = (c) => (c === undefined ? el('span', 'dfg-back') : face(el('span', ''), c));
    const layer = el('div', `dfg-fx dfg-fx--${fx.type}`);
    layer.setAttribute('aria-hidden', 'true');
    if (fx.type === 'bomb') {
      layer.append(el('span', 'dfg-fx__boom', icon('bomb')), el('b', 'dfg-fx__ranks', fx.ranks.map((r) => RANKS[r]).join('・')),
        el('div', 'dfg-fx__cards', ...fx.cards.map(card)));
    } else {
      const spot = (seat) => app.querySelector(seat === cur.me ? '.dfg-hand' : `[data-seat="${seat}"]`)?.getBoundingClientRect();
      const from = spot(fx.by);
      const to = fx.type === 'give' ? spot(fx.to) : app.querySelector('.dfg-field')?.getBoundingClientRect();
      if (!from || !to) return;
      const x = (r) => r.left + r.width / 2;
      const y = (r) => r.top + r.height / 2;
      for (let i = 0; i < fx.n; i++) {
        const fly = el('span', 'dfg-fx__fly', card(fx.cards[i]));
        fly.style.cssText = `left:${x(from)}px;top:${y(from)}px;--dx:${x(to) - x(from)}px;--dy:${y(to) - y(from)}px;--i:${i}`;
        layer.append(fly);
      }
    }
    document.body.append(layer);
    setTimeout(() => layer.remove(), 2000);
  }

  async function finish(prev) {
    // 最後の札を場に出したところを見せてから「終了」。終わった返事には場の札がないので、最後の手（last）から作る
    const res = cur;
    cur = { ...res, phase: 'play', field: res.last?.cards ? res.last : null };
    tagPlayed(prev, res);
    render(viewOf(prev) === tableView);
    cur = res;
    ending = true;
    if (!motion.reduced()) await new Promise((done) => { setTimeout(done, motion.ms('--t-slow')); }); // 札が滑り終わるまで
    await announce(prev, res);
    await gameEnd.finish();
    ending = false;
    if (dead) return;
    const mine = cur.phase === 'end' && cur.result.find((r) => r.seat === cur.me);
    feedback = mine && cur.seats.some((s) => s.cpu) ? cpuMatch('daifugo', '', { 1: 'win', 4: 'lose' }[mine.place] || 'draw', `${mine.place}位 ${mine.points}点`) : null;
    render();
    if (mine) gameEnd.result({ 1: 'win', 4: 'lose' }[mine.place] || 'draw', `${mine.place}位`);
  }

  function stop(message) {
    dead = true;
    clearTimeout(timer);
    deadline = 0;
    offline.hidden = true;
    rankWrap.hidden = true;
    pushRow.hidden = true;
    versusChat.show(false);
    app.replaceChildren(el('p', '', message), homeLink());
  }

  async function poll() {
    clearTimeout(timer);
    if (dead || inflight) return;
    inflight = true;
    try {
      const res = await postJson(API, { action: 'state', room, v: cur ? cur.v : -1, hidden: document.hidden, peek });
      const json = await res.json().catch(() => null);
      if ([401, 403, 404].includes(res.status)) stop(json?.error || '部屋が見つかりません');
      else if (!res.ok || !json) throw new Error('state');
      else if (!dead) { fails = 0; if (json.abby) abbyToast(json.abby); apply(json); } // 相手の手で終局したときは、状態の確認で報酬が届く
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
    if (busy || ending) return;
    busy = true;
    try {
      const res = await apiPost(API, { action, room, ...extra }, '通信できません');
      if (action === 'leave' || action === 'quit') { dead = true; clearTimeout(timer); location.href = 'daifugo'; return; }
      if (action === 'play' || action === 'swap' || action === 'give') sel.clear();
      if (!apply(res)) render(); // ポーリングが先に同じ v を描いていても、選択の解除を反映する（描いた直後は動きが消えるので描き直さない）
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
    e.dataset.fly = c;
    e.setAttribute('role', 'img');
    return e;
  };

  function handCard(c) {
    const swap = selecting();
    const must = swap ? cur.swap.must : []; // 下位が必ず渡す札は、選んだまま外せない
    const b = face(button(`c${c}`, '', () => {
      if (must.includes(c)) return;
      if (sel.has(c)) sel.delete(c);
      else {
        sel.add(c);
        while (need() && sel.size > need()) sel.delete([...sel].find((x) => !must.includes(x))); // 古い選択から外す
      }
      render();
    }), c);
    b.dataset.fly = c;
    b.disabled = cur.phase === 'swap' ? !swap || !cur.swap.cards.includes(c) : myTurn(cur) && !cur.playable.includes(c);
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

  /** 12ボンバーの数字を選ぶ欄 */
  function bombPicker() {
    const ranks = RANKS.map((name, r) => {
      const b = button(`r${r}`, 'btn', () => {
        if (bombSel.has(r)) bombSel.delete(r);
        else {
          bombSel.add(r);
          while (bombSel.size > cur.todo.n) bombSel.delete(bombSel.values().next().value);
        }
        render();
      }, name);
      b.setAttribute('aria-pressed', String(bombSel.has(r)));
      return b;
    });
    const ok = button('bomb', 'btn btn--primary', () => act('bomb', { cards: [...bombSel] }), icon('bomb'), 'ボンバー');
    ok.disabled = bombSel.size !== cur.todo.n;
    return [el('div', 'dfg-bomb', ...ranks), el('span', 'strong', `指定する数字 ${cur.todo.n}つ`), ok];
  }

  /** 対戦中にやめる。席は CPU が引き継ぐ */
  const quitButton = () => button('quit', 'btn btn--ghost dfg-quit', async () => {
    if (await askYesNo('ゲームを途中で終了しますか？')) act('quit');
  }, icon('logout'), '途中終了');

  // 前のゲームの階級で席の背景を変える（1ゲーム目は階級なし）
  const TITLES = ['大富豪', '富豪', '貧民', '大貧民'];
  const rankClass = (s) => (s.title ? ` dfg-rank-${TITLES.indexOf(s.title) + 1}` : '');

  const timeBar = () => el('div', 'dfg-time', el('span', 'dfg-time__bar'));

  // 相手の席。札は裏向きで扇に開く（重なりと向きは CSS）
  function seatView(i, pos) {
    const s = cur.seats[i];
    const fan = el('div', 'dfg-fan', ...Array.from({ length: s.count }, (_, k) => {
      const back = el('span', 'dfg-back');
      back.style.setProperty('--i', k);
      return back;
    }));
    fan.style.setProperty('--n', s.count);
    fan.setAttribute('aria-hidden', 'true');
    const seat = el('div', `card dfg-seat dfg-seat--${pos}${rankClass(s)}${cur.turn === i ? ' is-turn' : ''}${s.passed ? ' is-passed' : ''}`,
      el('b', 'dfg-name', s.name),
      el('span', 'dfg-count', icon('playing_cards'), `${s.count}枚`),
      status(s), fan, passMark(i));
    seat.dataset.seat = i;
    return seat;
  }

  function tableView() {
    const { seats, last, field } = cur;
    const me = cur.me ?? 0; // 観戦は席0を手前に置く
    const others = ['left', 'top', 'right'].map((pos, k) => seatView((me + k + 1) % 4, pos));

    const shown = field || (last?.cleared && last.cards ? last : null);
    const pile = el('div', `dfg-pile${field ? '' : ' is-cleared'}`, ...(shown ? shown.cards.map(staticCard) : []));
    pile.style.setProperty('--n', shown ? shown.cards.length : 0);
    const center = el('div', 'dfg-field',
      el('span', 'dfg-tags',
        tag(`ゲーム ${cur.game}/${cur.games}`),
        cur.reversed && tag('強さ逆転', 'tag--mine'),
        cur.ccw && tag('逆回り', 'tag--mine'),
        cur.lock && tag(`しばり ${cur.lock.map((s) => SUITS[s]).join('')}`, 'tag--mine'),
        cur.nlock && tag('数しばり', 'tag--mine'),
        last?.note && !(last.bomb && last.note === '12ボンバー') && tag(last.note, 'tag--plan'),
        last?.bomb && tag(`ボンバー ${last.bomb.map((r) => RANKS[r]).join('・')}`, 'tag--plan')),
      pile,
      el('span', 'muted small dfg-name', shown ? seats[shown.by].name : ''));

    if (cur.me === null) return [el('div', 'dfg-table', ...others, center), timeBar(), watchView(), ruleFold()];

    const actions = el('div', 'dfg-actions');
    if (bombing()) {
      actions.append(...bombPicker());
    } else if (need()) {
      const drop = cur.todo?.type === 'drop';
      const action = cur.todo ? 'give' : 'swap';
      const give = button(action, 'btn btn--primary', () => act(action, { cards: [...sel] }), drop ? '捨てる' : '渡す');
      give.disabled = sel.size !== need();
      actions.append(el('span', 'strong', `${drop ? '捨てる札' : '渡す札'} ${need()}枚`), give);
    } else if (cur.phase === 'play') {
      const pass = button('pass', 'btn', () => act('pass'), 'パス');
      pass.disabled = !cur.can_pass;
      const play = button('play', 'btn btn--primary', () => act('play', { cards: [...sel] }), '出す');
      play.disabled = !myTurn(cur) || !sel.size;
      // 場が空で数字1枚とジョーカー2枚は、3枚組か階段かを選ぶ
      if (myTurn(cur) && !cur.field && cur.rules.kaidan && sel.size === 3 && [...sel].filter((c) => c >= 52).length === 2) {
        play.textContent = '3枚組で出す';
        actions.append(pass, play, button('stairs', 'btn btn--primary', () => act('play', { cards: [...sel], stairs: true }), '階段で出す'));
      } else actions.append(pass, play);
    } else {
      actions.append(el('span', 'muted', '交換を待っています'));
    }
    actions.append(status(seats[me]));

    return [el('div', 'dfg-table', ...others, center), timeBar(), // 場は席より後ろに置き、飛ぶ札が上に来るようにする
      el('div', `dfg-self${rankClass(seats[me])}${myTurn(cur) || selecting() ? ' is-turn' : ''}${seats[me].passed ? ' is-passed' : ''}`, el('div', 'dfg-hand', ...cur.hand.map(handCard)), actions, passMark(me)),
      ruleFold(), quitButton()];
  }

  // 観戦: 手前は席0の人。「手札を見る」で全員の手札を並べる
  function watchView() {
    const toggle = button('peek', 'btn', () => {
      peek = !peek;
      if (!peek) delete cur.hands;
      render();
      poll();
    }, icon(peek ? 'visibility_off' : 'visibility'), peek ? '手札を隠す' : '手札を見る');
    toggle.setAttribute('aria-pressed', String(peek));
    const s = cur.seats[0];
    const seat = el('div', `card dfg-seat${rankClass(s)}${cur.turn === 0 ? ' is-turn' : ''}${s.passed ? ' is-passed' : ''}`,
      el('b', 'dfg-name', s.name), el('span', 'dfg-count', icon('playing_cards'), `${s.count}枚`), status(s), passMark(0));
    seat.dataset.seat = 0;
    const hands = peek && cur.hands && el('ul', 'dfg-rows', ...cur.seats.map((p, i) => el('li', 'dfg-row dfg-peek',
      el('span', 'dfg-name', p.name), el('span', 'dfg-peek__cards', ...cur.hands[i].map((c) => {
        const card = face(el('span', ''), c);
        card.setAttribute('role', 'img');
        return card;
      })))));
    return el('div', 'dfg-watch', seat, el('div', 'dfg-actions', tag('観戦中'), toggle, homeLink()), hands);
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
      const back = el('a', 'btn', icon('arrow_back'), '待機したまま戻る');
      back.href = 'tools?tab=game';
      actions.append(back, button('leave', 'btn btn--ghost', () => act('leave'), '退出'));
    } else {
      actions.append(button('join', 'btn btn--primary', () => act('join'), '参加'), homeLink());
    }
    return [el('div', 'card dfg-panel', ruleTags(cur.games, cur.rules, true), el('ul', 'dfg-rows', ...rows), actions)];
  }

  let feedback = null; // この画面で終わりを見た CPU 戦のスライダー。描き直しても同じものを置く
  function resultView() {
    const end = cur.phase === 'end';
    const rows = [...cur.result].sort((a, b) => a.place - b.place).map((r) => el('li', `dfg-row${r.seat === cur.me ? ' is-me' : ''}`,
      el('b', '', `${r.place}位`),
      el('span', 'dfg-name', cur.seats[r.seat].name),
      !end && el('span', 'muted small', `+${r.gain.toLocaleString()}`),
      el('b', 'dfg-points', `${r.points.toLocaleString()}点`)));
    const panel = el('div', 'card dfg-panel',
      el('h2', 'dfg-title', end ? '最終結果' : `ゲーム ${cur.game}/${cur.games}`),
      cur.last?.note === '下剋上' && el('span', 'dfg-tags', tag('下剋上', 'tag--plan')),
      el('ol', 'dfg-rows', ...rows));
    if (end && feedback) panel.append(feedback);
    if (end) panel.append(el('div', 'dfg-actions', cur.member && button('again', 'btn btn--primary', () => act('again'), icon('restart_alt'), 'もう一度'), homeLink()));
    else panel.append(timeBar(), ...(cur.me === null ? [] : [quitButton()]));
    return [panel];
  }

  function render(animate = false) {
    if (ending) return;
    const key = document.activeElement?.dataset.k;
    const view = viewOf(cur);
    const draw = () => app.replaceChildren(...view());
    // data-fly の札は、前の位置（手札・相手の扇）から今の位置へ滑る
    if (animate) motion.flip({ items: () => [...app.querySelectorAll('[data-fly]')], key: (e) => e.dataset.fly, enter: false, axis: 'xy', change: draw });
    else draw();
    if (key) app.querySelector(`[data-k="${key}"]`)?.focus({ preventScroll: true });
    const showRank = cur.phase === 'end' && !!cur.ranking;
    if (showRank && rankWrap.hidden) Ranking.render(rankWrap.firstElementChild, cur.ranking);
    rankWrap.hidden = !showRank;
    if (cur.member && cur.phase === 'wait') versusJoined(`daifugo:${room}`, cur.seats.filter((s) => s && !s.me).map((s) => s.name));
    pushRow.hidden = !(cur.member && cur.phase === 'wait');
    versusChat.show(cur.member && (cur.phase === 'wait' || cur.phase === 'end'));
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

  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) { poll(); return; }
    // アプリを閉じる直前に、見ていないことを伝える（始まったら通知が届くように）
    if (!dead && cur?.phase === 'wait' && cur.member) postJson(API, { action: 'state', room, v: cur.v, hidden: true }, { keepalive: true }).catch(() => {});
  });
  poll();
})();
